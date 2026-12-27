/* Figures for chapter 45: the product of two matrices on a GPU. These chapters are only in English, and their code is only C++.
   The three matrices have the same colours in all figures: a is blue, b is orange and c is green. In a picture with all
   three, a is on the left, b is above c, and c is in the corner between them. So each number of c is where its row of a and
   its column of b meet. The direction k goes to the right in a, and down in b. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Points, Lines, tools, facts, chart, curve, film, replay, swap, comma, plural, range, rng } = V.kit;

  /* All speeds and times of this chapter that the figures show. THEY ARE PROVISIONAL, like the marked numbers in the text of
     the chapter: we'll measure them again, and then this table has to change, and maybe a few words in the captions of
     `product-roof`. Speeds are in billion operations in a second (a multiply-add counts as two operations), and the memory is
     in GB in a second. */
  const MEASURED = {
    memory: 264,             // provisional
    ordinary: 6500,          // provisional: the ordinary units, with floats
    matrix: 26000,           // provisional: the matrix units, with sums as floats
    // The products of the chapter: the speed, and the time in ms if the text has it. All for 4,096 rows and columns except `tiles`.
    floats: [129, 1068],     // provisional: one thread for each number, with floats
    tiles: [3400],           // provisional: tiles of 128 × 128 with floats, for 2,048 rows and columns
    halves: [213, 645],      // provisional: one thread for each number, with halves
    direct: [1850, 74],      // provisional: the matrix units with 16 × 16 sums for each warp
    wmma: [13500],           // provisional: the matrix units with tiles of 128 × 128
    one: [11000, 12.4],      // provisional: tiles of 128 × 256 with one buffer
    two: [14800, 9.3],       // provisional: tiles of 128 × 256 with two buffers
    blocks: [21800, 6.3],    // provisional: blocks of 32 integers with 8 bits, tiles of 128 × 128
    fast: [18200, 7.6],      // provisional: tiles of 256 × 192, two buffers and the order of the lanes
  };

  const narrow = (fig) => fig.clientWidth < 560, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const BLUE = "var(--vz-c5)", ORANGE = "var(--vz-c0)", GREEN = "var(--vz-c2)", mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;

  /* The matrix unit takes 16 × 8 numbers of a and 8 × 8 numbers of b, and gives 16 × 8 sums. This is the lane that has a number
     in its registers (checked with a program). Four neighbouring lanes are a group. Each group has its own hue, and its lanes
     have four steps of brightness. */
  const laneA = (row, col) => 4 * (row % 8) + (col >> 1), laneB = (row, col) => 4 * col + (row >> 1), laneC = laneA;
  const HUES = ["#4f8df5", "#2fb4d8", "#2fbf8a", "#8fc43f", "#eab42c", "#f0853a", "#e34948", "#94a3b8"];
  const laneTone = (l) => mix(HUES[(l >> 2) % 8], [100, 80, 62, 46][l % 4], "var(--vz-node)");

  /* ----------------------------------------------------------- product-cube */
  /* A room with three walls: a is on the left, b on the floor and c at the back. In the space, x is the column j (to the
     right), y is the row i (down) and z is the step e (away from us). A cloud of 4,096 balls shows the chosen points. If there
     are fewer points, several balls share a place, so each change of the choice is a flight. Each ball has a shadow on each
     wall, and it's always below its ball, also during a flight. */
  register("product-cube", (fig) => {
    const N = 16, ALL = N ** 3, GAP = 4.6, LOW = N + GAP, ui = frame(fig, { title: "Multiply-adds and their shadows" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 540 : 430, board = new Board(ui, W, H), show = facts(ui.stage);
    const unit = small ? 11.8 : 12.5, CX = small ? 224 : 246, CY = small ? 195 : 215, ROOM = small ? 360 : 384, FAR = 78, DEPTHS = 6, box = [0, 0, W, H];
    const depth = (c, near, far) => range(DEPTHS, (i) => mix(c, far + ((near - far) * i) / (DEPTHS - 1)));      // from the back to the front
    const wall = new Points(board, box, { palette: [BLUE, ORANGE, GREEN].map((c) => mix(c, 34)), size: small ? 2 : 2.3, arc: 0, ground: true });
    const shadows = [BLUE, ORANGE, GREEN].map((c) => new Points(board, box, { palette: [c], size: small ? 6.2 : 6.6, arc: 0, under: true }));
    const mist = new Points(board, box, { palette: depth("var(--fg-mute)", 62, 26), size: small ? 1.5 : 1.7, arc: 0 });
    const balls = new Points(board, box, { palette: depth("var(--vz-c3)", 100, 66), size: small ? 6.4 : 7, arc: 0 });
    let base = [0.66, 0.42], view = base, side = 1, now = null, lit = new Uint8Array(ALL), turned = false, held = null, near = false, timer = 0, player = null, T = null;
    const still = reduced.matches || !balls.stage;      // no slow turning without motion, or without the renderer

    // From the space into the picture. The camera is on the right and above. The three walls are always in the middle of the picture, and a bit smaller if they need more room.
    const EDGE = [0, N].flatMap((u) => [0, N].flatMap((v) => [[-GAP, u, v], [u, LOW, v], [u, v, LOW]]));
    function camera([yaw, pitch]) {
      const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), mx = (N - GAP) / 2, my = LOW / 2;
      const flat = (x, y, z) => { const X = x - mx, Y = my - y, Z = my - z, r = X * c - Z * s, t = X * s + Z * c, d = Y * sp + t * cp, p = (unit * FAR) / (FAR - d); return [r * p, (t * sp - Y * cp) * p, d]; };
      const ys = EDGE.map((q) => flat(...q)[1]), top = Math.min(...ys), low = Math.max(...ys), fit = Math.min(1, ROOM / (low - top));
      return (x, y, z) => { const q = flat(x, y, z); return [CX + fit * q[0], CY + fit * (q[1] - (top + low) / 2), q[2]]; };
    }
    const gone = (() => { const r = rng(203); return new Uint8Array(ALL).map(() => (r() < 0.4 ? 1 : 0)); })();
    // The chosen points from the back to the front, so that a ball in front covers the ones behind it, and the sizes of their shadows.
    function choose({ i, j, e, holes }) {
      const list = [], a = new Set(), b = new Set(), c = new Set();
      for (let z = e[0] + e[1] - 1; z >= e[0]; z--) for (let y = i[0] + i[1] - 1; y >= i[0]; y--) for (let x = j[0]; x < j[0] + j[1]; x++) {
        if (holes && gone[(z * N + y) * N + x]) continue;
        list.push([x + 0.5, y + 0.5, z + 0.5]); a.add(y * N + z); b.add(z * N + x); c.add(y * N + x);
      }
      if (!list.length) return choose({ i, j, e });      // of a very small box, one point always stays
      return { list, a: a.size, b: b.size, c: c.size, most: Math.sqrt(a.size * b.size * c.size) };
    }

    /* The whole picture. The clouds and the lines go to the present angle, and they need the same time: a cloud moves only
       during the first 65 % of its time. The names stay where they are while the cube turns slowly. */
    function paint(instant, seconds, step) {
      const at = camera(view), rest = camera(base), { list, a, b, c, most } = now.set, m = list.length, L = [];
      const set = (cloud, n, fn, size) => {
        const x = new Float32Array(n), y = new Float32Array(n), c = new Float32Array(n);
        for (let k = 0; k < n; k++) { const q = fn(k); x[k] = q[0] / W; y[k] = q[1] / H; c[k] = q[2]; }
        cloud.set({ x, y, c, size }, { time: seconds / 0.65, instant });
      };
      const tone = (d) => clamp(Math.floor(((d + 14) / 28) * DEPTHS), 0, DEPTHS - 1), goal = (k) => Math.floor((k * m) / ALL), size = new Float32Array(ALL), first = new Uint8Array(ALL);
      for (let k = 0; k < ALL; k++) { first[k] = !k || goal(k) !== goal(k - 1) ? 1 : 0; size[k] = first[k] || (lit[k] && !instant) ? 1 : 0; }      // one ball for each point, and the ones that are leaving
      if (step) lit = first;
      set(wall, 3 * N * N, (k) => { const w = Math.floor(k / 256), u = (k % N) + 0.5, v = Math.floor((k % 256) / N) + 0.5, q = w === 0 ? at(-GAP, v, u) : w === 1 ? at(u, LOW, v) : at(u, v, LOW); return [q[0], q[1], w]; });
      shadows.forEach((cloud, w) => set(cloud, ALL, (k) => { const [x, y, z] = list[goal(k)], q = w === 0 ? at(-GAP, y, z) : w === 1 ? at(x, LOW, z) : at(x, y, LOW); return [q[0], q[1], 0]; }, size));
      set(mist, ALL, (k) => { const q = at((k % N) + 0.5, (Math.floor(k / N) % N) + 0.5, Math.floor(k / 256) + 0.5); return [q[0], q[1], tone(q[2])]; });
      set(balls, ALL, (k) => { const q = at(...list[goal(k)]); return [q[0], q[1], tone(q[2])]; }, size);

      // The frames of the walls, the shadow of the box on each of them, and the rays from the corners of the box.
      const move = { time: seconds, ease: "io" }, line = (k, p, q, c, more) => { const u = at(...p), v = at(...q); L.push({ k, t: "line", x: u[0], y: u[1], x2: v[0], y2: v[1], c, ...move, ...more }); };
      const [y0, y1, x0, x1, z0, z1] = [now.i, now.j, now.e].flatMap(([q, n]) => [q, q + n]), ring = (u, v) => [[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]];
      for (const [name, c, on, from, u, v] of [
        ["a", "is-c5", (z, y) => [-GAP, y, z], (z, y) => [x0, y, z], [z0, z1], [y0, y1]],
        ["b", "is-c0", (x, z) => [x, LOW, z], (x, z) => [x, y1, z], [x0, x1], [z0, z1]],
        ["c", "is-c2", (x, y) => [x, y, LOW], (x, y) => [x, y, z1], [x0, x1], [y0, y1]],
      ]) for (let q = 0; q < 4; q++) {
        const outer = ring([0, N], [0, N]), inner = ring(u, v), p = (q + 1) % 4;
        line(`w${name}${q}`, on(...outer[q]), on(...outer[p]), c, { o: 0.4, w: 1 });
        line(`s${name}${q}`, on(...inner[q]), on(...inner[p]), c, { w: 1.6 });
        line(`r${name}${q}`, from(...inner[q]), on(...inner[q]), c, { w: 0.9, o: 0.55 });
      }
      // A name is outside of its wall, on the line from the middle of the wall through a corner or an edge. So no edge goes through it, at any angle.
      const text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), HALF = N / 2, beside = (k, p, mid, far, s, more) => { const q = rest(...p), o = rest(...mid), u = q[0] - o[0], v = q[1] - o[1], d = far / Math.hypot(u, v); text(k, q[0] + u * d, q[1] + v * d, s, { ...more, ...move }); };
      const far = small ? 11 : 14;
      beside("na", [-GAP, 0, N], [-GAP, HALF, HALF], far, "a", { c: "is-code is-c5", f: 17 }); beside("nb", [N, LOW, 0], [HALF, LOW, HALF], far, "b", { c: "is-code is-c0", f: 17 }); beside("nc", [N, 0, LOW], [HALF, HALF, LOW], far, "c", { c: "is-code is-c2", f: 17 });
      beside("ai", [-GAP, HALF, 0], [-GAP, HALF, HALF], 10, "row i", { a: "end" }); beside("aj", [HALF, LOW, 0], [HALF, LOW, HALF], 16, "column j", { a: "end" }); beside("ae", [N, LOW, HALF], [HALF, LOW, HALF], 14, "step e", { a: "start" });

      // Next to the cube (or below it, on a phone): the shadows, and the number of points together with the largest possible one.
      const X = small ? 126 : 612, Y = small ? 436 : 150, LONG = small ? 236 : 182, STEP = small ? 20 : 33, big = m > 1024 || most > 1024 ? 4096 : 1024, f = small ? 13.4 : 15, w = 0.601 * f, one = m === 1, [i, j, e] = [now.i[0], now.j[0], now.e[0]];
      let x = small ? 215 - 14 * w : 490;
      [[one ? `c[${i}][${j}]` : "c[i][j]", "is-c2"], ["+=", ""], [one ? `a[${i}][${e}]` : "a[i][e]", "is-c5"], ["·", ""], [one ? `b[${e}][${j}]` : "b[e][j]", "is-c0"]].forEach(([s, col], q) => { text(`f${q}`, x, Y - (small ? 26 : 62), s, { a: "start", c: `is-code ${col}`, f }); x += (s.length + 1) * w; });
      const bar = (k, r, name, v, most, col) => {
        const y = Y + r * STEP + (r > 2 ? (small ? 6 : 30) : 0), t = small ? 12 : 15;
        L.push({ k: `t${k}`, t: "area", x: X, y: y - t / 2, w: LONG, h: t, r: 3, c: "is-soft" }, { k: `v${k}`, t: "area", x: X, y: y - t / 2, w: Math.max(1.5, (LONG * v) / most), h: t, r: 3, c: `${col} bd-solid`, start: [X, y - t / 2, 0, t], time: 1, ease: "io" });
        text(`n${k}-`, X - 10, y, name, { a: "end", f: small ? 12.5 : 13 }); text(`m${k}`, X + LONG + 9, y, comma(v), { a: "start", c: "is-num", f: small ? 13 : 14 });
      };
      bar("a", 0, "A: numbers of a", a, N * N, "is-c5"); bar("b", 1, "B: numbers of b", b, N * N, "is-c0"); bar("c", 2, "C: numbers of c", c, N * N, "is-c2");
      bar("p", 3, "points", m, big, "is-c3"); bar("l", 4, "√(A · B · C)", most, big, "is-c7");
      const deg = (r) => Math.round((180 * r) / Math.PI);
      L.push({ k: "hold", t: "area", x: 4, y: 4, w: small ? W - 8 : 452, h: small ? 376 : H - 8, c: "is-soft is-grab", o: 0.01, say: `The cube. We see it from ${deg(view[0])} degrees on the right and ${deg(view[1])} degrees above.` });
      board.draw(L, instant);
      show([["numbers of a and b", comma(a + b)], ["points per number", String(Math.round((100 * m) / (a + b)) / 100)]]);
      ui.setCaption(now.cap || words(now));
      if (T) { T.i.set(now.i[1]); T.j.set(now.j[1]); T.e.set(now.e[1]); T.holes.textContent = now.holes ? "All points" : "Take away 40 %"; }
    }
    function words({ i, j, e, holes, set: { list, a, b, c, most } }) {
      const n = list.length;
      return holes ? `Only ${plural(n, "point")} ${n === 1 ? "is" : "are"} left. Shadows with ${a}, ${b} and ${c} numbers would allow up to ${comma(most)}.` : `A full box of ${i[1]} × ${j[1]} × ${e[1]} has ${plural(n, "point")}. With shadows of ${a}, ${b} and ${c} numbers, more than this is impossible.`;
    }

    // One step of the film, or a change by the reader.
    function draw(f, instant) {
      now = f;
      now.set = now.set || choose(now);
      if (f.view && !turned) base = f.view;
      view = base;
      paint(instant, 1.5, true);
      rock(1600);
    }
    // While nothing else happens, the cube turns a little to the left and to the right, six times. Then it rests, and nothing is drawn any more.
    function rock(wait, turns = 0) {
      clearTimeout(timer);
      if (still || !near || held || turns > 5) return;
      timer = setTimeout(() => { if (document.hidden) { rock(2000, turns); return; } side = -side; view = [base[0] + 0.085 * side, base[1] + 0.02 * side]; paint(false, 6); rock(6100, turns + 1); }, wait);
    }
    const FILM = [
      { i: [5, 1], j: [9, 1], e: [6, 1], view: [0.66, 0.42], hold: 5, cap: "A point stands for one multiply-add. Its three **shadows** on the walls are the numbers of a, b and c that take part in it." },
      { i: [5, 1], j: [9, 1], e: [0, 16], view: [0.8, 0.38], hold: 5, cap: "With one thread for every number of c, a thread computes a line of points. This line has two long shadows, meaning that we load **two numbers** for every multiply-add." },
      { i: [0, 16], j: [0, 16], e: [6, 1], view: [0.52, 0.36], hold: 5, cap: "The opposite is a **plate**: a single step of all the sums. This takes only a few numbers of a and b, but all of the sums must fit into the fast memory." },
      { i: [6, 4], j: [6, 4], e: [0, 16], view: [0.7, 0.42], hold: 5, cap: "This **tile** of c is a compromise between the two. It consists of just as many points as the plate, while only 16 sums must be in the fast memory." },
      { i: [4, 8], j: [4, 8], e: [0, 16], view: [0.62, 0.44], hold: 5, paper: true, cap: "If we double both sides of the tile, the number of points grows by a factor of four, but the shadows on a and b only by two. Every number is now used **twice as often**." },
      { i: [4, 8], j: [4, 8], e: [0, 16], holes: true, view: [0.74, 0.4], hold: 5, cap: "Many of the points are gone, but the shadows **haven't changed**. With shadows of this size, there can never be more points than in the full box." },
    ];
    player = film(fig, FILM, 1000, draw);
    const tool = tools(ui), mine = (change) => { player.touched = true; player.pause(); draw({ i: now.i, j: now.j, e: now.e, holes: now.holes, ...change }, false); }, sized = (n) => [Math.floor((N - n) / 2), n], side3 = (name, key) => tool.slider(name, { min: 1, max: N, value: now[key][1] }, (n) => mine({ [key]: sized(n) }));
    T = { i: side3("Rows", "i"), j: side3("Columns", "j"), e: side3("Steps", "e"), holes: tool.button("Take away 40 %", () => mine({ holes: !now.holes })) };
    T.holes.style.minWidth = "8.6em";      // its two texts have the same width, so the row never breaks in another way
    board.drag((k, x, y, phase) => {
      if (phase === "start") { held = [x, y, ...view]; clearTimeout(timer); player.touched = true; player.pause(); return; }
      if (phase === "end") { held = null; rock(1500); return; }
      turned = true;
      base = view = [clamp(held[2] - (x - held[0]) * 0.006, 0.12, 1.34), clamp(held[3] + (y - held[1]) * 0.005, 0.08, 1.1)];
      paint(true, 0);
    });
    new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; if (near) rock(1600); else clearTimeout(timer); }).observe(fig);
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- tile-loads */
  /* A product of 64 × 64 × 64 with tiles of T × T sums. The numbers of a step fly from a and b into two small tiles. They have
     the same arrangement as the matrices, so the sums of the block are again in the corner. */
  register("tile-loads", (fig) => {
    const N = 64, DEEP = 16, STEPS = N / DEEP, SIZES = [1, 8, 16, 32], ui = frame(fig, { title: "The loads of a product with tiles" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 544 : 430, board = new Board(ui, W, H);
    const P = small ? 2.5 : 3, S = N * P, X0 = small ? 46 : 16, Y0 = small ? 12 : 17, X1 = X0 + S + (small ? 9 : 12), Y1 = Y0 + S + (small ? 9 : 12), Q = small ? 2.9 : 4.1, KX = small ? 74 : 545, KY = small ? 430 : 92, GAP = small ? 6 : 8, frameBox = [0, 0, W, H];
    const grid = [[BLUE, X0, Y1], [ORANGE, X1, Y0], [GREEN, X1, Y1]].map(([c, x, y], m) => ({ x, y, cloud: new Points(board, [x, y, S, S], { palette: m < 2 ? [mix(c, 26), mix(c, 62), mix(c, 100)] : [mix("var(--fg-mute)", 24), ...[34, 52, 72].map((v) => mix(c, v)), c, mix(mix(c, 45), 60, "var(--fg-mute)")], size: P * 0.86, arc: 0, ground: true }) }));
    const sums = new Points(board, frameBox, { palette: [mix("var(--fg-mute)", 30), ...[34, 52, 72].map((v) => mix(GREEN, v)), GREEN], size: Q * 0.86, arc: 0, under: true });
    const loads = new Points(board, frameBox, { palette: [BLUE, ORANGE], size: Q * 0.86, arc: 0.12 });
    const even = (n) => Float32Array.from({ length: n }, (_, i) => ((i % N) + 0.5) / N), down = (n) => Float32Array.from({ length: n }, (_, i) => (Math.floor(i / N) + 0.5) / N), GX = even(N * N), GY = down(N * N);
    let T = 32, player = null, last = null;

    /* The steps for one size of the tile. A step loads 2 · 16 · T numbers and does 16 · T² multiply-adds. The first tile is
       shown completely, and then each step of the film finishes a few tiles. */
    function make() {
      const tiles = (N / T) ** 2, F = [{ k: "start", tile: 0, step: 0, n: 0, hold: 5 }];
      for (let s = 0; s < STEPS; s++) F.push({ k: "load", tile: 0, step: s, n: s + 0.5, hold: s ? 1.4 : 4 }, { k: "add", tile: 0, step: s, n: s + 1, hold: s ? 1.2 : 4.5 });
      const more = T === 32 ? 3 : T === 16 ? 5 : T === 8 ? 9 : 15;
      for (let q = 1; q <= more; q++) { const tile = Math.round(((tiles - 1) * q) / more); F.push({ k: "more", tile, step: STEPS - 1, n: STEPS * (tile + 1), hold: q === 1 ? 4 : q === more ? 6 : 0.8 }); }
      return F;
    }
    const roof = (x) => Math.min(MEASURED.memory * x, MEASURED.ordinary);

    function draw(f, instant) {
      const L = [], per = N / T, ty = Math.floor(f.tile / per) * T, tx = (f.tile % per) * T, k = f.step * DEEP, half = f.k === "load", text = (key, x, y, s, more) => L.push({ k: key, t: "text", x, y, s, ...more });
      // The colours of the matrices: what the block needs for its tile, and how far each sum is.
      const colour = (fn) => { const c = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c[y * N + x] = fn(x, y); return c; }, steps = f.k === "start" ? 0 : f.step + (half ? 0 : 1);
      const inTile = (v, t) => v >= t && v < t + T, stepOn = (v) => f.k !== "start" && v >= k && v < k + DEEP;
      grid[0].cloud.set({ x: GX, y: GY, c: colour((x, y) => (inTile(y, ty) ? (stepOn(x) ? 2 : 1) : 0)) }, { instant: true });
      grid[1].cloud.set({ x: GX, y: GY, c: colour((x, y) => (inTile(x, tx) ? (stepOn(y) ? 2 : 1) : 0)) }, { instant: true });
      grid[2].cloud.set({ x: GX, y: GY, c: colour((x, y) => { const t = Math.floor(y / T) * per + Math.floor(x / T); return t < f.tile ? 4 : t === f.tile ? steps || 5 : 0; }) }, { instant: true });
      // The numbers of this step, first at their places in a and b, and then in the shared memory.
      const n = 2 * DEEP * T, from = [new Float32Array(n), new Float32Array(n)], to = [new Float32Array(n), new Float32Array(n)], c = new Float32Array(n);
      for (let q = 0; q < n; q++) {
        const b = q >= n / 2, i = b ? q - n / 2 : q, e = i % DEEP, r = Math.floor(i / DEEP);
        c[q] = b ? 1 : 0;
        from[0][q] = (b ? X1 + (tx + r + 0.5) * P : X0 + (k + e + 0.5) * P) / W; from[1][q] = (b ? Y0 + (k + e + 0.5) * P : Y1 + (ty + r + 0.5) * P) / H;
        to[0][q] = (b ? KX + (r + 0.5) * Q : KX - GAP - (DEEP - e - 0.5) * Q) / W; to[1][q] = (b ? KY - GAP - (DEEP - e - 0.5) * Q : KY + (r + 0.5) * Q) / H;
      }
      const flies = (half || f.k === "more") && !instant, hide = f.k === "start" ? new Float32Array(n) : null;
      if (loads.n !== n && loads.n) loads.clear();
      if (flies || f.k === "start") loads.set({ x: from[0], y: from[1], c, size: hide }, { instant: true });
      if (f.k !== "start") loads.set({ x: to[0], y: to[1], c }, { time: f.k === "more" ? 0.9 : 1.5, instant });
      const m = T * T, sx = new Float32Array(m), sy = new Float32Array(m);
      for (let q = 0; q < m; q++) { sx[q] = (KX + ((q % T) + 0.5) * Q) / W; sy[q] = (KY + (Math.floor(q / T) + 0.5) * Q) / H; }
      if (sums.n !== m && sums.n) sums.clear();
      sums.set({ x: sx, y: sy, c: new Float32Array(m).fill(steps) }, { instant: true });

      // The matrices, the rows and columns of the tile, and the frame that goes through them.
      const move = { time: 0.6, ease: "io" }, plate = (key, x, y, w, h, c, more) => L.push({ k: key, t: "area", x, y, w, h, r: 3, c, ...more });
      grid.forEach(({ x, y }, q) => plate(`m${q}`, x - 2, y - 2, S + 4, S + 4, ["is-c5", "is-c0", "is-c2"][q] + " is-line"));
      [["a", ...(small ? [X0 - 14, Y1 + S / 2] : [X0 + S / 2, Y1 - 14]), "is-c5"], ["b", X1 - 14, Y0 + S / 2, "is-c0"], ["c", X1 + S + 14, Y1 + S / 2, "is-c2"]].forEach(([s, x, y, c]) => text(`n${s}`, x, y, s, { c: `is-code ${c}`, f: 16 }));
      const ring = (key, x, y, w, h, c, more) => L.push({ k: key, t: "cell", x: x + w / 2, y: y + h / 2, w: w + 3, h: h + 3, r: 3, c: `${c} is-ring`, g: 0.2, ...move, ...more });
      ring("ra", X0, Y1 + ty * P, S, T * P, "is-c5", { o: 0.8, g: 0 }); ring("rb", X1 + tx * P, Y0, T * P, S, "is-c0", { o: 0.8, g: 0 }); ring("rc", X1 + tx * P, Y1 + ty * P, T * P, T * P, "is-c2", { g: 0.3 });
      if (f.k !== "start") { ring("ka", X0 + k * P, Y1 + ty * P, DEEP * P, T * P, "is-cur"); ring("kb", X1 + tx * P, Y0 + k * P, T * P, DEEP * P, "is-cur"); }

      // The two tiles in the shared memory of the block, its sums, and the barrier between them.
      const wide = DEEP * Q, long = T * Q, pad = 4;
      plate("sa", KX - GAP - wide - pad / 2, KY - pad / 2, wide + pad, long + pad, "is-c2", { ...move }); plate("sb", KX - pad / 2, KY - GAP - wide - pad / 2, long + pad, wide + pad, "is-c2", { ...move });
      plate("sc", KX - pad / 2, KY - pad / 2, long + pad, long + pad, "is-line", { ...move });
      const bar = f.k === "add", b0 = { w: bar ? 2.6 : 1, c: bar ? "is-strong" : "", o: bar ? 1 : 0.5, g: bar ? 0.2 : 0, ...move };
      L.push({ k: "b1", t: "line", x: KX - GAP / 2, y: KY - GAP / 2, x2: KX + long + 6, y2: KY - GAP / 2, ...b0 }, { k: "b2", t: "line", x: KX - GAP / 2, y: KY - GAP / 2, x2: KX - GAP / 2, y2: KY + long + 6, ...b0 });
      const TX = small ? KX - GAP - wide - 2 : KX + 32 * Q + 20;
      if (small) { text("t1", TX, KY - GAP - wide - 15, "shared memory", { a: "start", c: "is-c2 is-bold", f: 12 }); text("t2", KX, KY + 32 * Q + 14, `${comma(m)} ${m === 1 ? "sum" : "sums"}`, { a: "start", f: 12 }); }
      else {
        text("t1", TX, KY - 55, "in the shared memory", { a: "start", c: "is-c2", f: 13 }); text("t1a", TX, KY - 36, `${T} × 16 numbers of a`, { a: "start" }); text("t1b", TX, KY - 19, `16 × ${T} numbers of b`, { a: "start" });
        text("t2", TX, KY + 50, "in the registers", { a: "start", c: "is-strong", f: 13 }); text("t2b", TX, KY + 69, `${T} × ${T} ${m === 1 ? "sum" : "sums"} of c`, { a: "start" });
      }

      // The roofline for floats: with a tile of T × T, there are T / 4 operations for each byte.
      const ax = chart({ ...(small ? { x: 238, y: 392, w: 180, h: 106 } : { x: 500, y: 270, w: 338, h: 108 }), xs: [0.18, 80], ys: [22, 9000], logx: true, logy: true, xt: [0.25, 2, 8, 32], yt: [100, 1000, MEASURED.ordinary], xf: String, yf: (v) => (small && v >= 1000 ? `${v / 1000}k` : comma(v)), xname: "operations for each byte", yname: small ? "billion operations / s" : "billion operations in a second" });
      const knee = MEASURED.ordinary / MEASURED.memory, spot = (t) => [ax.X(t / 4), ax.Y(roof(t / 4))], y = roof(T / 4);
      L.push(...ax.shapes, { k: "slope", t: "line", x: ax.X(0.18), y: ax.Y(MEASURED.memory * 0.18), x2: ax.X(knee), y2: ax.Y(MEASURED.ordinary), c: "is-c5 is-bold", g: 0 }, { k: "flat", t: "line", x: ax.X(knee), y: ax.Y(MEASURED.ordinary), x2: ax.X(80), y2: ax.Y(MEASURED.ordinary), c: "is-bold", g: 0 });
      SIZES.forEach((t) => { if (t !== T) L.push({ k: `d${t}`, t: "dot", x: spot(t)[0], y: spot(t)[1], r: 3.4, c: "is-c7", g: 0 }); });
      L.push({ k: "far", t: "dot", x: spot(128)[0], y: spot(128)[1], r: 4.5, c: "is-c7", g: 0 }); text("fart", spot(128)[0], spot(128)[1] + 15, "T = 128", { f: 11.5 });
      L.push({ k: "now", t: "dot", x: spot(T)[0], y: spot(T)[1], r: 6, c: "is-cur is-f", g: 0.4, z: 0.6, ...move }); text("nowt", ...(T === 32 ? [spot(T)[0] - 11, spot(T)[1] - 4] : [spot(T)[0] + 12, spot(T)[1] + 9]), comma(y), { a: T === 32 ? "end" : "start", c: "is-num", f: 13, ...move });      // never on a line of the grid
      // The counters are in the corner that's empty in this arrangement.
      const now = [Math.ceil(f.n) * 2 * DEEP * T, Math.floor(f.n) * DEEP * T * T, T / 2];
      ["numbers loaded", "multiply-adds", "per loaded number"].forEach((s, q) => {
        const y = Y0 + (small ? 14 : 18) + q * (small ? 48 : 58), up = !instant && last && now[q] > last[q] && q < 2;
        text(`c${q}`, X0, y, s, { a: "start", f: 12.5 }); text(`v${q}`, X0, y + (small ? 19 : 22), q < 2 ? comma(now[q]) : String(now[q]), { a: "start", c: "is-num", f: small ? 17 : 20, ...(up ? { from: last[q], time: 0.6 } : {}) });
      });
      board.draw(L, instant);
      ui.setCaption(words(f)); last = now;
    }
    const times = () => (N / T === 2 ? "twice" : `${N / T} times`);
    const words = (f) => {
      if (f.k === "start") return T === 1 ? "The block computes a single number of c. For this, it needs a whole row of a and a whole column of b, which don't fit into the shared memory." : `For the bright **tile** of c, the block needs ${T} rows of a and ${T} columns of b. These are much too long for the shared memory.`;
      if (f.k !== "more" && f.step) return "These two steps are repeated until the rows and columns come to an end. Meanwhile, the sums stay in the registers.";
      if (f.k === "load") return "The block therefore takes only 16 columns of a and 16 rows of b at a time, and copies them into the **shared memory**.";
      if (f.k === "add") return `After a barrier, 16 products are added to ${T === 1 ? "the sum" : "every sum of the tile"}. The next two pieces can then replace the old ones.`;
      if (f.n < STEPS * (N / T) ** 2) return `The rest of c needs the same rows and columns again. A row of a, for example, is loaded once more for **${T === 1 ? "every sum" : "every tile"}** on its right.`;
      return `In the end, all numbers of a and b were loaded **${times()}**${T === 1 ? ", once for every sum that needs them." : ". The larger the tile, the fewer loads we need for the same work."}`;
    };
    player = film(fig, make(), 620, draw, words);
    tools(ui).toggle("Size of a tile", SIZES.map((t) => [t, `${t} × ${t}`]), T, (t) => { T = t; replay(player, make()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ matrix-unit */
  /* The same product twice, on the same clock of an SM: with the ordinary units (64 multiply-adds in a clock, so two
     instructions of a warp), and with the matrix units (256 in a clock, so an instruction needs four clocks). */
  register("matrix-unit", (fig) => {
    const ui = frame(fig, { title: "One instruction for a small product" }), small = narrow(fig), W = small ? 430 : 860, H = 430, board = new Board(ui, W, H), END = 16;
    const G = small ? { x: [4, 220], pw: 9.4, ph: 9.6, a: 0, gap: 6, top: 26, lane: 6.05, box: 4.8, reg: 5.2, thumb: [12, 26], right: 18 } : { x: [10, 446], pw: 18.6, ph: 10, a: 16, gap: 9, top: 26, lane: 12.1, box: 9.6, reg: 5.5, thumb: [28, 34], right: 28 };
    const wide = 8 * G.pw, CX = G.a + wide + G.gap, CY = G.top + 8 * G.ph + G.gap, LANES = CY + 16 * G.ph + (small ? 14 : 15), REG = LANES + G.box / 2 + 5;
    const cell = (m, side, r, q) => [G.x[side] + (m === "a" ? G.a : CX) + (q + 0.5) * G.pw, (m === "b" ? G.top : CY) + (r + 0.5) * G.ph], lane = (side, l) => G.x[side] + (small ? 10 : 15) + (l + 0.5) * G.lane;
    // The place of a number in the registers of a lane: four numbers of a, two of b, four sums.
    const ROW = { a: (r, q) => 2 * (r >> 3) + (q & 1), b: (r) => 4 + (r & 1), c: (r, q) => 6 + 2 * (r >> 3) + (q & 1) }, LANE = { a: laneA, b: laneB, c: laneC }, each = (m, fn) => { for (let r = 0; r < (m === "b" ? 8 : 16); r++) for (let q = 0; q < 8; q++) fn(r, q); };
    const inLane = (m, r, q) => [lane(1, LANE[m](r, q)), REG + (ROW[m](r, q) + 0.5) * G.reg + (m === "a" ? 0 : m === "b" ? 5 : 10)];
    const BANDS = [[["a", 0, 1.4], ["b", 1.4, 1.4], ["c", 2.8, 1.4]], [["a", 0, 4], ["b", 4, 2], ["c", 6, 4]]];                 // the rows of the registers: their beginning and their height
    let need = 4, player = null;       // clocks for an instruction of the matrix units

    const make = () => [{ t: 0, hold: 9 }, { t: 0.5, hold: 9 }, ...range(END, (i) => ({ t: i + 1, hold: i + 1 === need ? 9 : i === 0 ? 6 : i + 1 === END ? 6 : 1.2 }))];

    function draw(f, instant) {
      const L = [], t = f.t, text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), begin = t === 0;
      const count = Math.floor(2 * t), lit = t === 0.5 ? [0] : begin ? [] : [count - 2, count - 1];                     // the instructions on the left: first the four pieces with four rows, then the next step of the sum
      const made = Math.floor(t / need), into = begin ? 0 : t - made * need, own = !begin && into === 0 && t > 0, parts = begin ? 0 : own ? 8 : Math.round((8 * Math.floor(into)) / need), nth = own ? made - 1 : made;      // on the right: the finished products, and the parts of the present one
      ["ordinary units", "matrix units"].forEach((s, q) => text(`h${q}`, G.x[q] + (small ? 0 : G.a - 2), 9, small ? s : `the ${s}`, { a: "start", c: "is-strong", f: small ? 12.5 : 14 }));
      for (const side of [0, 1]) {
        for (const [m, c, w, h] of [["a", "is-c5", 8, 16], ["b", "is-c0", 8, 8], ["c", "is-c2", 8, 16]]) {
          const [x, y] = cell(m, side, 0, 0), x0 = x - G.pw / 2 - 2, y0 = y - G.ph / 2 - 2;
          L.push({ k: `f${side}${m}`, t: "area", x: x0, y: y0, w: w * G.pw + 4, h: h * G.ph + 4, r: 4, c: `${c} is-line` });
          text(`l${side}${m}`, x0 + w * G.pw + (m === "a" ? -6 : small ? 11 : 14), m === "a" ? y0 - 9 : y0 + 9, m, { c: `is-code ${c}`, f: small ? 13 : 15 });
        }
        BANDS[side].forEach(([m, y, n], q) => { const y0 = REG + y * G.reg + 5 * q - 1.6; L.push({ k: `r${side}${m}`, t: "area", x: lane(side, -0.5) - 1, y: y0, w: 32 * G.lane + 2, h: n * G.reg + 3.2, r: 2.5, c: `${["is-c5", "is-c0", "is-c2"][q]} is-line` }); text(`q${side}${m}`, lane(side, -0.5) - (small ? 6 : 8), y0 + (n * G.reg + 3.2) / 2, m, { c: `is-code ${["is-c5", "is-c0", "is-c2"][q]}`, f: small ? 10.5 : 11.5 }); });
      }
      /* On the left, each instruction takes four numbers of a and eight of b. Each lane gets one of both, and has one sum. */
      const now = (m, r, q) => lit.some((n) => { const e = n >> 2, piece = n & 3; return m === "b" ? r === e : m === "a" ? q === e && r >> 2 === piece : r >> 2 === piece; });
      const done = (r) => range(8).filter((e) => 4 * e + (r >> 2) < count).length;
      for (const m of ["a", "b", "c"]) each(m, (r, q) => {
        const [x, y] = cell(m, 0, r, q), hot = now(m, r, q), n = m === "c" ? done(r) : 8;
        L.push({ k: `L${m}${r}-${q}`, t: "cell", x, y, w: G.pw - 1.8, h: G.ph - 1.8, r: 2, c: `${m === "a" ? "is-c5" : m === "b" ? "is-c0" : "is-c2"} is-f`, o: hot ? 1 : m === "c" ? 0.08 + 0.09 * n : 0.34, g: hot ? 0.16 : 0, z: hot ? 0.4 : 0 });
      });
      const last = lit[lit.length - 1];
      for (let l = 0; l < 32; l++) {
        const x = lane(0, l), e = last >> 2, piece = last & 3, r = 4 * piece + (l >> 3), q = l & 7, one = (k, i, c, m, a, b) => ({ k, t: "cell", x, y: REG + (i + 0.5) * G.reg * 1.4 + 5 * i, w: G.lane - 2.2, h: G.reg * 1.3, r: 1.5, c: `${c} is-f`, g: 0, ...(instant || !m ? {} : { start: [...cell(m, 0, a, b), G.pw - 2, G.ph - 2], time: t === 0.5 ? 1.5 : 0.34, ease: "io" }) });
        L.push({ k: `lane0-${l}`, t: "cell", x, y: LANES, w: G.box, h: G.box, r: small ? 1.5 : 2.5, tone: laneTone(l), c: "is-cur is-f", o: begin ? 0.4 : 1, g: 0 });
        if (!begin) L.push(one(`ra${last}-${l}`, 0, "is-c5", "a", r, e), one(`rb${last}-${l}`, 1, "is-c0", "b", e, q), one(`rc-${l}`, 2, "is-c2"));
      }
      /* On the right, the numbers of a and b begin in the registers of the lanes. The keys of the numbers have the number of
         their product, so those of the next product come from the lanes again. */
      const tiny = { w: G.lane - 2.2, h: G.reg - 1 };
      for (const m of ["a", "b"]) each(m, (r, q) => {
        const p = inLane(m, r, q), goal = begin ? p : cell(m, 1, r, q), size = begin ? tiny : { w: G.pw - 1.8, h: G.ph - 1.8 };
        L.push({ k: `R${m}${nth}-${r}-${q}`, t: "cell", x: goal[0], y: goal[1], ...size, r: begin ? 1.2 : 2, tone: laneTone(LANE[m](r, q)), c: "is-cur is-f", g: !begin && !own ? 0.1 : 0, z: 0.2, ...(nth && into === 1 && !instant ? { start: [...p, tiny.w, tiny.h] } : {}), time: t === 0.5 ? 1.5 : 0.45, ease: "io" });
      });
      each("c", (r, q) => {
        const [x, y] = cell("c", 1, r, q), l = laneC(r, q);
        L.push({ k: `Rc${r}-${q}`, t: "cell", x, y, w: G.pw - 1.8, h: G.ph - 1.8, r: 2, tone: laneTone(l), c: "is-cur is-f", o: 0.08 + (0.92 * parts) / 8, g: parts ? 0.1 : 0 });
        if (made) { const p = inLane("c", r, q); L.push({ k: `Rs${made}-${r}-${q}`, t: "cell", x: p[0], y: p[1], ...tiny, r: 1.2, tone: laneTone(l), c: "is-cur is-f", g: 0, ...(own && !instant ? { start: [x, y, G.pw - 1.8, G.ph - 1.8], time: 0.9, ease: "io" } : {}) }); }
      });
      for (let l = 0; l < 32; l++) L.push({ k: `Rn${l}`, t: "cell", x: lane(1, l), y: LANES, w: G.box, h: G.box, r: small ? 1.5 : 2.5, tone: laneTone(l), c: "is-cur is-f", g: 0 });
      text("lanes", lane(0, -0.5) - 1, REG + 4.2 * G.reg + 10 + (small ? 14 : 16), "32 lanes and their registers", { a: "start", f: 12.5 });
      // The threads of the loom: each row of a and each column of b goes through all sums.
      if (!begin) {
        const o = own ? 0.12 : 0.5;
        for (let r = 0; r < 16; r++) { const [x, y] = cell("a", 1, r, 7), [x2] = cell("c", 1, r, 7); L.push({ k: `ta${r}`, t: "line", x: x + G.pw / 2, y, x2: x2 + G.pw / 2, y2: y, tone: "var(--vz-c5)", c: "is-cur", w: 1, o, g: 0, ...(instant ? {} : { start: [x + G.pw / 2, y], delay: t === 0.5 ? 1.2 : 0, time: 0.7 }) }); }
        for (let q = 0; q < 8; q++) { const [x, y] = cell("b", 1, 7, q), [, y2] = cell("c", 1, 15, q); L.push({ k: `tb${q}`, t: "line", x, y: y + G.ph / 2, x2: x, y2: y2 + G.ph / 2, tone: "var(--vz-c0)", c: "is-cur", w: 1, o, g: 0, ...(instant ? {} : { start: [x, y + G.ph / 2], delay: t === 0.5 ? 1.2 : 0, time: 0.7 }) }); }
      }
      // What is ready: one small matrix for each product.
      const ready = [Math.floor(count / 32), made], [tw, th] = G.thumb;
      for (const side of [0, 1]) for (let n = 0; n < ready[side]; n++) {
        const x = G.x[side] + CX + wide + G.right + (n >> 2) * (tw + (small ? 3 : 5)), y = CY + (n & 3) * (th + 8), from = cell("c", side, 0, 0);
        L.push({ k: `p${side}${n}`, t: "area", x, y, w: tw, h: th, r: 3, c: "is-c2 bd-solid", ...(instant ? {} : { start: [from[0] - G.pw / 2, from[1] - G.ph / 2, 8 * G.pw, 16 * G.ph], time: 0.9, ease: "io" }) });
      }
      // The counters, and one clock for both sides.
      const total = [32 * count, 1024 * made + 128 * (own ? 0 : parts)], ins = [count, begin ? 0 : made + (own ? 0 : 1)];
      for (const side of [0, 1]) { const x = G.x[side] + (small ? 0 : G.a - 2); text(`i${side}`, x, G.top + 6, "instructions", { a: "start", f: small ? 11 : 12.5 }); text(`iv${side}`, x, G.top + (small ? 22 : 25), ins[side], { a: "start", c: "is-num", f: small ? 15 : 18 }); text(`j${side}`, x, G.top + (small ? 42 : 48), "multiply-adds", { a: "start", f: small ? 11 : 12.5 }); text(`jv${side}`, x, G.top + (small ? 58 : 67), comma(total[side]), { a: "start", c: "is-num", f: small ? 15 : 18 }); }
      const x0 = small ? 62 : 112, x1 = W - (small ? 8 : 12), X = (c) => x0 + ((x1 - x0) * c) / END, y0 = small ? 384 : 385, dy = 16;
      ["ordinary", "matrix"].forEach((s, q) => text(`c${q}`, x0 - 9, y0 + q * dy, small ? s : `${s} units`, { a: "end", f: 12 }));
      for (let n = 0; n < 32; n++) L.push({ k: `u${n}`, t: "cell", x: X((n + 0.5) / 2), y: y0, w: (x1 - x0) / 32 - 1.6, h: 11, r: 2, c: n < count ? "is-c7 is-f" : "is-slot", g: 0 });
      for (let n = 0; n < END / need; n++) { const full = clamp((t - n * need) / need, 0, 1), w = (x1 - x0) * (need / END) - 2.4, x = X(n * need); L.push({ k: `s${n}`, t: "area", x: x + 1, y: y0 + dy - 5.5, w, h: 11, r: 3 }, { k: `v${n}`, t: "area", x: x + 1, y: y0 + dy - 5.5, w: w * full, h: 11, r: 3, c: "is-c1 bd-solid", o: full ? 1 : 0, time: 0.4 }); }
      range(5).forEach((q) => text(`k${q}`, X(4 * q), y0 + dy + 17, q === 4 ? "16 clocks" : String(4 * q), { c: "is-tick", a: q === 4 ? "end" : "middle" }));
      L.push({ k: "cursor", t: "line", x: X(t), y: y0 - 9, x2: X(t), y2: y0 + dy + 9, c: "is-strong", w: 1.6, time: 0.4 });
      board.draw(L, instant);
      ui.setCaption(words(t));
    }
    const words = (t) => {
      if (t === 0) return "On both sides, an SM multiplies the same two small matrices: on the left with its ordinary units, on the right with its **matrix units**.";
      if (t === 0.5) return "An ordinary instruction does one multiply-add in every lane. The matrix unit takes **all numbers of the warp** at once.";
      if (t < need) return "While the matrix unit works on all 128 sums together, an ordinary instruction only changes 32 of them.";
      if (t === need) return "The matrix units are done after a **single instruction**, and the sums return to the registers. On the left, most of the work is still ahead.";
      if (t < END) return "The matrix units move on to further products, while the ordinary units are still busy with the first one.";
      return `After **32 instructions**, the ordinary units have finished this product as well. In the same time, the matrix units have done ${need === 4 ? "four" : "eight"} of them.`;
    };
    player = film(fig, make(), 440, draw, (f) => words(f.t));
    tools(ui).toggle("Sums", [[4, "Floats"], [2, "Halves"]], 4, (k) => { need = k; replay(player, make()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ---------------------------------------------------------- lane-elements */
  /* The arrangement of the numbers in the 32 lanes. In the first view, each square shows the number of its lane, and three wires
     go from the chosen lane to its numbers. They run along the borders of the squares, so they don't cross a number. In the
     second view, a and b have a single 1 each, and c is really computed from them. */
  register("lane-elements", (fig) => {
    let view = "lane", player = null, slide = null, look = null, one = { a: [2, 3], b: [5, 4] };
    const ui = frame(fig, { title: "The numbers of a lane", tabs: [["lane", "A lane"], ["test", "The experiment"]], tab: view, onTab: (v) => { view = v; look = null; slide.el.hidden = v !== "lane"; const list = make(); if (reduced.matches) swap(player, list); else replay(player, list); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 552 : 430, board = new Board(ui, W, H), map = new Points(board, [0, 0, W, H], { palette: [mix("var(--fg-mute)", 30), GREEN], size: small ? 2.3 : 2.4, arc: 0 });
    const G = small ? { pw: 22.6, a: 23, c: 215, lane: { ph: 13, top: 66 }, test: { ph: 12.2, top: 20 } } : { pw: 26, a: 36, c: 258, lane: { ph: 14.2, top: 62 }, test: { ph: 15.6, top: 26 } }, GAP = small ? 17 : 18;
    const X = (m, q) => (m === "a" ? G.a : G.c) + (q + 0.5) * G.pw, Y = (m, r) => G[view].top + (m === "b" ? 0 : 8 * G[view].ph + GAP) + (r + 0.5) * G[view].ph;
    const LX = (l) => (small ? 7 + (l + 0.5) * 13 : 14 + (l >> 2) * 104.6 + ((l % 4) + 0.5) * 25), LY = small ? 27 : 17, COLOR = { a: "is-c5", b: "is-c0", c: "is-c2" }, LANE = { a: laneA, b: laneB, c: laneC };
    const each = (fn) => { for (const m of ["a", "b", "c"]) for (let r = 0; r < (m === "b" ? 8 : 16); r++) for (let q = 0; q < 8; q++) fn(m, r, q); };
    // What a lane has in its registers. Each register is a list of numbers: two halves, or one float.
    const parts = (l) => { const g = l >> 2, t = 2 * (l % 4); return [["a", [g, t], [g, t + 1]], ["a", [g + 8, t], [g + 8, t + 1]], ["b", [t, g], [t + 1, g]], ["c", [g, t]], ["c", [g, t + 1]], ["c", [g + 8, t]], ["c", [g + 8, t + 1]]]; };

    function make() {
      if (view === "lane") return [
        { l: 0, hold: 5, cap: "A square shows the **lane** which holds this number. Lane 0, for example, has four numbers of a, two of b and four sums of c." },
        ...[1, 2, 3].map((l) => ({ l, hold: 1.7, cap: "The first four lanes divide rows 0 and 8 of a and c between them. Every lane gets two neighbouring columns." })),
        { l: 4, hold: 3.6, cap: "The next group begins with lane 4. It's responsible for rows 1 and 9 of a and c, and for column 1 of b." },
        { l: 5, hold: 4.4, paper: true, cap: "**Lane 5** is the second one of this group. It therefore holds columns 2 and 3 of a and c, and also rows 2 and 3 of b." },
        { l: 31, group: true, hold: 4, cap: "Lanes 28 to 31 are the last group, with rows 7 and 15 of a and c and column 7 of b." },
        { l: 5, all: true, hold: 4, cap: "The pattern is completely regular. Given the number of a lane, we can simply **calculate** which numbers it holds." }];
      const ones = (a, b, more) => ({ a, b, scan: 0, ...more });
      return [ones([2, 3], [5, 4], { hold: 5 }), ones([2, 3], [3, 4], { hold: 5 }), ones([2, 3], [3, 4], { scan: 1, hold: 5, cap: "There are 128 · 64 ways to choose the two places. We try **all of them**, one after the other." }),
        ones([2, 3], [3, 4], { scan: 2, hold: 4, cap: "Every place in a has only 8 partners in b, which are the places of **one row**. From this pattern, we can work out which numbers a lane holds." })];
    }

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), move = { time: 0.55, ease: "io" }, ph = G[view].ph, test = view === "test";
      const chosen = look ? LANE[look[0]](look[1], look[2]) : f.l;
      const plate = (m) => L.push({ k: `f${m}`, t: "area", x: X(m, -0.5) - 3, y: Y(m, -0.5) - 3, w: 8 * G.pw + 6, h: (m === "b" ? 8 : 16) * ph + 6, r: 5, c: `${COLOR[m]} is-line` });
      ["a", "b", "c"].forEach(plate);

      // The numbers of the rows and columns.
      const tick = (k, x, y, s, more) => text(k, x, y, s, { c: "is-tick", ...more });
      for (let r = 0; r < 16; r++) tick(`ra${r}`, G.a - 8, Y("a", r), r, { a: "end" });
      for (let q = 0; q < 8; q++) { tick(`ca${q}`, X("a", q), Y("a", -0.5) - 10, q); tick(`cb${q}`, X("b", q), Y("b", -0.5) - 10, q); tick(`rb${q}`, G.c - 8, Y("b", q), q, { a: "end" }); }
      text("la", G.a + 4 * G.pw, Y("b", 7) - (small ? 8 : 8), "a", { c: "is-code is-c5", f: small ? 16 : 18 }); text("lb", G.c + 8 * G.pw + (small ? 11 : 15), Y("b", 0) + 2, "b", { c: "is-code is-c0", f: small ? 16 : 18 }); text("lc", G.c + 8 * G.pw + (small ? 11 : 15), Y("c", 0) + 2, "c", { c: "is-code is-c2", f: small ? 16 : 18 });
      if (test) drawTest(f, instant, L, text, move); else {
        map.clear();
        const mine = new Set(parts(chosen).flatMap(([m, ...list]) => list.map(([r, q]) => `${m}${r}-${q}`)));
        each((m, r, q) => {
          const l = LANE[m](r, q), k = `${m}${r}-${q}`, on = mine.has(k), o = f.all && !look ? 1 : on ? 1 : f.group && !look && l >> 2 === chosen >> 2 ? 1 : 0.4;
          L.push({ k, t: "cell", x: X(m, q), y: Y(m, r), w: G.pw - 2, h: ph - 2, r: 3, tone: laneTone(l), c: "is-cur is-f is-pick", o, g: on ? 0.3 : 0, z: on ? 0.6 : 0, say: `${m}[${r}][${q}], in lane ${l}`, ...move }, { k: `t${k}`, t: "text", x: X(m, q), y: Y(m, r) + 0.5, s: l, f: 10.5, c: l % 4 < 2 ? "is-on-fill is-darker" : "is-strong", o, ...move });
        });
        for (let l = 0; l < 32; l++) {
          const on = l === chosen || (f.group && !look && l >> 2 === chosen >> 2), o = on || (f.all && !look) ? 1 : 0.5;
          L.push({ k: `l${l}`, t: "cell", x: LX(l), y: LY, w: small ? 11.6 : 23, h: small ? 11.6 : 20, r: small ? 2.5 : 4, tone: laneTone(l), c: "is-cur is-f is-pick", o, g: l === chosen ? 0.4 : 0, z: l === chosen ? 0.8 : 0, say: `lane ${l}` });
          if (!small) text(`tl${l}`, LX(l), LY + 0.5, l, { f: 11, c: l % 4 < 2 ? "is-on-fill is-darker" : "is-strong", o });
        }
        if (small) text("who", clamp(LX(chosen), 26, W - 28), 10, `lane ${chosen}`, { c: "is-strong", f: 13, ...move });
        // A frame around each pair of neighbours.
        [["a", 0, 0], ["a", 8, 0], ["c", 0, 0], ["c", 8, 0], ["b"]].forEach(([m, down], i) => { const g = chosen >> 2, t = 2 * (chosen % 4), b = m === "b"; L.push({ k: `p${i}`, t: "cell", x: b ? X("b", g) : X(m, t + 0.5), y: b ? Y("b", t + 0.5) : Y(m, g + down), w: (b ? 1 : 2) * G.pw + 1, h: (b ? 2 : 1) * ph + 1, r: 5, tone: "var(--fg)", c: "is-cur is-ring", g: 0, z: 0.7, ...move }); });
        // The wires. Each one goes down from the lane, then to the side, and then along a border between two columns or rows.
        const g = chosen >> 2, t = 2 * (chosen % 4), lx = LX(chosen), low = LY + (small ? 6 : 10), wire = (m, dx, bus, pts) => { const list = [[lx + dx, low], [lx + dx, bus], ...pts]; list.slice(1).forEach((p, i) => L.push({ k: `w${m}${i}`, t: "line", x: list[i][0], y: list[i][1], x2: p[0], y2: p[1], c: COLOR[m], w: 2, g: 0.12, ...move })); };
        const [b0, d] = small ? [38, 4] : [34, 4], ax = X("a", t + 0.5), cx = X("c", t + 0.5), by = Y("b", t + 0.5), side = G.c - (small ? 20 : 22);
        wire("a", -3.5, b0, [[ax, b0], [ax, Y("a", g + 7.5)]]); wire("b", 0, b0 + d, [[side, b0 + d], [side, by], [X("b", g - 0.5), by]]); wire("c", 3.5, b0 + 2 * d, [[cx, b0 + 2 * d], [cx, Y("c", g + 7.5)]]);
        card(chosen, L, text);
      }
      board.draw(L, instant);
      ui.setCaption(test ? f.cap || said(f) : look ? about(look, chosen) : f.cap || mineSays(chosen));
      if (slide && !test) slide.set(chosen);
    }
    const NTH = ["first", "second", "third", "fourth"];
    const about = ([m, r, q], l) => (r < 0 ? mineSays(l) : m === "c" ? `The sum **c[${r}][${q}]** is the ${NTH[(r >> 3) * 2 + (q & 1)]} of the four floats in lane ${l}.` : `Lane ${l} holds **${m}[${r}][${q}]** in the ${(m === "a" ? q : r) & 1 ? "upper" : "lower"} half of its ${m === "a" ? `${NTH[r >> 3]} register for a` : "register for b"}.`);
    const mineSays = (l) => { const g = l >> 2, t = 2 * (l % 4); return `**Lane ${l}** holds columns ${t} and ${t + 1} of rows ${g} and ${g + 8}, both in a and in c. In b, this lane has rows ${t} and ${t + 1} of column ${g}.`; };

    // The registers of the chosen lane.
    function card(l, L, text) {
      const w = small ? 66 : 80, h = small ? 22 : 27, x0 = small ? 44 : 566, list = parts(l), y0 = small ? 440 : 122;
      if (!small) { L.push({ k: "who0", t: "cell", x: 540, y: 78, w: 20, h: 20, r: 4, tone: laneTone(l), c: "is-cur is-f", g: 0.2 }); text("who", 560, 79, `lane ${l}`, { a: "start", c: "is-strong", f: 17 }); text("who2", 634, 80, `= 4 · ${l >> 2} + ${l % 4}`, { a: "start", c: "is-code", f: 13 }); }
      const place = (i) => (small ? (i < 3 ? [x0, y0 + i * 32 + (i > 1 ? 10 : 0)] : [x0 + 204 + ((i - 3) % 2) * (w + 16), y0 + Math.floor((i - 3) / 2) * 32]) : [x0, y0 + i * 34 + (i > 1 ? 12 : 0) + (i > 2 ? 12 : 0)]);
      text("h0", x0 + w / 2, y0 - (small ? 19 : 22), "lower half", { f: 11.5 }); text("h1", x0 + 1.5 * w, y0 - (small ? 19 : 22), "upper half", { f: 11.5 });
      if (small) text("h2", x0 + 204 + w + 14, y0 - 19, "sums of 32 bits", { f: 11.5 });
      list.forEach(([m, ...nums], i) => {
        const [x, y] = place(i), full = m === "c" ? (small ? w + 12 : 2 * w) : w;
        if (i === 0 || i === 2 || i === 3) text(`cm${m}`, x - (small ? 15 : 21), y, m, { c: `is-code ${COLOR[m]}`, f: 16 });
        nums.forEach(([r, q], n) => { const on = look && look[0] === m && look[1] === r && look[2] === q; L.push({ k: `c${i}${n}`, t: "cell", x: x + n * w + full / 2, y, w: full - 2, h, r: 4, tone: laneTone(l), c: `is-cur is-mono`, s: `${m}[${r}][${q}]`, f: small ? 12 : 13, g: on ? 0.5 : 0, z: on ? 0.8 : 0.2 }); if (on) L.push({ k: "here", t: "cell", x: x + n * w + full / 2, y, w: full + 3, h: h + 5, r: 6, c: "is-cur is-ring", tone: "var(--fg)", g: 0 }); });
        if (!small) text(`cn${i}`, x + 2 * w + 14, y, i < 2 ? `${NTH[i]} register` : i === 2 ? "one register" : `${NTH[i - 3]} float`, { a: "start", f: 12 });
      });
    }

    /* --- the experiment */
    const P = small ? 2.75 : 2.62, PY = small ? 2.5 : 3.7, MX = small ? 39 : 506, MY = small ? 362 : 84, hit = (a, b) => a[1] === b[0];
    const moment = new Float32Array(8192).map((_, i) => i / 8192), px = moment.map((_, i) => (MX + ((i & 127) + 0.5) * P) / W), py = moment.map((_, i) => (MY + ((i >> 7) + 0.5) * PY) / H), good = moment.map((_, i) => ((i & 7) === i >> 10 ? 1 : 0));      // x is the place in a, and y is the place in b, both row by row
    const said = ({ a, b }) => (hit(a, b) ? `Column ${a[1]} of a now meets **row ${b[0]}** of b, which results in a single 1 in c. We find it in the row of the first 1 and in the column of the second.` : `The only 1 of a is in **column ${a[1]}**, while the only 1 of b is in **row ${b[0]}**. These two never meet, and all of the sums are 0.`);
    function drawTest(f, instant, L, text, move) {
      const { a, b } = f, ok = hit(a, b), ph = G.test.ph;
      one = { a: [...a], b: [...b] };
      each((m, r, q) => {
        const on = (m === "a" && r === a[0] && q === a[1]) || (m === "b" && r === b[0] && q === b[1]) || (m === "c" && ok && r === a[0] && q === b[1]);
        L.push({ k: `${m}${r}-${q}`, t: "cell", x: X(m, q), y: Y(m, r), w: G.pw - 2, h: ph - 2, r: 3, c: "is-slot", ...move }, { k: `t${m}${r}-${q}`, t: "text", x: X(m, q), y: Y(m, r) + 0.5, s: 0, f: 10.5, c: "is-tick", o: on ? 0 : 0.75, ...move });
      });
      // The column of the first 1, and the row of b that it can meet.
      L.push({ k: "col", t: "area", x: X("a", a[1] - 0.5), y: Y("a", -0.5), w: G.pw, h: 16 * ph, r: 4, c: "is-c5", ...move }, { k: "row", t: "area", x: X("b", -0.5), y: Y("b", a[1] - 0.5), w: 8 * G.pw, h: ph, r: 4, c: ok ? "is-c0" : "is-c0 is-dash", ...move });
      const beam = (k, x, y, x2, y2, c) => L.push({ k, t: "line", x, y, x2: ok ? x2 : x, y2: ok ? y2 : y, c: `${c} is-bold`, o: ok ? 0.9 : 0, g: 0.2, ...move, ...(ok && !instant ? { delay: 0.35 } : {}) });
      beam("ba", X("a", a[1] + 0.5), Y("a", a[0]), X("c", b[1] - 0.5), Y("a", a[0]), "is-c5"); beam("bb", X("b", b[1]), Y("b", b[0] + 0.5), X("b", b[1]), Y("c", a[0] - 0.5), "is-c0");
      L.push({ k: "oneA", t: "cell", x: X("a", a[1]), y: Y("a", a[0]), w: G.pw + 1, h: ph + 3, r: 5, c: "is-c5 is-f is-grab", s: 1, f: 14, g: 0.35, z: 1, say: `the 1 of a, in row ${a[0]} and column ${a[1]}`, ...move }, { k: "oneB", t: "cell", x: X("b", b[1]), y: Y("b", b[0]), w: G.pw + 1, h: ph + 3, r: 5, c: "is-c0 is-f is-grab", s: 1, f: 14, g: 0.35, z: 1, say: `the 1 of b, in row ${b[0]} and column ${b[1]}`, ...move });
      if (ok) L.push({ k: `oneC${a[0]}-${b[1]}`, t: "cell", x: X("c", b[1]), y: Y("c", a[0]), w: G.pw + 1, h: ph + 3, r: 5, c: "is-c2 is-f", s: 1, f: 14, g: 0.6, z: 1, ...(instant ? {} : { delay: 0.8 }) });
      // The map of all pairs.
      const wide = 128 * P, tall = 64 * PY, x = MX + (8 * a[0] + a[1] + 0.5) * P, y = MY + (8 * b[0] + b[1] + 0.5) * PY, all = f.scan === 2 || (f.scan === 1 && instant);
      map.set({ x: px, y: py, c: good, at: moment, was: { c: new Float32Array(8192), size: new Float32Array(8192).fill(0.7) }, size: good.map((v) => (v ? 1.15 : 0.7)) });
      if (f.scan === 1 && !instant) { board.clock(-0.01); board.clock(1, 3.2); } else board.clock(all || f.own ? 1 : -0.01);
      L.push({ k: "map", t: "area", x: MX - 4, y: MY - 4, w: wide + 8, h: tall + 8, r: 5, c: "is-line" }, { k: "here", t: "cell", x, y, w: small ? 9 : 10, h: small ? 9 : 10, r: 5, c: ok ? "is-ok is-ring" : "is-cur is-ring", g: 0.3, ...move });
      text("mx", MX + wide, MY + tall + 14, small ? "128 places in a" : "the 128 places in a", { a: "end" }); text("my", MX, MY - 14, small ? "64 places in b" : "the 64 places in b", { a: "start" });
      if (!small) {
        text("m0", MX, MY - 48, "all pairs of places", { a: "start", c: "is-strong", f: 15 });
        const seen = f.scan || f.own; text("m1", MX, MY + tall + 48, "tried", { a: "start", f: 13 }); text("m2", MX + 56, MY + tall + 48, comma(f.scan || f.own ? 8192 : ok ? 2 : 1), { a: "start", c: "is-num", f: 18, ...(f.scan === 1 && !instant ? { from: 2, time: 3.2 } : {}) });
        text("m3", MX + 158, MY + tall + 48, "with a 1 in c", { a: "start", f: 13 }); text("m4", MX + 252, MY + tall + 48, comma(seen ? 1024 : ok ? 1 : 0), { a: "start", c: "is-num is-c2", f: 18, ...(f.scan === 1 && !instant ? { from: 1, time: 3.2 } : {}) });
      }
    }

    player = film(fig, make(), 700, draw, (f) => f.cap || said(f));
    slide = tools(ui).slider("Lane", { min: 0, max: 31, value: 0 }, (l) => { player.touched = true; player.pause(); look = [null, -1, -1]; show(l); });
    // A lane or a number that the reader has chosen.
    const show = (l) => { look = null; draw({ l }, false); };
    const reach = (k) => { const m = /^([abcl])(\d+)(?:-(\d+))?$/.exec(k); return m && (m[1] === "l" ? { l: +m[2] } : { l: LANE[m[1]](+m[2], +m[3]), look: [m[1], +m[2], +m[3]] }); };
    const choose = (k) => { const q = reach(k); if (!q || view !== "lane") return; player.touched = true; player.pause(); look = q.look || null; draw({ l: q.l }, true); };
    board.pick(choose); board.hover((k, real) => { if (real !== false) choose(k); });
    board.drag((k, x, y, phase) => {
      const m = k === "oneA" ? "a" : "b", rows = m === "a" ? 16 : 8, q = clamp(Math.floor((x - X(m, -0.5)) / G.pw), 0, 7), r = clamp(Math.floor((y - Y(m, -0.5)) / G.test.ph), 0, rows - 1);
      if (phase === "start") { player.touched = true; player.pause(); return; }
      if (phase === "end" || (one[m][0] === r && one[m][1] === q)) return;
      one[m] = [r, q]; draw({ ...one, own: true }, true);
    });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ load-pieces */
  /* One `ldmatrix` instruction. The tile has 32 rows and the warp has 32 lanes, so both have the same height, and each lane is
     next to the row that it names. Piece p always comes into register p. The colour of a number is the lane that gets it. */
  register("load-pieces", (fig) => {
    const ui = frame(fig, { title: "One load for the whole warp" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 530 : 430, board = new Board(ui, W, H);
    const G = small ? { pw: 13, tile: 48, lane: 230, reg: 246, gap: 8, top: 47, ph: 14.2, skip: 9 } : { pw: 30, tile: 64, lane: 484, reg: 514, gap: 13, top: 48, ph: 11.2, skip: 8 };
    const TX = (q) => G.tile + (q + 0.5) * G.pw, Y = (r) => G.top + r * G.ph + (r >> 3) * G.skip, RX = (p, half) => G.reg + p * (2 * G.pw + G.gap) + (half + 0.5) * G.pw, END = TX(7.5);
    let turn = 0, player = null, switch_ = null;
    // The lane that gets the number in row r and column q of a piece, and the half of the register.
    const lane = (r, q) => (turn ? 4 * q + (r >> 1) : 4 * r + (q >> 1)), half = (r, q) => (turn ? r : q) & 1;

    const make = () => [
      { k: "start", hold: 4, cap: `The **shared memory** contains four pieces of ${turn ? "b" : "a"} with 8 rows and 8 columns. We want to load all of them with a single instruction.` },
      { k: "ask", hold: 4.4, cap: "For this, every lane gives the **address of one row**: lane 0 that of row 0, lane 1 that of row 1, and so on." },
      { k: "tone", hold: 5, cap: turn ? "The colours show which lane needs which number. In b, the two numbers for a lane are **one below the other** rather than side by side." : "But a lane doesn't get the row whose address it gave. As the colours show, row 0 is needed by **lanes 0 to 3**, and row 1 by lanes 4 to 7." },
      { k: "fly", hold: 4.6, cap: turn ? "We can ask the instruction to **transpose** every piece on the way. The two numbers then end up side by side in one register." : "The instruction splits every row into **four pairs** and sends them to these lanes. A piece always goes into the same register of all lanes." },
      { k: "lane", l: 5, hold: 5.4 },
      { k: "all", hold: 5, paper: true, cap: turn ? "Every register now contains the numbers of b for **one instruction** of the matrix unit, in exactly the order that the unit expects." : "Registers 0 and 1 now contain what the matrix unit needs of a for **one instruction**. The other two already belong to the next one." }];
    // What a lane gets, and what happens to the row that it has named.
    function story(l) {
      const g = l >> 2, t = 2 * (l % 4), r = l % 8;
      if (turn) return `From all four pieces, **lane ${l}** receives rows ${t} and ${t + 1} of column ${g}. In the register, these two numbers are side by side.`;
      return `From all four pieces, **lane ${l}** receives columns ${t} and ${t + 1} of row ${g}. ${lane(r, t) === l ? "One of these pairs comes from the row whose address it gave." : `It gave the address of row ${l}, but this row goes to lanes ${4 * r} to ${4 * r + 3}.`}`;
    }

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), one = f.k === "lane", full = f.k === "fly" || one || f.k === "all", toned = full || f.k === "tone", w = G.pw - 1.6, h = G.ph - 1.7;
      text("h0", TX(3.5), 11, "shared memory", { c: "is-c2 is-bold", f: small ? 12.5 : 14 }); if (!small || turn || f.k !== "all") text("h1", G.lane, 11, "lanes", { c: "is-strong", f: small ? 12.5 : 14 });
      if (f.k !== "all") text("h2", (RX(0, -0.5) + RX(3, 1.5)) / 2, 11, "registers", { c: "is-strong", f: small ? 12.5 : 14 });
      range(8).forEach((q) => text(`q${q}`, TX(q), 30, q, { c: "is-tick" }));
      range(4).forEach((p) => {
        text(`p${p}`, G.tile - (small ? 5 : 8), (Y(8 * p) + Y(8 * p + 7)) / 2, `piece ${p}`, { a: "end", f: small ? 12 : 12.5 }); text(`r${p}`, (RX(p, 0) + RX(p, 1)) / 2, 30, p, { c: "is-tick" });
        L.push({ k: `b${p}`, t: "area", x: G.tile - 3, y: Y(8 * p) - G.ph / 2 - 2.4, w: 8 * G.pw + 6, h: 8 * G.ph + 4, r: 4, c: "is-c2 is-line" });
      });
      // The tile, the empty registers and the lanes.
      for (let p = 0; p < 4; p++) for (let r = 0; r < 8; r++) for (let q = 0; q < 8; q++) {
        const l = lane(r, q), on = one && l === f.l, y = Y(8 * p + r), to = { x: RX(p, half(r, q)), y: Y(l) };
        L.push({ k: `t${p}-${r}-${q}`, t: "cell", x: TX(q), y, w, h, r: 2, ...(toned ? { tone: laneTone(l), c: "is-cur is-f is-pick" } : { c: `${turn ? "is-c0" : "is-c5"} is-f is-pick` }), g: 0, o: !toned ? 0.62 : f.k === "tone" || on ? 1 : one ? 0.26 : 0.5, say: `row ${8 * p + r}, column ${q}, for lane ${l}` });
        L.push({ k: `s${p}-${l}-${half(r, q)}`, t: "cell", ...to, w, h, r: 2, c: "is-slot" });
        if (full) L.push({ k: `n${turn}-${p}-${r}-${q}`, t: "cell", ...to, w, h, r: 2, tone: laneTone(l), c: "is-cur is-f", g: on ? 0.25 : 0, o: one && !on ? 0.3 : 1, z: 0.2, ...(f.k === "fly" && !instant ? { start: [TX(q), y, w, h], delay: 0.35 * p, time: 1.5, ease: "io" } : {}) });
      }
      for (let l = 0; l < 32; l++) {
        const on = one && l === f.l;
        L.push({ k: `l${l}`, t: "cell", x: G.lane, y: Y(l), w: small ? 19 : 24, h: h + 0.6, r: 2.5, tone: laneTone(l), c: "is-cur is-f is-pick", g: on ? 0.3 : 0, o: one && !on ? 0.4 : 1, say: `lane ${l}` }, { k: `m${l}`, t: "text", x: G.lane, y: Y(l) + 0.4, s: l, f: 10.5, c: l % 4 < 2 ? "is-on-fill is-darker" : "is-strong", o: one && !on ? 0.5 : 1 });
        if (f.k === "ask") L.push({ k: `a${l}`, t: "line", x: G.lane - (small ? 11 : 14), y: Y(l), x2: END + 7, y2: Y(l), head: 6, tone: laneTone(l), c: "is-cur", w: 1.6, g: 0, ...(instant ? {} : { start: [G.lane - 14, Y(l)], delay: 0.03 * l, time: 0.6, ease: "out" }) });
      }
      // One lane: its four pairs, and the row that it has named.
      if (one) {
        const g = f.l >> 2, t = 2 * (f.l % 4), x2 = G.lane - (small ? 11 : 14), y2 = Y(f.l), move = { time: 0.5, ease: "io" };
        L.push({ k: "named", t: "line", x: x2, y: y2, x2: END + 7, y2, c: "is-dash", w: 1.2, head: 6 });
        for (let p = 0; p < 4; p++) {
          const x = turn ? TX(g) : TX(t + 0.5), y = turn ? (Y(8 * p + t) + Y(8 * p + t + 1)) / 2 : Y(8 * p + g), bw = (turn ? 1 : 2) * G.pw, bh = (turn ? 2 : 1) * G.ph;
          L.push({ k: `e${p}`, t: "line", x: x + bw / 2, y, x2, y2, q: [(END + x2) / 2 + 10, y], tone: laneTone(f.l), c: "is-cur is-bold", g: 0.15, ...move }, { k: `o${p}`, t: "cell", x, y, w: bw + 1, h: bh + 1, r: 4, tone: "var(--fg)", c: "is-cur is-ring", g: 0, z: 0.5, ...move }, { k: `u${p}`, t: "cell", x: (RX(p, 0) + RX(p, 1)) / 2, y: y2, w: 2 * G.pw + 1, h: G.ph + 1, r: 4, tone: "var(--fg)", c: "is-cur is-ring", g: 0, z: 0.5, ...move });
        }
        text("who", RX(3, 1.5) + 9, y2, `lane ${f.l}`, { a: "start", c: "is-strong", f: small ? 12.5 : 14, ...move });
      }
      // All ways together, and the registers that belong to one instruction of the matrix unit.
      if (f.k === "all") for (let p = 0; p < 4; p++) for (let r = 0; r < 8; r += turn ? 2 : 1) for (let q = 0; q < 8; q += turn ? 1 : 2) { const l = lane(r, q), y = Y(8 * p + r) + (turn ? G.ph / 2 : 0), x2 = G.lane - (small ? 11 : 14); L.push({ k: `y${turn}${p}-${l}`, t: "line", x: END + 5, y, x2, y2: Y(l), q: [(END + x2) / 2 + 10, y], tone: laneTone(l), c: "is-cur", w: 1.1, o: 0.6, g: 0, ...(instant ? {} : { start: [END + 5, y], delay: 0.012 * l, time: 0.7, ease: "io" }) }); }
      if (f.k === "all") (turn ? [[0, 0], [1, 1], [2, 2], [3, 3]] : [[0, 1], [2, 3]]).forEach(([p, q], i) => L.push({ k: `i${turn}${i}`, t: "area", x: RX(p, -0.5) - 4, y: Y(0) - G.ph / 2 - 3, w: RX(q, 1.5) - RX(p, -0.5) + 8, h: Y(31) - Y(0) + G.ph + 5, r: 5, c: `${turn ? "is-c0" : "is-c5"} is-line` }));
      if (f.k === "all") (turn ? [["one instruction each", 0, 3]] : [["one instruction", 0, 1], [small ? "the next" : "the next one", 2, 3]]).forEach(([s, p, q], i) => text(`j${i}`, (RX(p, -0.5) + RX(q, 1.5)) / 2, 11, s, { c: `${turn ? "is-c0" : "is-c5"} is-bold`, f: small ? 11.5 : 13.5 }));
      board.draw(L, instant);
      ui.setCaption(f.cap || story(f.l));
    }
    player = film(fig, make(), 900, draw, (f) => f.cap || story(f.l));
    switch_ = tools(ui).toggle("Transpose", [[0, "Off"], [1, "On"]], 0, (v) => { turn = +v; const F = make(); if (reduced.matches) { swap(player, F); return; } player.touched = true; player.setFrames(F); player.go(2, true); player.play(); });
    const choose = (k) => { const m = /^([lt])(\d+)(?:-(\d+)-(\d+))?$/.exec(k); if (!m) return; player.touched = true; player.pause(); draw({ k: "lane", l: m[1] === "l" ? +m[2] : lane(+m[3], +m[4]) }, true); };
    board.pick(choose); board.hover((k, real) => { if (real !== false) choose(k); });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ two-buffers */
  /* A model of one block, twice on the same clock. A step multiplies 128 × 8 numbers of a by 8 × 256 numbers of b, and the matrix
     units need 1,024 clocks for this (we've counted this). How long a load takes is an example, and the reader can change it.
     The colour of a tile and of a bar is the step that it belongs to. */
  register("two-buffers", (fig) => {
    const WORK = (128 * 256 * 8) / 256, END = 10 * WORK, DT = WORK / 4, ui = frame(fig, { title: "One buffer and two buffers" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 536 : 430, board = new Board(ui, W, H);
    const G = small ? { x0: 62, x1: 420, top: 12, half: 256, load: 14, unit: 52, bar: 32, cx: 98, cy: 142, w: 118, h: 62, t: 14, axis: 508 } : { x0: 112, x1: 636, top: 14, half: 196, load: 18, unit: 66, bar: 42, cx: 694, cy: 60, w: 138, h: 76, t: 15, axis: 402 };
    const X = (t) => G.x0 + ((G.x1 - G.x0) * t) / END, NAMES = ["one buffer", "two buffers"];
    let load = 1000, player = null;

    // When a step is loaded and multiplied. With two buffers, a load begins together with the multiplication of the step before.
    const plan = (two) => range(2 * END / WORK, (s) => { const step = two ? Math.max(load, WORK) : load + WORK, work = load + s * step; return { s, from: two && s ? work - step : work - load, work }; }).filter((q) => q.from < END);
    const share = (two) => Math.round((100 * WORK) / (two ? Math.max(load, WORK) : load + WORK));
    function make() {
      const F = range(END / DT + 1, (i) => ({ t: i * DT })), at = (t) => F.find((f) => f.t >= t), wait = load > WORK;
      Object.assign(F[0], { hold: 17, cap: `At first, both kernels wait for the numbers of step 1. In this example, such a load takes **${comma(load)} clocks**, and the multiplication ${comma(WORK)}.` });
      Object.assign(at(load), { hold: 17, cap: "The units can now multiply. With two buffers, the load for **step 2** begins at the same time, since its numbers go into the other pair of tiles." });
      Object.assign(at(load + WORK), { hold: 19, cap: wait ? "In both kernels, the units must wait again. But with two buffers, the load for step 2 is **already on its way**." : "With one buffer, the units must now wait for the next load. With two, the numbers of step 2 are **already there**, and the two pairs of tiles change their roles." });
      Object.assign(F[F.length - 1], { hold: 8, cap: wait ? "The loads now take up the whole time, which makes them the **limit**. A third buffer wouldn't change anything about this." : "With one buffer, the two times add up. With two buffers, a step only takes as long as the **longer one** of them." });
      let cap = "";
      F.forEach((f) => { cap = f.cap = f.cap || cap; });
      return F;
    }

    function draw(f, instant) {
      const L = [], t = f.t, text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), move = { time: 0.24 / (player ? player.speeds[player.speedIdx] : 1), ease: "lin" }, tone = (s) => HUES[(5 * s + 7) % 8];
      const area = (k, x, y, w, h, more) => L.push({ k, t: "area", x, y, w, h, r: 3, ...move, ...more });
      for (const two of [0, 1]) {
        const Y = G.top + G.half * two, steps = plan(two), bar = G.bar, y1 = Y + G.load, y2 = Y + G.unit, now = steps.find((q) => q.work <= t && t < q.work + WORK), done = steps.filter((q) => q.work + WORK <= t).length;
        text(`h${two}`, small ? 6 : 14, Y, NAMES[two], { a: "start", c: "is-strong", f: small ? 13.5 : 15 });
        text(`a${two}`, G.x0 - 10, y1 + bar / 2, "loads", { a: "end", f: 12.5 }); text(`b${two}`, G.x0 - 10, y2 + bar / 2, small ? "units" : "matrix units", { a: "end", f: 12.5 });
        area(`tl${two}`, G.x0, y1, G.x1 - G.x0, bar, { c: "is-soft" }); area(`tu${two}`, G.x0, y2, G.x1 - G.x0, bar, { c: "is-soft" });
        // The bars: first pale, because the plan is known, and then in full colour up to the present moment. The bar of a load is a frame that fills up.
        for (const q of steps) for (const [kind, from, len, y] of [["l", q.from, load, y1], ["w", q.work, WORK, y2]]) {
          const end = Math.min(from + len, END), full = clamp(t - from, 0, end - from), wide = X(end) - X(from), work = kind === "w";
          if (from >= END) continue;
          area(`${kind}f${two}-${q.s}`, X(from) + 0.8, y, Math.max(0, X(from + full) - X(from) - 1.6), bar, { c: "is-cur bd-solid", tone: work ? tone(q.s) : mix(tone(q.s), 36), o: full > 0 ? 1 : 0 });
          area(`${kind}p${two}-${q.s}`, X(from) + 0.8, y, wide - 1.6, bar, { c: work ? "is-cur bd-solid" : "is-cur", tone: tone(q.s), o: !work && full > 0 ? 1 : 0.32 });
          if (wide > (q.s > 8 ? 24 : 15)) text(`${kind}n${two}-${q.s}`, X(from) + wide / 2, y + bar / 2, q.s + 1, { c: work && full > 0 ? "is-on-fill is-darker" : "is-strong", f: small ? 12.5 : 14, o: full > 0 ? 1 : 0.62, ...move });
        }
        // The gaps of the units, and the barriers between a load and a multiplication.
        steps.forEach((q, i) => { const from = i ? steps[i - 1].work + WORK : 0, gap = Math.min(q.work, END) - from; if (X(from + gap) - X(from) > (small ? 27 : 32)) text(`g${two}-${q.s}`, X(from + gap / 2), y2 + bar / 2, "wait", { c: "is-tick", f: 11.5, o: t > from ? 1 : 0.6, ...move }); });
        const marks = two ? steps.map((q) => q.work) : steps.flatMap((q) => [q.work, q.work + WORK]);
        marks.filter((m) => m < END).forEach((m, i) => L.push({ k: `m${two}-${i}`, t: "line", x: X(m), y: y1 + bar - 3, x2: X(m), y2: y2 + 3, c: "is-strong", w: 2, o: m <= t ? 1 : 0.25, g: 0, ...move }));

        /* The tiles in the shared memory, in the arrangement of the product: a is on the left, b at the top, and the sums are in
           the corner. The second pair is outside of the first one. */
        const cx = G.cx, cy = Y + G.cy, gap = G.t + 4;
        for (let j = 0; j <= two; j++) {
          const ax = cx - gap * (j + 1), by = cy - gap * (j + 1), mine = steps.filter((q) => (two ? q.s % 2 === j : true) && q.from < t), last = mine[mine.length - 1], busy = now && (two ? now.s % 2 === j : true);
          for (const q of mine.slice(-2)) {
            const part = q === last ? clamp((t - q.from) / load, 0, 1) : 1, on = busy && now.s === q.s, o = on || t < q.work ? 1 : 0.32;
            area(`fa${two}-${q.s}`, ax, cy, G.t, G.h * part, { r: 2, c: "is-cur bd-solid", tone: tone(q.s), o }); area(`fb${two}-${q.s}`, cx, by, G.w * part, G.t, { r: 2, c: "is-cur bd-solid", tone: tone(q.s), o });
          }
          for (const [m, x, y, w, h] of [["a", ax, cy, G.t, G.h], ["b", cx, by, G.w, G.t]]) L.push({ k: `r${m}${two}${j}`, t: "cell", x: x + w / 2, y: y + h / 2, w: w + 2, h: h + 2, r: 3, ...(busy ? { c: "is-cur is-ring", tone: "var(--fg)", g: 0.16, z: 0.4 } : { c: `${m === "a" ? "is-c5" : "is-c0"} is-ring`, g: 0, o: 0.7 }) });
          if (two) text(`p${j}`, ax + G.t / 2, by + G.t / 2 + 0.5, "AB"[j], { c: busy ? "is-strong" : "", f: 12.5 });
        }
        text(`na${two}`, cx - gap / 2 - (two ? gap / 2 : 0) - 2, cy + G.h + 11, "a", { c: "is-code is-c5", f: 13.5 }); text(`nb${two}`, cx + G.w + 11, cy - gap / 2 - (two ? gap / 2 : 0) - 2, "b", { c: "is-code is-c0", f: 13.5 }); text(`nc${two}`, cx + G.w + 11, cy + G.h - 8, "c", { c: "is-code is-c2", f: 13.5 });
        area(`c${two}`, cx, cy, G.w, G.h, { c: "is-c2 bd-solid", o: 0.1 + 0.05 * done, r: 4 });
        L.push({ k: `cr${two}`, t: "cell", x: cx + G.w / 2, y: cy + G.h / 2, w: G.w + 2, h: G.h + 2, r: 4, ...(now ? { c: "is-cur is-ring", tone: tone(now.s), g: 0.14, z: 0.3 } : { c: "is-c2 is-ring", g: 0, o: 0.7 }) });
        text(`d${two}`, cx + G.w / 2, cy + G.h / 2 - 9, done, { c: "is-num", f: 25 }); text(`dn${two}`, cx + G.w / 2, cy + G.h / 2 + 15, done === 1 ? "step done" : "steps done", { f: 12.5 });

        // The present moment. The line has a gap at the height of the numbers, so it never goes through one of them.
        [[y1 - 6, y1 + bar / 2 - 9], [y1 + bar / 2 + 9, y2 + bar / 2 - 9], [y2 + bar / 2 + 9, y2 + bar + 6]].forEach(([a, b], i) => L.push({ k: `now${two}${i}`, t: "line", x: X(t), y: a, x2: X(t), y2: b, c: "is-strong", w: 1.8, g: 0.08, z: 0.5, ...move }));
        // How long a step takes, and how much of this time the units work.
        const sum = two ? `max(${comma(load)}, ${comma(WORK)})` : `${comma(load)} + ${comma(WORK)}`, all = comma(two ? Math.max(load, WORK) : load + WORK), pct = `${share(two)} %`;
        if (small) { const x = 246, y = cy - 28; text(`s${two}`, x, y, sum, { a: "start", c: "is-code", f: 13 }); text(`sv${two}`, x, y + 22, all, { a: "start", c: "is-num", f: 18 }); text(`st${two}`, x + 10.9 * all.length + 7, y + 23, "clocks", { a: "start", f: 12.5 }); text(`su${two}`, x, y + 56, "units busy", { a: "start", f: 12.5 }); text(`sp${two}`, x, y + 76, pct, { a: "start", c: "is-num", f: 18 }); }
        else { const y = y2 + bar + 23; text(`st${two}`, G.x0, y, "clocks for a step", { a: "start", f: 13 }); text(`s${two}`, G.x0 + 116, y, `${sum} =`, { a: "start", c: "is-code", f: 13.5 }); text(`sv${two}`, G.x0 + 116 + 8.12 * (sum.length + 3), y, all, { a: "start", c: "is-num", f: 18 }); text(`su${two}`, G.x1 - 65, y, "units busy", { a: "end", f: 13 }); text(`sp${two}`, G.x1, y, pct, { a: "end", c: "is-num", f: 18 }); }
      }
      // The clock.
      L.push({ k: "axis", t: "line", x: G.x0, y: G.axis, x2: G.x1, y2: G.axis, c: "is-axis" });
      range(6).forEach((i) => { const x = X(2000 * i); L.push({ k: `k${i}`, t: "line", x, y: G.axis, x2: x, y2: G.axis + 4, c: "is-axis" }); if (!small || i !== 4) text(`kn${i}`, x, G.axis + 15, i === 5 ? "10,000 clocks" : comma(2000 * i), { c: "is-tick", ...(i === 5 ? { a: "end", x: G.x1 } : {}) }); });
      L.push({ k: "now", t: "dot", x: X(t), y: G.axis, r: 4, c: "is-cur is-f", g: 0.2, z: 0.4, ...move });
      board.draw(L, instant);
      ui.setCaption(f.cap);
    }
    player = film(fig, make(), 240, draw);
    tools(ui).slider("Load", { min: 200, max: 2000, step: 100, value: load, format: (v) => `${comma(v)} clocks` }, (v) => { load = v; swap(player, make()); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- small-floats */
  /* The formats are not a table: all marks, codes and errors come from the numbers of bits in the exponent and in the fraction.
     The first view has three lines, and each of them enlarges a part of the one above: the ranges of all formats, the marks of
     one format, and the neighbours of x. The second view rounds 1,000 random numbers, and the reader can move them. */
  register("small-floats", (fig) => {
    const FLOATS = { FP16: [5, 10], BF16: [8, 7], E5M2: [5, 2], E4M3: [4, 3], INT8: [0, 7] }, NAMES = Object.keys(FLOATS), up = (n) => [...String(n)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] || "⁻").join("");
    let view = "one", name = "E4M3", x = 0.35, power = 0, player = null, kind = null, slide = null;
    const ui = frame(fig, { title: "The numbers of a format", tabs: [["one", "One number"], ["many", "Many numbers"]], tab: view, onTab: (v) => { view = v; name = "E4M3"; power = 0; slide.el.hidden = v === "one"; const F = make(); if (reduced.matches) swap(player, F); else replay(player, F); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 490 : 422, board = new Board(ui, W, H), show = facts(ui.stage);
    const comb = new Lines(board, [[mix("var(--vz-bad)", 58), small ? 0.8 : 0.9]], { light: 0.1 }), cloud = new Points(board, [0, 0, W, H], { palette: [BLUE, "var(--vz-bad)"], size: small ? 2.6 : 3.3, arc: 0.05 }), NOTHING = { ends: new Float32Array([-90, -90, -90, -90]) };

    function format(key) {
      const [e, m] = FLOATS[key], whole = key === "INT8", bias = 2 ** (e - 1) - 1, first = 1 - bias, low = whole ? 1 : 2 ** (first - m), max = whole ? 127 : key === "E4M3" ? 448 : 2 ** bias * (2 - 2 ** -m);
      const exponent = (v) => { const q = Math.floor(Math.log2(v)); return 2 ** q > v ? q - 1 : 2 ** (q + 1) <= v ? q + 1 : q; }, step = (v) => (whole ? 1 : 2 ** (Math.max(v ? exponent(v) : first, first) - m));
      // To the nearest number of the format, and to the even one in the middle. What is too large becomes the largest number.
      const round = (v) => { const u = step(v), n = Math.floor(v / u), r = v / u - n; return Math.min((r > 0.5 || (r === 0.5 && n % 2) ? n + 1 : n) * u, max); };
      const parts = (r) => { const q = r ? Math.max(exponent(r), first) : first, tiny = r < 2 ** first; return whole ? [0, r] : tiny ? [0, r / low, first] : [q + bias, (r / 2 ** q - 1) * 2 ** m, q]; };
      const list = () => { const out = []; for (let v = low; v <= max; v += step(v)) out.push(v); return out; };
      return { key, e, m, whole, low, max, step, round, parts, list, dense: m > 5 && !whole, first };
    }
    const AXIS = { FP16: [-26.4, 17.6], BF16: [-139, 132], E5M2: [-17.9, 16.9], E4M3: [-10.7, 9.7], INT8: [-1.9, 7.9] };
    const TICKS = { FP16: [[2 ** -24, "6·10⁻⁸"], [1e-6, "10⁻⁶"], [1e-4, "10⁻⁴"], [0.01, "0.01"], [1, "1"], [100, "100"], [65504, "65,504"]], BF16: [[2 ** -133, "9·10⁻⁴¹"], [1e-25, "10⁻²⁵"], [1e-10, "10⁻¹⁰"], [1, "1"], [1e10, "10¹⁰"], [1e25, "10²⁵"], [3.39e38, "3·10³⁸"]], E5M2: [[2 ** -16, "1.5·10⁻⁵"], [0.001, "0.001"], [0.03, "0.03"], [1, "1"], [100, "100"], [57344, "57,344"]], E4M3: [[2 ** -9, "0.002"], [0.01, "0.01"], [0.1, "0.1"], [1, "1"], [10, "10"], [100, "100"], [448, "448"]], INT8: [1, 2, 4, 8, 16, 32, 64, 127].map((v) => [v, String(v)]) };
    const say = (v, d = 5) => { if (!v) return "0"; const k = Math.floor(Math.log10(v)); if (k > 5 || k < -4) return `${+(v / 10 ** k).toPrecision(3)}·10${up(k)}`; const n = +v.toPrecision(d); return n >= 1000 ? n.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : String(n); };
    const tick = (s) => (/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(s) ? { f: 11 } : { c: "is-tick" });      // the font of the code has wide small digits
    const percent = (e) => `${e >= 0.0995 ? Math.round(100 * e) : +(100 * e).toPrecision(2)} %`, line2 = (v, [a, b], x0, x1) => x0 + ((x1 - x0) * (Math.log2(v) - a)) / (b - a);

    const ONE = [
      { f: "E4M3", x: 0.35, hold: 6, paper: true, cap: "The marks on the line are the **126 positive numbers** of E4M3. Since 0.35 isn't among them, we must round it to the nearest one." },
      { f: "E4M3", x: 5.3, hold: 6, cap: "From one power of two to the next, there are always eight marks. This limits the relative error to **about 6 %**." },
      { f: "E4M3", x: 0.0046, hold: 6, cap: "Below 1/64, however, all marks have the **same distance**. The smaller a number is here, the larger its relative error can be, up to 100 %." },
      { f: "E4M3", x: 700, hold: 5, cap: "The last mark is at **448**. Any larger number is simply rounded down to this one." },
      { f: "E5M2", x: 700, hold: 6, cap: "E5M2 has one more bit for the exponent, which extends its range considerably. In return, only **four marks** are left for every power of two." },
      { f: "FP16", x: 700.3, hold: 6, cap: "With FP16, there are **1,024 marks** for every power of two. We need to enlarge the line to see them one by one." },
      { f: "BF16", x: 700.3, hold: 6, cap: "BF16 covers the same range as a float, up to 3.4·10³⁸. But with only **128 marks** for every power of two, it's less precise than FP16." },
      { f: "INT8", x: 5.3, hold: 6, cap: "The distance between two integers is **always the same**. The relative error is therefore large for small numbers and small for large ones." }];
    const MANY = [
      { s: 0, hold: 6, cap: "Here are 1,000 random numbers from a normal distribution. Most of them are **smaller than 0.002**, which is where E4M3 begins." },
      { s: 0, round: true, hold: 6, cap: "**Most of these numbers** are too small for E4M3 and have become 0. For a product, such a matrix would be useless." },
      { s: 10, hold: 5, cap: "Before the rounding, we can multiply all numbers by the same power of two, here by **2¹⁰**. This moves them into the middle of the range." },
      { s: 10, round: true, hold: 6, cap: "Now there's a mark close to every number. At the end, we merely need to divide the result by 1,024 again." }];
    const make = () => (view === "one" ? ONE : MANY);

    /* --- one number */
    const G = small ? { x0: 48, x1: 420, top: 10, pitch: 13, e0: 100, e1: 184, mark: 214, box: [6, 260, 418, 108], bits: [30, 402, 22, 24], k: 2.45 } : { x0: 62, x1: 846, top: 10, pitch: 15, e0: 112, e1: 214, mark: 247, box: [14, 296, 520, 118], bits: [566, 325, 15.2, 26], k: 3.45 };
    const WIDE = [-27.6, 18];
    function one(f, instant) {
      const L = [], F = format(name), r = F.round(x), err = Math.abs(x - r) / x, text = (k, px, y, s, more) => L.push({ k, t: "text", x: px, y, s, ...more }), move = { time: f.own ? 0.2 : 0.8, ease: "io" }, X1 = (v) => clamp(line2(v, WIDE, G.x0, G.x1), G.x0, G.x1), X = (v) => line2(v, AXIS[name], G.x0, G.x1), px = X(x);
      cloud.clear();
      // The ranges of all formats. BF16 goes on at both ends.
      NAMES.forEach((key, i) => {
        const q = format(key), y = G.top + i * G.pitch, a = X1(q.low), b = X1(q.max), on = key === name;
        text(`o${key}`, G.x0 - 9, y, key, { a: "end", c: on ? "is-strong" : "", f: 12 });
        L.push({ k: `r${key}`, t: "area", x: a, y: y - 3.6, w: b - a, h: 7.2, r: 3.6, c: `${on ? "is-cur bd-solid" : "is-c7 bd-solid"} is-pick`, o: on ? 1 : 0.42, say: `${key}, from ${say(q.low, 2)} to ${say(q.max)}` });
      });
      const oy = G.top + NAMES.indexOf(name) * G.pitch, ty = G.top + 5 * G.pitch - 2;
      const INK = { tone: "var(--fg)", c: "is-cur is-f" };      // x itself. Its rounded value is green, and the error is red.
      L.push({ k: "ox", t: "dot", x: X1(x), y: oy, r: 4.8, ...INK, g: 0.15, z: 0.4, ...move });
      for (const [v, s] of [[1e-6, "10⁻⁶"], [1e-3, "0.001"], [1, "1"], [1000, "1,000"]]) text(`ot${s}`, X1(v), ty + 5, s, tick(s));

      // The relative error, with a logarithmic scale. Its largest values are half of a step, divided by x.
      const YE = (e) => G.e1 + ((G.e0 - G.e1) * (Math.log10(clamp(e, 1e-4, 1)) + 4)) / 4, [lo, hi] = AXIS[name], at = (l) => G.x0 + ((G.x1 - G.x0) * (l - lo)) / (hi - lo);
      [[1, "100 %"], [0.1, "10 %"], [0.01, "1 %"], [0.001, "0.1 %"]].forEach(([e, s], i) => { L.push({ k: `g${i}`, t: "line", x: G.x0, y: YE(e), x2: G.x1, y2: YE(e), c: "is-grid" }); text(`gt${i}`, G.x0 - 8, YE(e), s, { a: "end", c: "is-tick" }); });
      const P = [[lo, 1], [Math.log2(F.low / 2), 1]], half = (l, u) => u / 2 / 2 ** l;
      if (F.whole) P.push([Math.log2(127), 1 / 254]);
      else if (hi - lo > 100) P.push([F.first + 1, 2 ** (-F.m - 1)], [Math.log2(F.max), 2 ** (-F.m - 1)]);
      else { P.push([F.first + 1, half(F.first + 1, 2 ** (F.first - F.m))]); for (let q = F.first + 1; 2 ** q < F.max; q++) { const end = Math.min(q + 1, Math.log2(F.max)), u = 2 ** (q - F.m); P.push([q, half(q, u)], [end, half(end, u)]); } }
      P.push([Math.log2(F.max), 1e-4]); for (let l = Math.log2(F.max) + 0.004; l < hi; l += (hi - lo) / 240) P.push([l, 1 - F.max / 2 ** l]);
      const path = P.map(([l, e], i) => `${i ? "L" : "M"}${at(l).toFixed(1)} ${YE(e).toFixed(1)}`).join("");
      L.push({ k: `ef${name}`, t: "path", d: `${path}L${G.x1} ${G.e1}L${G.x0} ${G.e1}Z`, c: "is-bad is-fill" }, { k: `el${name}`, t: "path", d: path, c: "is-bad" });
      text("en", (G.x0 + G.x1) / 2, G.e0 + 7, "relative error", { f: 12.5 });
      const all = F.dense ? [] : F.list(), ends = [];
      if (!F.dense && !(small && name === "E5M2")) [0, ...all].slice(0, -1).forEach((a, i) => { const b = all[i], c = (a + b) / 2, d = b - c, put = (from, sign) => { let last = null; for (const q of [0.004, 0.03, 0.12, 0.4, 1]) { const v = from + sign * d * q, p = [X(v), YE((d * q) / v)]; if (last) ends.push(...last, ...p); last = p; } }; if (a) put(a, 1); put(b, -1); });
      comb.set(ends.length ? { ends: new Float32Array(ends) } : NOTHING);

      // The marks of the format. Where they are too close, there's a band.
      const y = G.mark, mark = (i, v, big) => L.push({ k: `k${i}`, t: "line", x: X(v), y: y - (big ? 23 : 16), x2: X(v), y2: y, c: "is-cur", tone: "var(--vz-c5)", w: big ? 1.7 : small ? 0.9 : 1.2, o: big ? 1 : 0.75, g: 0, ...move });
      L.push({ k: "axis", t: "line", x: G.x0, y, x2: G.x1, y2: y, c: "is-axis" });
      if (F.dense) { const from = name === "FP16" ? F.low * 8 : F.low; L.push({ k: "band", t: "area", x: X(from), y: y - 16, w: X(F.max) - X(from), h: 16, r: 1, c: "is-c5 bd-solid", o: 0.62 }); if (name === "FP16") range(8, (i) => i + 1).forEach((q) => mark(q, q * F.low, q === 1)); mark("z", F.max, true); if (name === "BF16") mark("a", F.low, true); }
      else all.forEach((v, i) => mark(i, v, Number.isInteger(Math.log2(v)) || v === F.max));
      TICKS[name].forEach(([v, s], i) => { if (!small || i !== 1 || !(F.dense || name === "E5M2")) text(`x${i}`, clamp(X(v), 0, W - 3.4 * s.length), y + 14, s, { ...tick(s), ...move }); });
      L.push({ k: "px", t: "line", x: px, y: YE(err), x2: px, y2: y, ...INK, w: 1.6, g: 0, ...move }, { k: "pe", t: "dot", x: px, y: YE(err), r: 4.6, c: "is-bad is-f", g: 0.3, z: 0.6, ...move }, { k: "drag2", t: "dot", x: px, y, r: 7, ...INK, c: "is-cur is-f is-grab", g: 0.2, z: 0.8, say: `x is ${say(x)}, rounded to ${say(r, 6)}`, ...move });

      // The neighbours of x, with an ordinary scale.
      const [bx, by, bw, bh] = G.box, u = F.step(r), wide = Math.max(G.k * u, 1.2 * Math.abs(x - r)), a = Math.max(r - wide, -0.35 * u), Z = (v) => bx + 14 + ((bw - 28) * (v - a)) / (2 * wide), zy = by + bh - 30, near = [r];
      for (let v = r; v < F.max && v + F.step(v) <= a + 2 * wide; ) { v += F.step(v); near.push(v); }
      for (let v = r; v > 0; ) { v -= F.step(v * (1 - 1e-6)); if (v < a) break; near.unshift(v); }
      L.push({ k: "fl", t: "line", x: px - 2, y: y + 24, x2: bx, y2: by, c: "is-hair", ...move }, { k: "fr", t: "line", x: px + 2, y: y + 24, x2: bx + bw, y2: by, c: "is-hair", ...move }, { k: "box", t: "area", x: bx, y: by, w: bw, h: bh, r: 8 }, { k: "za", t: "line", x: bx + 8, y: zy, x2: bx + bw - 8, y2: zy, c: "is-axis" });
      const named = [], room = (v) => 6.9 * say(v).length + 10;
      for (const v of [r, ...near]) if (named.every((q) => q === v ? false : Math.abs(Z(q) - Z(v)) > (room(q) + room(v)) / 2)) named.push(v);
      near.forEach((v) => { const on = v === r; L.push({ k: `n${say(v, 9)}`, t: "line", x: Z(v), y: zy - (on ? 30 : 19), x2: Z(v), y2: zy, c: on ? "is-cur is-bold" : "is-cur", tone: on ? "var(--vz-ok)" : "var(--vz-c5)", w: on ? 3.4 : 1.8, g: on ? 0.2 : 0, ...move }); if (named.includes(v)) text(`m${say(v, 9)}`, clamp(Z(v), bx + room(v) / 2 - 2, bx + bw - room(v) / 2 + 2), zy + 14, say(v), { c: on ? "is-num" : "is-tick", f: on ? 13 : 11, ...move }); });
      const zx = Z(x), zr = Z(r), ball = by + 34;
      if (Math.abs(zx - zr) > 1) L.push({ k: "miss", t: "line", x: zx, y: zy, x2: zr, y2: zy, c: "is-bad", w: 4, g: 0.1, ...move }, { k: "fall", t: "line", x: zx, y: ball, x2: zr + (zx > zr ? 5 : -5), y2: zy - 32, head: 7, c: "is-bad", w: 1.8, g: 0, ...move });
      L.push({ k: "drag3", t: "dot", x: zx, y: ball, r: 8, ...INK, c: "is-cur is-f is-grab", g: 0.2, z: 0.9, say: `x is ${say(x)}, rounded to ${say(r, 6)}`, ...move });
      text("xv", clamp(zx, bx + 40, bx + bw - 40), ball - 19, say(x), { c: "is-num", f: 14, ...move });

      // The code of the result, with its three parts.
      const [cx, cy, cw, ch] = G.bits, [E, M, q] = F.parts(r), n = 1 + F.e + F.m, w = n === 16 ? cw : small ? 34 : 29, binary = (v, len) => v.toString(2).padStart(len, "0").split(""), groups = F.whole ? [["sign", "is-c7", ["0"]], ["number", "is-c3", binary(M, 7)]] : [["sign", "is-c7", ["0"]], ["exponent", "is-c1", binary(E, F.e)], ["fraction", "is-c3", binary(M, F.m)]];
      let gx = cx, i = 0;
      text("ct", cx, cy - 26, `the ${n} bits of ${say(r, 6)}`, { a: "start", f: 12.5 });
      for (const [s, c, bits] of groups) { const x0 = gx; for (const b of bits) { L.push({ k: `b${i}`, t: "cell", x: gx + w / 2, y: cy, w: w - 1.6, h: ch, r: 3, c: `${c} is-mono`, s: b, f: n === 16 ? 13 : 15, g: 0, ...move }); gx += w; i++; } text(`c${s}`, (x0 + gx) / 2, cy + ch / 2 + 13, s, { c, f: 12, ...move }); gx += 8; }
      text("cf", cx, cy + ch / 2 + 38, F.whole ? `= ${say(r)}` : E ? `2${up(q)} · (1 + ${comma(M)}/${comma(2 ** F.m)})` : r ? `2${up(q)} · ${comma(M)}/${comma(2 ** F.m)}` : "= 0", { a: "start", c: "is-strong", f: 15 });
      board.draw(L, instant);
      show([["x", say(x)], ["rounded", say(r, 6)], ["error", percent(err)]]);
      ui.setCaption(f.cap || (f.own === "format" ? ONE.find((q) => q.f === name).cap.split(" Since 0.35")[0] : !r ? `The number ${say(x)} is too close to 0 for this format and becomes **0**. This is an error of 100 %.` : x > F.max ? `The last mark is at **${say(F.max)}**, and ${say(x)} is simply rounded down to this one.` : err < 1e-9 ? `The number ${say(x)} is itself one of the marks. We can store it **without any error**.` : `The nearest mark to ${say(x)} is **${say(r, 6)}**. From there, it's a distance of ${say(u, 6)} to the next one, which is ${say(r + u, 6)}.`));
    }

    /* --- many numbers */
    const M = small ? { x0: 72, x1: 420, base: 376, d: 2.7, zero: [8, 16], far: 6 } : { x0: 88, x1: 846, base: 296, d: 3.45, zero: [14, 16], far: 10 }, SPAN = [-17.4, 10.1];
    const RAW = (() => { const r = rng(2955); return range(1000, () => 0.001 * Math.abs(Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()))); })();
    function many(f, instant) {
      const L = [], F = format(name), X = (v) => clamp(line2(v, SPAN, M.x0, M.x1), M.x0, M.x1), text = (k, px, y, s, more) => L.push({ k, t: "text", x: px, y, s, ...more }), move = { time: 0.6, ease: "io" }, V = RAW.map((v) => v * 2 ** f.s), R = V.map(F.round), n = V.length, px = new Float32Array(n), py = new Float32Array(n), c = new Float32Array(n), piles = new Map();
      comb.set(NOTHING);
      V.forEach((v, i) => {
        // The zeros are a pile on the left. The numbers that are too large are a pile after the end of the range.
        const r = f.round ? R[i] : v, over = f.round && v > F.max, gap = f.round && r ? X(r + F.step(r)) - X(r) : 0, sparse = gap > 0.6 * M.d, wide = !r ? M.zero[1] : over ? M.far : sparse ? Math.max(1, Math.floor(Math.min(gap * 0.8, 28) / M.d)) : 1, key = !r ? "0" : over ? "far" : sparse ? r : Math.floor(X(r) / M.d), k = piles.get(key) || 0, col = k % wide, row = Math.floor(k / wide);
        piles.set(key, k + 1);
        px[i] = (!r ? M.zero[0] + (col + 0.5) * M.d : over ? X(F.max) + 3 + (col + 0.5) * M.d : (sparse ? X(r) : (key + 0.5) * M.d) + (col - (wide - 1) / 2) * M.d) / W; py[i] = (M.base - 4 - (row + 0.5) * M.d) / H; c[i] = f.round && (!r || v > F.max) ? 1 : 0;
      });
      cloud.set({ x: px, y: py, c }, { time: f.own ? 0.7 : 1.7, instant });
      const zeros = R.filter((r) => !r).length, large = V.filter((v) => v > F.max).length, err = Math.sqrt(V.reduce((s, v, i) => s + (v - R[i]) ** 2, 0) / V.reduce((s, v) => s + v * v, 0));
      // The range of the format, its marks, and the place for the zeros.
      const lo = X(F.low), hi = X(F.max), top = small ? 60 : 52, y = M.base;
      L.push({ k: "range", t: "area", x: lo - 3, y: top, w: hi - lo + 6, h: y - top, r: 6, c: "is-c7 is-soft", ...move }); text("rn", (lo + hi) / 2, top - 13, `range of ${name}`, { f: 13, ...move });
      L.push({ k: "zero", t: "area", x: M.zero[0] - 4, y: top, w: M.zero[1] * M.d + 8, h: y - top, r: 6, c: "is-soft" }); text("zn", M.zero[0] + (M.zero[1] * M.d) / 2, y + 26, "0", { c: "is-num", f: 14 });
      L.push({ k: "axis", t: "line", x: M.x0, y: y + 12, x2: M.x1, y2: y + 12, c: "is-axis" }, { k: "ground", t: "line", x: M.zero[0] - 4, y: y + 12, x2: M.zero[0] + M.zero[1] * M.d + 4, y2: y + 12, c: "is-axis" });
      if (F.dense) L.push({ k: "band", t: "area", x: lo, y: y + 1, w: hi - lo, h: 11, r: 1, c: "is-c5 bd-solid", o: 0.62, ...move });
      else F.list().filter((v) => v < 2 ** SPAN[1]).forEach((v, i) => { const big = Number.isInteger(Math.log2(v)); L.push({ k: `k${i}`, t: "line", x: X(v), y: y + (big ? 1 : 4), x2: X(v), y2: y + 12, c: "is-cur", tone: "var(--vz-c5)", w: big ? 1.6 : small ? 0.8 : 1.1, o: big ? 1 : 0.75, g: 0, ...move }); });
      for (const [v, s] of [[1e-5, "10⁻⁵"], [1e-4, "10⁻⁴"], [1e-3, "0.001"], [0.01, "0.01"], [0.1, "0.1"], [1, "1"], [10, "10"], [100, "100"], [1000, small ? "" : "1,000"]]) text(`t${v}`, X(v), y + 26, s, tick(s));
      text("mul", small ? 8 : 14, 14, f.s ? `1,000 numbers, multiplied by ${comma(2 ** f.s)}` : "1,000 numbers", { a: "start", c: "is-strong", f: small ? 13.5 : 15 }); text("mr", W - (small ? 8 : 14), 14, f.round ? "rounded" : small ? "not rounded" : "not rounded yet", { a: "end", f: small ? 12.5 : 13.5 });
      board.draw(L, instant);
      show(f.round ? [["become 0", comma(zeros)], ["too large", comma(large)], ["error", percent(err)]] : [["smaller than " + say(F.low, 2), comma(V.filter((v) => v < F.low).length)], ["too large", comma(large)]]);
      ui.setCaption(f.cap || (zeros > 500 ? `**${zeros === n ? "All" : "Most"} of these numbers** are too small for ${name} and have become 0. For a product, such a matrix would be useless.` : zeros > 60 ? `${zeros > 150 ? "Many" : "Some"} of these numbers are still too small for ${name} and have become **0**. A larger factor would help.` : large > 5 ? `This factor is too large. ${large > 500 ? "Most" : "Some"} of the numbers are now beyond the end of the range, and all of these become **${say(F.max)}**.` : f.s ? `Now nearly all numbers have a mark close to them. At the end, we merely need to divide the result by ${comma(2 ** f.s)} again.` : `The range of ${name} is large enough for these numbers. We don't need a factor here.`));
    }

    function draw(f, instant) {
      board.size(W, view === "one" ? H : small ? 412 : 334);
      if (view === "one") { if (!f.own) { name = f.f; x = f.x; } one(f, instant); } else { if (!f.own) { name = "E4M3"; power = f.s; } many(f, instant); }
      if (kind) kind.set(name);
      if (slide) slide.set(power);
    }
    player = film(fig, make(), 900, draw);
    const mine = (more, instant) => { player.touched = true; player.pause(); draw({ own: true, s: power, round: true, ...more }, instant); }, T = tools(ui);
    kind = T.toggle(small ? "" : "Format", NAMES.map((k) => [k, k]), name, (k) => { name = k; const [a, b] = AXIS[k]; x = clamp(x, 2 ** (a + 0.6), 2 ** (b - 0.4)); mine({ own: "format" }, false); });
    slide = T.slider("Multiply by", { min: 0, max: 20, value: 0, format: (s) => comma(2 ** s) }, (s) => { power = s; mine({}, false); });
    slide.el.hidden = true;
    board.pick((k) => { const key = k.slice(1); if (FLOATS[key]) { name = key; const [a, b] = AXIS[key]; x = clamp(x, 2 ** (a + 0.6), 2 ** (b - 0.4)); mine({ own: "format" }, false); } });
    // The reader moves x on the long line, or more exactly on the enlarged one. The scale of that one stays the same during a move.
    let held = null;
    board.drag((k, px, py, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); const F = format(name), r = F.round(x), wide = Math.max(G.k * F.step(r), 1.2 * Math.abs(x - r)); held = { px, x, per: (2 * wide) / (G.box[2] - 28) }; return; }
      if (phase === "end") { held = null; return; }
      const [a, b] = AXIS[name], v = k === "drag3" ? held.x + (px - held.px) * held.per : 2 ** (a + ((b - a) * (px - G.x0)) / (G.x1 - G.x0));
      x = +clamp(v, 2 ** (a + 0.1), 2 ** (b - 0.1)).toPrecision(name === "FP16" ? 5 : 4); mine({}, true);
    });
    if (reduced.matches) player.go(player.frames.findIndex((f) => f.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------ block-scale */
  /* The scale of a block is the smallest power of two for which its largest number fits into 127 steps. The picture always shows
     the numbers from −2.35 to 2.35, so a much larger number leaves it, and we see what its scale does to all the others. */
  register("block-scale", (fig) => {
    const SIDE = 32, SEED = 20993, SPOT = 10, up = (n) => [...String(n)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] || "⁻").join("");
    let view = "one", player = null, slide = null, scales = null, place = 3 * SIDE + SPOT;
    const ui = frame(fig, { title: "The scale of a block", tabs: [["one", "One block"], ["eight", "Eight blocks"]], tab: view, onTab: (v) => { view = v; slide.el.hidden = v !== "one"; scales.el.hidden = v === "one"; const F = make(); if (reduced.matches) swap(player, F); else replay(player, F); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 480 : 428, board = new Board(ui, W, H), show = facts(ui.stage), box = [0, 0, W, H], NOTHING = { ends: new Float32Array([-90, -90, -90, -90]) };
    const poles = new Lines(board, HUES.map((c) => [mix(c, 62), small ? 1 : 2]), { light: 0.12 }), values = new Points(board, box, { palette: HUES, size: small ? 2.6 : 3.6, arc: 0 }), wrong = new Points(board, box, { palette: HUES, size: small ? 2.6 : 3.8, arc: 0 });
    // Random numbers from a normal distribution. The block of the first view is also the fourth one of the second view.
    const ALL = (() => { const r = rng(SEED), next = () => 0.7 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), own = range(SIDE, next), rest = range(7 * SIDE, next); return [...rest.slice(0, 3 * SIDE), ...own, ...rest.slice(3 * SIDE)]; })();
    let block = ALL.slice(3 * SIDE, 4 * SIDE), times = 1;
    const exponent = (list) => { const most = Math.max(...list.map(Math.abs)); let e = -20; while (most > 127 * 2 ** e) e++; return e; }, whole = (v) => { const n = Math.floor(v), r = v - n; return r > 0.5 || (r === 0.5 && n % 2) ? n + 1 : n; };
    const round = (v, e) => whole(v / 2 ** e) * 2 ** e, error = (v, e) => (v ? Math.abs(round(v, e) - v) / Math.abs(v) : 0), mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const percent = (e) => `${e >= 0.0995 ? Math.round(100 * e) : +(100 * e).toPrecision(2)} %`, say = (v) => (Math.abs(v) >= 100 ? comma(Math.round(Math.abs(v))) : Math.abs(v).toPrecision(3).replace(/\.?0+$/, "")), step = (e) => `2${up(e)} = ${2 ** e >= 0.1 ? 2 ** e : +(2 ** e).toPrecision(3)}`, short = (e) => (e < 0 ? `1/${2 ** -e}` : String(2 ** e)), WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

    const ONE = [
      { k: "all", times: 1, hold: 5, cap: "All 32 numbers of a block are rounded to the nearest line. These lines are the integers from −127 to 127 times the **scale**." },
      { k: "all", times: 1, top: true, hold: 6, cap: "The largest number decides about the scale, since it must still fit into 127 steps. In this block, this leads to **2⁻⁶**. (Only every 8th line is drawn.)" },
      { k: "grow", times: 100, hold: 5.4, cap: "Now one of the numbers is **100 times larger**. With the old scale, it would be 3,802 steps away from 0, but we only have 127." },
      { k: "all", times: 100, hold: 5.4, cap: "The scale must therefore grow to 2⁻¹, which puts the lines 32 times further apart. All other numbers must make do with these lines as well." },
      { k: "all", times: 100, hold: 5, cap: "**Five numbers have become 0**, and on average, the others are much less precise than before. A single large number is enough for this." }];
    const SPOILT = "Again, one of the numbers is now **100 times larger**. Since all blocks share the same scale, the errors become large everywhere.", SAVED = "If every block has its own scale, the large number only spoils the **31 numbers next to it**. The other blocks are just as precise as before.";
    const EIGHT = [
      { one: true, calm: true, hold: 5.4, cap: "All of these 256 numbers have about the same size. In this case, **one scale for all** of them is perfectly sufficient." },
      { one: true, hold: 6, cap: SPOILT }, { one: false, hold: 6, cap: SAVED }];
    const make = () => (view === "one" ? ONE : EIGHT);

    const G = small ? { x0: 40, x1: 424, mid: 146, k: 54, e1: 336, e0: 456 } : { x0: 56, x1: 846, mid: 148, k: 56, e1: 326, e0: 410 }, R = 2.35;
    const YE = (e) => G.e0 - ((G.e0 - G.e1) * Math.log10(clamp(e, 0.001, 1) / 0.001)) / 3, Y = (v, mid = G.mid, k = G.k) => mid - k * clamp(v, -R, R);
    const errorAxis = (L, text, more) => { [[1, "100 %"], [0.1, "10 %"], [0.01, "1 %"]].forEach(([e, s], i) => { L.push({ k: `e${i}`, t: "line", x: G.x0, y: YE(e), x2: G.x1, y2: YE(e), c: "is-grid" }); text(`et${i}`, G.x0 - 7, YE(e), s, { a: "end", c: "is-tick" }); }); L.push({ k: "eb", t: "line", x: G.x0, y: G.e0, x2: G.x1, y2: G.e0, c: "is-axis" }); text("en", G.x1, G.e1 - 13, more, { a: "end", f: 12.5 }); };
    // The lines of the integers for a scale: every line, or every 8th one if they are too close. They move, so each has its number.
    function grid(L, key, e, x, w, mid, k, instant) {
      const px = k * 2 ** e, each = px >= 4.4 ? 1 : 8, most = Math.min(Math.floor(127 / each), Math.floor((R * k) / (each * px))), move = { time: 0.9, ease: "io" };
      for (let j = -most; j <= most; j++) L.push({ k: `${key}${j}`, t: "area", x, y: mid - j * each * px - 0.5, w, h: 1, r: 0, c: "is-c7 bd-solid", o: j ? 0.42 : 0.9, ...move });
      if (127 * px <= R * k) for (const s of [-1, 1]) L.push({ k: `${key}m${s}`, t: "area", x, y: mid - s * 127 * px - 0.8, w, h: 1.6, r: 0, c: "is-c7 bd-solid", ...move });
      return px;
    }

    function one(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), pitch = (G.x1 - G.x0) / SIDE, X = (i) => G.x0 + (i + 0.5) * pitch, list = block.map((v, i) => (i === SPOT ? v * times : v)), old = f.k === "grow", e = exponent(old ? block : list), move = { time: 0.9, ease: "io" }, w = pitch * 0.56;
      poles.set(NOTHING); values.clear(); wrong.clear();
      const px = grid(L, "g", e, G.x0 - 3, G.x1 - G.x0 + 6, G.mid, G.k, instant); let lab = 1; while (lab * px < 17) lab *= 2;
      const named = range(200).map((n) => n * lab).filter((n) => n < 127 - 12 / px && n * px <= G.k * R + 1);
      if (127 * px <= R * G.k) named.push(127);
      for (const n of named) for (const s of n ? [1, -1] : [1]) text(`n${s * n}`, G.x0 - 9, G.mid - s * n * px, s > 0 ? n : `−${n}`, { a: "end", c: n === 127 && f.top ? "is-num" : "is-tick", ...move });
      if (f.top) { const i = list.reduce((best, v, j) => (Math.abs(v) > Math.abs(list[best]) ? j : best), 0), s = Math.sign(list[i]); L.push({ k: "top", t: "cell", x: X(i), y: (Y(list[i]) + G.mid) / 2, w: w + 9, h: Math.abs(Y(list[i]) - G.mid) + 13, r: 5, tone: "var(--fg)", c: "is-cur is-ring", g: 0.1 }, { k: "topl", t: "line", x: G.x0 - 3, y: G.mid - s * 127 * px, x2: G.x1 + 3, y2: G.mid - s * 127 * px, w: 3, tone: "var(--fg)", c: "is-cur", g: 0.2 }); }
      list.forEach((v, i) => {
        const y = Y(v), r = round(v, e), far = Math.abs(v) > R, hot = i === SPOT && times > 1, err = error(v, e);
        L.push({ k: `v${i}`, t: "area", x: X(i) - w / 2, y: Math.min(y, G.mid), w, h: Math.abs(y - G.mid), r: 2, c: `${hot ? "is-c0" : "is-c5"} bd-solid`, o: 0.8, ...move });
        if (!far) { L.push({ k: `d${i}`, t: "line", x: X(i), y, x2: X(i), y2: Y(r), c: "is-bad", w: small ? 2.4 : 3.4, g: 0, ...move }, { k: `r${i}`, t: "dot", x: X(i), y: Y(r), r: small ? 3 : 4.4, c: "is-ok is-f", g: 0, z: 0.3, ...move, ...(instant ? {} : { start: [X(i), y] }) }); }
        if (far) { const s = Math.sign(v); L.push({ k: "far", t: "line", x: X(i), y: G.mid - s * (G.k * R - 14), x2: X(i), y2: G.mid - s * (G.k * R + 2), head: 9, c: "is-c0 is-bold", g: 0.2, z: 0.3 }); text("farv", X(i) + (small ? 8 : 13), G.mid - s * (G.k * R - 5), say(v), { a: "start", c: "is-num is-c0", f: 14 }); }
        const h = old && far ? 0 : G.e0 - YE(err);
        L.push({ k: `w${i}`, t: "area", x: X(i) - w / 2, y: G.e0 - h, w, h, r: 2, c: "is-bad bd-solid", o: h ? 0.86 : 0, ...move, ...(instant ? {} : { start: [X(i) - w / 2, G.e0, w, 0] }) });
        L.push({ k: `h${i}`, t: "area", x: X(i) - pitch / 2, y: clamp(y - 20, G.mid - G.k * R, G.mid + G.k * R - 40), w: pitch, h: 40, r: 3, c: "is-soft is-grab", o: 0.01, say: `number ${i + 1} is ${v < 0 ? "minus " : ""}${say(v)}, rounded to ${r < 0 ? "minus " : ""}${say(r)}` });
      });
      errorAxis(L, text, "relative error of every number");
      board.draw(L, instant);
      const most = Math.max(...list.map(Math.abs)), avg = mean(list.map((v) => error(v, e))), zeros = list.filter((v) => !round(v, e)).length;
      show([["scale", small || e >= -1 ? short(e) : `${short(e)} = ${+(2 ** e).toPrecision(3)}`], [small ? "largest" : "largest number", say(most)], [small ? "error" : "average error", old ? "–" : percent(avg)]]);
      ui.setCaption(f.cap || (times > 1 && zeros ? `**${WORDS[zeros] || zeros} ${zeros === 1 ? "number has" : "numbers have"} become 0**, and on average, the others are less precise than before. A single large number is enough for this.` : `The largest number is now ${say(most)}. The scale must be at least ${step(e)}, since this number wouldn't fit into 127 steps otherwise.`));
      if (slide) slide.set(STEPS.indexOf(times));
    }

    /* --- eight blocks */
    const Q = small ? { mid: 122, k: 40, gap: 5 } : { mid: 122, k: 42, gap: 10 };
    function eight(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), w = (G.x1 - G.x0 - 7 * Q.gap) / 256, X = (i) => G.x0 + (i + 0.5) * w + (i >> 5) * Q.gap, list = ALL.map((v, i) => (i === place && !f.calm ? 100 * Math.max(0.4, Math.abs(v)) * Math.sign(v) : v)), all = exponent(list), E = range(8, (b) => (f.one ? all : exponent(list.slice(32 * b, 32 * b + 32)))), move = { time: 0.9, ease: "io" }, set = (fn) => Float32Array.from({ length: 256 }, (_, i) => fn(i));
      poles.set({ ends: Float32Array.from(list.flatMap((v, i) => [X(i), Q.mid, X(i), Y(v, Q.mid, Q.k)])), kind: list.map((v, i) => i >> 5) });
      const c = set((i) => i >> 5), x = set((i) => X(i) / W);
      values.set({ x, y: set((i) => Y(round(list[i], E[i >> 5]), Q.mid, Q.k) / H), c, size: set((i) => (Math.abs(list[i]) > R ? 0 : 1)) }, { time: 1.4, instant });
      wrong.set({ x, y: set((i) => YE(error(list[i], E[i >> 5])) / H), c }, { time: 1.4, instant });
      const errs = list.map((v, i) => error(v, E[i >> 5]));
      for (let b = 0; b < 8; b++) {
        const a = X(32 * b) - w / 2, long = 32 * w, avg = mean(errs.slice(32 * b, 32 * b + 32));
        grid(L, `g${b}:`, E[b], a - 1, long + 2, Q.mid, Q.k, instant);
        text(`s${b}`, a + long / 2, Q.mid + Q.k * R + 17, `2${up(E[b])}`, { c: "is-strong", f: small ? 14 : 16 });
        L.push({ k: `a${b}`, t: "area", x: a, y: YE(avg) - 1.5, w: long, h: 3, r: 1.5, c: "is-cur bd-solid", tone: "var(--fg)", ...move }); text(`av${b}`, a + long / 2, G.e0 + 14, percent(avg), { c: "is-num", f: small ? 11.5 : 13 });
      }
      if (f.one) L.push({ k: "join", t: "line", x: G.x0, y: Q.mid + Q.k * R + 31, x2: G.x1, y2: Q.mid + Q.k * R + 31, c: "is-c0" });
      text("st", G.x0, Q.mid + Q.k * R + 45, f.one ? "one scale for all 256 numbers" : "a scale for each block", { a: "start", f: 12.5, c: f.one ? "is-c0" : "" });
      const s = Math.sign(list[place]), top = Q.mid - s * Q.k * R;
      if (!f.calm) L.push({ k: "big", t: "area", x: X(place) - 1.6, y: Math.min(top, Q.mid), w: 3.2, h: Q.k * R, r: 1.6, c: "is-c0 bd-solid", ...move }, { k: "drag", t: "dot", x: X(place), y: top - s * 8, r: 8, c: "is-c0 is-f is-grab", g: 0.3, z: 0.6, say: `the large number, in block ${(place >> 5) + 1}`, ...move });
      if (!f.calm) text("bv", X(place) + (place > 215 ? -14 : 14), top - s * 9, say(list[place]), { a: place > 215 ? "end" : "start", c: "is-num is-c0", f: 14, ...move });
      errorAxis(L, text, "relative errors, and their average in each block");
      board.draw(L, instant);
      const single = mean(list.map((v) => error(v, all))), many = mean(range(8, (b) => { const q = list.slice(32 * b, 32 * b + 32), e = exponent(q); return mean(q.map((v) => error(v, e))); }));
      show([[small ? "one scale" : "average error with one scale", percent(single)], ["a scale for each block", percent(many)]]);
      ui.setCaption(f.cap || (f.one ? SPOILT : SAVED));
      if (scales) scales.set(f.one ? 1 : 0);
    }

    const STEPS = [1, 2, 5, 10, 20, 50, 100, 200];
    function draw(f, instant) { if (view === "one") { if (!f.own) { times = f.times; block = ALL.slice(3 * SIDE, 4 * SIDE); } one(f, instant); } else { if (!f.own) place = 3 * SIDE + SPOT; eight(f, instant); } }
    player = film(fig, make(), 900, draw);
    let now = true;
    const mine = (f, instant) => { player.touched = true; player.pause(); draw({ own: true, k: "all", one: now, ...f }, instant); }, T = tools(ui);
    slide = T.slider("One number", { min: 0, max: STEPS.length - 1, value: 0, format: (i) => (i ? `${STEPS[i]} times larger` : "as before") }, (i) => { times = STEPS[i]; mine({}, false); });
    scales = T.toggle("Scales", [[1, "One for all"], [0, "One for each block"]], 1, (v) => { now = !!+v; mine({ one: now }, false); });
    scales.el.hidden = true;
    board.drag((k, x, y, phase) => {
      if (phase === "start") { player.touched = true; player.pause(); if (view === "eight") now = player.frames[player.i].one; return; }
      if (phase === "end") return;
      if (k === "drag") { const w = (G.x1 - G.x0 - 7 * Q.gap) / 256; let best = 0; for (let i = 0; i < 256; i++) if (Math.abs(G.x0 + (i + 0.5) * w + (i >> 5) * Q.gap - x) < Math.abs(G.x0 + (best + 0.5) * w + (best >> 5) * Q.gap - x)) best = i; if (best !== place) { place = best; mine({ one: now }, true); } return; }
      const i = +k.slice(1), v = clamp((G.mid - y) / G.k, -R + 0.01, R - 0.01);
      if (i === SPOT) times = 1;
      block = block.slice(); block[i] = Math.abs(v) < 0.01 ? 0.01 : v; mine({}, true);
    });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* -------------------------------------------------------- layout-function */
  /* A layout is a list of modes [size, step]. The index is a number with one digit for each mode, and the first digit is the
     fastest one. In the second view, the same squares are a matrix: the first half of the modes is the row, the rest the column. */
  const digits = (modes, i) => modes.map(([s]) => { const d = i % s; i = Math.floor(i / s); return d; }), placeOf = (modes, i) => digits(modes, i).reduce((p, d, m) => p + d * modes[m][1], 0);
  const written = (modes) => (modes.length === 1 ? modes[0].join(":") : `(${modes.map((m) => m[0])}):(${modes.map((m) => m[1])})`);
  register("layout-function", (fig) => {
    const MOST = 64, phone = narrow(fig), EXAMPLES = {
      rows: { name: phone ? "Rows" : "Row by row", modes: [[3, 4], [4, 1]], cap: "This layout stores a matrix with 3 rows and 4 columns **row by row**. The next row begins 4 places further on, the next column only 1." },
      columns: { name: phone ? "Columns" : "Column by column", modes: [[3, 1], [4, 3]], cap: "The same matrix can also be stored **column by column**. In this special case, every index is identical to its place." },
      tiles: { name: "Tiles", modes: [[2, 1], [2, 4], [2, 2], [2, 8]], cap: "Four modes are enough to describe **tiles** of 2 × 2. The first two of them belong to the row, the other two to the column." },
      lanes: { name: "Lanes", modes: [[4, 2], [8, 8]], cap: "These are the places of the first number in all 32 lanes. The first mode covers 4 steps of 2, and the second one continues with a **step of 8**." } };
    const JOINED = "We can join these two modes into a single one, 32:2. The **picture hasn't changed**: the lanes still use every second place.";
    let view = "row", modes = EXAMPLES.rows.modes, tint = 3, player = null, kind = null, last = null;
    const ui = frame(fig, { title: "From an index to its place", tabs: [["row", "Index to place"], ["matrix", "As a matrix"]], tab: view, onTab: (v) => { view = v; const F = make(); if (reduced.matches) swap(player, F); else replay(player, F); } });
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 520 : 412, board = new Board(ui, W, H), pale = new Lines(board, HUES.map((c) => [mix(c, 24), small ? 1 : 1.3]), { light: 0.05 }), wires = new Lines(board, HUES.map((c) => [c, small ? 1.6 : 2]), { light: 0.12 }), NOTHING = { ends: new Float32Array([-90, -90, -90, -90]) };
    const G = small ? { title: 16, card: [6, 34, 82, 112], gap: 15, top: 196, mem: 448, wide: 418, mat: [172, 412] } : { title: 17, card: [14, 40, 176, 62], gap: 20, top: 154, mem: 360, wide: 832, mat: [120, 330] };
    const count = (list) => list.reduce((n, [s]) => n * s, 1), reach = (list) => list.reduce((p, [s, d]) => p + (s - 1) * d, 0) + 1;
    // Two neighbouring modes can become one if the second one goes on where the first one ends.
    const join = (list) => { const out = []; for (const [s, d] of list) { const q = out[out.length - 1]; if (s === 1) continue; if (q && d === q[0] * q[1]) q[0] *= s; else out.push([s, d]); } return out.length ? out : [[1, 0]]; };

    const RUN = "The first digit is the fastest one. We multiply every digit by the **step** of its mode, and the sum gives us the place in the memory.";
    function make() {
      const whole = (key, more) => ({ ex: key, modes: EXAMPLES[key].modes, upto: MOST, cap: EXAMPLES[key].cap, hold: 7, ...more });
      if (view === "row") return [
        { ex: "rows", modes: EXAMPLES.rows.modes, upto: 0, hold: 9, cap: "This layout consists of two **modes** with a size and a step. An index is split into digits, one for every mode." },
        ...range(12, (i) => ({ ex: "rows", modes: EXAMPLES.rows.modes, upto: i + 1, at: i, hold: i ? 1.3 : 6, cap: RUN })),
        whole("rows", { at: 7, cap: "The index 7 = 1 + 3 · 2 has the digits 1 and 2. Its place is therefore 4 · 1 + 1 · 2 = **6**.", hold: 9, paper: true }), whole("rows"), whole("columns"), whole("tiles"), whole("lanes"), whole("lanes", { modes: [[32, 2]], tint: 4, cap: JOINED })];
      const path = (key, every, cap) => { const n = count(EXAMPLES[key].modes), F = range(n, (p) => ({ ex: key, modes: EXAMPLES[key].modes, upto: p + 1, hold: p ? every : 5, cap })); F[n - 1].hold = 7; return F; };
      return [...path("rows", 0.8, "The line follows the order of the memory. With this layout, it goes through the matrix **row by row**."), ...path("columns", 0.8, "With other steps, the line goes **column by column**. The sizes of the two modes are the same as before."), ...path("tiles", 0.9, "Four modes lead the line through the matrix **tile by tile**. The numbers of a tile are neighbours in the memory.")];
    }
    const about = (i) => { const d = digits(modes, i), n = modes.length, list = (a) => (n > 1 ? `${a.slice(0, -1).join(", ")} and ${a[n - 1]}` : a[0]); let m = 1; const sum = d.map((v, k) => { const s = k ? `${m} · ${v}` : String(v); m *= modes[k][0]; return s; }).join(" + "); return n > 1 ? `The index ${i} = ${sum} has the digits ${list(d)}. Its place is therefore ${d.map((v, k) => `${modes[k][1]} · ${v}`).join(" + ")} = **${placeOf(modes, i)}**.` : `With a single mode, the only digit is the index itself. Its place is ${modes[0][1]} · ${i} = **${placeOf(modes, i)}**.`; };

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), move = { time: 0.6, ease: "io" }, row = view === "row";
      modes = f.modes; tint = f.tint || modes[0][0];
      const n = count(modes), P = Math.max(1, reach(modes)), wide = Math.max(n, P), pitch = Math.min(small ? 30 : 38, G.wide / wide), upto = Math.min(f.upto, n), at = f.at != null && f.at < n ? f.at : null, tone = (i) => HUES[(i % tint) % 8], tall = clamp(pitch, 14, 26), big = pitch >= 17;
      const IX = (i) => W / 2 + (i - (n - 1) / 2) * pitch, MX = (p) => W / 2 + (p - (P - 1) / 2) * pitch, places = range(n, (i) => placeOf(modes, i)), user = new Map();
      places.forEach((p, i) => user.set(p, [...(user.get(p) || []), i]));

      // The layout, and a card for each mode with its size, its step and the present digit.
      text("name", small ? 8 : 14, G.title, written(modes), { a: "start", c: "is-code is-strong", f: small ? 17 : 21 });
      const [cx, cy, cw, ch] = G.card, d = at == null ? null : digits(modes, at);
      range(4).forEach((m) => {
        const x = cx + m * (cw + G.gap), on = m < modes.length;
        if (m > modes.length) return;
        if (!on) { L.push({ k: `add${m}`, t: "area", x, y: cy, w: small ? cw : 96, h: small ? 46 : ch, r: 8, c: "is-dash is-pick", say: "one more mode" }); text(`addt${m}`, x + (small ? cw : 96) / 2, cy + (small ? 46 : ch) / 2, "+ mode", { f: 13 }); return; }
        L.push({ k: `card${m}`, t: "area", x, y: cy, w: cw, h: ch, r: 8, c: m ? "" : "is-strong" });
        [["size", 0], ["step", 1]].forEach(([s, q]) => {
          const y = small ? cy + 26 + q * 41 : cy + 17 + q * 28, bx = small ? x + 14 : x + 55, gone = !q && modes[m][0] === 1 && modes.length > 1;
          text(`${s}${m}`, small ? x + cw / 2 : x + 11, small ? y - 17 : y, s, { a: small ? "middle" : "start", f: 12 });
          for (const [dir, dx] of [[-1, 0], [1, small ? 54 : 50]]) L.push({ k: `b${q}${m}${dir > 0 ? "p" : "m"}`, t: "cell", x: bx + dx, y, w: small ? 24 : 20, h: small ? 23 : 20, r: 5, s: dir > 0 ? "+" : gone ? "×" : "−", f: 14, g: 0, c: "is-pick", say: dir < 0 && gone ? `remove mode ${m + 1}` : `${s} of mode ${m + 1}, ${dir > 0 ? "one more" : "one less"}` });
          text(`v${q}${m}`, bx + (small ? 27 : 25), y + 0.5, modes[m][q], { c: "is-num", f: 16 });
        });
        const dx = small ? x + cw / 2 : x + 147, dy = small ? cy + ch - 12 : cy + ch / 2;
        text(`d${m}`, dx, dy, `${modes[m][1]} · ${d ? d[m] : `i${"₁₂₃₄"[m]}`}`, { c: d ? "is-strong" : "", f: small ? 14.5 : 17 });
        if (m) text(`plus${m}`, x - G.gap / 2, dy, "+", { c: d ? "is-strong" : "", f: 16 });
      });
      if (d) { if (small) text("sum", W - 8, G.title, `index ${at}, place ${places[at]}`, { a: "end", c: "is-strong", f: 14 }); else text("sum", W - 14, G.title, `index ${at} is at the place ${places[at]}`, { a: "end", c: "is-strong", f: 16 }); }

      // The indices: one row, or a matrix.
      const half = modes.length > 1 ? Math.ceil(modes.length / 2) : 0, R = modes.length > 1 ? count(modes.slice(0, half)) : 1, C = n / R, mp = Math.min(small ? 46 : 48, (G.mat[1] - G.mat[0]) / R, (W - 40) / C), my = (G.mat[0] + G.mat[1]) / 2;
      const spot = (i) => (row ? [IX(i), G.top] : [W / 2 + (Math.floor(i / R) - (C - 1) / 2) * mp, my + ((i % R) - (R - 1) / 2) * mp]);
      const every = big ? 1 : n > 32 ? 8 : 4;
      if (row) text("ih", small ? 8 : 14, G.top - tall / 2 - 14, "index", { a: "start", f: 13 });
      const order = range(n).sort((a, b) => places[a] - places[b] || a - b), rank = new Map(order.map((i, k) => [i, k]));
      for (let i = 0; i < n; i++) {
        const [x, y] = spot(i), done = row ? i < upto : rank.get(i) < upto, now = i === at || (!row && upto < n && rank.get(i) === upto - 1);
        L.push({ k: `i${i}`, t: "cell", x, y, w: (row ? pitch : mp) - (big ? 3 : 1.6), h: (row ? tall : mp) - 3, r: row ? (big ? 5 : 3) : 7, tone: tone(i), c: `${row ? "is-cur is-f" : "is-cur"} is-pick`, o: done || now ? 1 : 0.5, g: now ? 0.35 : 0, z: now ? 0.6 : 0, s: row && big ? i : "", f: Math.min(14, pitch * 0.46), say: `index ${i}, place ${places[i]}`, ...move });
        if (row && !big && i % every === 0) text(`in${i}`, x, y - tall / 2 - 8, i, { c: "is-tick" });
      }

      // The memory, with the index that is stored at each place.
      text("mh", small ? 8 : 14, G.mem + tall / 2 + 30, "place in the memory", { a: "start", f: 13 });
      for (let p = 0; p < P; p++) {
        const list = user.get(p) || [], shown = list.filter((i) => (row ? i < upto : rank.get(i) < upto)), i = shown[shown.length - 1];
        L.push({ k: `s${p}`, t: "cell", x: MX(p), y: G.mem, w: pitch - (big ? 3 : 1.6), h: tall - 3, r: big ? 5 : 3, c: "is-slot", ...move });
        if (big || p % (P > 32 ? 8 : 4) === 0) text(`pn${p}`, MX(p), G.mem + tall / 2 + 9, p, { c: "is-tick", ...move });
        if (i == null) continue;
        const now = i === at || (!row && upto < n && rank.get(i) === upto - 1), many = shown.length > 1;
        L.push({ k: `m${i}`, t: "cell", x: MX(p), y: G.mem, w: pitch - (big ? 3 : 1.6), h: tall - 3, r: big ? 5 : 3, tone: tone(i), c: "is-cur is-f is-pick", g: now ? 0.35 : 0, z: now ? 0.6 : 0.1, s: big && row ? i : "", f: Math.min(14, pitch * 0.46), say: `place ${p}, index ${i}`, ...move, ...(instant ? {} : { start: spot(i), time: f.quick ? 0.5 : 0.7 }) });
        if (many) L.push({ k: `x${p}`, t: "cell", x: MX(p), y: G.mem, w: pitch, h: tall, r: 5, c: "is-bad is-ring", g: 0.2, z: 0.4 });
      }

      // View 1: a curve from each index to its place. View 2: the line through the matrix in the order of the memory.
      const y0 = G.top + tall / 2 + 1, y1 = G.mem - tall / 2 - 1, bend = (i, u) => { const a = IX(i), b = MX(places[i]), v = 1 - u, h = (y1 - y0) * 0.5; return [v ** 3 * a + 3 * v * v * u * a + 3 * v * u * u * b + u ** 3 * b, v ** 3 * y0 + 3 * v * v * u * (y0 + h) + 3 * v * u * u * (y1 - h) + u ** 3 * y1]; };
      if (row) {
        const ends = [], kinds = [], from = [], to = [], PARTS = 18, id = `${written(modes)}`;
        for (let i = 0; i < n; i++) for (let q = 0; q < PARTS; q++) { ends.push(...bend(i, q / PARTS), ...bend(i, (q + 1) / PARTS)); kinds.push((i % tint) % 8); from.push(i + q / PARTS); to.push(i + (q + 1) / PARTS); }
        if (id !== last) { const all = new Float32Array(ends); pale.set({ ends: all, kind: kinds }); wires.set({ ends: all, kind: kinds, from, to }); board.clock(instant || f.quick ? upto : 0); last = id; }
        board.clock(upto, instant ? 0 : at != null ? 0.6 : 0.9);
        if (at != null) L.push({ k: `hot${at}`, t: "path", d: range(PARTS + 1, (q) => `${q ? "L" : "M"}${bend(at, q / PARTS).map((v) => v.toFixed(1)).join(" ")}`).join(""), c: "is-cur is-wide", tone: tone(at), g: 0.3 });
      } else {
        wires.set(NOTHING); pale.set(NOTHING); last = null;
        for (let k = 1; k < upto; k++) { const [x, y] = spot(order[k - 1]), [x2, y2] = spot(order[k]); L.push({ k: `l${k}-${order[k - 1]}-${order[k]}`, t: "line", x, y, x2, y2, v: 0.25 + (0.6 * k) / n, w: 3.4, g: 0.06, z: 0.3, ...(instant ? {} : { start: [x, y], time: 0.35 }) }); }
        // The number of the place is on a small plate, so the line never goes through it.
        order.forEach((i, k) => { const [x, y] = spot(i), now = k === upto - 1 && upto < n; L.push({ k: `o${i}`, t: "dot", x, y, r: Math.min(13, mp * 0.32), tone: tone(i), c: k < upto ? "is-cur is-f" : "is-cur", g: now ? 0.35 : 0, z: 0.5, s: places[i], f: mp > 40 ? 13 : 10.5, o: k < upto ? 1 : 0.6, ...move }); });
      }
      board.draw(L, instant);
      ui.setCaption(f.cap || about(at));
      if (kind) kind.set(f.ex || "");
    }

    player = film(fig, make(), 640, draw);
    const own = (more, instant) => { player.touched = true; player.pause(); draw({ modes, upto: MOST, quick: true, ...more }, instant); }, T = tools(ui);
    const words = (list) => { const n = count(list), P = reach(list), used = new Set(range(n, (i) => placeOf(list, i))).size; return `The layout ${written(list)} puts ${plural(n, "index", "indices")} into ${plural(P, "place")}.${used < n ? " Some of them share the **same place**, which makes this layout useless for a matrix." : used < P ? ` ${P - used === 1 ? "One place remains" : `${P - used} places remain`} free.` : " Every place is used exactly once."}`; };
    kind = T.toggle("Example", Object.entries(EXAMPLES).map(([k, e]) => [k, e.name]), "rows", (k) => own({ ex: k, modes: EXAMPLES[k].modes, tint: 0, cap: EXAMPLES[k].cap }, false));
    T.button("Join the modes", () => { const list = join(modes.map((m) => [...m])), same = written(list) === written(modes), old = tint; own({ modes: list, tint: same ? tint : old, cap: same ? "None of these modes can be joined. For this, the step of a mode must be the size times the step of the mode in front of it." : written(list) === "32:2" ? JOINED : `The layout is now simply **${written(list)}**, and the picture hasn't changed.` }, false); });
    board.pick((k) => {
      const b = /^b(\d)(\d)([pm])$/.exec(k), i = /^([im])(\d+)$/.exec(k);
      if (i) { own({ at: +i[2], tint }, true); return; }
      let list = modes.map((m) => [...m]);
      if (/^add/.test(k)) list.push([2, reach(list)]);
      else if (b) { list[+b[2]][+b[1]] += b[3] === "p" ? 1 : -1; if (list.length > 1) list = list.filter(([s]) => s > 0); } else return;
      if (list.some(([s, d]) => s < 1 || d < 0 || s > 32 || d > 32)) return;
      if (count(list) > MOST || reach(list) > MOST) { own({ tint, cap: "This would require more than 64 places, which don't fit into the picture." }, true); return; }
      own({ modes: list, cap: words(list) }, false);
    });
    board.hover((k, real) => { const i = /^([im])(\d+)$/.exec(k); if (real !== false && i) own({ at: +i[2], tint }, true); });
    if (reduced.matches) player.go(player.frames.findIndex((q) => q.paper), true); else player.playWhenVisible();
  });

  /* ------------------------------------------------------------- lane-order */
  /* Two layouts, one after the other: 32:2 goes from a lane to its first number in the piece, and the second layout from there
     to the place in the tile. All places count halves, also in the third tile. A tile has two or four pieces, and each lane
     needs a pair of numbers (4 bytes, one register) from each of them. A pair always has the colour of its lane. */
  register("lane-order", (fig) => {
    const TILES = {
      16: { name: "16 in a row", pieces: 2, next: 8, modes: [[8, 1], [8, 16]], both: [[4, 2], [8, 16]] },
      32: { name: "32 in a row", pieces: 4, next: 8, modes: [[8, 1], [8, 32]], both: [[4, 2], [8, 32]] },
      own: { name: fig.clientWidth < 560 ? "Lane order" : "In the order of the lanes", pieces: 4, next: 2, modes: [[2, 1], [32, 8]], both: [[32, 8]] } };
    let now = { tile: "16", joined: false, lane: null }, player = null, pick = null, both = null;
    const ui = frame(fig, { title: "Where the lanes find their numbers" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 478 : 412, board = new Board(ui, W, H), show = facts(ui.stage);
    const G = small ? { x0: 62, x1: 424, rows: [34, 184, 396], tall: 22, left: 6 } : { x0: 152, x1: 848, rows: [28, 150, 336], tall: 24, left: 14 }, wide = G.x1 - G.x0, pl = wide / 32, pn = wide / 64, [Y0, Y1, Y2] = G.rows, half = G.tall / 2;
    const XL = (l) => G.x0 + (l + 0.5) * pl, XN = (n) => G.x0 + (n + 0.5) * pn;
    // An S-shaped curve is made of two bent lines. The way of a lane always has three parts, so they can move when the two steps become one.
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], S = (x, y, x2, y2) => { const u = 0.33 * (y2 - y), m = [(x + x2) / 2, (y + y2) / 2]; return [[[x, y], [x, y + u], m], [m, [x2, y2 - u], [x2, y2]]]; };
    const cut = ([p, c, q]) => { const a = mid(p, c), b = mid(c, q), m = mid(a, b); return [[p, a, m], [m, b, q]]; }, line = ([p, c, q]) => ({ t: "line", x: p[0], y: p[1], x2: q[0], y2: q[1], q: c });

    const FRAMES = [
      { tile: "16", joined: false, lane: null, one: true, hold: 5.6, cap: "From a piece, lane l needs the numbers 2l and 2l + 1. In other words, the layout **32:2** describes the first number of all lanes." },
      { tile: "16", joined: false, lane: null, hold: 5.6 },
      { tile: "16", joined: false, lane: 5, hold: 6, paper: true, cap: "**Lane 5** begins with number 10 of the piece, which is in row 1 and column 2. The layout of the tile then gives us the place 18." },
      { tile: "16", joined: true, lane: 5, hold: 6.5 },
      { tile: "32", joined: true, lane: 5, hold: 6.5 },
      { tile: "own", joined: true, lane: 5, hold: 6 }];
    const caption = (f) => {
      const t = TILES[f.tile], sum = `\`${written(t.modes)} ∘ 32:2 = ${written(t.both)}\``;
      if (!f.joined) return f.tile === "own" ? "The threads can also write the numbers into the shared memory in **another order**. Here the four pairs of a lane are side by side." : `But the tile has ${f.tile} numbers in a row. The next row of the piece therefore begins **${f.tile} places further on**, with ${f.tile === "16" ? "another piece" : "three other pieces"} in between.`;
      if (f.tile === "own") return `In the order of the lanes, we have ${sum}. All numbers of a lane are now side by side, and **one load of 16 bytes** is enough.`;
      return `${f.tile === "16" ? "The two steps can be combined:" : "With 32 numbers in a row, this becomes"} ${sum}. ${t.pieces === 2 ? "The two pairs of a lane are at **two different places**" : "The pairs of a lane are now at **four different places**"}.`;
    };

    function draw(f, instant) {
      now = { tile: f.tile, joined: f.joined, lane: f.lane };
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), t = TILES[f.tile], pp = wide / (64 * t.pieces), XP = (p) => G.x0 + (p + 0.5) * pp, first = (l) => placeOf(t.modes, 2 * l), move = { time: 1.1, ease: "io" }, any = f.lane != null, lane = f.lane;
      // The names of the rows, and the layouts between them.
      const name = (k, y, s, more) => { text(k, G.left, more ? y - 8 : y, s, { a: "start", f: small ? 12 : 14, c: "is-strong" }); if (more) text(`${k}2`, G.left, y + 9, more, { a: "start", f: small ? 11.5 : 12.5 }); };
      name("nl", Y0, small ? "lanes" : "32 lanes"); if (!f.joined) name("np", Y1, "piece", small ? "8 × 8" : "8 × 8 numbers"); name("nt", Y2, "tile", small ? comma(64 * t.pieces) : `${comma(64 * t.pieces)} numbers`);
      const layout = (k, y, s, more) => { const parts = small && s.length > 6 ? s.split(/(?<=:)/) : [s]; parts.forEach((q, i) => text(`${k}${i}`, G.left, y + (i - (parts.length - 1) / 2) * 18, q, { a: "start", c: "is-code is-strong", f: small ? 14 : 16, ...more })); };
      if (f.joined) layout("lc", (Y0 + Y2) / 2, written(t.both)); else { layout("la", (Y0 + Y1) / 2, "32:2"); layout("lb", (Y1 + Y2) / 2, written(t.modes), { o: f.one ? 0.45 : 1 }); }

      // The curves: from each lane to its first number, and from each number to its place.
      for (let l = 0; l < 32; l++) {
        const x = XL(l), a = XN(2 * l), p = XP(first(l)), hot = l === lane, look = { tone: laneTone(l), c: "is-cur", w: hot ? 3.6 : small ? 1.5 : 2, g: hot ? 0.35 : 0, z: hot ? 0.5 : 0, ...move }, dim = any && !hot ? 0.55 : 1;
        const s = f.joined ? S(x, Y0 + half, p, Y2 - half) : S(a, Y1 + half, p, Y2 - half), parts = f.joined ? [...cut(s[0]), s[1]] : [[[x, Y0 + half], [(x + a) / 2, (Y0 + Y1) / 2], [a, Y1 - half]], ...s];
        parts.forEach((q, i) => L.push({ k: `c${i}-${l}`, ...line(q), ...look, o: i && f.one ? 0.16 : dim }));
        if (!f.joined) S(XN(2 * l + 1), Y1 + half, XP(first(l) + 1), Y2 - half).forEach((q, i) => L.push({ k: `d${i}-${l}`, ...line(q), ...look, w: small ? 0.8 : 1.1, g: 0, o: f.one ? 0.1 : hot ? 0.9 : 0.4 * dim }));
        L.push({ k: `lane${l}`, t: "cell", x, y: Y0, w: pl - (small ? 1.6 : 2.6), h: G.tall - 2, r: small ? 2.5 : 4, tone: laneTone(l), c: "is-cur is-f is-pick", g: hot ? 0.4 : 0, z: hot ? 0.6 : 0, o: any && !hot ? 0.85 : 1, say: `lane ${l}` });
        if (!small) text(`ln${l}`, x, Y0 + 0.5, l, { c: l % 4 < 2 ? "is-on-fill is-darker" : "is-strong", f: 10.5 });
        // The numbers of the piece. When the two steps become one, they go down to their places in the tile.
        for (const h of [0, 1]) { const n = 2 * l + h, q = XP(first(l) + h); L.push({ k: `n${n}`, t: "cell", x: f.joined ? q : XN(n), y: f.joined ? Y2 : Y1, w: f.joined ? pp : pn - (small ? 1 : 1.8), h: G.tall - 2, r: small ? 1.5 : 2.5, tone: laneTone(l), c: "is-cur is-f is-pick", g: 0, o: f.joined ? 0 : any && !hot ? 0.8 : 1, say: `number ${n} of the piece, lane ${l}`, ...move }); }
        // The pairs in the tile. Those of our piece come from the row above.
        for (let p = 0; p < 4; p++) {
          const has = p < t.pieces, at = first(l) + p * t.next, up = f.one && !p, x = up ? G.x0 + 2 * l * pn : G.x0 + (has ? at : first(l)) * pp;
          if (!has && p) continue;
          L.push({ k: `t${p}-${l}`, t: "area", x: x + 0.4, y: (up ? Y1 : Y2) - half + 1, w: Math.max(1.4, 2 * (up ? pn : pp) - (small ? 0.7 : 1.1)), h: G.tall - 2, r: 1, tone: laneTone(l), c: "is-cur bd-solid is-pick", o: up ? 0 : hot ? 1 : f.tile === "own" ? (any ? 0.8 : 1) : p ? 0.4 : any ? 0.85 : 1, z: hot ? 0.2 : 0, say: `places ${at} and ${at + 1} of the tile, lane ${l}`, ...move, ...(!instant && !p ? { delay: 0.012 * l } : {}) });
        }
      }
      if (f.one) L.push({ k: "slot", t: "area", x: G.x0, y: Y2 - half, w: wide, h: G.tall, r: 4, c: "is-dash" });

      // The chosen lane: its number in the piece, its places in the tile, and what it has to load.
      const row = (64 * t.pieces) / 8, place = any ? first(lane) : null;
      if (any) {
        const list = range(t.pieces, (p) => place + p * t.next), own = f.tile === "own";
        if (!f.joined) L.push({ k: "big", t: "cell", x: XN(2 * lane), y: Y1, w: 25, h: G.tall + 2, r: 5, s: 2 * lane, f: 14, tone: laneTone(lane), c: "is-cur is-f", g: 0.4, z: 0.7 });
        if (small) L.push({ k: "bigl", t: "cell", x: clamp(XL(lane), G.x0 + 11, G.x1 - 11), y: Y0, w: 23, h: G.tall + 2, r: 5, s: lane, f: 14, tone: laneTone(lane), c: "is-cur is-f", g: 0.4, z: 0.7 });
        list.forEach((q, p) => { const [a, b] = own ? [place, place + 8] : [q, q + 2]; L.push({ k: `f${p}`, t: "cell", x: G.x0 + ((a + b) / 2) * pp, y: Y2, w: (b - a) * pp + 4, h: G.tall + 7, r: 3, tone: "var(--fg)", c: "is-cur is-ring", g: 0.04, z: 0.8, ...move }); });
        const a = G.x0 + place * pp, b = G.x0 + (own ? place + 8 : list[list.length - 1] + 2) * pp, y = Y2 + half + 34, mean = clamp((a + b) / 2, G.x0 + 66, G.x1 - 66);
        L.push({ k: "br", t: "line", x: a, y: y - 2, x2: b, y2: y - 2, w: 2, tone: "var(--fg)", c: "is-cur", g: 0, ...move });
        text("load", mean, y + 13, own ? "one load of 16 bytes" : `${t.pieces === 2 ? "two" : "four"} loads of 4 bytes`, { c: "is-strong", f: 13.5, ...move });
      }
      for (let r = 0; r < 8; r++) if (!any || Math.abs(XP(r * row) - XP(place)) > (small ? 26 : 30)) text(`p${r}`, XP(r * row), Y2 + half + 17, r * row, { c: "is-tick" });
      if (any) text("pl", XP(place), Y2 + half + 17, place, { c: "is-num", f: 14, ...move });
      board.draw(L, instant);
      // Without a chosen lane, the same calculation is there with the letter l.
      const modes = f.joined ? t.both : t.modes, d = any ? digits(modes, f.joined ? lane : 2 * lane) : [], thin = small ? "" : " ", rule = f.tile === "own" ? `8${thin}·${thin}l` : `2${thin}·${thin}(l mod 4) + ${f.tile}${thin}·${thin}⌊l${thin}/${thin}4⌋`;
      show([["lane", any ? lane : "l"], ...(f.joined || (small && !any && !f.one) ? [] : [[small ? "number" : "number in the piece", any ? 2 * lane : "2l"]]), ...(f.one ? [] : [[small ? "place" : "place in the tile", any ? `${d.map((v, i) => `${modes[i][1]}${thin}·${thin}${v}`).join(" + ")} = ${place}` : rule]])]);
      ui.setCaption(f.cap || caption(f));
      if (pick) { pick.set(f.tile); both.textContent = f.joined ? "Two steps" : "Compose"; }
    }

    player = film(fig, FRAMES, 1000, draw, (f) => f.cap || caption(f));
    const own = (more, instant) => { player.touched = true; player.pause(); draw({ ...now, ...more }, instant); }, T = tools(ui);
    pick = T.toggle("Tile", Object.entries(TILES).map(([k, t]) => [k, t.name]), "16", (tile) => own({ tile }, false));
    both = T.button("Compose", () => own({ joined: !now.joined }, false));
    const at = (k) => { const m = /^(lane|n|t\d-)(\d+)$/.exec(k); return m ? (m[1] === "n" ? +m[2] >> 1 : +m[2]) : null; };
    board.pick((k) => { const lane = at(k); if (lane != null) own({ lane }, true); });
    board.hover((k, real) => { const lane = at(k); if (real !== false && lane != null && lane !== now.lane) own({ lane }, true); });
    if (reduced.matches) player.go(player.frames.findIndex((q) => q.paper), true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- product-roof */
  /* All products of the chapter in one roofline. `loads` says how many numbers a multiply-add costs, and `size` how many bytes
     a number has, so the bytes and the place on the horizontal axis are calculated. The speeds come from MEASURED. Five of
     the points are very near to each other, so there's a second, larger picture of this part. */
  register("product-roof", (fig) => {
    const ui = frame(fig, { title: "Our products on the roofline" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 534 : 424, board = new Board(ui, W, H), show = facts(ui.stage);
    const { memory, ordinary, matrix } = MEASURED, KIND = ["is-c3", "is-c1", "is-c2"], third = 33 / 32;
    const LIST = [
      { k: "floats", kind: 0, loads: third, size: 4, x: 0.5, name: small ? "1 × 1, floats" : "one thread per number, floats", cap: "With one thread for every number of c, the point lies **almost on the slope**. The speed is limited by the memory rather than by the units." },
      { k: "tiles", kind: 0, loads: 1 / 64, size: 4, n: 2048, name: small ? "128 × 128, floats" : "tiles of 128 × 128, floats", cap: "Tiles of 128 × 128 move the point far to the right, since every loaded number is now used **64 times as often**. (These matrices only have 2,048 rows.)" },
      { k: "halves", kind: 0, loads: third, size: 2, x: 1, name: small ? "1 × 1, halves" : "one thread per number, halves", cap: "Since halves only take up half as many bytes, our first kernel is about 1.7 times faster with them. But the memory remains the limit." },
      { k: "direct", kind: 1, loads: 1 / 8, size: 2, name: small ? "16 × 16" : "matrix units, 16 × 16", cap: "Our first kernel with the matrix units only has tiles of 16 × 16. This brings us **back to the slope**, with the units waiting most of the time." },
      { k: "wmma", kind: 1, loads: 1 / 64, size: 2, near: true, name: "128 × 128", cap: "With tiles of 128 × 128, the matrix units reach **half of their speed**. For tiles of this size, the memory would allow somewhat more." },
      { k: "one", kind: 1, loads: 1 / 128 + 1 / 256, size: 2, near: true, name: small ? "one buffer" : "128 × 256, one buffer", cap: "Tiles of 128 × 256 require even fewer bytes. This kernel is slower all the same, since the units must wait during every load with only **one buffer**." },
      { k: "two", kind: 1, loads: 1 / 128 + 1 / 256, size: 2, near: true, name: small ? "two buffers" : "128 × 256, two buffers", cap: "With **two buffers**, the units go on working during the loads. The loads still take slightly longer than the multiplications." },
      { k: "blocks", kind: 2, loads: 1 / 64, size: third, near: true, name: "8 bits", cap: "With blocks of integers in 8 bits, the units are more than twice as fast. The only limit that we see above this point is the **slope**." },
      { k: "fast", kind: 1, loads: 1 / 256 + 1 / 192, size: 2, near: true, name: "256 × 192", cap: "Finally, we combine two buffers, the order of the lanes and the largest tiles that fit into the registers. This is our **fastest product with halves**." }];
    for (const p of LIST) { const n = p.n || 4096, [speed, ms] = MEASURED[p.k]; p.bytes = (n ** 3 * p.loads * p.size) / 1e9; p.x = p.x || 2 / (p.loads * p.size); p.speed = speed; p.ms = ms || (2 * n ** 3) / (speed * 1e6); p.roof = Math.min(memory * p.x, [ordinary, matrix, Infinity][p.kind]); }

    const main = chart({ x: small ? 50 : 66, y: 30, w: small ? 374 : 780, h: small ? 272 : 352, xs: [0.35, 330], ys: [50, 60000], logx: true, logy: true, xt: small ? [0.5, 2, 8, 32, 128] : [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256], yt: [100, 1000, ordinary, matrix], yf: comma, xname: "operations for each byte from the memory", yname: "billion operations in a second" });
    const VX = [55, 150], VY = [10000, 34000], P = small ? { x: 6, y: 352, w: 418, h: 178 } : { x: 438, y: 224, w: 408, h: 148 };
    const zoom = chart({ k: "in", x: P.x + 50, y: P.y + 10, w: P.w - 60, h: P.h - 34, xs: VX, ys: VY, logx: true, logy: true, xt: [64, 96, 128], yt: [10000, 20000, 30000], yf: comma });
    if (!small) for (const s of main.shapes) if (s.k === "ax-g100" || s.k === "ax-g1000") s.x2 = P.x;      // these lines of the grid end at the second picture
    let player = null, shown = LIST.length;

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), at = f.at, now = LIST[at], old = at && !instant && !f.own ? LIST[at - 1] : null;
      shown = f.own ? shown : at + 1;
      // The roofs of both pictures. For the integers with 8 bits, the slope goes on (dashed).
      L.push({ k: "panel", t: "area", ...P, r: 10, c: "" }, { k: "part", t: "area", x: main.X(VX[0]), y: main.Y(VY[1]), w: main.X(VX[1]) - main.X(VX[0]), h: main.Y(VY[0]) - main.Y(VY[1]), r: 4, c: "is-line" });
      if (!small) for (const [k, a, b] of [["pa", VX[0], P.x + 6], ["pb", VX[1], P.x + P.w - 6]]) L.push({ k, t: "line", x: main.X(a), y: main.Y(VY[0]), x2: b, y2: P.y, c: "is-hair" });
      L.push(...main.shapes, ...zoom.shapes);
      const knee = matrix / memory, low = ordinary / memory, line = (k, c, a, x, y, x2, y2, more) => L.push({ k, t: "line", x: a.X(x), y: a.Y(y), x2: a.X(x2), y2: a.Y(y2), w: 3, g: 0, c, ...more });
      line("m1", "is-c5", main, 0.35, 0.35 * memory, knee, matrix); line("m2", KIND[0], main, low, ordinary, 330, ordinary); line("m3", KIND[1], main, knee, matrix, 330, matrix); line("m4", "is-c5 is-dash", main, knee, matrix, 60000 / memory, 60000, { w: 1.6 });
      line("z1", "is-c5", zoom, VX[0], VX[0] * memory, knee, matrix); line("z3", KIND[1], zoom, knee, matrix, VX[1], matrix); line("z4", "is-c5 is-dash", zoom, knee, matrix, VY[1] / memory, VY[1], { w: 1.6 });
      // The roof that limits the present product is brighter.
      for (const s of L) if (s.w === 3 && s.k[1] === (now.roof < memory * now.x ? (now.kind ? "3" : "2") : "1")) Object.assign(s, { w: 5, g: 0.3 });
      text("r1", main.X(0.35) + 8, main.Y(matrix) - 11, "matrix units", { a: "start", c: KIND[1], f: 13.5 }); text("r2", main.X(0.35) + 8, main.Y(ordinary) - 11, "ordinary units", { a: "start", c: KIND[0], f: 13.5 });
      { const x = small ? 2.1 : 2.6; text("r3", main.X(x) - (small ? 12 : 16), main.Y(x * memory) - 4, small ? "memory" : `the memory, ${memory} GB in a second`, { a: "end", c: "is-c5", f: 13.5 }); }

      LIST.forEach((p, i) => {
        const hot = i === at, on = i < shown, c = on ? KIND[p.kind] : "is-c7", from = hot && old ? { start: [main.X(old.x), main.Y(old.speed)], time: 0.9, ease: "io" } : {}, dot = (k, a, r, more) => L.push({ k, t: "dot", x: a.X(p.x), y: a.Y(p.speed), r, c: `${c} ${on ? "is-f" : ""} is-pick`, o: on ? 1 : 0.45, g: hot ? 0.45 : 0, z: hot ? 0.7 : 0.3, say: `${p.name}: ${comma(p.speed)} billion operations in a second`, ...more });
        const gap = (k, a) => { const x = a.X(p.x), y = a.Y(p.roof); L.push({ k: `${k}-${p.k}`, t: "line", x, y: a.Y(p.speed) - 9, x2: x, y2: y, w: 2, c: `${c} is-dash`, g: 0, ...(instant ? {} : { start: [x, a.Y(p.speed) - 9], delay: f.own ? 0 : 0.7, time: 0.6 }) }, { k: `${k}t-${p.k}`, t: "line", x: x - 7, y, x2: x + 7, y2: y, w: 2.4, c, g: 0, ...(instant ? {} : { start: [x, y], delay: f.own ? 0 : 1.2, time: 0.2 }) }); };
        dot(`m-${p.k}`, main, hot ? 6.5 : p.near ? 3.4 : 4.6, from);
        if (hot && !p.near && main.Y(p.speed) - main.Y(p.roof) > 14) gap("mg", main);
        if (p.near) { dot(`z-${p.k}`, zoom, hot ? 7 : 5, hot && old && old.near ? { start: [zoom.X(old.x), zoom.Y(old.speed)], time: 0.9, ease: "io" } : {}); if (hot) gap("zg", zoom); }
        const a = p.near ? zoom : main, left = p.k === "direct" && !small;      // this name is above the slope, because a line to the second picture is on the other side
        text(`n-${p.k}`, a.X(p.x) + (left ? -10 : 12), a.Y(p.speed) + (left ? -13 : p.near ? 1 : 0), p.name, { a: left ? "end" : "start", c: hot ? "is-strong" : "", f: p.near ? 12.5 : 13, o: on ? 1 : 0.5 });
      });
      board.draw(L, instant);
      const ms = now.ms >= 20 ? comma(Math.round(now.ms)) : +now.ms.toPrecision(now.ms < 10 ? 2 : 3), three = (v) => (v < 100 ? String(+v.toPrecision(3)) : comma(+v.toPrecision(3)));
      show([["speed", small ? comma(now.speed) : `${comma(now.speed)} of ${three(now.roof)}`], ["loads", `${three(now.bytes)} GB`], ["time", `${ms} ms`]]);
      ui.setCaption(now.cap);
    }
    player = film(fig, LIST.map((p, at) => ({ at, hold: 6.4 })), 1000, draw, (f) => LIST[f.at].cap);
    const pick = (k) => { const i = LIST.findIndex((p) => k === `m-${p.k}` || k === `z-${p.k}`); if (i < 0) return; player.touched = true; player.pause(); shown = LIST.length; draw({ at: i, own: true }, false); };
    board.pick(pick);
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });

  /* ----------------------------------------------------------- tile-cluster */
  /* Eight blocks on eight SMs, for 2 × 4 tiles of c. The memory of the GPU has the shape of an L, with a on the left and b at
     the top, so each block is where its rows of a and its columns of b meet. The work is always the same, only the number of
     pieces that come from the memory changes. The ways of all pieces are wires between the SMs. In a cluster, the wires of
     blocks that need the same piece begin as one wire, and they part on the chip. */
  register("tile-cluster", (fig) => {
    const SIZES = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 8: [2, 4] }, KB = [(256 * 16 * 2) / 1000, (192 * 16 * 2) / 1000];      // a piece of a and one of b, with halves
    const ui = frame(fig, { title: "The loads of a cluster" }), small = narrow(fig), W = small ? 430 : 860, H = small ? 436 : 430, board = new Board(ui, W, H);
    const G = small ? { a: [6, 72], b: [8, 42], left: 84, col: [13.5, 72], top: 50, row: [16, 118], pad: 5, slot: 8, gap: 4, tile: [50, 66], tma: [30, 15, 88], lane: [108, 5], strip: 9, far: 2.6, way: [6, 13, 10.5, 4], wire: 1.5 }
      : { a: [184, 142], b: [8, 54], left: 334, col: [30, 98], top: 62, row: [28, 152], pad: 8, slot: 11, gap: 5, tile: [66, 88], tma: [38, 16, 119], lane: [140, 7], strip: 13, far: 5.5, way: [10.5, 24, 23, 9], wire: 1.8 };
    const X = (c) => G.left + c * (G.col[0] + G.col[1]) + G.col[0], Y = (r) => G.top + r * (G.row[0] + G.row[1]) + G.row[0], TX = (c) => X(c) + G.pad + G.slot + G.gap, TY = (r) => Y(r) + G.pad + G.slot + G.gap;
    const bright = new Lines(board, [[BLUE, G.wire + 0.6], [ORANGE, G.wire + 0.6]], { light: 0.35, fade: 0.12 }), NOTHING = { ends: new Float32Array([-90, -90, -90, -90]) };
    const each = (fn) => range(8, (s) => fn(s, s >> 2, s % 4));

    /* The way of a piece to one block. All blocks of a cluster that need the same piece have the same `way` number, so their
       wires are at the same place until they part. */
    function wires(size, step) {
      const [rows, cols] = SIZES[size], out = [], sx = G.a[0] + 5 + (step + 0.5) * G.strip, sy = G.b[0] + 4 + (step + 0.5) * (G.strip - 1);
      each((s, r, c) => {
        const ga = Math.floor(c / cols), gb = Math.floor(r / rows), da = ((4 / cols - 1) / 2 - ga) * G.far, db = ((2 / rows - 1) / 2 - gb) * G.far;
        const ya = Y(r) - G.row[0] + G.way[0] + da, yb = Y(r) - G.row[0] + G.way[1], xa = X(c) - G.col[0] + G.way[2], xb = X(c) - G.col[0] + G.way[3] + db, my = TY(r) + G.tile[1] / 2, mx = TX(c) + G.tile[0] / 2;
        out.push({ s, kind: 0, first: c % cols === 0, gate: [G.a[0] + G.a[1] + (small ? 2 : 5), ya], points: [[sx + da * 0.7, TY(r)], [sx + da * 0.7, ya], [xa, ya], [xa, my], [X(c) + G.pad, my]] });
        out.push({ s, kind: 1, first: r % rows === 0, gate: [xb, G.b[0] + G.b[1] + (small ? 1 : 3)], points: [[TX(c), sy + db * 0.7], [xb, sy + db * 0.7], [xb, yb], [mx, yb], [mx, Y(r) + G.pad]] });
      });
      for (const w of out) { let s = 0; w.at = w.points.map((p, i) => (s += i ? Math.hypot(p[0] - w.points[i - 1][0], p[1] - w.points[i - 1][1]) : 0)); }
      const most = Math.max(...out.map((w) => w.at[4])) / 0.86; for (const w of out) w.at = w.at.map((s) => s / most);      // the light needs the rest of the time to leave the last wire
      return out;
    }

    const words = {
      1: ["Eight blocks compute eight tiles of c. In every block, a **single thread** orders the next piece of a and the next piece of b from the TMA.", "Without clusters, every block loads its own pieces. The same rows of a therefore come from the memory **four times**, and the same columns of b twice.", "Now all threads multiply. Every single byte for this step has come from the memory more than once."],
      2: ["Two neighbouring blocks form a **cluster**. Since they need the same rows of a, only one of them orders these rows.", "A piece of a leaves the memory once and is copied for the second block on the chip. The pieces of b must still come twice.", "As far as the memory is concerned, such a cluster is **one larger block** with 256 × 384 sums."],
      4: ["Here four blocks form a **cluster**. Only one of their threads orders a given piece, and the TMA of its SM does the rest.", "A piece now comes from the memory only once for the whole cluster. On the chip, it's copied into the **shared memory of two blocks**.", "The memory only needs to send **half as many bytes** as without clusters. The four blocks are like a single one with 512 × 384 sums."],
      8: ["Now all eight blocks are a single cluster. This leaves only two pieces of a and four pieces of b to load.", "Every piece leaves the memory **only once**. A piece of a is copied for four blocks, a piece of b for two.", "For the memory, this is one huge tile with 512 × 768 sums. A **single block** would never have enough registers for it."] };
    const make = (list) => list.flatMap((size, i) => ["order", "load", "add"].map((k, q) => ({ size, k, step: i, hold: [list.length > 1 ? 4.6 : 1.6, 5.6, 5][q], cap: words[size][q] })));
    let player = null, pick = null, last = null, TIME = 2;

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, more) => L.push({ k, t: "text", x, y, s, ...more }), move = { time: 0.9, ease: "io" }, [rows, cols] = SIZES[f.size], list = wires(f.size, f.step), full = f.k !== "order", add = f.k === "add", turn = `${f.size} ${f.step}`;
      // The memory of the GPU with a and b. A strip is one step of 16 columns of a, or of 16 rows of b.
      const x0 = G.a[0] - (small ? 4 : 8), xm = G.a[0] + G.a[1] + (small ? 2 : 5), y1 = G.b[0] + G.b[1] + (small ? 1 : 3), xe = X(3) + G.col[1] + (small ? 2 : 6), ye = Y(1) + G.row[1] + (small ? 1 : 4);
      L.push({ k: "memory", t: "path", d: `M${x0} 3H${xe}V${y1}H${xm}V${ye}H${x0}Z`, c: "is-c5 is-fill", o: 0.8 });
      text("mt", small ? G.a[0] + 2 : G.a[0] + G.a[1] / 2, G.b[0] + (small ? 13 : 20), small ? "memory" : "memory of the GPU", { ...(small ? { a: "start" } : {}), f: small ? 12 : 13, c: "is-c5" });
      const times = (n) => (small ? `${n} ×` : ["", "once", "twice", "", "4 times"][n]);
      for (let r = 0; r < 2; r++) {
        L.push({ k: `a${r}`, t: "area", x: G.a[0], y: TY(r), w: G.a[1], h: G.tile[1], r: 4, c: "is-c5" });
        for (let q = 0; q <= f.step; q++) L.push({ k: `as${r}${q}`, t: "area", x: G.a[0] + 5 + q * G.strip + 0.7, y: TY(r) + 4, w: G.strip - 1.4, h: G.tile[1] - 8, r: 2, tone: q === f.step ? BLUE : mix(BLUE, 45), c: "is-cur bd-solid" });
        text(`at${r}`, G.a[0] + G.a[1] - (small ? 19 : 46), TY(r) + G.tile[1] / 2 + (small ? 10 : 12), times(4 / cols), { c: "is-strong", f: small ? 14 : 17 }); text(`an${r}`, G.a[0] + G.a[1] - (small ? 19 : 46), TY(r) + G.tile[1] / 2 - (small ? 10 : 14), "a", { c: "is-code is-c5", f: small ? 15 : 17 });
      }
      for (let c = 0; c < 4; c++) {
        L.push({ k: `b${c}`, t: "area", x: TX(c), y: G.b[0], w: G.tile[0], h: G.b[1], r: 4, c: "is-c0" });
        for (let q = 0; q <= f.step; q++) L.push({ k: `bs${c}${q}`, t: "area", x: TX(c) + 4, y: G.b[0] + 4 + q * (G.strip - 1) + 0.7, w: G.tile[0] - 8, h: G.strip - 2.4, r: 2, tone: q === f.step ? ORANGE : mix(ORANGE, 45), c: "is-cur bd-solid" });
        text(`bt${c}`, TX(c) + G.tile[0] - 6, G.b[0] + G.b[1] - (small ? 8 : 8), times(2 / rows), { a: "end", c: "is-strong", f: small ? 12 : 13 }); text(`bn${c}`, TX(c) + 7, G.b[0] + G.b[1] - 8, "b", { a: "start", c: "is-code is-c0", f: small ? 13 : 14 });
      }

      // The clusters, and the wires with a small dot where each piece leaves the memory.
      each((s, r, c) => {
        const r0 = r - (r % rows), c0 = c - (c % cols), m = small ? 2.5 : 6, lead = r === r0 && c === c0;
        if (lead) L.push({ k: `k${s}`, t: "area", x: X(c) - m, y: Y(r) - m, w: X(c + cols - 1) - X(c) + G.col[1] + 2 * m, h: Y(r + rows - 1) - Y(r) + G.row[1] + 2 * m, r: small ? 9 : 14, c: "is-c1", o: f.size > 1 ? 1 : 0, ...move });
      });
      for (const w of list) {
        const n = `${w.kind ? "b" : "a"}${w.s}`, tone = w.kind ? ORANGE : BLUE;
        for (let i = 0; i < 4; i++) { const [p, q] = [w.points[i], w.points[i + 1]]; L.push({ k: `w${n}${i}`, t: "line", x: p[0], y: p[1], x2: q[0], y2: q[1], w: small ? 1.1 : 1.5, tone, c: "is-cur", g: 0, o: 0.42, ...move }); }
        L.push({ k: `g${n}`, t: "dot", x: w.gate[0], y: w.gate[1], r: small ? 1.7 : 2.6, tone, c: "is-cur is-f", g: full && !add ? 0.3 : 0, z: 0.4, ...move });
      }
      if (last !== turn || !full) { const ends = [], kind = [], from = [], to = []; for (const w of list) for (let i = 0; i < 4; i++) { ends.push(...w.points[i], ...w.points[i + 1]); kind.push(w.kind); from.push(w.at[i]); to.push(w.at[i + 1]); } bright.set(full || !instant ? { ends: new Float32Array(ends), kind, from, to } : NOTHING); board.clock(0); last = full || !instant ? turn : null; }
      board.clock(full ? 1 : 0, !instant && f.k === "load" ? TIME : 0);

      // The SMs: two slots in the shared memory, the tile of c, the TMA and the 32 lanes of one warp.
      each((s, r, c) => {
        const x = X(c), y = Y(r), order = [c % cols === 0, r % rows === 0], leads = order[0] || order[1], busy = leads && f.k !== "add", [wa, wb] = [list[2 * s], list[2 * s + 1]], late = (w) => (instant || f.k !== "load" ? 0 : w.at[4] * TIME - 0.1);
        L.push({ k: `sm${s}`, t: "area", x, y, w: G.col[1], h: G.row[1], r: small ? 7 : 9, c: "is-strong" });
        L.push({ k: `sa${s}`, t: "area", x: x + G.pad, y: TY(r), w: G.slot, h: G.tile[1], r: 2, c: "is-c2" }, { k: `sb${s}`, t: "area", x: TX(c), y: y + G.pad, w: G.tile[0], h: G.slot, r: 2, c: "is-c2" });
        const fill = (k, w, a) => { if (full) L.push({ k: `${k}${s}-${turn}`, t: "area", ...a, r: 1.5, tone: w.kind ? ORANGE : BLUE, c: "is-cur bd-solid", ...(instant || f.k !== "load" ? {} : { start: w.kind ? [a.x + a.w / 2, a.y, 0, a.h] : [a.x, a.y + a.h / 2, a.w, 0], delay: late(w), time: 0.4 }) }); };
        fill("fa", wa, { x: x + G.pad + 1.6, y: TY(r) + 1.6, w: G.slot - 3.2, h: G.tile[1] - 3.2 }); fill("fb", wb, { x: TX(c) + 1.6, y: y + G.pad + 1.6, w: G.tile[0] - 3.2, h: G.slot - 3.2 });
        const done = f.step + (add ? 1 : 0);
        L.push({ k: `t${s}`, t: "area", x: TX(c), y: TY(r), w: G.tile[0], h: G.tile[1], r: 3, c: "is-c2" }, { k: `tf${s}`, t: "area", x: TX(c), y: TY(r), w: G.tile[0], h: G.tile[1], r: 3, c: "is-c2 bd-solid", o: 0.24 * done, time: 0.8, g: 0 });
        text(`tn${s}`, TX(c) + G.tile[0] / 2, TY(r) + G.tile[1] / 2, "c", { c: `is-code ${done > 2 ? "is-on-fill" : "is-c2"}`, f: small ? 15 : 18 });
        L.push({ k: `tma${s}`, t: "cell", x: x + G.pad + G.tma[0] / 2, y: y + G.tma[2] + G.tma[1] / 2, w: G.tma[0], h: G.tma[1], r: 4, s: "TMA", f: small ? 10.5 : 11.5, c: busy && f.k === "load" ? "is-c1 is-f" : busy ? "is-c1" : "", g: busy && f.k === "load" ? 0.35 : 0 });
        const lw = (G.col[1] - 2 * G.pad) / 32, on = (l) => add || (f.k === "order" && leads && l === 0);
        for (let l = 0; l < 32; l++) L.push({ k: `l${s}-${l}`, t: "area", x: x + G.pad + l * lw + 0.3, y: y + G.lane[0], w: lw - 0.6, h: G.lane[1], r: 0.6, c: `${on(l) ? "is-c3" : "is-c7"} bd-solid`, o: on(l) ? 1 : 0.35 });
        if (f.k === "order" && leads) L.push({ k: `lo${s}`, t: "cell", x: x + G.pad + lw / 2, y: y + G.lane[0] + G.lane[1] / 2, w: small ? 6 : 8, h: G.lane[1] + 4, r: 2, c: "is-c3 is-f", g: 0.6, z: 0.6 });
      });

      // What comes from the memory in this step, and the operations for each byte.
      const pieces = [8 / cols, 8 / rows], bytes = pieces[0] * KB[0] + pieces[1] * KB[1], cx = small ? 8 : 14, cy = small ? 348 : 19;
      text("c1", cx, cy, "from the memory", { a: "start", f: 12.5 }); text("c2", cx, cy + (small ? 22 : 24), `${Math.round(bytes)} KB`, { a: "start", c: "is-num", f: small ? 18 : 21, ...(instant || last == null ? {} : { from: draw.bytes || bytes, time: 0.8 }) }); text("c3", cx, cy + (small ? 44 : 47), `in ${pieces[0] + pieces[1]} pieces`, { a: "start", f: 12.5 }); draw.bytes = bytes;
      const each4 = [1, 2, 4, 8].map((n) => { const [p, q] = SIZES[n]; return [n, (256 * p * 192 * q) / (256 * p + 192 * q)]; });
      text("ot", small ? 140 : 14, small ? 340 : 108, "operations for each byte", { a: "start", f: 12.5 });
      each4.forEach(([n, v], i) => {
        const now = n === f.size, look = { r: 3, c: `is-c1 is-pick${now ? " bd-solid" : ""}`, say: `clusters of ${n}: ${Math.round(v)} operations for each byte`, ...move };
        if (small) { const y = 354 + 19 * i, w = (218 * v) / 307; L.push({ k: `o${n}`, t: "area", x: 158, y, w, h: 14, ...look }); text(`ol${n}`, 150, y + 7.5, n, { a: "end", c: now ? "is-num" : "is-tick", f: 12.5 }); text(`ov${n}`, 164 + w, y + 7.5, Math.round(v), { a: "start", c: now ? "is-num" : "is-tick", f: 12.5 }); }
        else { const x = 18 + 38 * i, h = (246 * v) / 307; L.push({ k: `o${n}`, t: "area", x, y: 390 - h, w: 29, h, ...look }); text(`ol${n}`, x + 14.5, 403, n, { c: now ? "is-num" : "is-tick", f: 13 }); text(`ov${n}`, x + 14.5, 380 - h, Math.round(v), { c: now ? "is-num" : "is-tick", f: 13 }); }
      });
      if (!small) text("ob", 14, 421, "blocks in a cluster", { a: "start", f: 12.5 });
      board.draw(L, instant);
      ui.setCaption(f.cap);
      if (pick) pick.set(String(f.size));
    }
    player = film(fig, make([1, 4, 8]), 1000, draw);
    const choose = (size) => { const F = make([+size]); if (reduced.matches) { swap(player, F); return; } player.touched = true; player.setFrames(F); player.go(0, true); player.play(); };
    pick = tools(ui).toggle("Blocks in a cluster", ["1", "2", "4", "8"].map((k) => [k, k]), "1", choose);
    board.pick((k) => { if (/^o\d$/.test(k)) choose(k.slice(1)); });
    if (reduced.matches) player.go(player.frames.length - 1, true); else player.playWhenVisible();
  });
})();
