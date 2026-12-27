/* Figures for chapter 43: sorting and hash tables on a GPU. These chapters are only in English, and their code is only C++.
   The same things look the same in all figures of Part VI. The memory of the GPU is blue, the shared memory of a block is
   green, and an atomic operation is orange. A key has the colour of its digit or of its group, so keys in the right order
   look like a rainbow. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, chart, curve, film, replay, swap, comma, plural, range, rng, shuffle, ramp } = V.kit;

  const narrow = (fig) => fig.clientWidth < 560;

  // The functions of table.hpp, in 32-bit arithmetic. The number of buckets is a power of two.
  function mix(x) { x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; }
  const firstBucket = (key, buckets) => mix(key) & (buckets - 1), nextBucket = (bucket, key, buckets) => (bucket + (mix(key ^ 0x9e3779b9) | 1)) & (buckets - 1);

  /* ------------------------------------------------------- block-histograms */
  /* 4,096 keys with 16 digits. In each step, a counter takes one key of its line. Both ways run on the same clock: on the left,
     there's one histogram in the memory, and on the right, there are four blocks with a histogram in their shared memory. */
  register("block-histograms", (fig) => {
    const N = 4096, D = 16, BLOCKS = 4, EACH = N / BLOCKS, ui = frame(fig, { title: "Two ways to count the digits" });
    const small = narrow(fig), W = small ? 430 : 860, H = 430, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x0: 6, pitch: 9.2, sm: 64, gap: 5, right: 159, size: 1.6, file: 1.7 } : { x0: 10, pitch: 23.2, sm: 107, gap: 8, right: 398, size: 2.3, file: 2.7 };
    const TOP = 34, HEAP = 330, BAND = 352, BASE = 408, LINE = 264, FOOT = 318;      // where the keys, the lines and the bars are
    const palette = range(D, (i) => ramp(i / (D - 1))), clouds = [0, 1].map(() => new Points(board, [0, 0, W, H], { palette, size: G.size, arc: 0.06 }));
    const own = 4 * G.sm + 3 * G.gap, big = [(d) => G.x0 + (d + 0.5) * G.pitch, (d) => G.right + own / 2 + (d - 7.5) * G.pitch], step = (G.sm - 5) / D, little = (b, d) => G.right + b * (G.sm + G.gap) + 2.5 + (d + 0.5) * step;
    let keys = null, player = null;

    // For each key: its digit, its place in the line of the large histogram, and in the line of its block.
    function count(same) {
      const r = rng(2), digit = new Uint8Array(N).map(() => (same ? 7 : Math.floor(D * r()))), all = Array(D).fill(0), block = range(BLOCKS, () => Array(D).fill(0)), first = new Uint16Array(N), second = new Uint16Array(N);
      digit.forEach((d, i) => { first[i] = all[d]++; second[i] = block[Math.floor(i / EACH)][d]++; });
      const before = range(BLOCKS, (b) => range(D, (d) => range(b).reduce((s, a) => s + block[a][d], 0)));
      return { same, digit, first, second, all, block, before, files: same ? 32 : 2, long: Math.max(...all), short: Math.max(...block.flat()) };
    }
    /* The film: the array, the lines, then a moment every few steps, and the moment when the blocks add their counters. */
    function make(same) {
      keys = count(same);
      const { long, short } = keys, dt = same ? 256 : 14, times = range(Math.ceil(long / dt), (i) => Math.min(long, (i + 1) * dt)).filter((t) => t <= short - dt / 2 || t > short + dt / 2 + 4);
      return [{ t: -1, hold: 7 }, { t: 0, hold: 7 }, ...times.filter((t) => t < short).map((t) => ({ t })), { t: short, hold: 8 }, { t: short + 4, added: true, hold: 8, paper: true }, ...times.filter((t) => t > short).map((t) => ({ t, added: true, hold: t === long ? 3 : 1 })), { t: long, added: true, up: true, hold: 8 }];
    }
    const taken = (n, t) => Math.max(0, Math.min(n, t));

    function draw(f, instant) {
      const { digit, first, second, all, block, before, files, long, short } = keys, t = f.t, L = [], thin = step - 1.4;
      // At the end, the blocks are gone, and the bars of both histograms grow into their place.
      const lift = f.up ? BAND - 76 : 0, band = BAND - lift, tall = 48 + lift, bar = f.up ? 3 * G.size : Math.min(16, G.pitch - 2), stretch = f.up ? 1.3 : 0.55;
      // A bar of the histogram is made of its keys, and all bars have the same scale.
      const heap = (x, base, wide, tall, most, i) => { const c = Math.max(1, Math.floor(wide / (G.size * 0.95))), rows = Math.ceil(most / c); return [x + ((i % c) - (c - 1) / 2) * (wide / c), base - (Math.floor(i / c) + 0.5) * Math.min(tall / rows, G.size * stretch)]; };
      const line = (x, base, j) => [x + ((j % files) - (files - 1) / 2) * (files > 2 ? (G.sm - 24) / files : G.file), base - 4 - (Math.floor(j / files) + (files === 2 ? (j % 2) / 2 : 0.5)) * 2.04];
      clouds.forEach((cloud, side) => {
        const x = new Float32Array(N), y = new Float32Array(N), c = new Float32Array(N), delay = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const d = digit[i], b = Math.floor(i / EACH), j = side ? second[i] : first[i];
          let p;
          if (t < 0) p = side ? [G.right + b * (G.sm + G.gap) + 4 + (((i % EACH) % 24) + 0.5) * ((G.sm - 8) / 24), TOP + 22 + (Math.floor((i % EACH) / 24) + 0.5) * 4.7] : [G.x0 + ((i % 64) + 0.5) * ((16 * G.pitch) / 64), TOP + (Math.floor(i / 64) + 0.5) * 4.6];
          else if (side && f.added) p = heap(big[1](d), BASE, bar, tall, long, before[b][d] + j);
          else if (j < t) p = side ? heap(little(b, d), FOOT, thin, 40, short, j) : heap(big[0](d), BASE, bar, tall, long, j);
          else p = side ? line(little(b, d), LINE, j - t) : line(big[0](d), HEAP + 16, j - t);
          [x[i], y[i]] = [p[0] / W, p[1] / H];
          c[i] = d; delay[i] = t < 0 ? 0 : t === 0 ? (side ? (i % EACH) / EACH : i / N) : side && f.added ? b / BLOCKS : 0;
        }
        cloud.set({ x, y, c, delay }, { instant, time: t <= 0 || f.up ? 1.5 : side && f.added && t === short + 4 ? 1.5 : 0.36 / (player ? player.speeds[player.speedIdx] : 1) });
      });
      L.push({ k: "band", t: "area", x: 4, y: band - 8, w: W - 8, h: 78 + lift, r: 9, c: "is-c5" });
      for (const side of [0, 1]) for (let d = 0; d < D; d++) {
        const x = big[side](d), n = side ? (f.added ? all[d] : 0) : taken(all[d], t), busy = side ? f.added && t === short + 4 && all[d] > 0 : t > 0 && t <= all[d];
        L.push({ k: `m${side}-${d}`, t: "cell", x, y: band, w: G.pitch - (small ? 2 : 4), h: 7, r: 2, c: "is-c0 is-f", o: busy ? 1 : 0.45, g: busy ? 0.3 : 0, z: 0.2 });
        if (!small) L.push({ k: `n${side}-${d}`, t: "text", x, y: BASE + 8, s: comma(n), f: 10.5, c: n ? "is-strong" : "", o: n ? 1 : 0.5 });
      }
      if (!f.up) range(BLOCKS).forEach((b) => {
        const x = G.right + b * (G.sm + G.gap);
        L.push({ k: `sm${b}`, t: "area", x, y: TOP, w: G.sm, h: FOOT + 6 - TOP, r: 9, c: "is-line" }, { k: `b${b}`, t: "text", x: x + G.sm / 2, y: TOP + 11, s: `block ${b}`, f: small ? 10.5 : 12 });
        for (let d = 0; d < D; d++) { const n = block[b][d]; L.push({ k: `s${b}-${d}`, t: "cell", x: little(b, d), y: LINE + 4, w: step - 1, h: 6, r: 1.5, c: "is-c2 is-f", o: t > 0 && t <= n ? 1 : 0.45, g: t > 0 && t <= n ? 0.2 : 0, z: 0.2 }); }
      });
      // The length of the longest line on both sides.
      for (const side of [0, 1]) {
        const left = (side ? short : long) - t, at = side ? block.map((q) => Math.max(...q)).indexOf(short) : 0, d = (side ? block[at] : all).indexOf(side ? short : long);
        if (t >= 0 && left > 0) L.push({ k: `long${side}`, t: "text", x: side ? Math.max(G.right + at * (G.sm + G.gap) + 13, Math.min(G.right + at * (G.sm + G.gap) + G.sm - 13, little(at, d))) : big[0](d), y: line(0, side ? LINE : HEAP + 16, left)[1] - 11, s: comma(left), f: 12, c: "is-num", ...(t ? { from: left + (keys.same ? 256 : 14), time: 0.36 } : { delay: instant ? 0 : 1.2 }) });
      }
      L.push({ k: "t0", t: "text", x: G.x0, y: 16, s: small ? "one histogram" : "one histogram for all threads", a: "start", c: "is-strong", f: small ? 12 : 13 }, { k: "t1", t: "text", x: G.right, y: 16, s: "one histogram for each block", a: "start", c: "is-strong", f: small ? 12 : 13 });
      board.draw(L, instant);
      const done = (list) => list.reduce((s, n) => s + taken(n, t), 0), merges = block.flat().filter(Boolean).length;      // atomic operations so far
      show([["step", comma(Math.max(0, t))], [small ? "in the memory" : "atomic operations in the memory", small ? `${comma(done(all))} and ${f.added ? merges : 0}` : `${comma(done(all))} left, ${f.added ? merges : 0} right`], ...(small ? [] : [["in the shared memory", comma(done(block.flat()))]])]);
      ui.setCaption(words(f));
    }
    const words = (f) => {
      const { long, short } = keys, merges = keys.block.flat().filter(Boolean).length;
      if (f.t < 0) return keys.same ? "Now all 4,096 keys have the same digit." : "The colour of a key is its digit. On the left, all threads share one histogram in the memory of the GPU. On the right, every block has a histogram of its own.";
      if (f.t === 0) return keys.same ? "All keys want the same counter. On the left, they form a single long line, and on the right, there's a line in every block." : "A counter only takes one key at a time, and the others must wait in a line. The lines on the right are shorter, since a block only counts its own keys.";
      if (f.t < short) return "In every step, a counter takes one key from its line. On the left, this happens in the memory of the GPU, and on the right in the **shared memory**.";
      if (f.t === short) return `The blocks are done after ${comma(short)} steps. Until now, they've only used their **shared memory**.`;
      if (f.t === short + 4) return keys.same ? `Now every block adds its counters to the ones in the memory. All of them but one are 0, which only leaves **${merges} atomic operations**.` : `Now every block adds its 16 counters to the ones in the memory. This only takes **${merges} atomic operations**.`;
      if (f.t < long) return "On the left, the keys are still waiting, since every one of them requires an atomic operation in the memory of the GPU.";
      return `The two histograms agree. The left one took 4,096 atomic operations in the memory of the GPU, and the right one **only ${merges}**.`;
    };
    player = film(fig, make(false), 400, draw, words);
    const T = tools(ui);
    T.toggle("Keys", [["random", "Random"], ["same", "All the same"]], "random", (k) => replay(player, make(k === "same")));
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- same-digit */
  /* 16 lanes vote with the three bits of their digits. The square (i, j) is in the column of lane i and in the row of lane j,
     and it has the colour of the digit of lane j. It stays bright as long as lane j may have the same digit as lane i. */
  register("same-digit", (fig) => {
    const ui = frame(fig, { title: "Lanes with the same digit" }), small = narrow(fig), W = small ? 430 : 860, board = new Board(ui, W, 430), show = facts(ui.stage);
    const LEFT = small ? 42 : 84, PITCH = (W - LEFT - 4) / 16, X = (i) => LEFT + (i + 0.5) * PITCH, Y = (j) => 88 + (j + 0.5) * 11, WORD = LEFT - (small ? 13 : 16), SLOT = (W - LEFT - 4) / 26.4;
    const GAPS = [4, 5, 3, 3, 3, 3, 2, 3], r = rng(7), bit = (d, b) => (d >> b) & 1, code = (d) => d.toString(2).padStart(3, "0");      // GAPS: places of other warps
    let digits = [3, 5, 3, 0, 7, 5, 3, 1, 0, 5, 3, 7, 2, 2, 5, 3], look = 6, S = null, player = null;

    function make() {
      const count = range(8, (d) => digits.filter((q) => q === d).length), first = [];
      let place = 0, slot = 0;
      const left = count.map((n, d) => { place += GAPS[d]; first[d] = place; place += n; const x = slot; slot += n + 1.3; return LEFT + x * SLOT; });
      S = { count, first, left, before: digits.map((d, i) => digits.slice(0, i).filter((q) => q === d).length) };
      return [{ k: "start", votes: 0, hold: 3 }, ...range(3).flatMap((b) => [{ k: "vote", b, votes: b, hold: 2.2 }, { k: "keep", b, votes: b + 1, hold: 2.2 }]), { k: "before", votes: 3, hold: 3.4 }, { k: "write", votes: 3, hold: 3 }, { k: "move", votes: 3, hold: 4 }];
    }
    const at = (d, s) => S.left[d] + (s + 0.5) * SLOT, same = (i, j, votes) => ((digits[i] ^ digits[j]) & ((1 << votes) - 1)) === 0;

    function draw(f, instant) {
      const L = [], n = digits.length, end = f.k === "write" || f.k === "move", voting = f.k === "vote" || f.k === "keep", now = Math.min(look, n - 1), size = small ? 10.5 : 11;
      const name = (k, y, s, c = "") => L.push({ k: `n-${k}`, t: "text", x: 2, y, s, a: "start", c, f: small ? 10.5 : 12 });
      name("lane", 10, "lane"); name("digit", 32, "digit"); name("bits", small ? 65 : 59, "bits"); name("before", 279, "before", "is-code"); name("next", 318, "next", "is-code"); name("out", 368, small ? "out" : "output");
      L.push({ k: "look", t: "area", x: X(now) - PITCH / 2, y: 2, w: PITCH, h: 288, r: 7, c: "is-cur" });
      for (let i = 0; i < 16; i++) {
        const on = i < n, d = digits[i];
        L.push({ k: `l${i}`, t: "text", x: X(i), y: 10, s: i, c: "is-tick", o: on ? 1 : 0.4 }, { k: `r${i}`, t: "text", x: WORD - (small ? 9 : 14), y: Y(i), s: i, a: "end", c: "is-tick", o: on ? 1 : 0.4 });
        L.push({ k: `d${i}`, t: "cell", x: X(i), y: 32, w: PITCH - (small ? 3 : 9), h: 26, r: 6, ...(on ? { v: d / 7, s: d, c: "is-pick", o: end ? 0.55 : 1, say: `lane ${i}, digit ${d}` } : { c: "is-slot", o: 0.5 }), f: small ? 13 : 15 });
        if (!on) continue;
        for (let b = 0; b < 3; b++) {
          const one = bit(d, b), lit = voting && f.b === b, [x, y, w, h] = small ? [X(i), 76.5 - 11.5 * b, 13, 10.5] : [X(i) + (1 - b) * 12, 59, 11, 15];      // on a phone, the three bits are one above the other
          L.push({ k: `b${i}-${b}`, t: "cell", x, y, w, h, r: 3, c: lit ? (one ? "is-ink" : "is-slot") : "is-bare", o: lit ? 1 : voting || f.k === "start" ? 0.75 : 0.45 }, { k: `t${i}-${b}`, t: "text", x, y: y + 0.5, s: one, f: size, c: lit && one ? "is-code is-on-fill" : "is-code", o: lit || f.k === "start" ? 1 : 0.55 });
          if (lit) L.push({ k: `w${b}-${i}`, t: "cell", x: WORD, y: Y(i), w: small ? 12 : 18, h: 8, r: 2, c: one ? "is-ink" : "is-slot", ...(f.k === "vote" && !instant ? { start: [x, y, w, h], time: 0.8, delay: 0.25, ease: "io" } : {}) });
        }
        for (let j = 0; j < n; j++) {
          const keep = same(i, j, f.votes), up = j < i, own = j === i, wait = f.k === "keep" && !instant ? 0.15 + 0.045 * i : 0;
          L.push({ k: `s${i}-${j}`, t: "cell", x: X(i), y: Y(j), w: PITCH - (small ? 6 : 14), h: 8, r: 2, v: digits[j] / 7, o: !keep ? 0.07 : f.k === "before" ? (up ? 1 : own ? 0.42 : 0.16) : end ? 0.5 : 0.92, g: f.k === "before" && keep && up ? 0.25 : 0, z: 0.2, ...(wait ? { delay: wait, time: 0.3 } : {}) });
        }
        const ranks = f.k === "before" || end;
        L.push({ k: `q${i}`, t: "text", x: X(i), y: 279, s: ranks ? S.before[i] : "–", c: ranks ? "is-num" : "is-tick", f: 14 });
      }
      for (let d = 0; d < 8; d++) {
        const m = S.count[d], moved = f.k === "move", x = at(d, moved ? m : 0), v = S.first[d] + (moved ? m : 0);
        L.push({ k: `g${d}`, t: "area", x: S.left[d] - 1, y: 353, w: (m + 1) * SLOT + 1, h: 30, r: 6 }, { k: `gn${d}`, t: "text", x: S.left[d] + ((m + 1) * SLOT) / 2, y: 411, s: small ? d : `digit ${d}`, f: small ? 12 : 11.5, o: m ? 1 : 0.55 });
        for (let s = 0; s < m; s++) L.push({ k: `p${d}-${s}`, t: "text", x: at(d, s), y: 393, s: S.first[d] + s, c: "is-tick" });
        L.push({ k: `f${d}`, t: "cell", x, y: 318, w: SLOT - 1.5, h: 22, r: 5, tone: ramp(d / 7), c: `${m ? "is-cur" : ""} is-mono`, s: v, f: small ? 10.5 : 13, o: m ? 1 : 0.6, ...(moved && m && !instant ? { from: S.first[d], time: 0.8, ease: "io" } : {}) }, { k: `fa${d}`, t: "line", x, y: 331, x2: x, y2: 349, head: 7, c: m && f.k !== "start" ? "is-strong" : "", o: m ? 1 : 0.5, ...(moved && m && !instant ? { time: 0.8, ease: "io" } : {}) });
      }
      if (end) for (let i = 0; i < n; i++) L.push({ k: `o${i}`, t: "cell", x: at(digits[i], S.before[i]), y: 368, w: SLOT - 3, h: small ? 18 : 24, r: small ? 3 : 5, v: digits[i] / 7, s: digits[i], f: small ? 10.5 : 13, z: 1, ...(f.k === "write" && !instant ? { start: [X(i), 32], time: 1.1, ease: "io", hop: 0 } : {}) });
      board.draw(L, instant);
      const d = digits[now], mates = range(n).filter((j) => same(now, j, f.votes));
      show([["lane", now], ["digit", small ? code(d) : `${d} = ${code(d)}`], [f.votes < 3 ? "still possible" : small ? "same digit" : "lanes with this digit", f.votes < 3 || (small && mates.length > 5) ? plural(mates.length, "lane") : mates.join(" ")], ...(f.votes < 3 || small ? [] : [["place", f.k === "before" || end ? `${S.first[d]} + ${S.before[now]} = ${S.first[d] + S.before[now]}` : "?"]])]);
      ui.setCaption(WORDS[f.k](f));
    }
    const WORDS = {
      start: () => "The squares in the column of a lane stand for the lanes that may have the same **digit**. At first, these are all 16 of them.",
      vote: (f) => ["In the first vote, every lane gives its lowest bit. All of the lanes then get a number with the bits of the whole warp.", "In the second vote, the lanes give their middle bit.", "In the last vote, the lanes give their highest bit."][f.b],
      keep: (f) => ["A lane with a 1 only keeps the lanes with a 1, and a lane with a 0 only those with a 0. The other squares go dark.", "Again, a lane only keeps the lanes that agree with it.", "Now every column has a single colour. These are the lanes with the same digit, and `warp_match_any` finds them all at once."][f.b],
      before: () => "How many of these lanes come **before** the lane itself? They're the bright squares above its own row, which are now counted.",
      write: () => "Every key goes to the place `next[digit] + before`. Keys with the same digit therefore get different places, **in the same order as before**.",
      move: () => "Finally, the first lane of every digit moves `next[digit]` forward by the number of its lanes. This makes room for the next row of keys.",
    };
    player = film(fig, make(), 1000, draw, (f) => WORDS[f.k](f));
    const T = tools(ui);
    const change = (list) => { digits = list; swap(player, make()); };
    const field = T.text("Digits", { value: digits.join(""), max: 16, width: small ? 10.5 : 12, clean: (v) => v.replace(/[^0-7]/g, "") }, (v) => { if (v) change([...v].map(Number)); });
    T.button("Random digits", () => { change(range(16, () => Math.floor(8 * r()))); field.set(digits.join("")); });
    board.pick((k) => { const i = +k.slice(1); look = i; change(digits.map((d, j) => (j === i ? (d + 1) % 8 : d))); field.set(digits.join("")); });
    board.hover((k, real) => { if (real === false || look === +k.slice(1)) return; look = +k.slice(1); draw(player.frames[player.i], true); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- random-access */
  // Billion random operations in a second on our GPU: [size of the array in MB, loads, stores, atomic additions].  // provisional
  const RATES = [[0.5, 15.3, 7.0, 14.2], [2, 14.7, 7.0, 8.4], [4, 6.8, 2.1, 1.1], [16, 1.84, 1.50, 0.67], [32, 1.59, 1.39, 0.61], [64, 1.49, 1.34, 0.58], [128, 1.44, 1.31, 0.57], [256, 1.41, 1.30, 0.56], [1024, 1.40, 1.29, 0.56]];
  const BANDWIDTH = 264, CACHE = 3;                              // GB in a second from the memory, and MB in the L2 cache
  const size = (mb) => (mb < 1 ? `${1024 * mb} KB` : mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`);

  /* The array and the cache are drawn to the same scale. An array with 8 MB fills its place. For a larger one, the picture zooms
     out, so the array still has this size, and the cache becomes smaller. A light to the memory needs three times as long as one
     to the cache. This is only a picture, and not a measured time. */
  register("random-access", (fig) => {
    const ui = frame(fig, { title: "Random accesses on our GPU" }), small = narrow(fig), W = small ? 430 : 860, H = 430, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 8, w: 350, lane: 14, strip: 42, cache: 72, array: 134, h: 100, cols: 119, rows: 34 } : { x: 14, w: 440, lane: 20, strip: 56, cache: 92, array: 196, h: 176, cols: 104, rows: 42 }, HIGH = (G.h * CACHE) / 8, N = G.cols * G.rows, MID = G.x + G.w / 2, SIDE = G.x + G.w + 12;
    const chartBox = small ? { x: 30, y: 280, w: 388, h: 112 } : { x: 574, y: 44, w: 272, h: 312 };
    const ax = chart({ ...chartBox, xs: [0.5, 1024], ys: [0.4, 100], logx: true, logy: true, xt: [0.5, 4, 32, 256], yt: small ? [1, 10, 100] : [0.5, 1, 2, 5, 10, 20, 50, 100], xf: size, xname: small ? "" : "size of the array", yname: small ? "billion operations in a second" : "billion operations in a second on our GPU" });
    const memory = new Points(board, [0, 0, W, H], { palette: ["color-mix(in srgb, var(--vz-c5) 46%, var(--fig))", "color-mix(in srgb, var(--vz-c5) 72%, var(--fg))"], size: 1, arc: 0 });
    const lights = new Lines(board, [["var(--vz-ok)", 1.3], ["var(--vz-bad)", 1.3], ["var(--vz-cur)", 1.3]], { fade: 0.05, light: 0.16 }), ends = new Points(board, [0, 0, W, H], { palette: ["var(--vz-ok)", "var(--vz-bad)", "var(--vz-cur)"], size: small ? 4 : 5 });
    const lane = (l) => G.x + (l + 0.5) * (G.w / 32);
    let mode = "random", turn = 0, player = null;

    function place(mb) {      // where the points of the array and their copies in the cache are
      const cols = G.cols, rows = Math.min(G.rows, Math.max(2, Math.round((G.rows * mb) / 8))), n = cols * rows, scale = (G.w * G.h) / Math.max(8, mb), pitch = G.w / cols, h = (scale * mb) / G.w;
      const ch = Math.min(HIGH, Math.sqrt(scale * CACHE)), cw = (scale * CACHE) / ch, cc = Math.max(1, Math.round(cw / pitch)), cr = Math.ceil(Math.min(n, (n * CACHE) / mb) / cc), top = G.cache + (HIGH - ch) / 2, left = MID - cw / 2;
      const spot = (q) => [G.x + ((q % cols) + 0.5) * pitch, G.array + (Math.floor(q / cols) + 0.5) * (h / rows)], copy = new Map();
      for (let q = 0; q < n; q++) if (mb <= CACHE || (q * 0.6180339887) % 1 < CACHE / mb) { const j = copy.size; copy.set(q, [left + ((j % cc) + 0.5) * (cw / cc), top + (Math.floor(j / cc) + 0.5) * (mb <= CACHE ? pitch : ch / cr)]); }
      return { n, pitch, h, spot, copy, cw, ch, top, left };
    }
    function draw(f, instant) {
      const mb = f.rate[0], P = place(mb), r = rng(977 * f.i + 31 * turn + 5), L = [], ordered = mode === "order", x = new Float32Array(2 * N), y = new Float32Array(2 * N), c = new Float32Array(2 * N), big = new Float32Array(2 * N);
      for (let q = 0; q < N; q++) {
        const on = q < P.n, at = P.spot(q % P.n), up = on && P.copy.get(q);
        x[q] = at[0] / W; y[q] = at[1] / H; big[q] = on ? P.pitch * 0.62 : 0; c[q] = up ? 1 : 0;
        x[N + q] = (up || at)[0] / W; y[N + q] = (up || at)[1] / H; big[N + q] = up ? P.pitch * 0.62 : 0; c[N + q] = 1;
      }
      memory.set({ x, y, c, size: big }, { instant, time: 0.7 });
      // 32 loads. In order, they need 4 sectors next to each other, and the picture shows these four sectors larger.
      const first = Math.floor(P.n * ((0.37 + 0.618 * turn) % 1)), loads = range(32, () => (ordered ? first : Math.floor(P.n * r()))), hit = loads.map((q) => P.copy.has(q)), goal = loads.map((q, l) => (hit[l] ? P.copy.get(q) : P.spot(q)));
      const lines = [], kind = [], from = [], to = [], wait = instant ? 0 : 0.25;
      if (ordered) {
        const start = P.copy.has(first) && mb <= CACHE ? P.copy.get(first) : P.spot(first);
        for (let l = 0; l < 32; l++) { lines.push(lane(l), G.lane + 8, lane(l), G.strip - 9); kind.push(2); from.push(wait); to.push(wait + 0.25); }
        for (const side of [0, 1]) { lines.push(G.x + side * G.w, G.strip + 8, ...start); kind.push(2); from.push(wait + 0.25); to.push(wait + 0.5); }
        for (let s = 0; s < 4; s++) L.push({ k: `s${s}`, t: "cell", x: G.x + (s + 0.5) * (G.w / 4), y: G.strip, w: G.w / 4 - 4, h: 16, r: 4, c: "is-c5", s: "8 values", f: small ? 10.5 : 11.5, ...(instant ? {} : { delay: 0.5 }) });
        ends.set({ x: [start[0] / W], y: [start[1] / H], c: [2], at: [wait + 0.5] });
      } else {
        for (let l = 0; l < 32; l++) { lines.push(lane(l), G.lane + 8, ...goal[l]); kind.push(hit[l] ? 0 : 1); from.push(wait); to.push(wait + (hit[l] ? 0.25 : 0.75)); }
        ends.set({ x: goal.map((p) => p[0] / W), y: goal.map((p) => p[1] / H), c: hit.map((h) => (h ? 0 : 1)), at: to });
      }
      lights.set({ ends: lines, kind, from, to });
      board.clock(0); board.clock(1, instant ? 0 : 2 / (player ? player.speeds[player.speedIdx] : 1));

      L.push({ k: "cache", t: "area", x: P.left - 4, y: P.top - 4, w: P.cw + 8, h: P.ch + 8, r: 5, c: "is-cur" }, { k: "array", t: "area", x: G.x - 4, y: G.array - 4, w: G.w + 8, h: P.h + 8, r: 6, c: "is-c5" });
      [["32 lanes", "", G.lane], ["L2 cache", `${CACHE} MB`, G.cache + HIGH / 2 - 8], ["array", size(mb), G.array + 8]].forEach(([a, b, y], i) => L.push({ k: `ta${i}`, t: "text", x: SIDE, y, s: a, a: "start", c: "is-strong", f: small ? 11.5 : 12.5 }, b && { k: `tb${i}`, t: "text", x: SIDE, y: y + 17, s: b, a: "start", c: "is-num", f: small ? 11.5 : 12.5 }));
      for (let l = 0; l < 32; l++) L.push({ k: `ln${l}`, t: "cell", x: lane(l), y: G.lane, w: G.w / 32 - 3, h: 13, r: 2.5, c: `${ordered ? "is-cur" : hit[l] ? "is-ok" : "is-bad"} is-f`, g: 0.12, z: 0.2 });
      const hx = Math.max(chartBox.x + 24, Math.min(chartBox.x + chartBox.w - 24, ax.X(mb)));      // the handle with the size of the array
      const axes = ax.shapes.flatMap((q) => (small || q.k !== "ax-g0.5" ? [q] : [{ ...q, x2: ax.X(16) - 7 }, { ...q, k: "ax-g", x: ax.X(16) + 103 }]));      // this line has a gap for the words "atomic additions"
      L.push(...axes.filter((q) => !/^ax-x\d/.test(q.k) || q.k === "ax-xn" || Math.abs(q.x - hx) > 52), { k: "l2", t: "line", x: ax.X(CACHE), y: chartBox.y, x2: ax.X(CACHE), y2: chartBox.y + chartBox.h, c: "is-dash" }, { k: "l2t", t: "text", x: ax.X(CACHE) + 6, y: chartBox.y + (small ? 24 : 9), s: "L2 cache", a: "start", f: 11.5 });
      const line = ax.Y(BANDWIDTH / 4);      // 4 bytes for each load
      L.push({ k: "order", t: "line", x: ax.X(CACHE), y: line, x2: chartBox.x + chartBox.w, y2: line, c: ordered ? "is-cur is-bold" : "is-dash", o: ordered ? 1 : 0.7 }, { k: "ordert", t: "text", x: chartBox.x + chartBox.w, y: line + (small ? 12 : -10), s: "loads in order", a: "end", c: ordered ? "is-cur" : "", f: 11.5 });
      ["is-c5", "is-c1", "is-c0"].forEach((tone, j) => L.push(...curve(`c${j}`, RATES.map((q) => [ax.X(q[0]), ax.Y(q[j + 1])]), `${tone} is-bold`, { g: 0.12, o: ordered ? 0.35 : 1 }), { k: `v${j}`, t: "dot", x: ax.X(mb), y: ax.Y(f.rate[j + 1]), r: small ? 4 : 5, c: `${tone} is-f`, o: ordered ? 0.35 : 1, g: 0.3 }));
      // The names of the curves are at places that no line of the handle crosses.
      (small ? [["loads", 7.5, 5.2, 5], ["stores", 0.56, 4.7, 1], ["atomic", 0.56, 1.41, 0], ["additions", 0.56, 0.67, 0]] : [["loads", 4.5, 8.6, 5], ["stores", 0.56, 5.85, 1], ["atomic additions", 16, 0.465, 0]]).forEach(([name, a, b, tone], j) => L.push({ k: `cn${j}`, t: "text", x: ax.X(a), y: ax.Y(b), s: name, a: "start", c: `is-c${tone}`, f: 12, o: ordered ? 0.5 : 1 }));
      L.push({ k: "now", t: "line", x: ax.X(mb), y: line + 22, x2: ax.X(mb), y2: small || mb < 16 ? chartBox.y + chartBox.h : ax.Y(f.rate[3]), c: "is-strong", w: 1.4 }, { k: "size", t: "cell", x: hx, y: chartBox.y + chartBox.h + 14, w: 56, h: 19, r: 6, s: size(mb), c: "is-cur is-f is-grab", f: 11.5, z: 1, say: `size of the array, ${size(mb)}` });
      board.draw(L, instant);
      const share = Math.min(1, CACHE / mb), part = share === 1 ? "100 %" : share < 0.01 ? "0.3 %" : `${Math.round(100 * share)} %`;
      const speed = ordered && mb <= CACHE ? null : ["loads in a second", `${ordered ? BANDWIDTH / 4 : f.rate[1].toFixed(1)} billion`];
      show(small ? [speed || ["sectors", 4]] : [["sectors for 32 loads", ordered ? 4 : new Set(loads).size], ["in the cache", `${part} of the array`], speed].filter(Boolean));
      ui.setCaption(say(f));
    }
    function say({ rate: [mb] }) {
      return mode === "order" ? "When the values are next to each other, 32 of them are in only **4 sectors**. At 264 GB/s, this amounts to 66 billion values in a second."
        : mb <= CACHE ? "The whole array is in the L2 cache, where every load (green) finds its sector."
        : mb === 4 ? "A quarter of the loads (red) must now go on to the memory. This alone makes them **less than half as fast** on our GPU."
        : mb < 256 ? "By now, only a small part of the array is in the cache, and most loads go on to the memory. (The cache and the array are drawn at the same scale.)"
        : "The cache is tiny compared with this array, and almost all loads go to the memory. On our GPU, this is about **ten times slower**.";
    }
    player = film(fig, RATES.map((rate, i) => ({ rate, i, hold: 3 })), 1000, draw, say);
    const T = tools(ui), again = () => { player.pause(); player.touched = true; draw(player.frames[player.i], false); };
    T.toggle("Places", [["random", "Random"], ["order", "In order"]], mode, (k) => { mode = k; again(); });
    T.button("The next warp", () => { turn++; again(); });
    board.drag((k, x) => { player.touched = true; player.pause(); const near = RATES.map((q, i) => [Math.abs(ax.X(q[0]) - x), i]).sort((a, b) => a[0] - b[0])[0][1]; if (near !== player.i) player.go(near); });
    if (reduced.matches) player.go(6, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- tile-order */
  // Sectors for each warp on average, counted for 4 million random keys: directly, and from sorted tiles with 256, 512, … 8,192 keys.
  const SECTORS = { 4: [16.2, 6.5, 5.7, 5.3, 5.1, 5.0, 4.9], 8: [30.4, 22.0, 16.6, 11.5, 8.3, 6.6, 5.7] };

  /* The same tile twice, on the same clock. On the left, each warp stores its row of keys directly. On the right, the block sorts
     the tile first. The sort is stable, so each key goes to the same place on both sides. On a phone, one side is above the
     other, and the keys fly from left to right. */
  register("tile-order", (fig) => {
    const ui = frame(fig, { title: "The 32 keys of a warp" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 440 : 430, board = new Board(ui, W, H), show = facts(ui.stage);
    // `across` runs along a row of 32 keys, and `along` from the tile to the output.
    const G = small ? { wide: 180, tile: 8, side: 106, row: 136, out: 268, deep: 152 } : { wide: 416, tile: 32, side: 150, row: 208, out: 322, deep: 66 };
    const at = (s, across, along) => (small ? [along, 28 + s * 224 + across] : [s * 436 + 4 + across, along]), COLORS = 16;
    const marks = new Lines(board, [["color-mix(in srgb, var(--fg) 45%, var(--fig))", 4.5], ["color-mix(in srgb, var(--fg) 45%, var(--fig))", 1.8]], { fade: 0, light: 0 });
    const paths = new Lines(board, range(COLORS, (i) => [ramp(i / 15), 1.5]), { fade: 0.04, light: 0.12 });
    const keys = new Points(board, [0, 0, W, H], { palette: range(COLORS, (i) => ramp(i / 15)), size: 1, arc: 0.05 });
    let bits = 4, level = 2, tile = null, player = null;

    function make() {
      const T = 256 << level, r = rng(11 + level + bits), parts = 1 << bits, digit = new Uint8Array(T).map(() => Math.floor(parts * r())), first = range(parts, () => Math.floor(8 * r())), count = Array(parts).fill(0);
      const slot = new Uint16Array(T);                                  // the place of each key in the part of its digit
      digit.forEach((d, i) => { slot[i] = first[d] + count[d]++; });
      const order = range(T).sort((a, b) => digit[a] - digit[b] || a - b), rank = new Uint16Array(T);
      order.forEach((i, p) => { rank[i] = p; });
      const rows = T / 32, step = Math.max(1, rows / 32), deep = Math.ceil(Math.max(...count.map((n, d) => first[d] + n)) / 8), twice = bits === 4 && deep > 24;      // two sectors next to each other
      const warps = [range(rows, (w) => range(32, (l) => 32 * w + l)), range(rows, (w) => order.slice(32 * w, 32 * w + 32))], sectors = warps.map((side) => side.map((list) => new Set(list.map((i) => digit[i] * 4096 + (slot[i] >> 3))).size));
      tile = { T, digit, slot, rank, rows, step, warps, sectors, twice, parts, line: G.deep / (twice ? Math.ceil(deep / 2) : deep) };
      const last = rows / step - 1, half = Math.round(0.56 * last);
      return [{ k: "start", hold: 5 }, { k: "sort", hold: 4 }, { k: "take", wait: step - 1, hold: 2 }, ...range(last + 1, (n) => ({ k: n < last ? "store" : "end", done: (n + 1) * step, wait: (n + 2) * step - 1, now: (n + 1) * step - 1, hold: n < 3 ? 3 : 1, paper: n === half }))];
    }
    // The place of a key in the output. With 4 bits, the 8 keys of a sector are next to each other, and with 8 bits, one after the other.
    function home(i) {
      const { digit, slot, twice, parts, line } = tile, d = digit[i], p = slot[i], wide = G.wide / parts;
      if (parts > 16) return [(d + 0.5) * wide, G.out + (Math.floor(p / 8) + ((p % 8) + 0.5) / 9) * line];
      const n = twice ? 16 : 8;
      return [d * wide + 2 + (((p % n) + 0.5) * (wide - 4)) / n, G.out + (Math.floor(p / n) + 0.5) * line];
    }
    function draw(f, instant) {
      const { T, digit, slot, rank, rows, warps, sectors, twice, parts, line } = tile, L = [], sorted = f.k !== "start", done = f.done || 0, pitch = Math.min(G.side / 32, G.side / rows), n = 2 * T;
      const x = new Float32Array(n), y = new Float32Array(n), c = new Float32Array(n), big = new Float32Array(n), delay = new Float32Array(n), color = (i) => (parts > 16 ? digit[i] >> 4 : digit[i]);
      const lane = (l) => (l + 0.5) * (G.wide / 32), mid = G.wide / 2, unit = G.side / 32, dot = Math.max(1.3, Math.min(small ? 2.4 : 3.2, 0.72 * Math.sqrt(unit * pitch))), tiny = parts > 16 ? 1.5 : Math.max(1.2, Math.min(small ? 1.9 : 2.5, 0.85 * line));
      for (let s = 0; s < 2; s++) for (let i = 0; i < T; i++) {
        const p = s && sorted ? rank[i] : i, w = Math.floor(p / 32), l = p % 32, q = s * T + i, out = w < done, wait = w === f.wait;
        const [a, b] = out ? home(i) : wait ? [lane(l), G.row] : [mid + (l - 15.5) * unit, G.tile + G.side - (w + 0.5) * pitch], [px, py] = at(s, a, b);
        x[q] = px / W; y[q] = py / H; c[q] = color(i); big[q] = out ? tiny : wait ? (small ? 4 : 5.5) : dot;
        delay[q] = out ? 0.25 : 0;
      }
      const pace = player ? player.speeds[player.speedIdx] : 1;
      keys.set({ x, y, c, size: big, delay }, { instant, time: (f.k === "sort" ? 1.6 : 0.55) / pace });

      // The lines of this warp, and below them the sectors that it uses.
      const ends = [], kind = [], from = [], to = [], spots = [], what = [];
      if (done) for (const s of [0, 1]) {
        warps[s][f.now].forEach((i, l) => { const h = home(i); ends.push(...at(s, lane(l), G.row + (small ? 4 : 5)), ...at(s, h[0], h[1])); kind.push(color(i)); from.push(0); to.push(1); });
        for (const id of new Set(warps[s][f.now].map((i) => digit[i] * 4096 + (slot[i] >> 3)))) {
          const d = id >> 12, j = id & 4095, wide = G.wide / parts;
          if (parts > 16) { spots.push(...at(s, (d + 0.5) * wide, G.out + j * line), ...at(s, (d + 0.5) * wide, G.out + (j + 0.9) * line)); what.push(1); } else { const half = twice ? (wide - 4) / 2 : wide - 4, a = d * wide + 2 + (twice ? (j % 2) * half : 0), b = G.out + (Math.floor(twice ? j / 2 : j) + 0.5) * line; spots.push(...at(s, a, b), ...at(s, a + half, b)); what.push(0); }
        }
      }
      paths.set({ ends, kind, from, to }); marks.set({ ends: spots, kind: what });
      board.clock(0); board.clock(1, instant ? 0 : 0.4 / pace);

      for (const s of [0, 1]) {
        const area = (k, a, b, wide, deep, more) => { const [px, py] = at(s, a, b), [qx, qy] = at(s, a + wide, b + deep); L.push({ k: `${k}${s}`, t: "area", x: Math.min(px, qx), y: Math.min(py, qy), w: Math.abs(qx - px), h: Math.abs(qy - py), r: 6, ...more }); };
        const tall = Math.min(rows, 32) * unit;
        area("tile", mid - G.side / 2 - 5, G.tile + G.side - tall - 5, G.side + 10, tall + 10, { c: s ? "is-c2" : "is-c5" });
        area("out", -2, G.out - 5, G.wide + 4, G.deep + 10, { c: "is-c5" });
        if (parts === 16) for (let d = 1; d < 16; d++) { const [a, b] = at(s, (d * G.wide) / 16, G.out - 5), [a2, b2] = at(s, (d * G.wide) / 16, G.out + G.deep + 5); L.push({ k: `p${s}-${d}`, t: "line", x: a, y: b, x2: a2, y2: b2, c: "is-hair is-c5", o: 0.6 }); }
        const top = small ? 11 + s * 224 : 12, left = small ? 8 : s * 436 + 4;
        L.push({ k: `h${s}`, t: "text", x: left, y: top, s: s ? "the tile first" : "directly", a: "start", c: "is-strong", f: small ? 12.5 : 14 });
        L.push({ k: `n${s}`, t: "text", x: small ? 420 : left + G.wide, y: top, s: done ? `${sectors[s][f.now]} sectors` : "", a: "end", c: "is-num", f: small ? 12.5 : 14 });
        if (!small) {
          L.push({ k: `tn${s}`, t: "text", x: left + mid - G.side / 2 - 14, y: G.tile + G.side - 8, s: s ? "shared memory" : "memory", a: "end", c: s ? "is-c2" : "is-c5" }, { k: `rn${s}`, t: "text", x: left, y: G.row - 18, s: "a warp", a: "start" });
          for (let d = 0; d < 16; d++) L.push({ k: `d${s}-${d}`, t: "text", x: at(s, ((d + 0.5) * G.wide) / 16, 0)[0], y: G.out + G.deep + 16, s: parts === 16 ? d : d % 5 ? "" : 17 * d, c: "is-tick" });
        }
      }
      board.draw(L, instant);
      const mean = [SECTORS[bits][0], SECTORS[bits][level + 1]].map((v) => v.toFixed(1));
      show([["sectors on average", small ? `${mean[0]} and ${mean[1]}` : `${mean[0]} directly, ${mean[1]} after the sort`], ["best case", 4]]);
      ui.setCaption(say(f));
    }
    const say = (f) => WORDS[f.k](256 << level, [SECTORS[bits][0], SECTORS[bits][level + 1]].map((v) => v.toFixed(1)));
    const WORDS = {
      start: (T) => `This is a tile with ${comma(T)} keys. A row of 32 keys belongs to one warp, and the colour of a key is its digit. The output has a part for every digit.`,
      sort: () => "On the right, a block first sorts the tile by the digit in its shared memory. This sort is **stable**.",
      take: () => "Now the warps store their keys, one row after the other.",
      store: () => "On the left, a warp writes to many different sectors. On the right, neighbouring keys mostly have the same digit and **share a sector**.",
      end: (T, mean) => `Both outputs are the same. For a key of 4 bytes, the memory must move ${mean[0]} bytes without the sort, and only **${mean[1]} bytes** with it.`,
    };
    const best = (list) => list.findIndex((f) => f.paper);
    player = film(fig, make(), 420, draw, say);
    const T = tools(ui), change = () => { const list = make(); swap(player, list, best(list)); };
    T.slider("Keys in the tile", { min: 0, max: 5, value: level, format: (v) => comma(256 << v) }, (v) => { level = v; change(); });
    T.toggle("Digit", [[4, "4 bits"], [8, "8 bits"]], bits, (v) => { bits = v; change(); });
    if (reduced.matches) player.go(best(player.frames), true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------------- one-sweep */
  /* The numbers 0 … 4,095 in a random order, as keys with four digits of 3 bits. The first view shows one sweep over 16 tiles
     with 256 keys. Four blocks do it, and their steps are simulated: a tile is sorted, its 8 numbers are written (thin frames),
     the block looks back until it finds complete sums (thick frames), and then the keys fly to the output. In the second view,
     the height of a point is the value of its key, and four sweeps follow each other. */
  register("one-sweep", (fig) => {
    const N = 4096, TILES = 16, EACH = N / TILES, D = 8, small = narrow(fig), W = small ? 430 : 860;
    let view = "one", player = null;
    const ui = frame(fig, { title: "The sweeps of a radix sort", tabs: [["one", "One sweep"], ["four", "Four sweeps"]], tab: view, onTab: (k) => { view = k; const list = make(); if (reduced.matches) swap(player, list); else { player.setFrames(list); player.touched = true; player.play(); } } });
    const board = new Board(ui, W, 430), show = facts(ui.stage), cloud = new Points(board, [0, 0, W, 430], { palette: range(D, (d) => ramp(d / 7)), size: 1, arc: 0.12 });
    const value = shuffle(range(N), rng(4)), digit = (i, k) => (value[i] >> (3 * k)) & 7, sweeps = [range(N)];      // sweeps[k]: the keys in their order after k sweeps
    for (let k = 0; k < 4; k++) sweeps.push(range(N).map((p) => sweeps[k][p]).map((i, p) => [digit(i, k), p, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((q) => q[2]));
    const place = sweeps.map((list) => { const at = new Uint16Array(N); list.forEach((i, p) => { at[i] = p; }); return at; });
    const own = range(TILES, (t) => range(D, (d) => range(EACH).filter((j) => digit(t * EACH + j, 0) === d).length)), sums = range(TILES, (t) => range(D, (d) => range(t + 1).reduce((s, a) => s + own[a][d], 0)));
    const inTile = new Uint16Array(N);
    for (let t = 0; t < TILES; t++) range(EACH, (j) => t * EACH + j).sort((a, b) => digit(a, 0) - digit(b, 0) || a - b).forEach((i, p) => { inTile[i] = p; });

    // The four blocks, step by step: when each tile is taken, when its own numbers and its complete sums are there, and where the block looks.
    const S = (() => {
      const sort = [3, 2, 4, 2, 3, 2, 6, 2, 2, 3, 2, 4, 3, 2, 3, 2], took = [], alone = Array(TILES).fill(1e9), whole = Array(TILES).fill(1e9), eye = Array(TILES).fill(0), read = Array(TILES).fill(0), look = [], free = [1, 1, 1, 1];
      let time = 0, next = 0;
      for (; time < 200 && whole.some((c) => c >= 1e9); time++) {
        for (let b = 0; b < 4; b++) if (free[b] <= time && next < TILES) { const t = next++; took[t] = time; alone[t] = time + sort[t]; eye[t] = t - 1; free[b] = 1e9; look[t] = { b, at: [] }; }
        const now = range(next).filter((t) => time >= alone[t] && whole[t] >= 1e9);
        const done = [];
        for (const t of now) {
          let wait = false;
          if (!t) done.push(t);
          else if (time > alone[t]) { const e = eye[t]; if (whole[e] < time) { read[t]++; done.push(t); } else if (alone[e] < time) { read[t]++; eye[t]--; } else wait = true; }
          look[t].at[time] = { eye: eye[t], wait };
        }
        for (const t of done) { whole[t] = time; free[look[t].b] = time + 2; }
      }
      return { took, alone, whole, read, look, end: time + 1 };
    })();
    const G = small ? { x: 24, tile: 25.2, dot: 1.46, top: 24, rows: 60, row: 17, out: 212, line: 5.6, size: 1.5, big: 2.7 } : { x: 56, tile: 50, dot: 2.86, top: 24, rows: 82, row: 17.5, out: 238, line: 4.9, size: 2.4, big: 3.3 }, CELL = G.tile - (small ? 2 : 4), COL = (TILES * G.tile) / 128;
    const PLOT = small ? { x: 8, y: 12, w: 352, h: 396 } : { x: 14, y: 12, w: 760, h: 400 };

    function make() {
      if (view === "four") return range(9, (j) => ({ k: "four", done: Math.ceil(j / 2), color: Math.min(3, Math.floor(j / 2)), hold: j === 8 ? 4 : j % 2 ? 3.6 : 2 }));
      const talk = [[0, "take"], [S.took[0] + 1, "sort"], [S.alone[1] + 1, "look"], [S.whole[1] + 1, "write"], [S.whole[4], "wait"], [S.whole[8], "write"]];
      return range(S.end + 1, (time) => ({ k: "one", time, say: time === S.end ? "end" : talk.filter((q) => q[0] <= time).pop()[1], hold: time < 2 ? 3.4 : time < S.whole[2] ? 1.8 : time === S.end ? 6 : 1 }));
    }
    function draw(f, instant) {
      const pace = player ? player.speeds[player.speedIdx] : 1, x = new Float32Array(N), y = new Float32Array(N), c = new Float32Array(N), big = new Float32Array(N), delay = new Float32Array(N);
      if (f.k === "four") {
        for (let i = 0; i < N; i++) { x[i] = (PLOT.x + ((place[f.done][i] + 0.5) / N) * PLOT.w) / W; y[i] = (PLOT.y + (1 - (value[i] + 0.5) / N) * PLOT.h) / 430; c[i] = digit(i, f.color); big[i] = small ? 2.2 : 3; delay[i] = f.done ? Math.floor(place[f.done - 1][i] / EACH) / TILES : 0; }
        cloud.set({ x, y, c, size: big, delay }, { instant, time: 2.4 / pace });
        board.draw(four(f, instant), instant);
        show([["sweeps", f.done], ["bits in order", 3 * f.done], ["bytes for each key", 4 + 8 * f.done]]);
        ui.setCaption(say(f));
        return;
      }
      const time = f.time, L = [];
      for (let i = 0; i < N; i++) {
        const t = Math.floor(i / EACH), p = time > S.took[t] ? inTile[i] : i % EACH, out = time > S.whole[t], q = place[1][i];
        const a = out ? G.x + (Math.floor(q / 32) + 0.5) * COL : G.x + t * G.tile + ((p % 16) + 0.5) * G.dot + (G.tile - 16 * G.dot) / 2, b = out ? G.out + ((q % 32) + 0.5) * G.line : G.top + (Math.floor(p / 16) + 0.5) * G.dot;
        x[i] = a / W; y[i] = b / 430; c[i] = digit(i, 0); big[i] = out ? G.big : G.size; delay[i] = digit(i, 0) / 12;
      }
      cloud.set({ x, y, c, size: big, delay }, { instant, time: 0.8 / pace });
      const high = 16 * G.dot, next = S.took.filter((q) => q <= time).length, row = (d) => G.rows + (d + 0.5) * G.row;
      for (let t = 0; t < TILES; t++) {
        const left = G.x + t * G.tile, work = time >= S.took[t] && time <= S.whole[t] + 1, whole = time >= S.whole[t], alone = time >= S.alone[t], eye = S.look[t].at[time];
        L.push({ k: `t${t}`, t: "area", x: left + 1, y: G.top - 2, w: G.tile - 2, h: high + 4, r: 5, c: work ? "is-c2" : whole ? "" : "is-c5", o: whole && !work ? 0.5 : 1 }, { k: `tn${t}`, t: "text", x: left + G.tile / 2, y: 11, s: t, c: work ? "is-strong" : "is-tick", f: 11 });
        for (let d = 0; d < D; d++) {
          L.push({ k: `c${t}-${d}`, t: "cell", x: left + G.tile / 2, y: row(d), w: CELL, h: 12, r: 3, tone: ramp(d / 7), c: whole ? "is-cur is-thick" : alone ? "is-cur" : "is-ghost", s: whole ? sums[t][d] : alone ? own[t][d] : "", f: 10.5, o: alone ? (whole ? 1 : 0.72) : eyed(t, time) ? 1 : 0.4, g: whole && time === S.whole[t] ? 0.25 : 0 });
          const low = row(d) + G.row / 2, from = left + G.tile / 2 - CELL / 2 + 4;      // the way back runs below the numbers
          if (eye && t) L.push({ k: `e${t}-${d}`, t: "line", x: from, y: low, x2: G.x + (eye.eye + 0.5) * G.tile, y2: low, c: `${eye.wait ? "is-dash" : ""} is-strong`, w: 1.6, head: small ? 5 : 6, ...(time === S.alone[t] ? { start: [from, low] } : {}) });
        }
      }
      for (let d = 0; d < D; d++) {
        const a = G.x + d * 16 * COL;
        L.push({ k: `d${d}`, t: "text", x: G.x - (small ? 9 : 12), y: row(d), s: d, c: "is-num", f: 12 }, { k: `o${d}`, t: "area", x: a, y: G.out - 4, w: 16 * COL, h: 32 * G.line + 8, r: 5, c: "is-c5" }, { k: `on${d}`, t: "text", x: a + 8 * COL, y: G.out + 32 * G.line + 17, s: small ? d : `digit ${d}`, c: "is-strong", f: 12 });
      }
      if (!small) L.push({ k: "nt", t: "text", x: 23, y: 27, s: "next", c: "is-c0", f: 12 }, { k: "nx", t: "cell", x: 23, y: 48, w: 34, h: 24, r: 6, s: Math.min(next, TILES), c: "is-c0 is-f", f: 14, g: S.took.includes(time) ? 0.5 : 0, z: 0.4 }, { k: "out", t: "text", x: 23, y: G.out + 6, s: "output", c: "is-strong", f: 12 });
      board.draw(L, instant);
      const done = range(TILES).filter((t) => time >= S.whole[t]), waits = range(TILES).filter((t) => S.look[t].at[time] && S.look[t].at[time].wait).length, looked = done.filter((t) => t);
      show([small ? ["next tile", Math.min(next, TILES)] : ["tiles done", done.length], [small ? "looked at" : "tiles that a block looked at, on average", looked.length ? (looked.reduce((s, t) => s + S.read[t], 0) / looked.length).toFixed(1) : "–"], ["waiting", small ? waits : plural(waits, "block")]]);
      ui.setCaption(say(f));
    }
    const eyed = (t, time) => S.look.some((q) => q.at[time] && q.at[time].wait && q.at[time].eye === t);      // somebody waits for the numbers of this tile
    function four(f, instant) {
      const L = [{ k: "plot", t: "area", x: PLOT.x - 4, y: PLOT.y - 4, w: PLOT.w + 8, h: PLOT.h + 8, r: 8 }], x = small ? 398 : 816, high = (PLOT.h - 22) / 9;
      for (let j = 0; j < 9; j++) { const on = j <= 2 * f.done; L.push({ k: `b${j}`, t: "cell", x, y: PLOT.y + PLOT.h - (j + 0.5) * high, w: small ? 46 : 58, h: high - 4, r: 6, s: on ? (j ? (j % 2 ? "load" : "store") : "count") : "", f: small ? 11 : 12, c: on ? (j ? (j % 2 ? "is-c5" : "is-c5 is-f") : "is-c3") : "is-ghost", o: on ? 1 : 0.6, ...(on && !instant && j > 2 * f.done - 2 ? { delay: 0.3 + 0.5 * ((j + 1) % 2) } : {}) }); }
      L.push({ k: "bt", t: "text", x, y: PLOT.y + 8, s: `${4 + 8 * f.done} bytes`, c: "is-num", f: small ? 12 : 14 });
      return L;
    }
    const WORDS = {
      take: "The histograms have told us where every digit begins in the output. The four blocks get their next tile from a counter in the memory.",
      sort: "A block sorts its tile by the digit and writes down how many keys every digit has. The **thin frames** say that these numbers only belong to this tile.",
      look: "For every digit, the block **looks back** and adds up the numbers of the tiles before, until a thick frame gives it the sum of everything up to there.",
      write: "The block writes its own sums with thick frames. Its keys go to the output, right behind the keys of the tiles before it.",
      wait: "Tile 6 takes longer than the others. The blocks behind it find an empty place, and **must wait** for its numbers.",
      end: "All keys were only loaded and stored once. For 40 million keys, a thread looked at 4 tiles on average, and never at more than 25.",
    };
    const say = (f) => (f.k === "four" ? FOUR[f.done] : WORDS[f.say]), FOUR = [
      "The height of a point is its key, and the colour is the lowest digit. We've already loaded all of the keys once to count their four digits.",
      "After the first sweep, the lowest digits are in order. At first glance, the cloud looks the same as before, but **its colours are sorted**.",
      "The second sweep sorts by the next digit. Since it's stable, the lowest 6 bits are now in order, and we see **64 flat lines**.",
      "After three sweeps, only 8 lines are left. A line consists of all keys with the same highest digit.",
      "Now the array is sorted. For every key, **36 bytes** were moved: 4 for the histograms and 8 in every one of the four sweeps.",
    ];
    player = film(fig, make(), 640, draw, say);
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- merge-path */
  /* A step down takes an item of a, and a step to the right an item of b. After d steps, the path is on the diagonal d, and split()
     finds the place with the binary search of the chapter. Solid cells come from a, and hollow ones from b. */
  function split(a, b, d) {
    const steps = [];
    let from = Math.max(0, d - b.length), to = Math.min(d, a.length);
    while (from < to) {
      const i = from + ((to - from) >> 1), yes = a[i] <= b[d - i - 1];
      steps.push({ from, to, i, yes });
      if (yes) from = i + 1; else to = i;
    }
    return { d, steps, a: from, b: d - from };
  }
  function mergeSteps(a, b) {      // for each step of the merge: is it an item of a, and how many items came before it from both arrays?
    const list = [];
    for (let i = 0, j = 0; i < a.length || j < b.length;) { const down = j === b.length || (i < a.length && a[i] <= b[j]); list.push({ down, i, j, key: down ? a[i] : b[j] }); if (down) i++; else j++; }
    return list;
  }
  register("merge-path", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, A = [1, 2, 3, 4, 5, 9, 14, 20, 21, 24, 26, 27], B = [6, 7, 8, 9, 10, 11, 12, 13, 17, 19, 23, 30], ALL = mergeSteps(A, B), TONE = range(4, (k) => `var(--vz-c${k})`);
    let view = "path", cuts = [6, 12, 18], focus = null, kind = "random", big = null, player = null, keys = null, reset = null;
    const ui = frame(fig, { title: "The path of a merge", tabs: [["path", "The path"], ["many", "400 items"]], tab: view, onTab: (k) => { view = k; keys.el.hidden = k !== "many"; const list = make(); if (reduced.matches) swap(player, list); else replay(player, list); } });
    const board = new Board(ui, W, 430), show = facts(ui.stage), join = (list) => `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`, P = small ? 24 : 26, GX = small ? 48 : 64, GY = 62, X = (j) => GX + j * P, Y = (i) => GY + i * P;
    const lines = new Lines(board, [...range(20, (k) => [ramp(k / 19), 3]), ["var(--vz-grid)", 1]], { fade: 0.02, light: 0.2 }), dots = new Points(board, [0, 0, W, 430], { palette: ["var(--fg)"], size: small ? 4.5 : 5.5 });

    function make() {
      if (view === "many") return [{ k: "many", t: 0, hold: 4 }, ...range(10, (j) => ({ k: "many", t: j + 1, hold: j === 9 ? 5 : 1 }))];
      const S = cuts.map((d) => split(A, B, d)), ends = [0, ...cuts, 24], most = Math.max(...S.map((q) => q.steps.length)), long = Math.max(...range(4, (k) => ends[k + 1] - ends[k]));
      return [{ k: "path", hold: 5 }, { k: "cut", hold: 5 }, ...range(most, (s) => ({ k: "search", s: s + 1, hold: 3.4 })), { k: "found", s: most, hold: 4 }, ...range(long, (t) => ({ k: "merge", s: most, t: t + 1, hold: t === long - 1 ? 5 : 1.1 }))].map((f) => ({ ...f, S, ends }));
    }
    function draw(f, instant) { if (f.k === "many") drawMany(f, instant); else drawPath(f, instant); }

    function drawPath(f, instant) {
      const L = [], { S, ends } = f, searching = f.k === "search", merging = f.k === "merge", after = f.k === "found" || merging;
      if (f.k !== "found") focus = null;
      if (small) board.size(W, 430);
      lines.set({ ends: [] }); dots.clear();
      const thread = (n) => range(4).find((k) => n >= ends[k] && n < ends[k + 1]), taken = (n) => merging && n - ends[thread(n)] < f.t, lit = { a: {}, b: {} };
      // The comparisons of this step, and all of them for a diagonal that the reader has moved.
      const probes = S.flatMap((q, k) => (focus === k ? q.steps : searching && q.steps[f.s - 1] ? [q.steps[f.s - 1]] : []).map((p) => ({ ...p, k, j: q.d - p.i - 1 })));
      if (searching) probes.forEach((p) => { lit.a[p.i] = p.k + 1; lit.b[p.j] = p.k + 1; });
      L.push({ k: "grid", t: "area", x: X(0), y: Y(0), w: 12 * P, h: 12 * P, r: 4 }, ...range(11).flatMap((q) => [{ k: `gx${q}`, t: "line", x: X(q + 1), y: Y(0), x2: X(q + 1), y2: Y(12), c: "is-hair is-grid" }, { k: `gy${q}`, t: "line", x: X(0), y: Y(q + 1), x2: X(12), y2: Y(q + 1), c: "is-hair is-grid" }]));
      const owner = (down, at) => { const n = ALL.findIndex((q) => q.down === down && (down ? q.i : q.j) === at); return taken(n) || f.k === "cut" ? thread(n) : null; };
      const item = (name, at, x, y, v) => { const hit = lit[name][at], own = owner(name === "a", at), k = hit != null ? hit : own; return { k: `${name}${at}`, t: "cell", x, y, w: small ? 22 : 26, h: 20, r: 5, s: v, f: 12, tone: k == null ? "var(--vz-c7)" : TONE[k], c: `is-cur${name === "a" ? " is-f" : ""}`, o: searching && hit == null ? 0.4 : 1, g: hit != null ? 0.3 : 0 }; };
      A.forEach((v, i) => L.push(item("a", i, GX - 19, Y(i + 0.5), v))); B.forEach((v, j) => L.push(item("b", j, X(j + 0.5), GY - 17, v)));
      L.push({ k: "na", t: "text", x: GX - (small ? 39 : 43), y: Y(0.5), s: "a", c: "is-code is-strong", f: 15 }, { k: "nb", t: "text", x: X(0.5), y: GY - 41, s: "b", c: "is-code is-strong", f: 15 });

      S.forEach((q, k) => {
        if (f.k === "path") return;
        const far = Math.max(0, q.d - 12), low = Math.min(12, q.d), step = q.steps[f.s - 1], done = after || (searching && f.s > q.steps.length), [from, to] = searching && step ? [step.from, step.to] : done ? [q.a, q.a] : [far, low], other = focus != null && focus !== k, tone = TONE[k + 1], off = far ? 28 : 44, end = { x: X(q.d - far) + off, y: Y(far) - off, x2: X(q.d - low), y2: Y(low) };
        L.push({ k: `dg${k}`, t: "line", ...end, tone, c: "is-cur", w: 1, o: other ? 0.15 : 0.45 }, { k: `dt${k}`, t: "line", ...end, c: "is-touch", w: 20 });
        if (from < to) L.push({ k: `db${k}`, t: "line", x: X(q.d - from), y: Y(from), x2: X(q.d - to), y2: Y(to), tone, c: "is-cur", w: searching ? 4 : 2, o: other ? 0.2 : 0.95 });
        L.push({ k: `dn${k}`, t: "cell", x: X(q.d - far) + off, y: Y(far) - off, w: 28, h: 19, r: 6, s: q.d, tone, c: "is-cur is-f is-grab", o: other ? 0.35 : 1, f: 12, z: 0.6, say: `diagonal ${q.d}` });
      });
      probes.forEach((p) => {
        const x = X(p.j + 0.5), y = Y(p.i + 0.5), tone = TONE[p.k + 1], text = p.yes ? "\u2264" : ">";
        if (searching) L.push({ k: `ga${p.k}`, t: "line", x: GX - 5, y, x2: x - P / 2, y2: y, tone, c: "is-cur is-dash", w: 1.2 }, { k: `gb${p.k}`, t: "line", x, y: GY - 6, x2: x, y2: y - P / 2, tone, c: "is-cur is-dash", w: 1.2 });
        L.push({ k: searching ? `p${p.k}` : `p${p.k}-${p.i}`, t: "cell", x, y, w: P - 3, h: P - 3, r: 5, s: text, f: 15, tone, c: `is-cur is-thick${p.yes ? " is-f" : ""}`, z: 0.7, g: 0.3 });
      });

      // The path: whole at the beginning, faint while the threads look for their places, and then each thread makes its own part.
      const whole = f.k === "path" || f.k === "cut" || focus != null;
      ALL.forEach((q, n) => {
        const k = thread(n), seg = { x: X(q.j), y: Y(q.i), x2: X(q.j + (q.down ? 0 : 1)), y2: Y(q.i + (q.down ? 1 : 0)) }, now = merging && n - ends[k] === f.t - 1;
        if (whole || !merging) L.push({ k: `w${n}`, t: "line", ...seg, ...(f.k === "cut" ? { tone: TONE[k], c: "is-cur" } : { c: "is-strong" }), w: f.k === "cut" ? 4 : 3, o: whole ? 1 : 0.13, ...(f.k === "path" && !instant ? { start: [seg.x, seg.y], delay: 0.1 * n, time: 0.1 } : {}) });
        else if (taken(n)) L.push({ k: `m${n}`, t: "line", ...seg, tone: TONE[k], c: "is-cur", w: 4.5, g: now ? 0.35 : 0.05, ...(now ? { start: [seg.x, seg.y], time: 0.5, ease: "io" } : {}) });
      });
      if (after || searching) S.forEach((q, k) => { if (after || f.s > q.steps.length) L.push({ k: `x${k}`, t: "dot", x: X(q.b), y: Y(q.a), r: 5, tone: TONE[k + 1], c: "is-cur is-f", o: focus != null && focus !== k ? 0.3 : 1, z: 0.6 }); });

      // The merged array grows in four places.
      const wide = (W - (small ? 8 : 26)) / 24;
      ALL.forEach((q, n) => {
        const k = thread(n), on = taken(n), x = (small ? 4 : 13) + (n + 0.5) * wide, now = on && n - ends[k] === f.t - 1;
        L.push({ k: `o${n}`, t: "cell", x, y: 409, w: wide - (small ? 2 : 4), h: small ? 20 : 24, r: small ? 4 : 5, s: on ? q.key : "", f: small ? 10.5 : 13, ...(on ? { tone: TONE[k], c: `is-cur${q.down ? " is-f" : ""}` } : { c: "is-slot" }), g: now ? 0.3 : 0 });
      });
      // What the searches have compared so far.
      const total = S.reduce((s, q) => s + (f.k === "path" || f.k === "cut" ? 0 : Math.min(f.s, q.steps.length)), 0);
      if (!small) S.forEach((q, k) => {
        const x = 480 + 128 * k, seen = f.k === "path" || f.k === "cut" ? 0 : Math.min(f.s, q.steps.length), other = focus != null && focus !== k;
        if (f.k === "path") return;
        L.push({ k: `h${k}`, t: "text", x, y: 118, s: `diagonal ${q.d}`, a: "start", c: `is-c${k + 1}`, f: 13.5, o: other ? 0.3 : 1 });
        q.steps.slice(0, seen).forEach((p, s) => { const y = 150 + 27 * s, last = searching && s === f.s - 1; L.push({ k: `hi${k}-${s}`, t: "text", x, y, s: `i = ${p.i}`, a: "start", c: "is-code", o: other ? 0.3 : 0.8 }, { k: `hc${k}-${s}`, t: "text", x: x + 50, y, s: `${A[p.i]} ${p.yes ? "\u2264" : ">"} ${B[q.d - p.i - 1]}`, a: "start", c: "is-num", f: 14, o: other ? 0.3 : last || !searching ? 1 : 0.6 }); });
        if (after || (searching && f.s > q.steps.length)) L.push({ k: `hr${k}`, t: "text", x, y: 156 + 27 * q.steps.length, s: `${q.a} of a, ${q.b} of b`, a: "start", c: "is-strong", f: 13.5, o: other ? 0.3 : 1 });
      });
      board.draw(L, instant);
      const one = focus != null ? S[focus] : null, equal = new Set(range(4, (k) => ends[k + 1] - ends[k])).size === 1;
      show(one ? [...(small ? [] : [["diagonal", one.d]]), ["items of a", one.a], ["items of b", one.b], ["comparisons", one.steps.length]] : [["parts", range(4, (k) => ends[k + 1] - ends[k]).join(" + ")], [small ? "comparisons" : "comparisons of the searches", total], [small ? "steps" : "steps of a thread", merging ? f.t : 0]]);
      ui.setCaption(say(f));
      if (reset) reset.hidden = view !== "path" || equal;
    }

    // 400 items in each array, and 20 threads with 40 steps each.
    function items() {
      const r = rng(kind === "equal" ? 6 : 3), sorted = (f) => range(400, f).sort((p, q) => p - q), few = () => Math.floor(6 * r() ** 1.6);
      const [a, b] = kind === "random" ? [sorted(() => Math.floor(1e4 * r())), sorted(() => Math.floor(1e4 * r()))] : kind === "equal" ? [sorted(few), sorted(few)] : [sorted(() => Math.floor(1e4 * r())), sorted(() => 1e4 + Math.floor(1e4 * r()))];
      const list = mergeSteps(a, b), S = range(19, (k) => split(a, b, 40 * (k + 1)));
      // The path as lines for the renderer: corners between long straight parts are exact, and elsewhere a line has 4 steps.
      const turn = (n) => list[n - 1].down !== list[n].down && range(4).every((q) => n - 1 - q >= 0 && list[n - 1 - q].down === list[n - 1].down && n + q < 800 && list[n + q].down === list[n].down);
      const stops = range(800).filter((n) => n % 4 === 0 || turn(n)), spot = (n) => (n < 800 ? [list[n].j, list[n].i] : [400, 400]);
      return { S, way: stops.map((n, q) => { const end = stops[q + 1] ?? 800; return { n, end, a: spot(n), b: spot(end) }; }), taken: range(20, (k) => range(11, (t) => list.slice(40 * k, 40 * k + 4 * t).filter((q) => q.down).length)), most: Math.max(...S.map((q) => q.steps.length)) };
    }
    function drawMany(f, instant) {
      if (!big || big.kind !== kind) big = { kind, ...items() };
      if (small) board.size(W, 368);
      const Q = small ? { x: 8, y: 26, s: 312, bx: 336, bw: 88 } : { x: 36, y: 26, s: 384, bx: 480, bw: 344 }, u = Q.s / 400, L = [], ends = [], kinds = [], from = [], to = [];
      for (let k = 1; k < 20; k++) { const d = 40 * k, far = Math.max(0, d - 400), low = Math.min(400, d); ends.push(Q.x + (d - far) * u, Q.y + far * u, Q.x + (d - low) * u, Q.y + low * u); kinds.push(20); from.push(0); to.push(0); }
      big.way.forEach(({ n, end, a, b }) => { ends.push(Q.x + a[0] * u, Q.y + a[1] * u, Q.x + b[0] * u, Q.y + b[1] * u); kinds.push(Math.floor(n / 40)); from.push(((n % 40) + 0.01) / 40); to.push((((end - 1) % 40) + 1) / 40); });
      lines.set({ ends, kind: kinds, from, to });
      board.clock(Math.max(0, f.t - 1) / 10); board.clock(f.t / 10, instant ? 0 : 0.6);
      dots.set({ x: big.S.map((q) => (Q.x + q.b * u) / W), y: big.S.map((q) => (Q.y + q.a * u) / 430), c: big.S.map(() => 0) }, { instant, time: 0.7 });
      L.push(...[[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]].map((q, i) => ({ k: `f${i}`, t: "line", x: Q.x + q[0] * Q.s, y: Q.y + q[1] * Q.s, x2: Q.x + q[2] * Q.s, y2: Q.y + q[3] * Q.s, c: "is-grid" })), { k: "qa", t: "text", x: Q.x + 10, y: Q.y + Q.s + 14, s: "down: an item of a, right: an item of b", a: "start", f: small ? 11 : 12 }, { k: "qb", t: "text", x: Q.bx, y: 12, s: small ? "40 steps" : "40 steps for each of the 20 threads", a: "start", c: "is-strong", f: small ? 12 : 13 });
      const high = Q.s / 20, w = Q.bw / 40;
      for (let k = 0; k < 20; k++) {
        const down = big.taken[k][f.t], right = 4 * f.t - down, y = Q.y + (k + 0.5) * high;
        L.push({ k: `bg${k}`, t: "area", x: Q.bx, y: y - high / 2 + 1.5, w: Q.bw, h: high - 3, r: 4 });
        L.push({ k: `ba${k}`, t: "cell", x: Q.bx + (down * w) / 2, y, w: down * w, h: high - 3, r: 4, v: k / 19, s: down * w > 20 ? down : "", f: small ? 10.5 : 11.5, o: down ? 1 : 0 }, { k: `bb${k}`, t: "cell", x: Q.bx + (down + right / 2) * w, y, w: right * w, h: high - 3, r: 4, tone: ramp(k / 19), c: "is-cur", s: right * w > 20 ? right : "", f: small ? 10.5 : 11.5, o: right ? 1 : 0 });
      }
      board.draw(L, instant);
      if (reset) reset.hidden = true;
      show([["threads", 20], [small ? "steps" : "steps of each thread", 4 * f.t], [small ? "comparisons" : "comparisons of a search, at most", `${small ? "\u2264 " : ""}${big.most}`]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.k === "many") return f.t === 0 ? "Here are two arrays with 400 items, and 19 diagonals. The threads have already found the points at which their parts of the path begin."
        : f.t < 10 ? "All 20 threads make their steps at the same time. The bars show how many items they've taken from `a` (solid) and from `b` (hollow)."
        : kind === "random" ? "All threads have made exactly **40 steps**, whatever the keys are." : kind === "equal" ? "With many equal keys, the path has long straight parts, since `a` comes first. Every thread still makes **40 steps**." : "All items of `a` are smaller. The path first goes down and then to the right, but every thread still makes **40 steps**.";
      const { S, ends } = f, parts = range(4, (k) => ends[k + 1] - ends[k]), equal = new Set(parts).size === 1, one = focus != null && f.k === "found" ? S[focus] : null;
      return one ? `After ${plural(one.d, "step")}, the merge has taken ${plural(one.a, "item")} of \`a\` and ${one.b} of \`b\`. The parts of the four threads now have ${join(parts)} steps.`
        : f.k === "path" ? "A merge is a path through this grid. A step down takes the next item of `a`, and a step to the right takes the next item of `b`."
        : f.k === "cut" ? `After ${ends[1]} steps, the path is always on the diagonal ${ends[1]}. The three diagonals therefore cut it into **four parts${equal ? " of the same length" : ""}**${equal ? "" : ", one for every thread"}.`
        : f.k === "search" ? "To find out where their parts begin, the threads do a **binary search** on their diagonals. If `a[i] <= b[d - i - 1]`, the path is further down."
        : f.k === "found" ? "Every thread now knows how many items of `a` and `b` come before its part. For this, it didn't need any other thread."
        : f.t < Math.max(...parts) ? "The four threads merge their parts at the same time, with the simple loop. Solid cells come from `a`, and hollow ones from `b`."
        : equal ? "All threads have made **6 steps**, although they took different numbers of items from `a` and `b`." : "The merge is done, but the threads didn't have the same amount of work, since the distances between their diagonals differ.";
    }

    player = film(fig, make(), 760, draw, say);
    const T = tools(ui);
    keys = T.toggle("Keys", [["random", "Random"], ["equal", "Mostly equal"], ["less", small ? "a is smaller" : "All of a smaller"]], kind, (k) => { kind = k; if (reduced.matches) swap(player, make()); else replay(player, make()); });
    reset = T.button("Equal parts", () => { cuts = [6, 12, 18]; focus = null; const list = make(); swap(player, list, list.findIndex((q) => q.k === "found")); });
    keys.el.hidden = true; reset.hidden = true;
    let grab = 0;
    board.drag((k, x, y, phase) => {      // the diagonal follows the pointer, between its two neighbours
      if (view !== "path") return;
      const n = +k.slice(2), d = Math.round((x - X(0) + y - Y(0)) / P), ends = [0, ...cuts, 24];
      if (phase === "start") grab = d - cuts[n];
      const next = Math.max(ends[n], Math.min(ends[n + 2], d - grab));
      if (phase === "start" || next !== cuts[n] || focus !== n) { focus = n; cuts = cuts.map((q, i) => (i === n ? next : q)); const list = make(); swap(player, list, list.findIndex((q) => q.k === "found")); }
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- table-insert */
  /* 12 threads insert their pairs at the same time into a table with 8 buckets of 4 slots. In each round, all threads that aren't
     done look at one slot. If several of them want the same empty slot, the one that arrives first gets it. */
  register("table-insert", (fig) => {
    const ui = frame(fig, { title: "12 threads and one hash table" }), small = narrow(fig), W = small ? 430 : 860, board = new Board(ui, W, small ? 420 : 400), show = facts(ui.stage);
    const PAIRS = [[33, 5], [43, 2], [57, 8], [57, 3], [10, 6], [17, 1], [20, 4], [12, 9], [11, 7], [16, 5], [22, 2], [18, 6]], OLD = [[13, 4], [25, 7], [29, 1]], N = PAIRS.length;
    const KEYS = [...new Set([...OLD, ...PAIRS].map((p) => p[0]))].sort((a, b) => a - b), tone = (key) => KEYS.indexOf(key) / (KEYS.length - 1), text = (p) => `${p[0]}, ${p[1]}`, r = rng(3);
    const G = small ? { per: 2, slot: 51.5, x: 4, row: [128, 198, 268, 338], w: 47, h: 24, token: 17, up: 22, back: 5 } : { per: 4, slot: 51, x: 14, row: [172, 286], w: 47, h: 32, token: 26, up: 36, back: 9 }, GAP = small ? 6 : 8;
    const X = (s) => { const b = Math.floor(s / 4) % G.per; return G.x + (b * 4 + (s % 4) + 0.5) * G.slot + b * GAP; }, Y = (s) => G.row[Math.floor(s / (4 * G.per))];
    let order = range(N), look = 1, player = null;
    const home = (t) => { const n = order.indexOf(t); return small ? [36 + (n % 6) * 71.6, 20 + 31 * Math.floor(n / 6)] : [43 + n * 70.4, 26]; };      // the first one is on the left

    function make() {
      const table = Array(32).fill(null), at = PAIRS.map(([key]) => 4 * firstBucket(key, 8)), done = PAIRS.map(() => null), frames = [], log = PAIRS.map(() => null);
      OLD.forEach((p, i) => { table[8 + i] = p; });
      const keep = (more) => frames.push({ table: table.slice(), at: at.slice(), done: done.slice(), log: log.slice(), ...more });
      keep({ k: "start", round: 0, hold: 3 });
      for (let round = 1; done.some((q) => q == null); round++) {
        const active = order.filter((t) => done[t] == null), before = table.slice(), queue = {}, events = new Set();
        const place = PAIRS.map(() => 0);                        // how many threads are before this one at the same slot
        for (const t of active) { place[t] = queue[at[t]] = (queue[at[t]] ?? -1) + 1; log[t] = { slot: at[t], expects: before[at[t]] == null, finds: null }; }
        keep({ k: "reach", round, active, place, hold: round === 1 ? 2.4 : 1.6 });
        const next = at.slice(), won = [], same = [];
        for (const t of active) {
          const s = at[t], [key, value] = PAIRS[t], there = table[s];
          log[t] = { ...log[t], finds: there };
          if (!there) { table[s] = PAIRS[t]; done[t] = "won"; won.push(t); }
          else if (there[0] === key) { table[s] = [key, Math.min(there[1], value)]; done[t] = "same"; same.push(t); events.add("same"); }
          else { next[t] = s % 4 < 3 ? s + 1 : 4 * nextBucket(s >> 2, key, 8); if (!before[s]) events.add(s % 4 === 3 ? "last" : "lost"); else events.add("full"); }
        }
        keep({ k: "result", round, active, place, won, same, events, hold: round === 1 || events.has("last") ? 3.6 : 1.8 });
        next.forEach((s, t) => { at[t] = s; });
      }
      keep({ k: "end", round: frames[frames.length - 1].round, hold: 4 });
      return frames;
    }
    function draw(f, instant) {
      const L = [], pair = PAIRS[look], active = f.active || (f.k === "start" ? range(N) : []);
      range(8).forEach((b) => {
        const x = X(4 * b) - G.slot / 2, y = Y(4 * b);
        L.push({ k: `b${b}`, t: "area", x: x - 1, y: y - G.h / 2 - 5, w: 4 * G.slot + 2, h: G.h + 10, r: 8, c: "is-c5" }, { k: `bn${b}`, t: "cell", x: x + 2 * G.slot, y: y + G.h / 2 + (small ? 14 : 15), w: small ? 56 : 62, h: small ? 16 : 18, r: 5, s: `bucket ${b}`, f: small ? 11 : 12, g: 0, z: 0.3 });
      });
      f.table.forEach((p, s) => {
        const fresh = f.k === "result" ? f.won.find((t) => f.at[t] === s) : null, min = f.k === "result" && f.same.some((t) => f.at[t] === s);
        L.push({ k: `s${s}`, t: "cell", x: X(s), y: Y(s), w: G.w, h: G.h, r: 6, ...(p && fresh == null ? { v: tone(p[0]), s: text(p), f: small ? 12 : 13 } : { c: "is-slot" }) });
        if (fresh != null || min) L.push({ k: `ring${s}`, t: "cell", x: X(s), y: Y(s), w: G.w + 7, h: G.h + 7, r: 9, c: "is-c0 is-ring", g: 0.5, ...(instant ? {} : { delay: 0.35 }) });
      });
      // The threads, and their pairs on the way through the table.
      PAIRS.forEach((p, t) => {
        const [hx, hy] = home(t), going = active.includes(t), s = f.at[t], up = f.k === "reach" || f.k === "result" ? f.place[t] : 0, won = f.k === "result" && f.won.includes(t), same = f.k === "result" && f.same.includes(t), back = f.k === "result" && going && !won && !same;
        L.push({ k: `h${t}`, t: "cell", x: hx, y: hy, w: small ? 58 : 60, h: small ? 24 : 28, r: 7, v: tone(p[0]), s: text(p), f: 13, c: "is-pick", o: going ? 1 : 0.35, say: `thread with the pair ${text(p)}` });
        if (t === look) L.push({ k: "look", t: "cell", x: hx, y: hy, w: small ? 64 : 67, h: small ? 30 : 35, r: 10, c: "is-cur is-ring" });
        if (f.k === "start" || !going) return;
        const y = won || same ? Y(s) : Y(s) - G.up - up * (G.token + 2) - (back ? G.back : 0);
        L.push({ k: `l${t}`, t: "line", x: hx, y: hy + (small ? 12 : 14), x2: X(s), y2: y - (won || same ? G.h : G.token) / 2 - 1, v: tone(p[0]), w: t === look ? 2.4 : 1.2, o: t === look ? 1 : 0.45, c: back ? "is-dash" : "" });
        L.push({ k: `p${t}`, t: "cell", x: X(s), y, w: G.w, h: won || same ? G.h : G.token, r: 6, v: tone(p[0]), s: same ? "" : text(won ? f.table[s] : p), f: small ? 12 : 13, z: same ? 0.6 : 0.7, g: won || same ? 0.3 : 0.08, ...(f.round === 1 && f.k === "reach" ? { start: [hx, hy], time: 0.9, ease: "io" } : same && !instant ? { delay: 0.6, time: 0.5, ease: "io" } : {}) });
      });
      // All pairs of the table in the order of their keys.
      const now = f.table.filter(Boolean);
      L.push({ k: "all", t: "text", x: small ? 6 : 16, y: small ? 382 : 350, s: "all pairs, sorted by their keys", a: "start", c: "is-strong", f: small ? 11.5 : 12.5 });
      KEYS.forEach((key, i) => {
        const p = now.find((q) => q[0] === key), wide = small ? 30 : 59.5;
        L.push({ k: `a${key}`, t: "cell", x: (small ? 20 : 43) + i * wide, y: small ? 405 : 378, w: wide - (small ? 2 : 7), h: small ? 22 : 28, r: small ? 5 : 7, ...(p ? { v: tone(key), s: small ? key : text(p) } : { c: "is-slot" }), f: small ? 12 : 13 });
      });
      board.draw(L, instant);
      const q = f.log[look], slot = q && `bucket ${q.slot >> 2}, slot ${q.slot % 4}`, finds = q && (f.k === "reach" ? "?" : q.finds ? text(q.finds) : "empty");
      show(small ? [["thread", text(pair)], ["slot", q ? q.slot : "–"], ["finds", finds || "–"]] : [["thread with", text(pair)], ["looks at", slot || "–"], ["expects", q && q.expects ? "empty" : "–"], ["finds", finds || "–"]]);
      ui.setCaption(words(f));
    }
    function words(f) {
      if (f.k === "start") return "All 12 threads start at the same moment with a key and a value. If two of them want the same slot, the left one arrives first.";
      if (f.k === "end") return "Every key is in the table once. If the threads arrive in another order, some pairs end up in other slots, but they're always **the same 14 pairs**.";
      if (f.k === "reach" && f.round === 1) return "The hash of a key gives us the first bucket of its path. Some threads find a pair there, and some come to the same empty slot.";
      if (f.k === "result" && f.events.has("last")) { const lost = f.active.find((t) => !f.won.includes(t) && f.at[t] === 11), won = f.won[0]; return `The keys ${PAIRS[won][0]} and ${PAIRS[lost][0]} both want the last slot of bucket 2. Only **${PAIRS[won][0]}** gets it, while ${PAIRS[lost][0]} must go to the next bucket of its path.`; }
      if (f.k === "result" && f.events.has("same")) return "Compare-and-swap ensures that only **one thread** gets an empty slot (orange). Two threads have the key 57, and the smaller value stays.";
      return "The remaining threads go on along their paths, past the slots with other keys, until they find one that is **still empty**.";
    }
    player = film(fig, make(), 1000, draw, words);
    const T = tools(ui);
    T.button("Another order", () => { order = shuffle(range(N), r); if (reduced.matches) swap(player, make()); else replay(player, make()); });
    board.pick((k) => { look = +k.slice(1); draw(player.frames[player.i], true); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* --------------------------------------------------------- search-lengths */
  // Loads for each search in a table with 2^22 slots, counted for tables that are 50, 55, … 95 % full: [found, missing].
  const LOADS = {
    1: [[1.39, 2.00], [1.45, 2.22], [1.53, 2.50], [1.62, 2.86], [1.72, 3.34], [1.85, 4.00], [2.02, 5.00], [2.23, 6.68], [2.55, 9.98], [3.16, 19.98]],
    2: [[1.15, 1.47], [1.18, 1.60], [1.22, 1.76], [1.27, 1.97], [1.33, 2.25], [1.41, 2.64], [1.50, 3.25], [1.63, 4.23], [1.82, 6.18], [2.17, 11.97]],
    4: [[1.04, 1.19], [1.06, 1.26], [1.08, 1.36], [1.11, 1.48], [1.14, 1.66], [1.18, 1.89], [1.24, 2.27], [1.31, 2.87], [1.43, 4.09], [1.64, 7.62]],
    8: [[1.01, 1.06], [1.01, 1.09], [1.02, 1.14], [1.03, 1.21], [1.05, 1.32], [1.07, 1.46], [1.10, 1.70], [1.15, 2.09], [1.22, 2.87], [1.36, 5.11]],
  };
  /* A warp searches for 32 keys in a small table with 4,096 slots, which works like the one of the chapter. Each slot is a point,
     and the slots of a bucket are next to each other. A later insert never moves an older pair, so one table is enough for each
     size of the buckets: if it's less full, its last pairs aren't there yet. */
  register("search-lengths", (fig) => {
    const SLOTS = 4096, MOST = Math.round(0.95 * SLOTS), ui = frame(fig, { title: "The searches of a warp" }), small = narrow(fig), W = small ? 430 : 860, H = 424, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x: 8, wide: 414, top: 22, base: 150, lane: 162, table: 200, high: 202, cols: 64 } : { x: 14, wide: 832, top: 22, base: 176, lane: 189, table: 250, high: 150, cols: 128 }, ROWS = SLOTS / G.cols, px = G.wide / G.cols, py = G.high / ROWS;
    const lane = (l) => G.x + (l + 0.5) * (G.wide / 32), blue = (share) => `color-mix(in srgb, var(--vz-c5) ${share}%, var(--fig))`;
    const field = new Points(board, [0, 0, W, H], { palette: [blue(20), blue(70)], size: small ? 2.3 : 3.1, arc: 0 }), lights = new Lines(board, range(32, (l) => [ramp(l / 31), 1.3]), { fade: 0.05, light: 0.14 });
    const seen = new Points(board, [0, 0, W, H], { palette: range(32, (l) => ramp(l / 31)), size: small ? 3.4 : 4.4 });
    const r = rng(6), keys = range(MOST, () => ((Math.floor(r() * 2 ** 31) << 1) | 1) >>> 0), tables = {};      // odd keys are in the table, and even ones aren't
    let size = 4, full = 90, missing = 50, turn = 42, W32 = null, player = null;

    function table(s) {
      if (tables[s]) return tables[s];
      const slot = new Int16Array(SLOTS).fill(-1), buckets = SLOTS / s;
      keys.forEach((key, i) => { for (let b = firstBucket(key, buckets); ; b = nextBucket(b, key, buckets)) for (let q = b * s; q < (b + 1) * s; q++) if (slot[q] < 0) { slot[q] = i; return; } });
      return (tables[s] = slot);
    }
    function make() {
      const slot = table(size), n = Math.round((full / 100) * SLOTS), buckets = SLOTS / size, q = rng(100 * turn + 7), away = shuffle(range(32), q).slice(0, Math.round(0.32 * missing));
      const searches = range(32, (l) => {
        const found = !away.includes(l), key = found ? keys[Math.floor(n * q())] : (Math.floor(q() * 2 ** 31) << 1) >>> 0, path = [];
        for (let b = firstBucket(key, buckets); ; b = nextBucket(b, key, buckets)) {
          path.push(b);
          for (let p = b * size; p < (b + 1) * size; p++) if (slot[p] < 0 || slot[p] >= n || keys[slot[p]] === key) return { found, path };
        }
      });
      const long = Math.max(...searches.map((s) => s.path.length)), dt = Math.ceil(long / 24);
      W32 = { slot, n, searches, long, dt, total: searches.reduce((s, p) => s + p.path.length, 0) };
      return [{ t: 0, hold: 3.4 }, ...range(Math.ceil(long / dt), (i) => ({ t: Math.min(long, (i + 1) * dt), hold: i < 3 ? 2 : 1.2 })), { t: long, end: true, hold: 5 }];
    }
    const spot = (q) => { const c = q % G.cols, g = Math.floor(c / size); return [G.x + (g + 0.5) * size * px + ((c % size) - (size - 1) / 2) * px * (size > 1 ? 0.86 : 1), G.table + (Math.floor(q / G.cols) + 0.5) * py]; };
    function draw(f, instant) {
      const { slot, n, searches, long, dt, total } = W32, L = [], unit = Math.min(small ? 16 : 20, (G.base - G.top) / long), wide = G.wide / 32;
      const x = new Float32Array(SLOTS), y = new Float32Array(SLOTS), c = new Float32Array(SLOTS);
      for (let q = 0; q < SLOTS; q++) { const [a, b] = spot(q); x[q] = a / W; y[q] = b / H; c[q] = slot[q] >= 0 && slot[q] < n ? 1 : 0; }
      field.set({ x, y, c }, { instant, time: 0.6 });
      // The buckets that the warp has loaded so far, and lines for the last step.
      const ends = [], kind = [], from = [], to = [], mark = { x: [], y: [], c: [], at: [] };
      searches.forEach((s, l) => s.path.slice(0, f.t).forEach((b, i) => {
        const now = !f.end && i >= f.t - dt, [bx, by] = spot(b * size), mid = bx + ((size - 1) / 2) * px * (size > 1 ? 0.86 : 1);
        if (now) { ends.push(lane(l), G.lane + 8, mid, by); kind.push(l); from.push(0); to.push(1); }
        for (let q = 0; q < size; q++) { const [a, d] = spot(b * size + q); mark.x.push(a / W); mark.y.push(d / H); mark.c.push(l); mark.at.push(now ? 0.9 : 0); }
      }));
      lights.set({ ends, kind, from, to });
      if (mark.x.length) seen.set(mark); else seen.clear();
      board.clock(0); board.clock(1, instant || f.end ? 0 : 0.45 / (player ? player.speeds[player.speedIdx] : 1));

      searches.forEach((s, l) => {
        const len = Math.min(f.t, s.path.length), done = f.t >= s.path.length, high = len * unit, X = lane(l), w = wide - (small ? 3 : 7);
        if (f.end && s.path.length < long) L.push({ k: `i${l}`, t: "cell", x: X, y: G.base - (long + s.path.length) * unit / 2, w, h: (long - s.path.length) * unit - 1, r: 3, c: "is-slot", o: 0.8 });
        L.push({ k: `b${l}`, t: "cell", x: X, y: G.base - high / 2, w, h: Math.max(0, high - 1), r: 3, v: l / 31, o: !len ? 0 : done && !f.end ? 0.42 : 1, g: done && !f.end ? 0 : 0.12, z: 0.2, start: [X, G.base, w, 0] });
        L.push({ k: `l${l}`, t: "cell", x: X, y: G.lane, w, h: 13, r: 3.5, ...(done ? { c: s.found ? "is-ok is-f" : "is-c7", o: f.end ? 1 : 0.55 } : { v: l / 31 }), g: done ? 0 : 0.2 });
      });
      if (unit > 6) for (let i = 1; i < long; i++) L.push({ k: `u${i}`, t: "line", x: G.x, y: G.base - i * unit, x2: G.x + G.wide, y2: G.base - i * unit, tone: "var(--fig)", c: "is-cur", w: 1.4, g: 0 });
      const table4 = `${comma(SLOTS / size)} ${size === 1 ? "slots" : "buckets"}`;
      L.push({ k: "tt", t: "text", x: G.x, y: G.table + G.high + 13, s: size === 1 ? "the table: 4,096 slots" : `the table: ${table4} of ${size} slots`, a: "start", c: "is-strong" }, { k: "th", t: "text", x: G.x, y: 9, s: size === 1 ? "slots that each lane has loaded" : "buckets that each lane has loaded", a: "start", c: "is-strong" });
      if (f.end) L.push({ k: "lt", t: "text", x: G.x + G.wide, y: 9, s: plural(long, "step"), a: "end", c: "is-num", f: 14 });
      board.draw(L, instant);
      const at = LOADS[size][(full - 50) / 5], mean = at[0] + (at[1] - at[0]) * (missing / 100);
      show([[small ? "average" : "average in a large table", small ? mean.toFixed(1) : `${mean.toFixed(1)} loads`], [small ? "longest" : "longest search of this warp", f.end || f.t === long ? long : "?"], [small ? "sectors" : "sectors that this warp has loaded", size === 8 && f.t ? `${sum(f.t)} to ${2 * sum(f.t)}` : sum(f.t)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const { long, total } = W32, at = LOADS[size][(full - 50) / 5], mean = at[0] + (at[1] - at[0]) * (missing / 100);
      return f.t === 0 ? (size === 8 ? "The 32 lanes search for one key each. A bucket with 8 slots takes up 64 bytes, and a step therefore loads one or two sectors." : `The 32 lanes of a warp search for one key each. In every step, a lane loads ${size === 1 ? "a single slot" : `a bucket with ${size} slots`}. The bright points are full slots.`)
        : f.end ? `The warp needs **${plural(long, "step")}**, although a search only takes ${mean.toFixed(1)} loads on average. In the empty boxes, a lane was merely waiting.`
        : f.t < long ? `A lane is done when it has found its key (green) or an empty slot (grey). The others go on with the next ${size === 1 ? "slot" : "bucket"} of their paths.` : `Now the last lane is done as well. All ${total} loads of this warp went to random places.`;
    }
    const sum = (t) => W32.searches.reduce((s, p) => s + Math.min(t, p.path.length), 0);
    player = film(fig, make(), 640, draw, say);
    const T = tools(ui), change = () => swap(player, make());
    T.slider("Full", { min: 50, max: 95, step: 5, value: full, format: (v) => `${v} %` }, (v) => { full = v; change(); });
    T.toggle("Slots", [1, 2, 4, 8].map((s) => [s, String(s)]), size, (v) => { size = v; change(); });
    T.toggle("Missing", [[0, "0 %"], [50, "50 %"], [100, "100 %"]], missing, (v) => { missing = v; change(); });
    T.button(small ? "The next 32 keys" : "Next 32 keys", () => { turn++; if (reduced.matches) change(); else replay(player, make()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- group-tables */
  const ADDS = { cache: 8, memory: 0.6 };                        // atomic additions in a nanosecond; provisional
  /* The same 4,096 keys twice. Above they are sorted, and below, four blocks count them in small hash tables with 32 places. A key
     that finds no place there after 4 tries goes to the large table directly. The L2 cache has room for 512 slots of this table.
     The bars are a model: the bytes that move, and the atomic operations of the keys that went to the large table directly. */
  register("group-tables", (fig) => {
    const N = 4096, EACH = N / 4, PLACES = 32, ROOM = 512, SHADES = 64, ui = frame(fig, { title: "Two ways to count the groups" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 428 : 404, board = new Board(ui, W, H);
    const G = small ? { x: 8, wide: 414, top: 20, rows: 27, cols: 152, len: 98, low: 135, side: 96, gap: 10, table: 240, th: 8.5, big: [8, 265, 200], bars: 398, line: 19, b0: 52, ns: 181, most: 16 }
      : { x: 14, wide: 832, top: 22, rows: 19, cols: 216, len: 100, low: 148, side: 118.4, gap: 10, table: 281, th: 10, big: [546, 148, 300], bars: 367, line: 24, b0: 104, ns: 371, most: 16 };
    const palette = [...range(SHADES, (i) => ramp(i / (SHADES - 1))), "var(--vz-c2)", "var(--vz-cur)", "var(--vz-bad)", "color-mix(in srgb, var(--vz-c5) 26%, var(--fig))"], [SHARED, CACHE_, MEMORY, EMPTY] = range(4, (i) => SHADES + i), all = [0, 0, W, H];
    const above = new Points(board, all, { palette, size: 1, arc: 0.1 }), below = new Points(board, all, { palette, size: 1, arc: 0 }), slots = new Points(board, all, { palette, size: 1, arc: 0 }), fly = new Points(board, all, { palette, size: 1, arc: 0.12 });
    const half = (v) => { let x = 0; for (let k = 0; k < 7; k++) x |= ((v >> (2 * k)) & 1) << k; return x; };      // every second bit of v
    const left = (b) => G.x + b * (G.side + G.gap), dot = G.side / 32, pitch = G.wide / G.cols, key = (g) => 3 * g + 1;
    let bits = 6, S = null, player = null;

    function make() {
      const groups = 2 ** bits, size = 2 * groups, r = rng(8), group = new Uint16Array(N).map(() => Math.floor(groups * r())), place = new Uint16Array(N), first = [];
      range(N).sort((a, b) => group[a] - group[b] || a - b).forEach((i, p) => { place[i] = p; if (!first.length || group[i] !== first[first.length - 1][0]) first.push([group[i], p]); });
      const tables = range(4, () => Array(PLACES).fill(-1)), spot = new Int8Array(N).fill(-1), large = new Int32Array(size).fill(-1), slot = new Int32Array(groups).fill(-1), early = new Uint8Array(groups);
      const home = (g) => { if (slot[g] < 0) { let p = mix(key(g)) & (size - 1); while (large[p] >= 0) p = (p + 1) & (size - 1); large[p] = g; slot[g] = p; } return slot[g]; };
      let cache = 0, memory = 0;
      for (let i = 0; i < N; i++) {
        const g = group[i], t = tables[Math.floor(i / EACH)];
        for (let k = 0, p = mix(key(g)) >>> 27; k < 4 && spot[i] < 0; k++, p = (p + 1) % PLACES) { if (t[p] < 0) t[p] = g; if (t[p] === g) spot[i] = p; }
        if (spot[i] < 0) { early[g] = 1; if (home(g) < ROOM) cache++; else memory++; }
      }
      tables.flat().forEach((g) => { if (g >= 0) home(g); });
      const direct = cache + memory;
      S = { groups, size, group, place, first, tables, spot, large, slot, early, cache, memory, direct, sums: tables.flat().filter((g) => g >= 0).length, cell: (G.big[2] / 32) * (size <= 512 ? 1 : size <= 2048 ? 0.5 : 0.25), sort: 40 / BANDWIDTH, hash: [4 / BANDWIDTH, cache / N / ADDS.cache, memory / N / ADDS.memory] };
      return [{ k: "start", hold: 2.8 }, { k: "small", hold: 2.6 }, direct && { k: "direct", hold: 2.8 }, { k: "sum", hold: 2.6 }, { k: "end", hold: 4 }].filter(Boolean);
    }
    const inTable = (b, p) => [left(b) + ((p % 16) + 0.5) * (G.side / 16), G.table + Math.floor(p / 16) * G.th];
    const inLarge = (p) => [G.big[0] + (half(p) + 0.5) * S.cell, G.big[1] + (half(p >> 1) + 0.5) * S.cell];
    const shade = (g) => Math.round((g / (S.groups - 1)) * (SHADES - 1)), arrays = (n) => ({ x: new Float32Array(n), y: new Float32Array(n), c: new Float32Array(n), size: new Float32Array(n), delay: new Float32Array(n) });

    function draw(f, instant) {
      const { group, place, spot, slot, early, tables, large, size, cell } = S, L = [], n = ["start", "small", "direct", "sum", "end"].indexOf(f.k), put = (a, i, p) => { a.x[i] = p[0] / W; a.y[i] = p[1] / H; };
      const A = arrays(N), B = arrays(N), F = arrays(N + 4 * PLACES), T = arrays(8192);
      for (let i = 0; i < N; i++) {
        const q = n ? place[i] : i, b = Math.floor(i / EACH), j = i % EACH, at = [left(b) + ((j % 32) + 0.5) * dot, G.low + (Math.floor(j / 32) + 0.5) * dot], g = group[i], direct = spot[i] < 0;
        put(A, i, [G.x + (Math.floor(q / G.rows) + 0.5) * pitch, G.top + ((q % G.rows) + 0.5) * pitch]); A.c[i] = shade(g); A.size[i] = pitch * 0.68; A.delay[i] = i / N;
        put(B, i, at); B.size[i] = dot * 0.68; B.c[i] = direct ? (n < 2 ? shade(g) : slot[g] < ROOM ? CACHE_ : MEMORY) : n < 1 ? shade(g) : SHARED;
        // The copy of a key that flies to a table.
        put(F, i, direct ? (n < 2 ? at : inLarge(slot[g])) : n < 1 ? at : inTable(b, spot[i])); F.c[i] = shade(g); F.delay[i] = j / EACH; F.size[i] = (direct ? n === 2 : n === 1) ? (small ? 2 : 2.6) : 0;
      }
      tables.forEach((t, b) => t.forEach((g, p) => { const i = N + b * PLACES + p; put(F, i, g < 0 || n < 3 ? inTable(b, p) : inLarge(slot[g])); F.c[i] = g < 0 ? 0 : shade(g); F.size[i] = g >= 0 && n === 3 ? (small ? 4 : 5.5) : 0; F.delay[i] = p / PLACES; }));
      for (let p = 0; p < 8192; p++) { put(T, p, inLarge(p)); const g = p < size ? large[p] : -1; T.size[p] = p < size ? cell * 0.7 : 0; T.c[p] = g >= 0 && (n === 4 || (n === 3 && early[g])) ? shade(g) : EMPTY; }
      above.set(A, { instant, time: 1.2 }); below.set(B, { instant }); slots.set(T, { instant, time: 0.6 }); fly.set(F, { instant, time: 1.1 });

      const label = (k, x, y, s, more = {}) => L.push({ k, t: "text", x, y, s, a: "start", c: "is-strong", f: small ? 11.5 : 12.5, ...more });
      label("t1", G.x, G.top - 11, "sort"); label("t2", G.x, G.low - 13, "small hash tables in four blocks"); label("t3", small ? 222 : G.big[0], small ? 270 : G.big[1] - 13, `the large table: ${comma(size)} slots`);
      // The pieces of the sorted array with their lengths.
      const X = (q) => G.x + Math.floor(q / G.rows) * pitch;
      if (n >= 2) {
        if (S.groups <= 2 * G.most) S.first.forEach(([g, q], i) => { const end = i + 1 < S.first.length ? S.first[i + 1][1] : N; L.push({ k: `p${g}`, t: "line", x: X(q) + 1.5, y: G.len, x2: X(end) - 1.5, y2: G.len, v: g / (S.groups - 1), w: 2.4 }, S.groups <= G.most && { k: `q${g}`, t: "text", x: (X(q) + X(end)) / 2, y: G.len + 11, s: end - q, c: "is-num", f: small ? 10.5 : 11.5 }); });
        if (S.groups > G.most) label("p", G.x + G.wide / 2, G.len + 11, `${comma(S.first.length)} pieces`, { a: "middle", c: "is-num" });
      }
      range(4).forEach((b) => {
        L.push({ k: `b${b}`, t: "area", x: left(b) - 4, y: G.table - G.th / 2 - 3.5, w: G.side + 8, h: 2 * G.th + 7, r: 6, c: "is-c2" });
        tables[b].forEach((g, p) => { const [x, y] = inTable(b, p); L.push({ k: `c${b}-${p}`, t: "cell", x, y, w: G.side / 16 - 1.2, h: G.th - 1.6, r: 1.8, g: 0, ...(g >= 0 && n ? { v: g / (S.groups - 1), ...(instant ? {} : { delay: n === 1 ? 0.3 + 0.5 * (p / PLACES) : 0 }) } : { c: "is-slot" }) }); });
      });
      const [bx, by, bw] = G.big, zoom = cell / (bw / 32);
      L.push({ k: "mem", t: "area", x: bx - 5, y: by - 5, w: bw + 10, h: bw / 2 + 10, r: 7, c: "is-c5" }, { k: "l2", t: "cell", x: bx + (bw * zoom) / 2, y: by + (bw * zoom) / 4, w: bw * zoom + 6, h: (bw / 2) * zoom + 6, r: 5, c: "is-cur is-ring", g: 0.15 });
      // How the keys were counted.
      const know = n >= 2, list = [[SHARED, n ? N - S.direct : 0, "in the shared memory", "is-c2"], [CACHE_, know ? S.cache : 0, "in the L2 cache", "is-cur"], [MEMORY, know ? S.memory : 0, "in the memory", "is-bad"]];
      list.forEach(([, count, name, tone], i) => { const x = small ? 222 : G.x + [0, 201, 361][i], y = small ? 294 + 20 * i : 320; L.push({ k: `ld${i}`, t: "dot", x: x + 5, y, r: 4.5, c: `${tone} is-f`, g: 0, o: count ? 1 : 0.45 }); label(`lt${i}`, x + 16, y, `${comma(count)} ${name}`, { c: count ? "is-strong" : "" }); });
      label("room", small ? 222 : bx, small ? 360 : 320, small ? "blue frame: the L2 cache" : "blue frame: the L2 cache, with 512 slots", { c: "is-cur" });
      // The model.
      label("tm", G.x, G.bars - 19, "time for each key in our model");
      const time = [n ? S.sort : 0, 0], parts = S.hash.map((t, i) => (n > i ? t : 0)), total = parts.reduce((a, b) => a + b, 0);
      time[1] = n ? total : 0;
      ["sort", small ? "hash" : "hash tables"].forEach((name, i) => {
        const y = G.bars + i * G.line, w = time[i] * G.ns;
        L.push({ k: `n${i}`, t: "text", x: G.x, y, s: name, a: "start", f: small ? 11.5 : 12.5 }, { k: `s${i}`, t: "cell", x: G.b0 + G.ns, y, w: 2 * G.ns, h: G.line - 8, r: 4, c: "is-slot" }, { k: `v${i}`, t: "text", x: G.b0 + w + 8, y, s: n ? `${time[i].toFixed(2)} ns` : "", a: "start", c: "is-num is-strong", f: small ? 11.5 : 12.5, z: 1 });
        if (!i) L.push({ k: "sort", t: "cell", x: G.b0 + w / 2, y, w, h: G.line - 8, r: 3, c: "is-c7 is-f", z: 0.5 });
        else { let x = G.b0; parts.forEach((t, j) => { const wide = t * G.ns; L.push({ k: `h${j}`, t: "cell", x: x + wide / 2, y, w: wide, h: G.line - 8, r: 3, c: `${["is-c7", "is-cur", "is-bad"][j]} is-f`, o: wide ? 1 : 0, z: 0.5 }); x += wide; }); }
      });
      board.draw(L, instant);
      ui.setCaption(words(f.k));
    }
    function words(k) {
      const { groups, direct, size, sums, sort, hash } = S, total = hash.reduce((a, b) => a + b, 0);
      if (k === "start") return `How often do the **${comma(groups)} groups** occur? At the top, we sort the keys. At the bottom, four blocks count them in hash tables.`;
      if (k === "small") return `Every block has a table with ${PLACES} places in its shared memory. Keys that find a place there are counted in this table (green).`;
      if (k === "direct") return `The other keys go directly to the large table, which is ${size <= ROOM ? "still in the L2 cache (blue)" : "partly in the L2 cache (blue) and partly in the memory (red)"}.`;
      if (k === "sum") return `At the end, the blocks add their ${sums} counters to the large table. In the sorted array, we only need the lengths of the pieces.`;
      if (total > sort) return "The large table doesn't fit into the L2 cache any more. In our model, **the sort** is better now, since it moves the keys in order.";
      return direct < N / 10 ? `With so few groups, ${direct ? "nearly " : ""}all keys stay in the shared memory. In our model, **the hash tables** take less time than the sort.` : `${direct > N / 2 ? "Most" : "Many"} keys go directly to the large table, but this table is in the L2 cache. In our model, **the hash tables** are still better.`;
    }
    player = film(fig, make(), 1000, draw, (f) => words(f.k));
    tools(ui).slider("Groups", { min: 2, max: 12, step: 1, value: bits, format: (v) => comma(2 ** v) }, (v) => { bits = v; swap(player, make()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ table-parts */
  /* The same 3,072 pairs go into two equal tables with 1,024 sectors of 4 slots: on the left in random order, and on the right after
     a sweep that sorts them by the part of the table. The L2 cache has room for 128 sectors, and the one that wasn't used for the
     longest time has to leave. All pairs of this example find a slot in their first bucket. */
  register("table-parts", (fig) => {
    const N = 3072, SECTORS = 1024, ROOM = 128, STEP = 96, STEPS = N / STEP, ui = frame(fig, { title: "A large table and a small cache" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 414 : 358, board = new Board(ui, W, H);
    const G = small ? { wide: 414, at: [[8, 0], [8, 211]], top: 20, row: 1.9, table: 89, line: 2.5, chart: 175, high: 24, dot: 1.9 } : { wide: 402, at: [[14, 0], [444, 0]], top: 23, row: 3.1, table: 143, line: 4.1, chart: 289, high: 48, dot: 2.5 }, COL = G.wide / 16, all = [0, 0, W, H];
    const blue = (share) => `color-mix(in srgb, var(--vz-c5) ${share}%, var(--fig))`, tones = range(16, (j) => ramp(j / 15)), slots = new Points(board, all, { palette: [blue(18), blue(62)], size: G.dot, arc: 0 });
    const lines = new Lines(board, [["var(--vz-ok)", 1.1], ["var(--vz-bad)", 1.1]], { fade: 0.05, light: 0.14, order: true }), pairs = new Points(board, all, { palette: [...tones, ...tones.map((c) => `color-mix(in srgb, ${c} 42%, var(--fig))`)], size: G.dot, arc: 0.06 });
    // The pairs: their sectors, and their places in them.
    const r = rng(1), full = new Uint8Array(SECTORS), sector = new Uint16Array(N), nth = new Uint8Array(N);
    for (let i = 0; i < N; ) { const b = firstBucket(Math.floor(2 ** 32 * r()), SECTORS); if (full[b] < 4) { sector[i] = b; nth[i] = full[b]++; i++; } }
    let parts = 16, S = null, player = null;

    const part = (i) => Math.floor((sector[i] * parts) / SECTORS);
    function make() {
      const order = [range(N), range(N).sort((a, b) => part(a) - part(b) || a - b)];
      S = order.map((list) => {
        const place = new Uint16Array(N), hit = new Uint8Array(N), lru = new Map(), inside = [new Uint8Array(SECTORS)], misses = Array(STEPS).fill(0);
        list.forEach((i, q) => {
          const b = sector[i];
          place[i] = q;
          if (lru.delete(b)) hit[i] = 1; else { misses[Math.floor(q / STEP)]++; if (lru.size === ROOM) lru.delete(lru.keys().next().value); }
          lru.set(b, true);
          if (q % STEP === STEP - 1) { const now = new Uint8Array(SECTORS); for (const k of lru.keys()) now[k] = 1; inside.push(now); }
        });
        return { place, hit, inside, misses, sum: misses.reduce((a, b) => a + b, 0) };
      });
      return [{ t: 0, k: "start", hold: 7 }, { t: 0, k: "sweep", hold: 6 }, ...range(STEPS, (s) => ({ t: s + 1, k: "in", hold: s < 2 ? 2 : 1, paper: s === 19 })), { t: STEPS, k: "end", hold: 9 }];
    }
    const inArray = (side, q) => [G.at[side][0] + ((Math.floor(q / 24) + 0.5) * G.wide) / 128, G.at[side][1] + G.top + ((q % 24) + 0.5) * G.row];
    const inTable = (side, b, s) => [G.at[side][0] + (b >> 6) * COL + 0.8 + ((b & 1) * 4 + s + 0.5) * ((COL - 1.6) / 8), G.at[side][1] + G.table + (((b & 63) >> 1) + 0.5) * G.line];
    function draw(f, instant) {
      const L = [], x = new Float32Array(2 * N), y = new Float32Array(2 * N), c = new Float32Array(2 * N), delay = new Float32Array(2 * N), X = new Float32Array(8 * SECTORS), Y = new Float32Array(8 * SECTORS), C = new Float32Array(8 * SECTORS), ends = [], kind = [], from = [], to = [];
      S.forEach(({ place, hit, inside, misses }, side) => {
        const now = inside[f.t], [x0, y0] = G.at[side], base = y0 + G.chart + G.high, wide = G.wide / STEPS;
        for (let b = 0; b < SECTORS; b++) for (let s = 0; s < 4; s++) { const k = 4 * (side * SECTORS + b) + s, p = inTable(side, b, s); X[k] = p[0] / W; Y[k] = p[1] / H; C[k] = now[b]; }
        for (let i = 0; i < N; i++) {
          const q = f.k === "start" ? i : place[i], step = Math.floor(place[i] / STEP), there = step < f.t, k = side * N + i, tone = Math.round((part(i) * 15) / (parts - 1)), p = there ? inTable(side, sector[i], nth[i]) : inArray(side, q);
          x[k] = p[0] / W; y[k] = p[1] / H; c[k] = tone + (there && !now[sector[i]] ? 16 : 0); delay[k] = f.k === "sweep" ? place[i] / N : (place[i] % STEP) / STEP;
          if (f.k === "in" && step === f.t - 1) { const w = 0.3 * delay[k]; ends.push(inArray(side, place[i])[0], y0 + G.top + 24 * G.row + 3, ...p); kind.push(hit[i] ? 0 : 1); from.push(w); to.push(w + 0.5); }
        }
        const to4 = misses.slice(0, f.t).reduce((a, b) => a + b, 0);
        L.push({ k: `t${side}`, t: "text", x: x0, y: y0 + 9, s: side ? "sorted by part first" : "in random order", a: "start", c: "is-strong", f: small ? 12 : 13 }, { k: `m${side}`, t: "text", x: x0 + G.wide, y: y0 + 9, s: `${comma(to4)} to the memory`, a: "end", c: f.t ? "is-bad is-strong" : "", f: small ? 12 : 13 });
        L.push({ k: `a${side}`, t: "area", x: x0 - 4, y: y0 + G.top - 3, w: G.wide + 8, h: 24 * G.row + 6, r: 5, c: "" }, { k: `b${side}`, t: "area", x: x0 - 4, y: y0 + G.table - 4, w: G.wide + 8, h: 32 * G.line + 8, r: 5, c: "is-c5" });
        for (let p = 1; p < parts; p++) L.push({ k: `l${side}-${p}`, t: "line", x: x0 + (p * G.wide) / parts, y: y0 + G.table - 4, x2: x0 + (p * G.wide) / parts, y2: y0 + G.table + 32 * G.line + 4, c: "is-hair" });
        for (let s = 0; s < STEPS; s++) {
          const on = s < f.t, red = on ? (misses[s] / STEP) * G.high : 0, green = on ? G.high - red : 0, X0 = x0 + (s + 0.5) * wide;
          L.push({ k: `r${side}-${s}`, t: "cell", x: X0, y: base - red / 2, w: wide - 1.6, h: red, r: 1.5, c: "is-bad is-f", g: 0, start: [X0, base, wide - 1.6, 0] }, { k: `g${side}-${s}`, t: "cell", x: X0, y: base - red - green / 2, w: wide - 1.6, h: green, r: 1.5, c: "is-ok is-f", g: 0, start: [X0, base, wide - 1.6, 0] });
        }
        L.push({ k: `x${side}`, t: "line", x: x0, y: base + 1.5, x2: x0 + G.wide, y2: base + 1.5, c: "is-grid" }, !small && { k: `xt${side}`, t: "text", x: x0, y: base + 13, s: "one bar for 96 pairs", a: "start", f: 12 });
      });
      slots.set({ x: X, y: Y, c: C }, { instant }); pairs.set({ x, y, c, delay }, { instant, time: f.k === "sweep" ? 1.4 : 0.5 }); lines.set({ ends, kind, from, to });
      board.clock(0); board.clock(1, instant ? 0 : 0.42 / (player ? player.speeds[player.speedIdx] : 1));
      board.draw(L, instant);
      ui.setCaption(words(f.k));
    }
    function words(k) {
      const [a, b] = S.map((s) => Math.round((100 * s.sum) / N));
      if (k === "start") return `The same 3,072 pairs go into two tables with ${parts} parts. The L2 cache only has room for an eighth of a table.`;
      if (k === "sweep") return "On the right, one sweep of a radix sort first brings the pairs into the order of their parts.";
      if (k === "in") return "A pair either finds its sector in the L2 cache (green) or must go to the memory (red). The bright sectors are in the cache at the moment.";
      if (parts < 8) return `In random order, ${a} % of the pairs went to the memory. After the sweep, it's still **${b} %**, since these parts don't fit into the cache.`;
      return `Both tables are the same. In random order, ${a} % of the pairs went to the memory. After the sweep, every sector is only loaded once, which is **${b} %**.`;
    }
    player = film(fig, make(), 460, draw, (f) => words(f.k));
    tools(ui).toggle("Parts", [2, 4, 8, 16].map((p) => [p, String(p)]), parts, (v) => { parts = v; swap(player, make()); });
    if (reduced.matches) player.go(player.frames.findIndex((q) => q.paper), true); else player.playWhenVisible();
  });

  /* --------------------------------------------------------- cuckoo-buckets */
  const bucketOf = (key, choice, buckets) => mix((key + choice * 0x9e3779b9) >>> 0) & (buckets - 1);
  // The bucket that comes after bucket b for this key.
  function after(key, b, buckets) { let c = 0; while (c < 2 && bucketOf(key, c, buckets) !== b) c++; return (c + 1) % 3; }
  // Moves for each insert, counted on the GPU in a table with 2^22 slots: [how full in %, average so far].
  const MOVES = [[50, 0.04], [70, 0.14], [80, 0.24], [90, 0.44], [95, 0.69], [97, 0.90], [98, 1.08], [99, 1.45]];
  /* Two tables with buckets of 4 slots, and three buckets for each key. In the small one, each step is one atomic operation. In the
     large one, the pairs go in until the first one has no place after 500 moves. */
  register("cuckoo-buckets", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, SLOTS = 4096, MOST = 500, LEVELS = 6, SETS = [[21920, 45], [26597, 107], [31438, 5], [39298, 104]];      // random numbers that give clear examples
    let view = "one", set = 0, many = null, look = null, last = null, player = null;
    const ui = frame(fig, { title: "A cuckoo hash table with buckets", tabs: [["one", "One pair after the other"], ["many", "4,096 slots"]], tab: view, onTab: (k) => { view = k; look = null; const list = make(); if (reduced.matches) swap(player, list); else replay(player, list); } });
    const H = small ? [274, 412] : [318, 372], board = new Board(ui, W, H[0]), show = facts(ui.stage);
    const G = small ? { x: 8, step: 25.9, w: 22.5, h: 23, top: 96, dy: 27, hand: 20, chain: 256 } : { x: 14, step: 52, w: 44, h: 28, top: 108, dy: 33, hand: 24, chain: 296 }, X = (b) => G.x + (b + 0.5) * G.step, Y = (s) => G.top + (3 - s + 0.5) * G.dy;
    const F = small ? { x: 8, y: 14, buckets: 32, wide: 12.94, pitch: 2.95, line: 5, dot: 2.5 } : { x: 14, y: 16, buckets: 16, wide: 21.2, pitch: 4.9, line: 5, dot: 3.8 }, box = [0, 0, W, H[1]];
    const empty = new Points(board, box, { palette: ["color-mix(in srgb, var(--vz-c5) 24%, var(--fig))"], size: F.dot * 0.8, arc: 0 }), cloud = new Points(board, box, { palette: range(LEVELS, (l) => ramp(l / (LEVELS - 1))), size: F.dot, arc: 0.1 });
    const GOOD = range(90, (i) => i + 10).filter((key) => new Set(range(3, (c) => bucketOf(key, c, 16))).size === 3);      // keys with three different buckets

    const make = () => (view === "one" ? makeOne() : makeMany());
    function makeOne() {
      const r = rng(SETS[set % SETS.length][0]), table = range(16, () => []), frames = [];
      let sum = 0, moves = 0, chain = [], n = 0, quiet = true;
      const keep = (more) => frames.push({ view: "one", turn: frames.filter((q) => q.k === "new").length + (more.k === "new"), table: table.map((b) => b.map((p) => ({ ...p }))), n, sum, moves, chain: chain.slice(), ...more });
      shuffle(GOOD.slice(), r).slice(0, 56).forEach((key) => {
        let pair = { key, c: 0 }, b = bucketOf(key, 0, 16);
        if (quiet && table[b].length === 4) { quiet = false; chain = []; keep({ k: "start", hand: { ...pair, from: null }, hold: 7 }); }      // the film begins when the first pair has to move
        moves = 0; chain = [key];
        if (!quiet) keep({ k: "new", hand: { ...pair, from: null }, hold: n < 50 ? 4 : 2.4 });
        while (table[b].length === 4) {
          const s = Math.floor(4 * r()), old = table[b][s];
          table[b][s] = pair; moves++; sum++;
          const c = after(old.key, b, 16), next = bucketOf(old.key, c, 16);
          chain.push(old.key);
          keep({ k: "out", by: pair.key, b, s, next, hand: { key: old.key, c, from: b }, hold: 3.6 });
          pair = { key: old.key, c }; b = next;
        }
        table[b].push(pair); n++;
        if (!quiet) keep({ k: "in", b, s: table[b].length - 1, key: pair.key, hold: 2.6 });
      });
      chain = []; keep({ k: "end", ask: table.flat().find((p) => p.c === 2), hold: 8 });
      const best = frames.filter((f) => f.k === "out" && f.moves === 3)[0]; if (best) best.paper = true;
      return frames;
    }
    function makeMany() {
      if (!many || many.set !== set) many = fill();
      return many.stops.map((s, j, a) => ({ view: "many", j, hold: j === 0 ? 5 : j === a.length - 1 ? 9 : s.full >= 95 ? 2.6 : 1.7, paper: s.full === 97 }));
    }
    function fill() {
      const r = rng(SETS[set % SETS.length][1]), buckets = SLOTS / 4, pair = new Int32Array(SLOTS).fill(-1), at = new Int16Array(SLOTS + 1).fill(-1), used = new Uint8Array(buckets), changes = new Uint16Array(SLOTS), keys = range(SLOTS + 1, () => Math.floor(2 ** 32 * r()) >>> 0);
      const list = [...range(18, (i) => 50 + 2.5 * i), 95, 96, 97, 98, 99], stops = [], line = [[0, 0]];
      let sum = 0, longest = 0, left = -1;
      const keep = (n, full) => stops.push({ n, full, at: at.slice(), changes: changes.slice(), sum, longest });
      for (let i = 0; left < 0 && i <= SLOTS; i++) {
        while (list.length && i >= (list[0] / 100) * SLOTS) keep(i, list.shift());
        let now = i, b = bucketOf(keys[i], 0, buckets), moves = 0;
        while (used[b] === 4 && moves < MOST) { const p = 4 * b + Math.floor(4 * r()), old = pair[p]; pair[p] = now; at[now] = p; changes[p]++; at[old] = -1; now = old; moves++; b = bucketOf(keys[old], after(keys[old], b, buckets), buckets); }
        if (used[b] === 4) left = now; else { const p = 4 * b + used[b]++; pair[p] = now; at[now] = p; }
        sum += moves; longest = Math.max(longest, moves);
        if (left >= 0) keep(i, (100 * i) / SLOTS); else if ((i + 1) % 41 === 0) line.push([(100 * (i + 1)) / SLOTS, sum / (i + 1)]);
      }
      return { set, stops, line, left, from: range(SLOTS + 1, () => r()) };
    }
    function draw(f, instant) {
      if (f !== last) look = null;      // a chosen pair is only shown for the present step
      last = f;
      if (f.view === "one") drawOne(f, instant); else drawMany(f, instant);
    }

    function drawOne(f, instant) {
      board.size(W, H[0]); cloud.clear(); empty.clear();
      const L = [], tone = (c) => c / 2, where = new Map(); let shown = f.ask ? { ...f.ask, x: W / 2 } : f.hand && f.k !== "start" ? { ...f.hand, x: f.hand.from == null ? W / 2 : X(f.hand.from) } : null, note = null;
      range(16).forEach((b) => {
        L.push({ k: `b${b}`, t: "area", x: X(b) - G.w / 2 - 2.5, y: G.top - 2, w: G.w + 5, h: 4 * G.dy + 4, r: 7, c: "is-c5" }, { k: `n${b}`, t: "text", x: X(b), y: G.top + 4 * G.dy + (small ? 13 : 16), s: b, c: "is-tick" });
        range(4).forEach((s) => { const p = f.table[b][s]; if (p) where.set(p.key, { ...p, b, s }); else L.push({ k: `e${b}-${s}`, t: "cell", x: X(b), y: Y(s), w: G.w, h: G.h, r: 5, c: "is-slot" }); });
      });
      if (look != null && where.has(look)) { const p = where.get(look); shown = null; note = p; }
      const own = note || shown;
      if (own) range(3).forEach((c) => {
        const b = bucketOf(own.key, c, 16), goal = f.ask && shown ? c <= own.c : c === own.c;
        L.push({ k: `g${c}`, t: "cell", x: X(b), y: G.top - (small ? 13 : 15), w: small ? 16 : 19, h: small ? 16 : 19, r: 9, v: tone(c), s: c + 1, f: small ? 11 : 12, z: 1 }, { k: `r${c}`, t: "cell", x: X(b), y: G.top + 2 * G.dy, w: G.w + 7, h: 4 * G.dy + 6, r: 8, c: "is-cur is-ring", o: goal ? 1 : 0.4, g: goal ? 0.25 : 0 });
        if (shown) L.push({ k: `w${c}`, t: "line", x: shown.x, y: G.hand + G.h / 2 + 1, x2: X(b), y2: G.top - (small ? 22 : 26), v: tone(c), c: goal ? "is-bold" : "is-dash", o: goal ? 1 : 0.6, ...(instant ? {} : { delay: 0.25 }) });
      });
      where.forEach((p, key) => L.push({ k: `p${key}`, t: "cell", x: X(p.b), y: Y(p.s), w: G.w, h: G.h, r: 5, v: tone(p.c), s: key, f: small ? 12 : 14, c: "is-pick", g: 0.05, z: 0.4, time: 0.6, ease: "io", say: `pair with the key ${key}, in bucket ${p.b}` }));
      if (f.hand) L.push({ k: `p${f.hand.key}`, t: "cell", x: f.hand.from == null ? W / 2 : X(f.hand.from), y: G.hand, w: G.w, h: G.h, r: 5, v: tone(f.hand.c), s: f.hand.key, f: small ? 12 : 14, g: 0.4, z: 0.9, time: 0.6, ease: "io", start: [W / 2, -20] });
      if (f.ask && shown) { const p = where.get(f.ask.key); L.push({ k: "ask", t: "cell", x: W / 2, y: G.hand, w: G.w, h: G.h, r: 5, s: f.ask.key, c: "is-cur", f: small ? 12 : 14 }, { k: "found", t: "cell", x: X(p.b), y: Y(p.s), w: G.w + 6, h: G.h + 6, r: 8, c: "is-ok is-ring", g: 0.4, z: 0.8 }); }
      if (f.k === "out" || f.k === "in") L.push({ k: "atom", t: "cell", x: X(f.b), y: Y(f.s), w: G.w + 6, h: G.h + 6, r: 8, c: "is-c0 is-ring", g: 0.5, z: 0.8, ...(instant ? {} : { delay: 0.45 }) });
      // The pairs of this insert, in the order in which they were in the hand.
      if (f.chain.length) {
        const w = small ? 27 : 44, d = small ? 44 : 74, x0 = small ? 74 : 118;
        L.push({ k: "ct", t: "text", x: G.x, y: G.chain, s: "this insert", a: "start", f: small ? 11.5 : 12.5 });
        f.chain.forEach((key, i) => { L.push({ k: `c${i}`, t: "cell", x: x0 + i * d + w / 2, y: G.chain, w, h: small ? 21 : 25, r: 5, s: key, f: small ? 12 : 13, c: i === f.chain.length - 1 && f.k !== "in" ? "is-cur" : "" }); if (i) L.push({ k: `d${i}`, t: "line", x: x0 + (i - 1) * d + w + 3, y: G.chain, x2: x0 + i * d - 4, y2: G.chain, head: 6 }); });
      }
      board.draw(L, instant);
      show([["pairs", `${f.n} of 64`], f.ask ? [small ? "loads" : "loads for this search", f.ask.c + 1] : [small ? "moves" : "moves for this insert", f.moves], [small ? "average" : "moves for each insert, on average", (f.sum / Math.max(1, f.n)).toFixed(2)]]);
      const three = (key) => range(3, (c) => bucketOf(key, c, 16)), name = ["first", "second", "third"];
      if (note) { const q = three(note.key); ui.setCaption(`The pair **${note.key}** is in its ${name[note.c]} bucket. The three possible buckets are ${q[0]}, ${q[1]} and ${q[2]}.`); return; }
      ui.setCaption(say(f));
    }
    // The first insert is told step by step, and all later ones share their captions.
    function say(f) {
      if (f.view === "one") return f.k === "start" ? `Every key has three possible buckets with 4 slots. So far, all ${f.n} pairs are in their first ones (blue).`
        : f.k === "end" ? `A search for **${f.ask.key}** looks at its three buckets one after the other, and finds the key in the last one. No search needs more than three loads.`
        : f.turn > 1 ? (f.moves > 2 ? "This time, a whole chain of pairs must move until one of them finds an empty slot." : "The next pairs are treated in the same way: a pair that has lost its slot goes on to the next one of its three buckets.")
        : f.k === "new" ? `The new pair has the key **${f.hand.key}** and goes to the first of its three buckets.`
        : f.k === "in" ? `In bucket ${f.b}, **${f.key}** finds an empty slot and can stay. This insert took ${plural(f.moves, "move")}.`
        : f.moves > 1 ? `Bucket ${f.b} is full as well, and **${f.by}** takes the place of ${f.hand.key}.` : `Bucket ${f.b} is already full. The new pair therefore takes the place of **${f.hand.key}**, which must go on to its next bucket.`;
      const { full } = many.stops[f.j];
      return f.j === many.stops.length - 1 ? `At ${full.toFixed(1)} %, a pair still has no place after 500 moves. We now need other hash functions or a larger table.`
        : full < 60 ? "This table is larger. Until it's about 60 % full, nearly all pairs find an empty slot in their first bucket."
        : full <= 95 ? "The fuller the table is, the more pairs must move. But up to 95 %, an insert takes **less than one move** on average."
        : "Now a new pair sends many others through the table, and the average **goes up steeply**.";
    }

    const inField = (p) => { const b = p >> 2, col = b % F.buckets; return [F.x + col * F.wide + ((p & 3) + 0.5) * F.pitch, F.y + (Math.floor(b / F.buckets) + 0.5) * F.line]; };
    const level = (n) => (n < 3 ? n : n < 5 ? 3 : n < 9 ? 4 : 5), NAMES = ["never", "1", "2", "3–4", "5–8", "more"];
    function drawMany(f, instant) {
      board.size(W, H[1]);
      const { at, changes, n, full, sum, longest } = many.stops[f.j], L = [], over = f.j === many.stops.length - 1, x = new Float32Array(SLOTS + 1), y = new Float32Array(SLOTS + 1), c = new Float32Array(SLOTS + 1), size = new Float32Array(SLOTS + 1), ex = new Float32Array(SLOTS), ey = new Float32Array(SLOTS), high = (SLOTS / 4 / F.buckets) * F.line, wide = F.buckets * F.wide;
      for (let p = 0; p < SLOTS; p++) { const q = inField(p); ex[p] = q[0] / W; ey[p] = q[1] / H[1]; }
      for (let i = 0; i <= SLOTS; i++) { const p = at[i], q = p >= 0 ? inField(p) : [F.x + many.from[i] * wide, F.y - 8]; x[i] = q[0] / W; y[i] = q[1] / H[1]; c[i] = p >= 0 ? level(changes[p]) : 0; size[i] = p >= 0 ? 1 : 0; }
      empty.set({ x: ex, y: ey, c: new Float32Array(SLOTS) }, { instant }); cloud.set({ x, y, c, size }, { instant, time: 0.7 });
      L.push({ k: "field", t: "area", x: F.x - 5, y: F.y - 5, w: wide + 9, h: high + 10, r: 6, c: "is-c5" });
      const ly = F.y + high + (small ? 18 : 20), lx = small ? [84, 142, 180, 218, 268, 318] : [92, 148, 184, 220, 268, 316].map((v) => v + 6);
      L.push({ k: "lt", t: "text", x: F.x, y: ly, s: small ? "slot changed:" : "slot changed:", a: "start", f: 12 });
      NAMES.forEach((s, l) => L.push({ k: `ld${l}`, t: "dot", x: lx[l] + 14, y: ly, r: 4, v: l / (LEVELS - 1), g: 0 }, { k: `ln${l}`, t: "text", x: lx[l] + 22, y: ly, s, a: "start", f: 12 }));
      const ax = chart({ ...(small ? { x: 36, y: 238, w: 370, h: 128 } : { x: 436, y: 44, w: 396, h: 276 }), xs: [0, 100], ys: [0, 2], xt: [0, 25, 50, 75, 100], yt: [0, 0.5, 1, 1.5, 2], xf: (v) => `${v} %`, xname: "full slots", yname: "average moves for each insert" });
      const pts = many.line.filter((p) => p[0] <= full + 0.01).map((p) => [ax.X(p[0]), ax.Y(Math.min(2, p[1]))]), now = Math.min(2, sum / Math.max(1, n));
      if (n) pts.push([ax.X((100 * n) / SLOTS), ax.Y(now)]);
      L.push(...ax.shapes, ...MOVES.map(([p, m]) => ({ k: `m${p}`, t: "dot", x: ax.X(p), y: ax.Y(m), r: small ? 3.2 : 4, c: "is-c7", g: 0 })), { k: "mt", t: "text", x: ax.X(small ? 66 : 68), y: ax.Y(small ? 0.62 : 0.5), s: "4.2 million slots on our GPU", a: "end", f: 12 }, { k: "ml", t: "line", x: ax.X(small ? 67 : 69), y: ax.Y(small ? 0.55 : 0.45), x2: ax.X(79), y2: ax.Y(0.3), c: "is-hair" });
      L.push(...curve("own", pts, "is-cur is-bold", { g: 0.1 }), { k: "now", t: "dot", x: pts[pts.length - 1][0], y: pts[pts.length - 1][1], r: small ? 4.5 : 5.5, c: "is-cur is-f", g: 0.4, z: 1 });
      board.draw(L, instant);
      show([["full", `${over ? full.toFixed(1) : full} %`], [small ? "average" : "moves for each insert, on average", (sum / Math.max(1, n)).toFixed(2)], small ? ["longest", longest] : ["longest insert", plural(longest, "move")]]);
      ui.setCaption(say(f));
    }
    player = film(fig, make(), 500, draw, say);
    tools(ui).button("Other keys", () => { set++; look = null; const list = make(); if (reduced.matches) swap(player, list); else replay(player, list); });
    board.pick((k) => { const key = +k.slice(1); player.pause(); look = look === key ? null : key; draw(player.frames[player.i], true); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
