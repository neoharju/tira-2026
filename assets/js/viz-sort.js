/* Figures for Part V, chapter 35: a race of four sorts, the points of an array
   on their way through a radix sort and a quicksort, the write positions in a
   cache, a parallel radix sort, a sort network, the partition with a table, the
   partition in place, a samplesort, and a tournament tree.
   The small examples run the steps of the chapter's C++ code. The times are the
   measurements that the chapter gives. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame, h, reduced } = V;
  const { Board, Points, tools, rng, shuffle, facts, onView, plural, comma, range } = V.kit;

  /* ============================================== a race of four sorts */
  register("sort-race", (fig) => {
    const SORTS = [["std::sort", "c4"], ["std::stable_sort", "c3"], ["quicksort", "c2"], ["radix sort", "c5"]];
    // Milliseconds for one million integers of 32 bits, on one core of our laptop.
    const INPUT = {
      random: ["Random", [51.73, 59.75, 13.0, 5.98], (n, r) => shuffle(range(n), r)],
      sorted: ["Sorted", [7.01, 7.02, 9.51, 6.12], (n) => range(n)],
      reversed: ["Reversed", [4.91, 8.57, 9.51, 6.21], (n) => range(n, (i) => n - 1 - i)],
      equal: ["All equal", [6.73, 7.2, 0.4, 1.87], (n) => range(n, () => n * 0.55)],
      few: ["Four values", [13.55, 19.25, 1.41, 6.84], (n, r) => range(n, () => n * (0.2 + 0.25 * Math.floor(r() * 4)))],
      organ: ["Up, then down", [48.63, 8.34, 10.25, 23.44], (n) => range(n, (i) => (i < n / 2 ? 2 * i : 2 * (n - 1 - i)))],
      runs: ["Sorted runs", [17.6, 10.11, 4.7, 3.54], (n) => range(n, (i) => (i % (n / 6)) * 6)],
      almost: ["Almost sorted", [8.48, 10.7, 10.78, 6.28], (n, r) => { const a = range(n); for (let k = 0; k < 4; k++) { const i = Math.floor(r() * n), j = Math.floor(r() * n); [a[i], a[j]] = [a[j], a[i]]; } return a; }],
      killer: ["Against quicksort", [51.77, 8.61, 9.91, 24.34], (n) => range(n, (i) => (i < n / 2 ? (i % 2 ? n / 2 + i : i) : 2 * (i - n / 2) + 1))],
    };
    const SLOW = 100, N = 120, W = 700, X0 = 8, BW = (W - 2 * X0) / N, LANE = 74, TOP = 14, BAR = 40;
    let kind = "random", timer = 0;
    const ui = frame(fig, { title: "Four ways to sort a million integers" });
    const board = new Board(ui, W, TOP + 4 * LANE, { min: 560 });
    const T = tools(ui);
    T.button("Start the race", () => race(), "is-primary");
    T.toggle("Input", Object.entries(INPUT).map(([k, v]) => [k, v[0]]), kind, (k) => { kind = k; lineUp(); });

    const data = () => { const a = INPUT[kind][2](N, rng(35)); return { a, sorted: [...a].sort((x, y) => x - y) }; };
    const height = (v) => 5 + (BAR - 5) * (v / N);
    const bar = (lane, i, v, more) => { const hh = height(v); return { k: `b${lane}-${i}`, t: "cell", x: X0 + (i + 0.5) * BW, y: TOP + lane * LANE + 22 + BAR - hh / 2, w: BW - 1.1, h: hh, r: 1.6, v: v / N, c: "is-thin bd-flat", ...more }; };
    const names = (extra) => SORTS.flatMap(([name], i) => [
      { k: `n${i}`, t: "text", x: X0, y: TOP + i * LANE + 9, s: name, a: "start", c: `is-strong`, f: 13 },
      extra(i),
    ]);
    // The line under a lane: how far its sort is.
    const track = (lane, x2, more) => ({ k: `f${lane}`, t: "line", x: X0, y: TOP + lane * LANE + 66, x2, y2: TOP + lane * LANE + 66, c: `is-bold is-${SORTS[lane][1]} is-on`, g: 0.9, ...more });
    function lineUp() {
      clearTimeout(timer);
      const { a } = data();
      board.draw([...names((i) => ({ k: `t${i}`, t: "text", x: W - X0, y: TOP + i * LANE + 9, s: "ready", a: "end", c: "is-tick" })), ...SORTS.flatMap((_, lane) => a.map((v, i) => bar(lane, i, v)))]);
      ui.setCaption("The height and the colour of a bar show the size of a value. Each lane stands for a million numbers, and the race is 100 times slower than it was on our laptop.");
    }
    function race() {
      clearTimeout(timer);
      const { sorted } = data(), ms = INPUT[kind][1], order = ms.map((_, i) => i).sort((x, y) => ms[x] - ms[y]);
      const { a } = data();
      board.draw([...names((i) => ({ k: `t${i}`, t: "text", x: W - X0, y: TOP + i * LANE + 9, s: "0.0 ms", a: "end", c: "is-num" })), ...SORTS.flatMap((_, lane) => a.map((v, i) => bar(lane, i, v))), ...SORTS.map((_, lane) => track(lane, X0))], true);
      const T1 = (i) => (ms[i] * SLOW) / 1000;
      board.draw([
        ...names((i) => ({ k: `t${i}`, t: "text", x: W - X0, y: TOP + i * LANE + 9, s: `${ms[i].toFixed(1)} ms`, from: 0, time: T1(i), a: "end", c: "is-num" })),
        ...SORTS.flatMap((_, lane) => sorted.map((v, i) => bar(lane, i, v, { delay: (T1(lane) * (i + 0.5)) / N }))),
        ...SORTS.map((_, lane) => track(lane, W - X0, { time: T1(lane) })),
      ]);
      ui.setCaption("The line under a lane shows how far its sort is.");
      const end = reduced.matches ? 0 : Math.max(...ms.map((_, i) => T1(i))) * 1000 + 300;
      timer = setTimeout(() => ui.setCaption(says(ms, order)), end);
    }
    function says(ms, order) {
      const best = order[0], f = (ms[order[3]] / ms[best]).toFixed(1), name = (i) => `\`${SORTS[i][0].replace("quicksort", "quick_sort").replace("radix sort", "radix_sort")}\``;
      const why = {
        random: "The CPU can't guess how two random numbers compare, so the first two sorts lose most of their time with wrong guesses. The other two don't have to guess.",
        sorted: "On sorted input every guess is right. So a comparison takes almost no time, and the two standard sorts are fast too.",
        reversed: "The guesses are right here too, because the comparisons have the same result again and again.",
        equal: "No value is smaller than the pivot, so the quicksort is finished after one partition. In the radix sort, all keys have the same digits, so it can skip the passes.",
        few: "There are only four different values, so the quicksort is finished after a few partitions.",
        organ: "The values go up and then down, so a merge sort only has to merge two runs. `std::sort` takes the median of three values from the start, the middle and the end, which is a bad pivot here. The radix sort is slower too, and we'll see the reason later in this chapter.",
        runs: "The input consists of sorted runs with only 1,000 different values. So two of the four digits are always zero, and the radix sort can skip two passes. `std::stable_sort` only has to merge the runs.",
        almost: "Only a few values are in the wrong place. Most of the guesses are right, and all four sorts are fast.",
        killer: "This input was made to give bad pivots to a quicksort that takes the median of three values. When the recursion of `std::sort` gets too deep, it changes to heapsort. Our quicksort takes the median of 16 values, and its pivots are still good.",
      }[kind];
      return `${name(best)} is the fastest with **${ms[best].toFixed(1)} ms**, and the slowest sort takes ${f} times as long. ${why}`;
    }
    lineUp();
    onView(fig, () => { if (!reduced.matches) timer = setTimeout(race, 700); }, 0.6);
  });

  /* ============================================== the bitonic network */
  register("bitonic-network", (fig) => {
    /* The steps of the chapter: groups of 2, 4 and 8 become sorted, one group up and the next
       one down, and then the two groups of 8 are merged. A bridge is [a, b, up]: with `up` the
       smaller value goes to the upper wire a, and without it the larger one does. */
    const STEPS = [], AREA = [], N = 16;
    for (let size = 2; size <= N; size *= 2) {
      const first = STEPS.length;
      for (let half = size / 2; half >= 1; half /= 2) STEPS.push(range(N).filter((i) => !(i & half)).map((i) => [i, i + half, Math.floor(i / size) % 2 === 0]));
      AREA.push([first, STEPS.length, size === N ? "merge the two groups of 8" : size === 2 ? "pairs" : `groups of ${size}`, size]);
    }
    const W = 700, X0 = 40, SX = 58, Y0 = 44, SY = 23.5, H = Y0 + N * SY + 22;
    const X = (st) => X0 + 16 + st * SX, Y = (w) => Y0 + w * SY + 6;
    const rand = rng(68);
    let view = "wires", input, states;
    const ui = frame(fig, { title: "A bitonic network for 16 values: 80 comparisons in 10 steps" });
    const board = new Board(ui, W, H, { min: 600 });
    const deal = (bits) => {
      input = bits ? range(N, () => (rand() < 0.5 ? 1 : 0)) : shuffle(range(N, (i) => 3 + i * 6 + Math.floor(rand() * 5)), rand);
      // states[st][wire] = the number of the bead on that wire before step st
      states = [range(N)];
      for (const st of STEPS) {
        const now = [...states[states.length - 1]];
        for (const [a, b, up] of st) if (up ? input[now[a]] > input[now[b]] : input[now[a]] < input[now[b]]) [now[a], now[b]] = [now[b], now[a]];
        states.push(now);
      }
    };
    const tone = (v) => { const lo = Math.min(...input), hi = Math.max(...input); return hi > lo ? (v - lo) / (hi - lo) : 0.5; };
    function draw(at, instant) {
      const list = [];
      AREA.forEach(([a, b, name], i) => {
        // One shaded area for each group: blue goes up, orange goes down.
        const size = AREA[i][3];
        for (let g = 0; g < N / size; g++) list.push({ k: `area${i}-${g}`, t: "area", x: X(a) + 7, y: Y(g * size) - 10, w: (b - a) * SX - 8, h: size * SY - 4, r: 8, c: `is-soft ${g % 2 ? "is-c0" : "is-c5"}` });
        list.push({ k: `an${i}`, t: "text", x: (X(a) + X(b)) / 2, y: Y0 - 26, s: name, c: at > a && at <= b ? "is-cur" : "", f: b - a === 1 ? 10.5 : 12 });
      });
      if (view === "lanes") {
        [0, 1].forEach((r) => {
          list.push({ k: `reg${r}`, t: "area", x: 2, y: Y(8 * r) - 11, w: W - 4, h: 8 * SY - 2, r: 9, c: `is-line is-dash is-${r ? "c0" : "c5"}` });
          list.push({ k: `rn${r}`, t: "text", x: 9, y: Y(8 * r) + 3.5 * SY, s: r ? "b" : "a", c: `is-${r ? "c0" : "c5"}`, a: "start", f: 14 });
        });
      }
      range(N).forEach((w) => list.push({ k: `w${w}`, t: "line", x: X(0) - 16, y: Y(w), x2: X(10) + 16, y2: Y(w), c: "is-hair" }));
      STEPS.forEach((st, k) => st.forEach(([a, b, up]) => {
        // Bridges that overlap stand side by side. The big end of a bridge gets the larger value.
        const half = b - a, on = k === at - 1, swap = on && states[k][a] !== states[at][a];
        const x = X(k) + SX / 2 + (a % half - (half - 1) / 2) * Math.min(9, 40 / half) + 2, c = on ? (swap ? "is-c0" : "is-cur") : "is-c7";
        list.push({ k: `br${k}-${a}`, t: "line", x, y: Y(a), x2: x, y2: Y(b), c: on ? `${c} is-bold is-on` : "is-axis" });
        list.push({ k: `p${k}-${a}`, t: "dot", x, y: Y(a), r: up ? 1.7 : 3.4, c: `${c} is-f` }, { k: `q${k}-${b}`, t: "dot", x, y: Y(b), r: up ? 3.4 : 1.7, c: `${c} is-f` });
      }));
      // The way of each bead so far: one strand of a braid.
      for (let id = 0; id < N; id++) {
        const wires = states.slice(0, at + 1).map((s) => s.indexOf(id));
        for (let k = 1; k <= at; k++) {
          const y0 = Y(wires[k - 1]), y1 = Y(wires[k]), x0 = X(k - 1), x1 = X(k), m = (x0 + x1) / 2;
          list.push({ k: `s${id}-${k}`, t: "path", d: y0 === y1 ? `M${x0} ${y0}L${x1} ${y1}` : `M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}`, v: tone(input[id]), c: "is-bold", o: 0.62, g: 0.12, delay: k === at && !instant ? 0.22 : 0 });
        }
      }
      states[at].forEach((id, w) => list.push({ k: `bead${id}`, t: "dot", x: X(at), y: Y(w), r: 10.2, v: tone(input[id]), s: input[id], f: 10, z: 0.5, g: 0.3 }));
      board.draw(list, instant);
      let cap;
      if (!at) cap = view === "lanes" ? "The wires 0 to 7 are the lanes of one AVX2 register, and the wires 8 to 15 are the lanes of another one. The eight bridges of a step never share a wire, so a few instructions are enough for all of them." : "16 values enter on the left. Two of them meet at each bridge, and the larger one goes on at the end with the big dot. The blue areas sort upwards, and the orange ones downwards.";
      else {
        const st = STEPS[at - 1], swaps = st.filter(([a]) => states[at - 1][a] !== states[at][a]).length, half = st[0][1] - st[0][0], size = AREA.find(([a, b]) => at > a && at <= b)[3];
        const moved = swaps ? `${swaps} of the 8 pairs ${swaps === 1 ? "changes" : "change"} places (orange).` : "No pair has to change places.";
        if (at === STEPS.length) cap = `After ${STEPS.length} steps with ${STEPS.length * 8} comparisons, the values are sorted. The bridges are the same for every input, so the CPU never has to guess.`;
        else if (view === "lanes") cap = half === 8 ? `Step ${at}: the partner of each lane is in the same lane of the other register. So we only need one \`min\` and one \`max\`, and **no shuffle**.` : `Step ${at}: the partner of a lane is ${plural(half, "lane")} away in the same register. **One shuffle** brings the partners together, and then we need \`min\`, \`max\` and a blend. ${half === 4 ? "This shuffle crosses the middle of the register, so it takes 3 cycles." : "This shuffle doesn't cross the middle of the register, so it takes only 1 cycle."}`;
        else if (half === size / 2 && size > 2) cap = `Step ${at}: ${size === N ? "now all 16 values go up and then down. We compare the two halves" : `each group of ${size} goes up and then down. We compare its two halves`}, and after this everything in one half is smaller than everything in the other one. ${moved}`;
        else cap = `Step ${at}: ${size === 2 ? "we sort the pairs, one of them up and the next one down" : `we do the same inside each half, where the partners are ${plural(half, "wire")} apart`}. ${moved}`;
      }
      ui.setCaption(cap);
    }
    deal(false);
    const player = new Player(fig, { frames: range(STEPS.length + 1), interval: 1250, apply: (f, i, instant) => draw(i, instant) });
    const T = tools(ui);
    T.toggle("Show", [["wires", "Wires"], ["lanes", "Two registers"]], view, (k) => { view = k; draw(player.i, false); });
    T.button("New values", () => { deal(false); player.setFrames(range(STEPS.length + 1)); player.play(); });
    T.button("Only zeros and ones", () => { deal(true); player.setFrames(range(STEPS.length + 1)); player.play(); });
    player.playWhenVisible();
  });

  /* ============================ the points of an array while it is sorted */
  register("sort-cloud", (fig, { mode }) => {
    const quick = mode === "quick", N = 1 << 15, TOP = 65536;
    const W = 700, H = quick ? 356 : 372, BOX = [20, quick ? 26 : 42, 660, 304];
    const ui = frame(fig, { title: quick ? "A quicksort with 32,768 points" : "A radix sort with 32,768 points" });
    const board = new Board(ui, W, H);
    const PAL = quick ? ["var(--vz-c5)", "var(--vz-c0)", "var(--vz-ok)", "var(--vz-c1)", "var(--vz-c7)"] : range(16, (d) => V.kit.ramp(d / 15));
    const cloud = new Points(board, BOX, { palette: PAL, size: 2.1, arc: quick ? 0.12 : 0.3 });
    const show = facts(ui.stage);
    const rand = rng(quick ? 1962 : 1887);
    const key = Float64Array.from({ length: N }, () => Math.floor(rand() * TOP));
    const X = (i) => BOX[0] + (BOX[2] * i) / N, Y = (v) => BOX[1] + BOX[3] * (1 - v / TOP);
    const y = Float32Array.from(key, (v) => 1 - (v + 0.5) / TOP);
    const axes = [
      { k: "ax", t: "text", x: W / 2, y: H - 10, s: "place in the array", c: "is-tick" },
      { k: "ay", t: "text", x: BOX[0], y: 11, s: "value", c: "is-tick", a: "start" },
    ];

    function radixFrames() {
      const frames = [], digit = (v, p) => (v >> (4 * p)) & 15;
      let order = Uint32Array.from({ length: N }, (_, i) => i);
      const at = (o) => { const x = new Float32Array(N); o.forEach((id, i) => { x[id] = (i + 0.5) / N; }); return x; };
      const names = ["lowest", "second", "third", "highest"];
      for (let p = 0; p < 4; p++) {
        const c = Uint8Array.from(key, (v) => digit(v, p)), x = at(order);
        frames.push({ x, c, bins: null, pass: p, cap: p ? `Now the colour shows the **${names[p]} digit**. ${p < 3 ? "The points are still in the same places, and their colours are mixed." : "All points of a line have the same colour."}` : "Each point is a key. From left to right we see its place in the array, and its height is the value. A key has 4 digits of 4 bits, and the colour shows the **lowest digit**." });
        const next = new Uint32Array(N), start = new Uint32Array(17);
        for (const id of order) start[digit(key[id], p) + 1]++;
        for (let d = 0; d < 16; d++) start[d + 1] += start[d];
        const bins = [...start], put = Uint32Array.from(start);
        order.forEach((id) => { next[put[digit(key[id], p)]++] = id; });
        const delay = new Float32Array(N);
        order.forEach((id, i) => { delay[id] = i / N; });
        order = next;
        frames.push({ x: at(order), c, delay, bins, pass: p + 1, cap: [
          "After **pass 1**, the points are sorted by their lowest digit, so the colours are in order. The heights still look random, because the lowest digit says almost nothing about the value.",
          "After **pass 2**, the points are sorted by their two lowest digits, but we can't see this in the picture yet.",
          "After **pass 3**, there are sixteen faint lines above each other. The points of a line have the same highest digit, and they're already in the right order.",
          "**Pass 4** puts the sixteen lines one behind the other, and the array is sorted. We never compared two keys with each other.",
        ][p] });
      }
      return frames;
    }
    function quickFrames(bad) {
      const frames = [], LIMIT = 2 * Math.log2(N);
      let order = Uint32Array.from({ length: N }, (_, i) => i), blocks = [[0, N]], c = new Uint8Array(N).fill(4), sorted = 0;
      const at = (o) => { const x = new Float32Array(N); o.forEach((id, i) => { x[id] = (i + 0.5) / N; }); return x; };
      const boxes = () => blocks.filter(([a, b]) => b - a > N / 90).map(([a, b]) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) { const v = key[order[i]]; if (v < lo) lo = v; if (v > hi) hi = v; } return [a, b, lo, hi]; });
      frames.push({ x: at(order), c: c.slice(), boxes: boxes(), depth: 0, sorted: 0, open: 1, cap: "This is the same kind of picture for a quicksort. At the start, the array is one block of random values." });
      for (let depth = 1; blocks.length; depth++) {
        const next = order.slice(), rest = [];
        const heap = depth > LIMIT;
        for (const [a, b] of blocks) {
          const part = order.subarray(a, b);
          if (heap || b - a <= 16) { const q = Array.from(part).sort((i, j) => key[i] - key[j]); q.forEach((id, i) => { next[a + i] = id; c[id] = heap && b - a > 16 ? 3 : 2; }); sorted += b - a; continue; }
          const q = Array.from({ length: 16 }, (_, i) => key[part[Math.floor(((i + 0.5) * (b - a)) / 16)]]).sort((i, j) => i - j);
          const pivot = bad ? Float64Array.from(part, (id) => key[id]).sort()[Math.floor((b - a) * 0.06)] : q[8];
          let k = a;
          for (const id of part) if (key[id] < pivot) { next[k++] = id; c[id] = 0; }
          const m = k;
          for (const id of part) if (key[id] >= pivot) { next[k++] = id; c[id] = 1; }
          if (m === a) { const same = Array.from(part).sort((i, j) => key[i] - key[j]); same.forEach((id, i) => { next[a + i] = id; c[id] = 2; }); sorted += b - a; continue; }
          rest.push([a, m], [m, b]);
        }
        order = next;
        blocks = rest;
        const now = Math.round((100 * sorted) / N);
        const cap = heap ? `The recursion is deeper than 2 log₂ n = ${LIMIT} levels, so the pivots are bad. **Introsort** stops here and sorts the rest with heapsort (turquoise). This is slower than a good quicksort, but it's never quadratic.`
          : bad ? (depth === 1 ? "This is a bad pivot, because only 6 % of the values are smaller. The partition has read the whole array, and the block on the right is almost as large as before." : `Level ${depth}: each partition reads its whole block, but it cuts off only a thin slice. ${now ? `${now} % of the values are sorted.` : "Nothing is sorted yet."}`)
          : depth === 1 ? "After **one partition**, all values below the pivot are on the left (blue), and all the others are on the right (orange). From now on, no value crosses this border."
          : !blocks.length ? "All points are on the diagonal, so the array is sorted. In the end every block had at most 16 values, and the **network** sorted it."
          : `Level ${depth}: each block splits again${now ? `. The network has sorted the blocks with at most 16 values (green), and these are ${now === 100 ? "almost all of the values" : `${now} % of all values`}` : ", and the steps of the staircase get smaller"}.`;
        frames.push({ x: at(order), c: c.slice(), boxes: boxes(), depth, sorted: now, open: blocks.length, cap });
      }
      return frames;
    }
    function draw(f, i, instant) {
      const list = [...axes];
      if (f.bins) f.bins.slice(0, 16).forEach((b, d) => {
        if (d) list.push({ k: `l${d}`, t: "line", x: X(b), y: BOX[1] - 4, x2: X(b), y2: BOX[1] + BOX[3] + 4, c: "is-hair is-dash" });
        list.push({ k: `d${d}`, t: "text", x: X((b + f.bins[d + 1]) / 2), y: 27, s: d.toString(16).toUpperCase(), c: "is-code", f: 12 });
      });
      if (f.boxes) f.boxes.forEach(([a, b, lo, hi]) => list.push({ k: `b${a}`, t: "area", x: X(a), y: Y(hi) - 1, w: X(b) - X(a), h: Y(lo) - Y(hi) + 2, r: 3, c: "is-line" }));
      board.draw(list, instant);
      cloud.set({ x: f.x, y, c: f.c, delay: f.delay }, { time: quick ? 1.15 : f.delay ? 1.9 : 0.5, instant: instant || !i });
      show(quick ? [["depth of the recursion", f.depth], ["blocks that are not sorted", comma(f.open)], ["sorted", `${f.sorted} %`, f.sorted === 100 ? "is-ok" : ""]] : [["passes", `${f.pass} of 4`], ["comparisons between keys", 0, "is-ok"]]);
      ui.setCaption(f.cap);
    }
    const player = new Player(fig, { frames: quick ? quickFrames(false) : radixFrames(), interval: quick ? 1700 : 2300, apply: draw });
    if (quick) tools(ui).toggle("Pivot", [["good", "The median of 16"], ["bad", "A bad pivot"]], "good", (k) => { player.setFrames(quickFrames(k === "bad")); player.play(); });
    player.playWhenVisible(800, 0.6);
  });

  /* ============================================ write positions in a cache */
  register("write-streams", (fig) => {
    const SETS = 64, WAYS = 8, BINS = 256;
    const MODE = {
      equal: ["Equal bins", 95, "is-bad"], random: ["Random sizes", 26, "is-ok"], buffer: ["Equal bins, with buffers", 42, ""],
    };
    const W = 700, C = 10.2, X0 = (W - SETS * C) / 2, Y0 = 236, H = Y0 + WAYS * C + 30;
    let kind = "equal";
    const ui = frame(fig, { title: "256 write positions, and the 64 sets of an L1 cache" });
    const board = new Board(ui, W, H, { min: 560 });
    const show = facts(ui.stage);
    const rand = rng(256);
    // Where do the bins start? As numbers of cache lines.
    const starts = { equal: range(BINS, (i) => i * 2048), random: [], buffer: range(BINS, (i) => i) };
    { let at = 0; for (let i = 0; i < BINS; i++) { starts.random.push(at); at += 1900 + Math.floor(rand() * 300); } }
    /* A model of the cache: 64 sets of 8 lines, and the line that waited longest goes out.
       32,768 items of 8 bytes go to random bins. Returns the lines that were loaded for 1000 items. */
    function misses(k) {
      const sets = range(SETS, () => []), count = new Uint32Array(BINS), r = rng(7), n = 32768;
      let miss = 0;
      const touch = (line) => { const q = sets[line % SETS], i = q.indexOf(line); if (i >= 0) q.splice(i, 1); else { miss++; if (q.length === WAYS) q.shift(); } q.push(line); };
      for (let i = 0; i < n; i++) {
        const b = Math.floor(r() * BINS), c = count[b]++;
        if (k === "buffer") { touch(1e7 + b); if (c % 8 === 7) touch(starts.equal[b] + (c >> 3)); } else touch(starts[k][b] + (c >> 3));
      }
      return Math.round((1000 * miss) / n);
    }
    const missed = Object.fromEntries(Object.keys(MODE).map((k) => [k, misses(k)]));
    const lines = [...range(SETS + 1, (c) => [X0 + c * C, Y0, X0 + c * C, Y0 + WAYS * C]), ...range(WAYS + 1, (r) => [X0, Y0 + r * C, X0 + SETS * C, Y0 + r * C])].map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join("");
    function draw(instant) {
      const load = new Array(SETS).fill(0), over = {}, list = [];
      const hot = kind === "equal" ? 26 : -1;
      if (hot >= 0) list.push({ k: "hot", t: "area", x: X0 + hot * C, y: Y0, w: C, h: WAYS * C, r: 2, c: "is-bad" });
      list.push({ k: "grid", t: "path", d: lines, c: "is-hair is-axis" });
      list.push({ k: "tn", t: "text", x: X0, y: H - 12, s: "set 0", c: "is-tick", a: "start" }, { k: "te", t: "text", x: X0 + SETS * C, y: H - 12, s: "set 63", c: "is-tick", a: "end" }, { k: "tm", t: "text", x: W / 2, y: H - 12, s: "each set has room for 8 lines", c: "is-tick" });
      const place = range(BINS, (i) => { const set = kind === "equal" ? hot : starts[kind][i] % SETS; return [set, load[set]++]; });
      let out = 0;
      const heap = [];   // the places of the pile above the full column: each row has one ball less
      for (let r = 0; r < 22; r++) for (let c = 0; c < 22 - r; c++) heap.push([hot + 0.5 + Math.ceil(c / 2) * (c % 2 ? 1 : -1) + (r % 2 ? 0 : 0.5), 0.87 * r]);
      place.forEach(([set, n], i) => {
        const inside = n < WAYS;
        if (!inside) over[set] = (over[set] || 0) + 1;
        const [gx, gy] = inside ? [set + 0.5, WAYS - n - 0.5] : kind === "equal" ? [heap[out][0], -heap[out++][1] - 0.7] : [set + 0.5, WAYS - n - 0.7];
        list.push({ k: `p${i}`, t: "dot", x: X0 + gx * C, y: Y0 + gy * C, r: 4.3, v: i / (BINS - 1), delay: instant ? 0 : rand() * 0.45, g: inside ? 0.12 : 0.05, z: inside ? 0.2 : 0.5 });
      });
      const waits = Object.values(over).reduce((a, b) => a + b, 0);
      if (kind === "equal") list.push({ k: "say", t: "text", x: X0 + (hot + 15) * C, y: Y0 - 110, s: `${BINS - WAYS} lines have no place`, c: "is-bad is-strong", a: "start", f: 14 });
      board.draw(list, instant);
      const [, ms, cls] = MODE[kind];
      show([["write positions that fit", BINS - waits, waits ? "is-bad" : "is-ok"], ["lines loaded for 1000 items, in this model", missed[kind], missed[kind] > 400 ? "is-bad" : "is-ok"], ["measured, 4 million items", `${ms} ms`, cls]]);
      ui.setCaption({
        equal: "All bins have the same size, so the places where we write are exactly 128 KB apart, and the middle bits of their addresses are the same. All 256 lines belong to **one set**, which has room for only 8. The other 63 sets stay empty. This took **95 ms**.",
        random: "The bins of random keys have slightly different sizes, so the places are spread over all of the sets, with about 4 in each. This took **26 ms**, for the same number of instructions.",
        buffer: "Each bin has a small buffer, and the 256 buffers are neighbours in memory. Neighbours belong to different sets, so there are exactly 4 lines in each. We only write to a bin when its buffer is full. This took **42 ms**, compared with 98 ms without the buffers.",
      }[kind]);
    }
    tools(ui).toggle("Bins", Object.entries(MODE).map(([k, v]) => [k, v[0]]), kind, (k) => { kind = k; draw(false); });
    draw(true);
  });

  /* ========================================= a radix sort with 3 threads */
  register("radix-threads", (fig) => {
    const P = 3, EACH = 6, N = P * EACH, D = 4, TONE = ["c5", "c0", "c2"];
    const W = 700, H = 372, CW = 34, X0 = (W - N * CW) / 2 + CW / 2, YI = 48, YO = 318, TX = 268, TY = 116, TW = 62, TH = 40;
    const rand = rng(17);
    let digits, frames;
    const ui = frame(fig, { title: "Three threads sort by one digit" });
    const board = new Board(ui, W, H, { min: 600 });
    const inX = (i) => X0 + i * CW + (Math.floor(i / EACH) - 1) * 10;
    function make() {
      digits = range(N, () => Math.floor(rand() * D));
      const counts = range(P, () => new Array(D).fill(0));
      digits.forEach((d, i) => counts[Math.floor(i / EACH)][d]++);
      const start = range(P, () => new Array(D).fill(0)), first = [];
      let sum = 0;
      for (let b = 0; b < D; b++) { first.push(sum); for (let u = 0; u < P; u++) { start[u][b] = sum; sum += counts[u][b]; } }
      first.push(N);
      const run = range(P, () => new Array(D).fill(0)), next = start.map((r) => [...r]), place = new Array(N).fill(-1);
      const snap = (o) => ({ counts: run.map((r) => [...r]), next: next.map((r) => [...r]), place: [...place], first, ...o });
      frames = [snap({ phase: "in", cap: "The array is split into three parts, one for each thread. The number in a cell is the digit of an item, and the colour shows its thread." })];
      for (let k = 0; k < EACH; k++) {
        for (let u = 0; u < P; u++) run[u][digits[u * EACH + k]]++;
        frames.push(snap({ phase: "count", at: k, cap: k ? `All three threads count at the same time, each in its own row of the table.` : "First, the threads **count** their digits. Each of them reads its first item and adds 1 to the counter of this digit. Each thread has its own row in the table, so nobody has to wait." }));
      }
      for (let b = 0; b < D; b++) frames.push(snap({ phase: "sum", at: b, cap: b === 0 ? `Next, we compute a **prefix sum** over the table, bin by bin, and inside a bin thread by thread. Now a cell says where its thread starts to write. Thread 0 writes its zeros from place 0 on, and thread 1 writes its zeros behind them, from place ${start[1][0]} on.` : `For bin ${b}, the sum goes on from the last cell of the column before it, so all ${b - 1}s come before all ${b}s.` }));
      for (let k = 0; k < EACH; k++) {
        const from = [];
        for (let u = 0; u < P; u++) { const i = u * EACH + k, d = digits[i]; place[i] = next[u][d]++; from.push(place[i]); }
        frames.push(snap({ phase: "move", at: k, cap: k === EACH - 1 ? `All ${N} items are in the output. In each bin, the items of thread 0 come first, then those of thread 1, and then those of thread 2, so the sort is stable.` : `Now the threads **move** their items at the same time. Each of them reads the next place from its own cells, which gives ${from[0]}, ${from[1]} and ${from[2]} this time. No two threads ever write to the same place.` }));
      }
    }
    function draw(f, _, instant) {
      const list = [], sums = f.phase === "sum" || f.phase === "move";
      const col = f.phase === "sum" ? f.at : f.phase === "move" ? D : -1;
      list.push({ k: "t1", t: "text", x: W / 2, y: 14, s: "the array", c: "" }, { k: "t2", t: "text", x: W / 2, y: H - 10, s: "the output", c: "" });
      for (let u = 0; u < P; u++) {
        list.push({ k: `part${u}`, t: "area", x: inX(u * EACH) - CW / 2 - 3, y: YI - 21, w: EACH * CW + 5, h: 42, r: 9, c: `is-${TONE[u]}` });
        list.push({ k: `th${u}`, t: "text", x: TX - 48, y: TY + 26 + u * TH, s: `thread ${u}`, a: "end", c: `is-${TONE[u]} is-strong` });
      }
      range(N).forEach((i) => list.push({ k: `s${i}`, t: "cell", x: X0 + i * CW, y: YO, w: CW - 5, h: 30, c: "is-slot bd-flat" }));
      if (f.phase !== "in" && f.phase !== "count") f.first.slice(0, D).forEach((a, b) => {
        const z = f.first[b + 1];
        if (z > a && b <= col) list.push({ k: `bin${b}`, t: "text", x: X0 + ((a + z - 1) / 2) * CW, y: YO + 26, s: `bin ${b}`, c: "is-tick" });
        if (b && b <= col) list.push({ k: `cut${b}`, t: "line", x: X0 + (a - 0.5) * CW, y: YO - 22, x2: X0 + (a - 0.5) * CW, y2: YO + 22, c: "is-dash" });
      });
      range(D).forEach((b) => list.push({ k: `h${b}`, t: "text", x: TX + b * TW, y: TY - 2, s: `digit ${b}`, c: b === col ? "is-cur" : "is-tick" }));
      list.push({ k: "what", t: "text", x: TX + D * TW - 14, y: TY + 26 + TH, s: f.phase === "in" || f.phase === "count" ? "how many?" : f.phase === "sum" && col < D - 1 ? "where do they start?" : "the next place", a: "start", c: "" });
      if (f.phase === "sum") {   // the walk through the table
        const x = TX + col * TW;
        list.push({ k: "walk", t: "line", x: x - TW / 2 + 4, y: TY + 12, x2: x - TW / 2 + 4, y2: TY + 26 + 2 * TH + 14, c: "is-cur is-bold is-on" });
      }
      for (let u = 0; u < P; u++) for (let b = 0; b < D; b++) {
        const done = sums && b <= col, hot = (f.phase === "count" && digits[u * EACH + f.at] === b) || (f.phase === "move" && digits[u * EACH + f.at] === b) || (f.phase === "sum" && b === col);
        list.push({ k: `c${u}-${b}`, t: "cell", x: TX + b * TW, y: TY + 26 + u * TH, w: TW - 9, h: TH - 9, r: 7, s: done ? f.next[u][b] : f.counts[u][b], f: 14, c: `is-mono ${done ? `is-${TONE[u]}` : ""} ${hot ? "is-on is-thick" : ""} ${!done && !f.counts[u][b] ? "is-slot" : ""}`, delay: f.phase === "sum" && b === col && !instant ? u * 0.22 : 0 });
      }
      range(N).forEach((i) => {
        const u = Math.floor(i / EACH), gone = f.place[i] >= 0, now = (f.phase === "count" || f.phase === "move") && i % EACH === f.at;
        if (gone) list.push({ k: `g${i}`, t: "cell", x: inX(i), y: YI, w: CW - 6, h: 30, c: "is-ghost", o: 0.5 });
        list.push({ k: `i${i}`, t: "cell", x: gone ? X0 + f.place[i] * CW : inX(i), y: gone ? YO : YI, w: CW - 6, h: 30, s: digits[i], f: 14, c: `is-mono is-${TONE[u]} ${gone ? "is-f" : ""} ${now ? "is-on" : ""}`, z: now ? 0.7 : 0.2 });
      });
      board.draw(list, instant);
      ui.setCaption(f.cap);
    }
    make();
    const player = new Player(fig, { frames, interval: 1300, apply: draw });
    tools(ui).button("New digits", () => { make(); player.setFrames(frames); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================= a partition from a table */
  register("partition-table", (fig) => {
    const PIVOT = 50, OUT = 24, DONE_L = 3, DONE_R = 5;
    const CODE = `const __m256i v = _mm256_loadu_si256((const __m256i*)(in + i));
const __m256i is_small = _mm256_cmpgt_epi32(pivots, v);
const int mask = _mm256_movemask_ps(_mm256_castsi256_ps(is_small));
const __m256i w = _mm256_permutevar8x32_epi32(v, patterns[mask]);
_mm256_storeu_si256((__m256i*)(out + left), w);
_mm256_storeu_si256((__m256i*)(out + right - 8), w);
left += std::popcount(unsigned(mask));
right -= 8 - std::popcount(unsigned(mask));`;
    const W = 700, H = 330, CW = 50, X0 = 176, OW = 27, OX = (W - OUT * OW) / 2 + OW / 2, YV = 30, YB = 70, YT = 116, YW = 164, YO = 246;
    const rand = rng(8);
    let v, frames, old;
    const ui = frame(fig, { title: "A partition of 8 values with a table", split: true });
    const board = new Board(ui, W, H, { min: 600 });
    const code = new CodePanel(ui.side, CODE, "c++");
    function make() {
      do v = range(8, () => 5 + Math.floor(rand() * 90)); while (v.filter((x) => x < PIVOT).length < 2 || v.filter((x) => x >= PIVOT).length < 2);
      old = [...range(DONE_L, () => 5 + Math.floor(rand() * 40)), ...range(DONE_R, () => 52 + Math.floor(rand() * 44))];
      const bit = v.map((x) => (x < PIVOT ? 1 : 0)), mask = bit.reduce((m, b, i) => m | (b << i), 0), small = bit.reduce((a, b) => a + b, 0);
      const order = [...range(8).filter((i) => bit[i]), ...range(8).filter((i) => !bit[i])];
      const L = DONE_L, R = OUT - DONE_R, base = { bit, mask, small, order, L, R };
      frames = [
        { ...base, at: 0, line: [1], cap: `We have a register with 8 values. The pivot is ${PIVOT}, so the **small** values are blue and the others are orange. In the output, ${DONE_L} small and ${DONE_R} large values are already in their final places, and ${R - L} places are free.` },
        { ...base, at: 1, line: [2], cap: "One comparison tells us for each lane whether its value is smaller than the pivot." },
        { ...base, at: 2, line: [3], cap: `\`movemask\` makes one number from the 8 answers. Lane 0 is the lowest bit, so here the number is **${mask}**. There are only 256 such numbers.` },
        { ...base, at: 3, line: [4], cap: `Row ${mask} of the table was computed in advance. It says that the lanes ${order.slice(0, small).join(", ")} come first, and then the lanes ${order.slice(small).join(", ")}.` },
        { ...base, at: 4, line: [4], cap: "One permute moves all 8 lanes. Now the small values are on the left, and the large ones are on the right." },
        { ...base, at: 5, line: [5], cap: `The first store writes the register at the left end of the free places. The ${small} small values are now in their final places. The others (faint) are rubbish, and a later store will write over them.` },
        { ...base, at: 6, line: [6], cap: `The second store writes the same register at the right end. Here the ${8 - small} large values are in their final places, and the small ones are rubbish.` },
        { ...base, at: 7, line: [7, 8], L: L + small, R: R - (8 - small), cap: `The left end moves by ${small}, and the right end by ${8 - small}. Now only 8 places are free. The two stores of another round would overlap and write **over good values**, so we stop when fewer than 16 values are left, and do the rest one by one.` },
      ];
    }
    function draw(f, _, instant) {
      const list = [], X = (l) => X0 + l * CW, O = (i) => OX + i * OW, tone = (i) => (f.bit[i] ? "c5" : "c0");
      const row = (k, y, s, on) => list.push({ k, t: "text", x: X0 - 44, y, s, a: "end", c: on ? "is-strong" : "", o: on ? 1 : 0.5 });
      row("n1", YV, "v", true); row("n2", YB, "v < pivot", f.at >= 1); row("n3", YT, f.at >= 3 ? `patterns[${f.mask}]` : "the table", f.at >= 3); row("n4", YW, "w", f.at >= 4);
      list.push({ k: "reg", t: "area", x: X(0) - CW / 2 - 2, y: YV - 20, w: 8 * CW + 3, h: 40, r: 10, c: "is-line" });
      if (f.at >= 4) list.push({ k: "reg2", t: "area", x: X(0) - CW / 2 - 2, y: YW - 20, w: 8 * CW + 3, h: 40, r: 10, c: "is-line" });
      for (let i = 0; i < 8; i++) {
        list.push({ k: `v${i}`, t: "cell", x: X(i), y: YV, w: CW - 7, h: 30, s: v[i], f: 14, c: `is-mono is-${tone(i)}`, o: f.at >= 4 ? 0.4 : 1 });
        if (f.at >= 1) list.push({ k: `b${i}`, t: "cell", x: X(i), y: YB, w: 26, h: 24, r: 12, s: f.bit[i], c: `is-mono ${f.bit[i] ? "is-c5 is-f" : "is-slot"}` });
        if (f.at >= 3) list.push({ k: `t${i}`, t: "cell", x: X(i), y: YT, w: CW - 12, h: 26, s: f.order[i], c: `is-mono is-c1 ${f.at === 3 ? "is-on" : ""}` });
      }
      if (f.at >= 2) list.push({ k: "mask", t: "text", x: X(7) + 40, y: YB, s: `= ${f.mask}`, a: "start", c: "is-num", f: 16 });
      if (f.at >= 4) f.order.forEach((src, l) => list.push({ k: `w${src}`, t: "cell", x: X(l), y: YW, w: CW - 7, h: 30, s: v[src], f: 14, c: `is-mono is-${tone(src)}`, z: f.at === 4 ? 0.6 : 0.2 }));
      if (f.at === 4) f.order.forEach((src, l) => list.push({ k: `wire${src}`, t: "line", x: X(src), y: YV + 16, x2: X(l), y2: YW - 16, q: [X(src), YW - 40], c: `is-${tone(src)}`, o: 0.55 }));
      // The output array.
      for (let i = 0; i < OUT; i++) list.push({ k: `o${i}`, t: "cell", x: O(i), y: YO, w: OW - 3, h: 30, r: 5, c: "is-slot bd-flat" });
      old.forEach((x, i) => { const at = i < DONE_L ? i : OUT - DONE_R + (i - DONE_L); list.push({ k: `x${i}`, t: "cell", x: O(at), y: YO, w: OW - 4, h: 28, r: 5, s: x, f: 11, c: `is-mono is-${i < DONE_L ? "c5" : "c0"} is-f` }); });
      const store = (name, at0, good) => f.order.forEach((src, l) => { const fine = good(l); list.push({ k: `${name}${src}`, t: "cell", x: O(at0 + l), y: YO, w: OW - 4, h: 28, r: 5, s: v[src], f: 11, c: `is-mono is-${tone(src)} ${fine ? "is-f" : ""}`, o: fine ? 1 : f.at === 7 ? 0.18 : 0.42, delay: instant ? 0 : l * 0.03 }); });
      if (f.at >= 5) store("l", DONE_L, (l) => l < f.small);
      if (f.at >= 6) store("r", OUT - DONE_R - 8, (l) => l >= f.small);
      const end = (k, i, s, a) => { const x = OX + (i - 0.5) * OW; list.push({ k: `${k}a`, t: "line", x, y: YO + 24, x2: x, y2: YO + 40, c: "is-cur is-bold" }, { k: `${k}t`, t: "text", x: x + (a === "start" ? -2 : 2), y: YO + 52, s, a, c: "is-cur is-code" }); };
      end("L", f.L, "left", "start"); end("R", f.R, "right", "end");
      board.draw(list, instant);
      code.set(f.line);
      ui.setCaption(f.cap);
    }
    make();
    const player = new Player(fig, { frames, interval: 2700, apply: draw });
    tools(ui).button("New values", () => { make(); player.setFrames(frames); });
    player.playWhenVisible();
  });

  /* ============================================== a partition in place */
  register("partition-inplace", (fig) => {
    const N = 48, PIVOT = 50, W = 700, BW = 12.7, X0 = (W - N * BW) / 2, BASE = 306, TOP = 132, MAX = 92, H = 352;
    const rand = rng(2017);
    let v, frames;
    const ui = frame(fig, { title: "A partition without a second array" });
    const board = new Board(ui, W, H, { min: 560 });
    const X = (i) => X0 + (i + 0.5) * BW, REG = { first: X0 + 4, last: W - X0 - 4 - 8 * BW, work: W / 2 - 4 * BW };
    const size = (x) => 8 + (MAX - 8) * (x / 100);
    function make() {
      v = range(N, () => 4 + Math.floor(rand() * 93));
      const at = range(N, (i) => ({ in: "array", i }));   // where is each value?
      let rl = 0, rr = N, wl = 0, wr = N;
      const snap = (o) => frames.push({ at: at.map((q) => ({ ...q })), rl, rr, wl, wr, ...o });
      frames = [];
      snap({ cap: `We have 48 values. The small ones (blue) end below the line of the pivot, and the large ones (orange) go above it. We want to have all of the blue bars on the left, **without a second array**.` });
      for (let k = 0; k < 8; k++) { at[k] = { in: "first", i: k }; at[N - 8 + k] = { in: "last", i: k }; }
      rl = 8; rr = N - 8;
      snap({ cap: "We load the first 8 and the last 8 values into two registers. This gives us 16 free places, 8 on the left and 8 on the right." });
      let round = 0;
      while (rr - rl >= 8) {
        round++;
        const fl = rl - wl, fr = wr - rr, left = fl <= fr, from = left ? rl : rr - 8;
        const who = range(8, (k) => at.findIndex((q) => q.in === "array" && q.i === from + k));
        if (left) rl += 8; else rr -= 8;
        who.forEach((id, k) => { at[id] = { in: "work", i: k }; });
        snap({ side: left ? "left" : "right", from, cap: `Round ${round}: there ${fl === 1 ? "is" : "are"} ${plural(fl, "free place")} on the left and ${fr} on the right${fl === fr ? `. We load 8 values from the **left**, but the other side would also be right` : `, so we load 8 values from the **${left ? "left" : "right"}**, where there are fewer`}. Now both sides have at least 8.` });
        const order = [...who.filter((id) => v[id] < PIVOT), ...who.filter((id) => v[id] >= PIVOT)], small = order.filter((id) => v[id] < PIVOT).length;
        order.forEach((id, k) => { at[id] = { in: "work", i: k }; });
        snap({ cap: small === 0 || small === 8 ? `All 8 values are ${small ? "small" : "large"}, so they can stay in their lanes.` : `The table moves the ${plural(small, "small value")} to the left and the ${plural(8 - small, "large value")} to the right.` });
        order.forEach((id, k) => { at[id] = { in: "array", i: k < small ? wl + k : wr - 8 + k }; });
        wl += small; wr -= 8 - small;
        snap({ cap: `We store the register at both ends. Now ${rl - wl} + ${wr - rr} = ${rl - wl + wr - rr} places are free, as many as before the round.` });
      }
      const rest = range(N).filter((id) => at[id].in !== "array"), order = [...rest.filter((id) => v[id] < PIVOT), ...rest.filter((id) => v[id] >= PIVOT)];
      order.forEach((id, k) => { at[id] = { in: "array", i: wl + k }; });
      const cut = wl + order.filter((id) => v[id] < PIVOT).length;
      wl = rl = cut; wr = rr = cut;
      snap({ end: cut, cap: `The 16 values that we took out at the start go into the last 16 free places. Now the partition is complete, with ${cut} small values and ${N - cut} large ones.` });
    }
    function draw(f, i, instant) {
      const list = [];
      for (const [k, name] of [["first", "the first 8"], ["work", "the register of this round"], ["last", "the last 8"]]) {
        const busy = f.at.some((q) => q.in === k);
        list.push({ k: `r${k}`, t: "area", x: REG[k] - 4, y: TOP - MAX - 8, w: 8 * BW + 8, h: MAX + 14, r: 9, c: busy ? (k === "work" ? "is-cur" : "is-c1") : "is-line is-dash" });
        list.push({ k: `n${k}`, t: "text", x: REG[k] + 4 * BW, y: TOP - MAX - 20, s: name, c: busy ? (k === "work" ? "is-cur" : "is-c1") : "is-tick" });
      }
      const free = (a) => (a >= f.wl && a < f.rl) || (a >= f.rr && a < f.wr);
      for (let a = 0; a < N; a++) list.push({ k: `s${a}`, t: "area", x: X0 + a * BW + 1, y: free(a) ? BASE - 14 : BASE - 1, w: BW - 2, h: free(a) ? 14 : 1, r: 2, c: free(a) ? "is-ok" : "is-soft" });
      if (f.side) list.push({ k: "frame", t: "area", x: X0 + f.from * BW - 2, y: BASE - MAX - 8, w: 8 * BW + 4, h: MAX + 14, r: 8, c: "is-cur is-line is-dash" });
      list.push({ k: "pivot", t: "line", x: X0 - 4, y: BASE - size(PIVOT), x2: X0 + N * BW + 4, y2: BASE - size(PIVOT), c: "is-hair is-dash" }, { k: "pt", t: "text", x: X0 - 9, y: BASE - size(PIVOT), s: "pivot", a: "end", c: "is-tick" });
      f.at.forEach((q, id) => {
        const hh = size(v[id]), small = v[id] < PIVOT, held = q.in !== "array";
        list.push({ k: `b${id}`, t: "cell", x: held ? REG[q.in] + (q.i + 0.5) * BW : X(q.i), y: (held ? TOP : BASE) - hh / 2, w: BW - 2.6, h: hh, r: 3, c: `is-${small ? "c5" : "c0"} is-f`, delay: instant ? 0 : (q.i % 8) * 0.025, z: held ? 0.6 : 0.2, g: held ? 0.3 : 0.12 });
      });
      const done = f.end != null;
      list.push({ k: "fl", t: "text", x: X0, y: BASE + 24, s: done ? "small values" : `free on the left: ${f.rl - f.wl}`, a: "start", c: done ? "is-c5 is-strong" : "is-ok is-strong" });
      list.push({ k: "fr", t: "text", x: X0 + N * BW, y: BASE + 24, s: done ? "large values" : `free on the right: ${f.wr - f.rr}`, a: "end", c: done ? "is-c0 is-strong" : "is-ok is-strong" });
      if (!done) list.push({ k: "fu", t: "text", x: W / 2, y: BASE + 24, s: `not read yet: ${f.rr - f.rl}`, c: "is-tick" });
      board.draw(list, instant);
      ui.setCaption(f.cap);
    }
    make();
    const player = new Player(fig, { frames, interval: 1900, apply: draw });
    tools(ui).button("New values", () => { make(); player.setFrames(frames); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ a samplesort with threads */
  register("samplesort-threads", (fig) => {
    const N = 1 << 14, BINS = 16;
    const W = 700, BOX = [20, 16, 660, 236], CY = 286;
    let threads = 4, per = 16;
    const ui = frame(fig, { title: "A parallel samplesort with 16 bins" });
    const board = new Board(ui, W, 420, { min: 520 });
    const cloud = new Points(board, BOX, { palette: [...range(BINS, (b) => V.kit.ramp(b / (BINS - 1))), "var(--vz-c7)", "var(--fg)"], size: 2.4, arc: 0.2 });
    const show = facts(ui.stage);
    const rand = rng(2004);
    // Values that are not uniform: two hills. A radix sort would get bins of very different sizes.
    const key = Float32Array.from({ length: N }, () => { const g = (rand() + rand() + rand()) / 3; return rand() < 0.6 ? 0.04 + g * 0.5 : 0.36 + g * 0.6; });
    const y = Float32Array.from(key, (v) => 1 - v);
    let M;
    function make() {
      const r = rng(41 + per), pick = range(per * BINS, () => Math.floor(r() * N)), sample = pick.map((i) => key[i]).sort((a, b) => a - b);
      const split = range(BINS - 1, (b) => sample[(b + 1) * per]);
      const bin = Uint8Array.from(key, (v) => { let b = 0; while (b < BINS - 1 && v > split[b]) b++; return b; });
      const part = (i) => Math.floor((i * threads) / N), size = new Array(BINS).fill(0);
      bin.forEach((b) => size[b]++);
      const first = [0]; size.forEach((n) => first.push(first[first.length - 1] + n));
      const put = first.slice(), x0 = new Float32Array(N), x1 = new Float32Array(N), x2 = new Float32Array(N), sweep = new Float32Array(N), when = new Float32Array(N);
      for (let i = 0; i < N; i++) { x0[i] = (i + 0.5) / N; x1[i] = (put[bin[i]]++ + 0.5) / N; sweep[i] = (i * threads) / N - part(i); }
      const ids = range(N).sort((a, b) => key[a] - key[b]);
      ids.forEach((id, i) => { x2[id] = (i + 0.5) / N; });
      /* The time chart is a model: 4 units for the search and 3 for the move of a value, and
         n log2 n units for the sort of a bin. A thread that is free takes the next bin. */
      const search = (4 * N) / threads, move = (3 * N) / threads, free = new Array(threads).fill(search + move), jobs = [];
      size.forEach((n, b) => { const t = free.indexOf(Math.min(...free)), cost = n * Math.log2(Math.max(2, n)); jobs.push({ b, t, from: free[t], to: free[t] + cost }); free[t] += cost; });
      const end = Math.max(...free);
      jobs.forEach((j) => { j.d = (j.from - search - move) / (end - search - move); });
      for (let i = 0; i < N; i++) when[i] = jobs[bin[i]].d;
      M = { pick: new Set(pick), split, bin, size, first, x0, x1, x2, sweep, when, search, move, jobs, end, idle: free.reduce((a, f) => a + end - f, 0) / (threads * end) };
    }
    const FRAMES = range(6);
    function draw(at, _, instant) {
      const X = (n) => BOX[0] + (BOX[2] * n) / N, Y = (v) => BOX[1] + BOX[3] * (1 - v), list = [], big = Math.max(...M.size), c = new Uint8Array(N), size = new Float32Array(N).fill(1);
      if (at >= 2) M.split.forEach((v, b) => list.push({ k: `s${b}`, t: "line", x: BOX[0] - 6, y: Y(v), x2: BOX[0] + BOX[2] + 6, y2: Y(v), c: "is-hair is-dash", delay: instant || at !== 2 ? 0 : b * 0.04 }));
      if (at >= 4) for (let b = 0; b < BINS; b++) list.push({ k: `b${b}`, t: "area", x: X(M.first[b]), y: Y(b === BINS - 1 ? 1 : M.split[b]), w: X(M.first[b + 1]) - X(M.first[b]), h: Y(b ? M.split[b - 1] : 0) - Y(b === BINS - 1 ? 1 : M.split[b]), r: 2, c: "is-line" });
      for (let t = 1; t < threads; t++) if (at === 3) list.push({ k: `p${t}`, t: "line", x: X((N * t) / threads), y: BOX[1] - 6, x2: X((N * t) / threads), y2: BOX[1] + BOX[3] + 6, c: "is-cur" });
      const RH = Math.min(24, 112 / threads), LX = 86, LW = W - LX - 20, T = (u) => LX + (LW * u) / M.end;
      list.push({ k: "tc", t: "text", x: LX, y: CY - 14, s: "time (a model)", a: "start", c: "is-tick" }, { k: "axis", t: "line", x: LX, y: CY - 4, x2: LX, y2: CY + threads * RH, c: "is-axis" });
      for (let t = 0; t < threads; t++) {
        const yy = CY + (t + 0.5) * RH;
        list.push({ k: `n${t}`, t: "text", x: LX - 10, y: yy, s: `thread ${t}`, a: "end", c: "", f: Math.min(12, RH - 2) });
        const bar = (k, a, b, extra) => list.push({ k, t: "cell", x: (T(a) + T(b)) / 2, y: yy, w: Math.max(1, T(b) - T(a) - 1.5), h: RH - 4, r: 3, f: 10.5, ...extra });
        if (at >= 3) bar(`q${t}`, 0, M.search, { s: "search", c: "is-c5" });
        if (at >= 4) bar(`m${t}`, M.search, M.search + M.move, { s: "move", c: "is-c1" });
        if (at >= 5) M.jobs.filter((j) => j.t === t).forEach((j) => bar(`j${j.b}`, j.from, j.to, { v: j.b / (BINS - 1), s: T(j.to) - T(j.from) > 34 ? `bin ${j.b}` : "", delay: instant ? 0 : j.d * 1.6 }));
      }
      board.draw(list, instant);
      for (let i = 0; i < N; i++) {
        const s = M.pick.has(i);
        c[i] = at >= 3 ? M.bin[i] : at >= 1 && s ? BINS + 1 : BINS;
        size[i] = s && (at === 1 || at === 2) ? 2.6 : at === 1 || at === 2 ? 0.7 : 1;
      }
      const x = at >= 5 ? M.x2 : at >= 4 ? M.x1 : M.x0;
      cloud.set({ x, y, c, size, delay: at === 5 ? M.when : at === 4 ? M.sweep : null }, { time: at === 5 ? 2.6 : at === 4 ? 1.9 : 0.5, instant });
      const ratio = big / (N / BINS);
      show([["values in the sample", comma(per * BINS)], ["the largest bin", `${ratio.toFixed(2)} × the mean`, ratio > 1.6 ? "is-bad" : "is-ok"], ["threads wait", `${Math.round(100 * M.idle)} % of the time`, M.idle > 0.12 ? "is-bad" : ""]]);
      ui.setCaption([
        `An array with ${comma(N)} values, and there are more small ones than large ones. We want to cut them into 16 bins of about the same size, but we don't know yet where the borders have to be.`,
        `We take a **sample** of ${comma(per * BINS)} values from all over the array (white). There are so few of them that we can sort them quickly.`,
        `Every ${per === 1 ? "" : `${per}${per === 2 || per === 32 ? "nd" : "th"} `}value of the sorted sample becomes a border, which is called a **splitter**. The splitters are close together where there are many values.`,
        `${threads === 1 ? "The thread looks for the bin of each value. It searches" : `The ${threads} threads look for the bin of each value. They search`} in a tree of splitters, without branches. The colour shows the bin.`,
        `Then ${threads === 1 ? "the thread moves" : "the threads move"} the values into the bins, with counters and a prefix sum, as in the parallel radix sort. From now on, every value stays in its bin.`,
        `Finally, ${threads === 1 ? "the thread sorts one bin after another" : "each thread sorts a bin and then takes the next one"}. ${ratio > 1.6 ? `One bin is ${ratio.toFixed(1)} times as large as the mean, because the sample was too small.` : M.idle > 0.12 ? `There are only ${BINS} bins, so some of the threads have to wait at the end.` : threads === 1 ? "The bins have slightly different sizes." : "The bins have slightly different sizes, but the threads finish at almost the same time."}`,
      ][at]);
    }
    make();
    const player = new Player(fig, { frames: FRAMES, interval: 2600, apply: draw });
    const T = tools(ui);
    T.slider("Threads", { min: 1, max: 8, value: threads }, (n) => { threads = n; make(); player.setFrames(FRAMES, true); });
    T.slider("Sample for each bin", { min: 0, max: 7, value: 4, format: (e) => String(2 ** e) }, (e) => { per = 2 ** e; make(); player.setFrames(FRAMES, true); });
    player.playWhenVisible(800, 0.5);
  });

  /* ================================================ a tree of losers */
  register("loser-tree", (fig) => {
    const K = 8, LEN = 5, W = 700, H = 424, LY = 278;
    const rand = rng(256);
    let runs, frames;
    const ui = frame(fig, { title: "A loser tree with 8 runs" });
    const board = new Board(ui, W, H, { min: 560 });
    const show = facts(ui.stage);
    const LX = (r) => 62 + r * 82.3;
    // Node 1 is the final; the children of node n are 2n and 2n + 1; the leaf of run r is node 8 + r.
    const node = (n) => { const level = Math.floor(Math.log2(n)), i = n - 2 ** level, span = K / 2 ** level, a = LX(i * span), b = LX((i + 1) * span - 1); return [(a + b) / 2, [106, 164, 222, LY][level]]; };
    function make() {
      const all = shuffle(range(K * LEN, (i) => 2 + i * 2 + (i % 2)), rand);
      runs = range(K, (r) => all.slice(r * LEN, (r + 1) * LEN).sort((a, b) => a - b));
      const pos = new Array(K).fill(0), val = (r) => (pos[r] < LEN ? runs[r][pos[r]] : Infinity), tree = new Array(K).fill(-1), out = [];
      const play = (n) => { if (n >= K) return n - K; const a = play(2 * n), b = play(2 * n + 1), win = val(a) <= val(b) ? a : b; tree[n] = win === a ? b : a; return win; };
      let champion = play(1), mine = 0, heap = 0;
      frames = [];
      const snap = (o) => frames.push({ tree: [...tree], pos: [...pos], champion, out: [...out], mine, heap, ...o });
      snap({ cap: "There are eight sorted runs, and their first values have played a tournament. Each node holds the **loser** of its match. The winner of all matches is at the top, and it's the smallest value." });
      for (let n = 0; n < 17; n++) {
        const r = champion, slow = n < 3;
        out.push([r, pos[r]]);
        pos[r]++;
        const path = []; for (let q = (K + r) >> 1; q >= 1; q >>= 1) path.push(q);
        const next = val(r) === Infinity ? "the value ∞, because this run is empty" : `the value ${val(r)}`;
        if (slow) snap({ champion: -1, moving: [r, K + r], path, cap: `The winner goes to the output, and its run sends ${next}. Only the matches on **one path** can have a new result, and the opponents are already there.` });
        let cur = r;
        path.forEach((q, i) => {
          const other = tree[q];
          mine++; heap += 2;
          const lost = val(other) < val(cur);
          if (lost) { tree[q] = cur; cur = other; }
          const show1 = (x) => (val(x) === Infinity ? "∞" : val(x));
          if (slow && i < path.length - 1) snap({ champion: -1, moving: [cur, q], path, on: q, cap: lost ? `${show1(tree[q])} loses against ${show1(cur)}. So ${show1(tree[q])} stays here, and ${show1(cur)} goes on.` : `${show1(cur)} wins against ${show1(other)}, so it goes on, and ${show1(other)} stays here.` });
        });
        champion = cur;
        snap({ path, cap: slow ? `The new winner is ${val(champion)}. We needed **3 comparisons** for this, one on each level, and the other nodes are the same as before.` : `${out.length} values are in the output, and each of them took 3 comparisons. A heap needs about 6, because it also has to compare the two children on each level.` });
      }
    }
    function draw(f, _, instant) {
      const list = [], path = new Set(f.path || []);
      const leafOn = f.path && f.path.length ? f.path[0] : 0, run = f.out.length && f.path ? f.out[f.out.length - 1][0] : -1;
      for (let n = 1; n < K; n++) for (const c of [2 * n, 2 * n + 1]) {
        const [x, y] = node(n), [a, b] = node(c), on = path.has(n) && (path.has(c) || c === K + run);
        list.push({ k: `e${c}`, t: "line", x: a, y: b - (c >= K ? 0 : 18), x2: x, y2: y + 18, c: on ? "is-cur is-bold is-on" : "" });
      }
      { const [x, y] = node(1); list.push({ k: "etop", t: "line", x, y: y - 18, x2: x, y2: 68, c: path.size ? "is-cur is-bold is-on" : "" }); }
      void leafOn;
      list.push({ k: "wt", t: "text", x: W / 2 + 32, y: 52, s: "the winner", a: "start", c: "" }, { k: "ot", t: "text", x: 10, y: 20, s: "output", a: "start", c: "" }, { k: "rt", t: "text", x: W / 2, y: H - 8, s: "the runs: the next value of each is at the top", c: "is-tick" });
      for (let i = 0; i < 17; i++) list.push({ k: `os${i}`, t: "cell", x: 78 + i * 36.4, y: 20, w: 32, h: 24, r: 6, c: "is-slot bd-flat" });
      list.push({ k: "top", t: "cell", x: W / 2, y: 52, w: 46, h: 32, r: 16, c: "is-slot bd-flat" });
      for (let n = 1; n < K; n++) { const [x, y] = node(n); list.push({ k: `n${n}`, t: "cell", x, y, w: 50, h: 34, r: 9, c: `is-slot bd-flat ${path.has(n) ? "is-cur" : ""}` }); }
      const where = new Map();
      for (let n = 1; n < K; n++) if (f.tree[n] >= 0) where.set(f.tree[n], node(n));
      if (f.champion >= 0) where.set(f.champion, [W / 2, 52]);
      if (f.moving) { const [x, y] = node(f.moving[1]); where.set(f.moving[0], f.moving[1] >= K ? [x, y] : [x + 45, y - 22]); }
      for (let r = 0; r < K; r++) {
        list.push({ k: `leaf${r}`, t: "area", x: LX(r) - 29, y: LY - 19, w: 58, h: 122, r: 9, c: `is-c${r} ${r === run ? "" : "is-soft"}` });
        runs[r].forEach((x, i) => {
          const gone = f.out.findIndex(([a, b]) => a === r && b === i), here = f.pos[r] === i;
          let at = [LX(r), LY + 24 + (i - f.pos[r] - 1) * 22], w = 36, small = true;
          if (gone >= 0) at = [78 + gone * 36.4, 20];
          else if (here) { at = where.get(r) || at; w = 42; small = false; }
          list.push({ k: `v${r}-${i}`, t: "cell", x: at[0], y: at[1], w: gone >= 0 ? 30 : w, h: gone >= 0 ? 22 : small ? 18 : 27, r: 6, s: x, f: small ? 11 : 13, c: `is-mono is-c${r} ${here || gone >= 0 ? "is-f" : ""}`, z: f.moving && f.moving[0] === r && here ? 0.9 : 0.2, g: f.champion === r && here ? 0.8 : 0.1 });
        });
        if (f.pos[r] >= LEN && where.get(r)) list.push({ k: `inf${r}`, t: "cell", x: where.get(r)[0], y: where.get(r)[1], w: 42, h: 27, r: 6, s: "∞", f: 15, c: `is-c${r} is-ghost` });
      }
      board.draw(list, instant);
      show([["values in the output", f.out.length], ["comparisons of this tree", f.mine, "is-ok"], ["comparisons of a heap", f.heap, "is-bad"], ["for each value", "3 against 6"]]);
      ui.setCaption(f.cap);
    }
    make();
    const player = new Player(fig, { frames, interval: 1700, apply: draw });
    tools(ui).button("New runs", () => { make(); player.setFrames(frames); player.play(); });
    player.playWhenVisible();
  });
})();
