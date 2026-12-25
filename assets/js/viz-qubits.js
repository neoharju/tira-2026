/* Figures for chapter 49: the simulation of a quantum computer. The chapter is only in English, and its code is only C++.
   An amplitude is a hand in a circle with the radius 1 (Dials in viz-kit.js). A positive real number points to the right and is blue, and
   a negative one points to the left and is orange. A probability is a bar without a hue, because a measurement doesn't see the angle.
   A qubit is a line in a circuit, with the qubit 0 at the top. In an index, the qubit 0 is the lowest bit, so it's on the right.
   A gate is a box on the line of its target, and a dot is a qubit that is only read. Red is only for threads that wait.
   All states are really calculated here, with the formulas of the chapter. No figure shows a time. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, reduced } = V;
  const { Board, Points, Lines, Dials, tools, facts, film, swap, story, plural, comma, fixed, nb, num, range, rng, shuffle, ramp, chart, curve } = V.kit;
  // In a caption, a number and its unit stay on the same line.
  const frame = (...a) => { const ui = V.frame(...a), say = ui.setCaption; ui.setCaption = (s) => say(s.replace(/(\d) (?=[µm]?s\b|%|KB\b|MB\b|GB\b|PB\b|bytes\b|million\b|billion\b|trillion\b|qubits?\b)/g, "$1\u00a0")); return ui; };

  const narrow = (fig) => fig.clientWidth < 560;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const word = (n, big) => { const s = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] || comma(n); return big ? s[0].toUpperCase() + s.slice(1) : s; };
  const EMPTY = mix("var(--vz-c7)", 15), BAR = mix("var(--fg-mute)", 72);      // a place without data, and a probability
  const TARGET = "is-c3", CONTROL = "is-c2";                                   // the colours of the bits and lines of a gate

  /* ------------------------------------------------------ states and gates */
  /* A state is a Float64Array with the real and the imaginary part of each amplitude. A gate has its matrix (the two parts of a, b, c, d),
     its target t, and a mask c for the controls. */
  const R2 = Math.SQRT1_2;
  const GATE = {
    H: () => [R2, 0, R2, 0, R2, 0, -R2, 0], X: () => [0, 0, 1, 0, 1, 0, 0, 0], Z: () => [1, 0, 0, 0, 0, 0, -1, 0],
    phase: (t) => [1, 0, 0, 0, 0, 0, Math.cos(t), Math.sin(t)],
    rotate_x: (t) => [Math.cos(t / 2), 0, 0, -Math.sin(t / 2), 0, -Math.sin(t / 2), Math.cos(t / 2), 0],
    random: (rand) => { const w = Math.asin(Math.sqrt(0.2 + 0.6 * rand())), [p, q, r] = range(3, () => 2 * Math.PI * rand()), c = Math.cos(w), s = Math.sin(w); return [c * Math.cos(p), c * Math.sin(p), s * Math.cos(q), s * Math.sin(q), -s * Math.cos(r - q), -s * Math.sin(r - q), c * Math.cos(r - p), c * Math.sin(r - p)]; },
  };
  const inverse = (m) => [m[0], -m[1], m[4], -m[5], m[2], -m[3], m[6], -m[7]];
  const diagonal = (m) => Math.hypot(m[2], m[3], m[4], m[5]) < 1e-12;
  const begin = (n, i = 0) => { const s = new Float64Array(2 << n); s[2 * i] = 1; return s; };
  function apply(old, m, t, c = 0) {
    const s = Float64Array.from(old), half = 1 << t;
    for (let i = 0; i < s.length / 2; i++) {
      if (i & half || (i & c) !== c) continue;
      const j = i | half, [xr, xi, yr, yi] = [old[2 * i], old[2 * i + 1], old[2 * j], old[2 * j + 1]];
      s[2 * i] = m[0] * xr - m[1] * xi + m[2] * yr - m[3] * yi; s[2 * i + 1] = m[0] * xi + m[1] * xr + m[2] * yi + m[3] * yr;
      s[2 * j] = m[4] * xr - m[5] * xi + m[6] * yr - m[7] * yi; s[2 * j + 1] = m[4] * xi + m[5] * xr + m[6] * yi + m[7] * yr;
    }
    return s;
  }
  const chances = (s) => range(s.length / 2, (i) => s[2 * i] ** 2 + s[2 * i + 1] ** 2);
  const bits = (i, n) => i.toString(2).padStart(n, "0");
  const small0 = (x) => (Math.abs(x) < 0.0005 ? 0 : x);
  // A complex number as a text: 0.5, −0.71i, 0.35 + 0.35i
  const complex = (re, im, d = 2) => { const a = small0(re), b = small0(im), show = (x) => num(String(+x.toFixed(d))); return nb(!b ? show(a) : !a ? `${show(b)}i` : `${show(a)} ${b < 0 ? "\u2212" : "+"} ${show(Math.abs(b))}i`); };
  // A probability as a text: 1/16 if it's such a fraction, or else three digits.
  const chance = (p) => { const q = 1 / p; return p < 5e-7 ? "0" : Math.abs(q - Math.round(q)) < 1e-6 && Math.round(q) <= 512 ? (Math.round(q) === 1 ? "1" : `1/${Math.round(q)}`) : fixed(p, 3); };

  /* ------------------------------------------------------------- pictures */
  // The index of an amplitude in binary, with a letter for each bit, so that the bits of one qubit can have their own colour.
  const index = (k, i, n, x, y, look = () => "", f = 13) => range(n, (q) => ({ k: `${k}${i}-${q}`, t: "text", x: x + ((n - 1) / 2 - q) * 0.66 * f, y, s: String((i >> q) & 1), f, c: `is-code ${look(q, i)}` }));
  // Buttons with a common name that stay together on a narrow screen: [[text, function], …]
  function group(T, name, list) {
    const box = V.h("span", { class: "ix-ctl is-wrap" });
    if (name) box.appendChild(V.h("span", { class: "viz-label", text: name }));
    const all = list.map(([text, fn]) => { const b = T.button(text, fn); box.appendChild(b); return b; });
    T.box.appendChild(box);
    return { el: box, list: all };
  }
  // Buttons that can all be on or off, for example the controls of a gate.
  function flags(T, name, keys, on, fn) {
    const group = T.toggle(name, keys.map((k) => [k, String(k)]), null, () => {}), list = [...group.el.querySelectorAll("button")];
    const show = (off = []) => list.forEach((b, i) => { b.setAttribute("aria-pressed", String(on.has(keys[i]))); b.disabled = off.includes(keys[i]); });
    list.forEach((b, i) => b.addEventListener("click", () => { if (on.has(keys[i])) on.delete(keys[i]); else on.add(keys[i]); show(); fn(); }));
    show();
    return { el: group.el, show };
  }

  /* ------------------------------------------------------------- circuits */
  /* A gate of a circuit: u is the text on its box ("U" for a random matrix), t its target, c the list of its controls. A gate with a
     diagonal matrix only reads its qubits, so with a control, it's drawn as two dots. */
  const gate = (u, m, t, c = [], more) => ({ u, m, t, c, mask: sum(c.map((q) => 1 << q)), diag: diagonal(m), ...more });
  const qubitsOf = (g) => [g.t, ...g.c].sort((a, b) => a - b), maskOf = (g) => g.mask | (1 << g.t), changes = (g) => (g.diag ? 0 : 1 << g.t);
  const inMask = (m) => range(30, (q) => q).filter((q) => (m >> q) & 1), count = (m) => inMask(m).length;
  const run = (s, list) => list.reduce((x, g) => apply(x, g.m, g.t, g.mask), s);
  // The circuit of the chapter for a grid: in each layer a random matrix on every qubit, and then a Z on pairs of neighbours.
  function grid(rows, cols, layers, seed = 5) {
    const rand = rng(seed), list = [];
    for (let l = 0; l < layers; l++) {
      for (let q = 0; q < rows * cols; q++) list.push(gate("U", GATE.random(rand), q, [], { layer: l }));
      const along = l % 4 < 2, first = l % 2;
      for (let r = along ? 0 : first; r < rows; r += along ? 1 : 2) for (let c = along ? first : 0; c < cols; c += along ? 2 : 1) {
        const r2 = along ? r : r + 1, c2 = along ? c + 1 : c;
        if (r2 < rows && c2 < cols) list.push(gate("Z", GATE.Z(), r * cols + c, [r2 * cols + c2], { layer: l }));
      }
    }
    return list;
  }
  /* The groups of the chapter. A group takes each gate that fits into the tile and that may go before the skipped ones: no skipped gate
     changes one of its qubits, and it changes no qubit of a skipped gate. `base` are the qubits that are in each tile. With `only`, a
     qubit that is only read needs no place. why has the reason for each gate that is skipped, and for each one that jumps. */
  function groupsOf(gates, room, only, base = 3) {
    const groups = [];
    for (let rest = gates.map((g, i) => i); rest.length;) {
      let tile = base, has = 0, changed = 0;
      const taken = [], skipped = [], why = new Map();
      for (const i of rest) {
        const g = gates[i], all = maskOf(g), own = changes(g), need = only ? own : all, by = (test) => skipped.find((j) => test(gates[j]));
        if (all & changed) { const j = by((x) => changes(x) & all); why.set(i, { kind: own & changes(gates[j]) ? "same" : "changed", by: j, q: gates[j].t }); }
        else if (own & has) why.set(i, { kind: "read", by: by((x) => maskOf(x) & own), q: g.t });
        else if (count(tile | need) > room) why.set(i, { kind: "room", q: inMask(need & ~tile)[0] });
        else {
          const both = by((x) => maskOf(x) & all);
          if (skipped.length) why.set(i, both != null ? { kind: "both", by: both, q: inMask(maskOf(gates[both]) & all)[0] } : { kind: "apart" });
          tile |= need; taken.push(i); continue;
        }
        skipped.push(i); has |= all; changed |= own;
      }
      groups.push({ tile, taken, skipped, why, rest });
      rest = skipped;
    }
    return groups;
  }
  /* One gate of a drawing, at x and with the line of the qubit q at y(q). The look has the classes, the text, the opacity and the light. */
  function drawGate(L, k, g, x, y, { size = 25, c = "", v = g.u, o = 1, light = 0, delay = 0, time, f, r = 4.6 } = {}) {
    const all = qubitsOf(g), more = { o, delay, time }, hue = c.replace(/is-(f|ghost|slot)\b/g, "").trim();
    if (all.length > 1) L.push({ k: `${k}l`, t: "line", x, y: y(all[0]), x2: x, y2: y(all[all.length - 1]), c: hue || (o < 0.5 ? "" : "is-c7"), w: 1.7, ...more });
    for (const q of g.diag && g.c.length ? all : g.c) L.push({ k: `${k}d${q}`, t: "dot", x, y: y(q), r, c: `is-f ${hue || "is-c7"}`, g: light, ...more });
    if (!g.diag || !g.c.length) L.push({ k: `${k}b`, t: "cell", x, y: y(g.t), w: size, h: size, r: 6, s: v, f: f || Math.round(0.5 * size), c, g: light, ...more });
  }
  const HUE = ["is-c5", "is-c1", "is-c2", "is-c3", "is-c6", "is-c0"];               // the groups of gates
  const list_ = (a) => (a.length < 2 ? a.join("") : a.length > 2 && a[a.length - 1] - a[0] === a.length - 1 ? `${a[0]} to ${a[a.length - 1]}` : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
  const nameOf = (g) => (g.c.length ? `the \`${g.u}\` on ${list_(qubitsOf(g))}` : `the \`${g.u}\` on the qubit ${g.t}`);

  /* ------------------------------------------------------------ state-array */
  /* A state as a row of hands with their probabilities. The line at the top has all probabilities one after the other, so its length is
     always 1. A measurement is a random place on this line. */
  register("state-array", (fig) => {
    const DRAWS = 1000, small = narrow(fig), W = small ? 430 : 860, H = small ? 520 : 374;
    let n = 4, target = 0, player = null, last = null, seed = 11, over = null;
    const ui = frame(fig, { title: "What is in a state?" }), board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board), F = small ? 12 : 13;
    const grains = new Points(board, [0, 0, W, H], { palette: ["var(--vz-c3)"], size: 1, arc: 0 });
    const LINE = small ? { x: 10, w: 410, y: 34, h: 13 } : { x: 22, w: 816, y: 32, h: 14 };
    const G = () => { const N = 1 << n, rows = small && n === 4 ? 2 : 1, cols = N / rows, step = Math.min(small ? 48 : 80, (W - (small ? 40 : 48)) / cols); return { rows, cols, step, r: Math.min(0.43 * step, small ? 19 : 28), top: small ? 92 : 104, tall: rows === 2 ? 96 : small ? 230 : 188, gap: 214, mid: W / 2 - (small ? 14 : 12) }; };
    const at = (i, g) => [g.mid + ((i % g.cols) - (g.cols - 1) / 2) * g.step, g.top + Math.floor(i / g.cols) * g.gap];
    const wide = (g) => Math.min(0.74 * g.step, 40);

    const frameOf = (s, say, more) => ({ s, n, q: target, say, ...more });
    const all = (k) => range(k).reduce((s, q) => apply(s, GATE.H(), q), begin(n));
    // One index for a random number u: the first one at which the sum of the probabilities is larger.
    const pick = (p, u) => { let t = 0; for (let i = 0; i < p.length; i++) { t += p[i]; if (u < t) return i; } return p.length - 1; };
    function measure(s, u) {
      const i = pick(chances(s), u), left = begin(n, i), sure = chances(s)[i] > 1 - 1e-9;
      left[2 * i] = 0; const len = Math.hypot(s[2 * i], s[2 * i + 1]); left[2 * i] = s[2 * i] / len; left[2 * i + 1] = s[2 * i + 1] / len;
      return [frameOf(s, `A measurement corresponds to a random number between 0 and 1. The sum of the probabilities first exceeds this one at the index ${bits(i, n)}.`, { u, hit: i, ms: 3600 }),
        frameOf(left, sure ? "Since only one result is possible, a measurement doesn't change this state any more." : "The measurement leaves only this amplitude, now with the length 1, and the old state is lost.", { hit: i, fall: u, ms: 3800 })];
    }
    const draws = (s) => frameOf(s, "A simulation, however, still has the old state and can draw 1,000 indices from it, whose numbers roughly follow the bars.", { draw: ++seed, ms: 5200 });
    const intro = () => [frameOf(begin(n), `Since the first amplitude is 1 and all others are 0, a measurement of this state always gives the index ${bits(0, n)}.`, { ms: 3400 }),
      ...range(n, (q) => ({ ...frameOf(all(q + 1), q === 0 ? "The gate `H` on the qubit 0 divides this probability equally between two indices, which only differ in the lowest bit." : q < n - 1 ? "Each further `H` again divides every bar into two equal ones." : `After an \`H\` on each qubit, all ${1 << n} indices have the same probability.`), q, ms: q === 0 ? 3600 : q === n - 1 ? 3200 : 1700 })),
      ...measure(all(n), 0.418), draws(all(n))];

    function draw(f, instant) {
      const L = [], g = G(), N = 1 << f.n, p = chances(f.s), text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), most = Math.max(...p), top = f.draw ? 1.22 * most : 1, tall = g.tall, bar = wide(g), live = !instant && last;
      // The line with all probabilities.
      text("sum", LINE.x, small ? 12 : 11, "all probabilities, one after the other", { c: "is-strong" });
      text("one", LINE.x + LINE.w, small ? 12 : 11, "their sum is 1", { a: "end" });
      let from = 0;
      p.forEach((q, i) => { const x = LINE.x + LINE.w * from; from += q; if (q > 1e-9) L.push({ k: `s${i}`, t: "area", x: x + 0.6, y: LINE.y, w: Math.max(0.6, LINE.w * q - 1.2), h: LINE.h, r: 3, c: "bd-solid", tone: f.hit === i && f.u != null ? "var(--vz-c3)" : i === over ? "var(--fg-mute)" : i % 2 ? mix("var(--fg-mute)", 48) : mix("var(--fg-mute)", 64), g: f.hit === i && f.u != null ? 0.12 : 0 }); });
      // The bars, and the lines of their scale.
      const base = (i) => at(i, g)[1] + g.r + (small ? 30 : 34) + tall, K = tall / top;
      for (const row of range(g.rows)) {
        const y = base(row * g.cols), x1 = g.mid - (g.cols * g.step) / 2 + 2, x2 = g.mid + (g.cols * g.step) / 2 - 2;
        L.push({ k: `b${row}`, t: "line", x: x1, y, x2, y2: y, c: "is-axis" });
        for (const e of range(6)) { const v = 1 / 2 ** e, u = v * K; if (u > (small ? 14 : 17) && u < tall + 2 && !(u < tall / 2 - 1 && 2 * u < (small ? 28 : 40))) { L.push({ k: `g${row}-${e}`, t: "line", x: x1, y: y - u, x2, y2: y - u, c: "is-hair is-grid" }); text(`t${row}-${e}`, x2 + 4, y - u + 1, e ? `1/${2 ** e}` : "1", { f: small ? 10.5 : 11, c: "is-tick" }); } }
      }
      range(N, (i) => {
        const [x] = at(i, g), y = base(i), h = Math.min(tall, p[i] * K);
        L.push({ k: `p${i}`, t: "area", x: x - bar / 2, y: y - Math.max(h, 0.01), w: bar, h: Math.max(h, 0.01), r: 3, c: "bd-solid", tone: f.hit === i ? "var(--vz-c3)" : f.draw ? mix("var(--fg-mute)", 30) : BAR, o: p[i] > 1e-9 ? 1 : 0 });
        L.push(...index("i", i, f.n, x, at(i, g)[1] + g.r + (small ? 13 : 15), (q) => (q === f.q ? `is-strong ${TARGET}` : i === f.hit ? "is-strong" : ""), small ? 12 : 13));
        L.push({ k: `h${i}`, t: "area", x: x - g.step / 2 + 1, y: at(i, g)[1] - g.r - 2, w: g.step - 2, h: 2 * g.r + tall + 38, r: 6, c: "is-soft is-pick", o: 0.01, say: `the amplitude ${bits(i, f.n)}` });
      });
      dials.set(range(N, (i) => { const [x, y] = at(i, g); return { k: i, x, y, r: g.r, re: f.s[2 * i], im: f.s[2 * i + 1], g: f.hit === i && !f.u ? 0.5 : 0 }; }), { instant, time: 0.9 });
      // The random number.
      const place = LINE.x + LINE.w * (f.u ?? f.fall ?? 0);
      if (f.u != null) L.push({ k: "ball", t: "dot", x: place, y: LINE.y + LINE.h / 2, r: 7, c: "is-cur is-f", g: 0.5, z: 1, ...(live ? { start: [LINE.x, LINE.y + LINE.h / 2], time: 1.5, ease: "io" } : {}) }, { k: "ballt", t: "text", x: clamp(place, LINE.x + 20, LINE.x + LINE.w - 20), y: LINE.y + LINE.h + 13, s: fixed(f.u, 3), f: F, c: "is-num is-cur is-over", ...(live ? { delay: 1.3 } : {}) });
      if (f.fall != null) L.push({ k: "ball", t: "dot", x: at(f.hit, g)[0], y: at(f.hit, g)[1] - g.r - 9, r: 5, c: "is-cur is-f", g: 0.3, z: 1, time: 0.7, ease: "io" });
      // The draws: each grain begins at its random number on the line and falls into the column of its index.
      let counts = null;
      if (f.draw) {
        const rand = rng(97 * f.draw), us = range(DRAWS, () => rand()), to = us.map((u) => pick(p, u)), row = Math.max(1, Math.round(bar / Math.sqrt((bar * K) / DRAWS))), dx = bar / row, dy = (K * row) / DRAWS, fill = range(N, () => 0);
        counts = range(N, (i) => to.filter((k) => k === i).length);
        const goal = to.map((i) => { const m = fill[i]++; return [at(i, g)[0] - bar / 2 + ((m % row) + 0.5) * dx, base(i) - (Math.floor(m / row) + 0.5) * dy]; }), size = us.map(() => clamp(0.92 * Math.min(dx, dy), 1.3, 7)), c = us.map(() => 0);
        if (live && last.draw !== f.draw) grains.set({ x: us.map((u) => (LINE.x + LINE.w * u) / W), y: us.map(() => (LINE.y + LINE.h / 2) / H), c, size: us.map(() => 2.4) }, { instant: true, grow: true });
        grains.set({ x: goal.map((q) => q[0] / W), y: goal.map((q) => q[1] / H), c, size, delay: us.map((u, i) => i / DRAWS) }, { instant: !live, time: 2.6, grow: true });
      } else if (last && last.draw) grains.clear();
      board.draw(L, instant);
      last = f;
      facts_(f, p, counts);
      ui.setCaption(f.say);
    }
    function facts_(f, p, counts) {
      if (over != null && over < p.length) show([["index", bits(over, f.n)], ["amplitude", complex(f.s[2 * over], f.s[2 * over + 1])], ["probability", chance(p[over])], ...(counts ? [["draws", comma(counts[over])]] : [])]);
      else show([["qubits", String(f.n)], ...(small && f.draw ? [] : [["amplitudes", String(1 << f.n)]]), ["sum of the probabilities", fixed(sum(p), 3).replace(/\.?0+$/, "")], ...(f.draw ? [["draws", comma(DRAWS)]] : [])]);
    }
    const now = () => { const f = player.frames[player.i]; return f.u != null ? player.frames[player.i + 1] || f : f; };
    const T = tools(ui);
    T.toggle("Qubits", [[3, "3"], [4, "4"]], n, (v) => { n = v; target = Math.min(target, n - 1); which.el.querySelectorAll("button")[3].hidden = n < 4; which.set(target); V.kit.replay(player, intro()); });
    T.space();
    const which = T.toggle("Qubit", range(4, (q) => [q, String(q)]), target, (v) => { target = v; const f = now(); player.touched = true; player.pause(); f.q = v; last = null; draw(f, true); });
    group(T, "Gate", [["H", "divides the probabilities of each pair, or brings them together again."], ["X", "exchanges the two amplitudes of each pair."], ["Z", "changes the sign of each amplitude with a 1 in this bit, leaving all probabilities as they are."]].map(([name, does]) =>
      [name, () => player.add([frameOf(apply(now().s, GATE[name](), target), `The gate \`${name}\` on the qubit ${target} ${does}`)])]));
    T.space();
    T.button("Measure", () => player.add(measure(now().s, rng(++seed)())));
    T.button("Draw 1,000 times", () => player.add([draws(now().s)]));
    T.button("Start again", () => player.add([frameOf(begin(n), "The first amplitude is 1 again, and all others are 0.")]));
    player = story(fig, intro(), draw, 2200);
    board.pick((k) => { over = +k.slice(1); player.touched = true; player.pause(); last = null; draw(player.frames[player.i], true); });
    board.hover((k, moved) => { if (moved === false) return; const i = k && k[0] === "h" ? +k.slice(1) : null; if (i !== over) { over = i; const f = player.frames[player.i]; facts_(f, chances(f.s), null); } });
    board.svg.addEventListener("pointerleave", () => { if (over != null) { over = null; const f = player.frames[player.i]; facts_(f, chances(f.s), null); } });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------- gate-pairs */
  /* The pairs of a gate with a target and some controls, and the full matrix with 16 rows. Its elements beside the diagonal have the same
     distance as the two amplitudes of a pair, so both change together. */
  register("gate-pairs", (fig) => {
    const n = 4, N = 16, small = narrow(fig), W = small ? 430 : 860, H = small ? 602 : 436, F = small ? 12.5 : 13;
    let name = "H", angle = 0.25, target = 0, controls = new Set(), over = null, player = null, last = null;
    const ui = frame(fig, { title: "Which amplitudes does a gate change together?" }), board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board), cells = new Dials(board, { plain: true });
    const step = small ? 51 : 51.5, r = small ? 20 : 22, cols = small ? 8 : 16, X = (i) => W / 2 + ((i % cols) - (cols - 1) / 2) * step, Y = (i) => (small ? 112 + (i >> 3) * 148 : 128);
    const Q = small ? { x: 216, y: 376, d: 12.6 } : { x: 634, y: 212, d: 12.8 }, P = small ? { x: 24, y: 436, r: 14, d: 36, b: 5 } : { x: 60, y: 300, r: 22, d: 58, b: 8 };
    const mask = () => sum([...controls].map((q) => 1 << q)), matrix = () => GATE[name](angle * Math.PI), title = () => (name === "phase" || name === "rotate_x" ? `${name}(${nb(`${fixed(angle, 2)}π`)})` : name);
    // The largest amplitude is 0.5 at the most as long as nobody plays with the gates for long. Then the circles have the radius 1.
    const radius = (s) => (Math.max(...chances(s)) > 0.2501 ? 1 : 0.5);
    const first = () => { const s = new Float64Array(2 * N); range(N, (i) => { const a = 2 * Math.PI * ((i * 5) % 16) / 16, l = 0.25; s[2 * i] = l * Math.cos(a); s[2 * i + 1] = l * Math.sin(a); }); return s; };
    const frameOf = (s, say, more) => ({ s, t: target, c: mask(), m: matrix(), title: title(), gate: name, say, ...more });
    const active = (f, i) => (i & f.c) === f.c, pairSay = (t) => (t === 0 ? "With the qubit 0 as the target, the two indices of a pair only differ in the lowest bit, which makes the amplitudes neighbours." : t < 3 ? `For the qubit ${t}, the two amplitudes of a pair already have the distance ${1 << t}.` : "For the qubit 3, the distance has grown to 8, which is half of the whole state.");
    const intro = () => {
      const s = first(), set = (t, c, say, more) => ({ s, t, c, m: GATE.H(), title: "H", gate: "H", say, ...more }), done = apply(s, GATE.H(), 3), next = apply(done, GATE.H(), 3, 0b0010);
      return [set(0, 0, pairSay(0), { ms: 3400 }), set(1, 0, pairSay(1), { ms: 2400 }), set(2, 0, pairSay(2), { ms: 2400 }), set(3, 0, pairSay(3), { ms: 3400 }),
        set(3, 0, "All eight pairs are multiplied by the matrix of the gate at the same time, since none of them requires the result of another one.", { s: done, old: s, run: true, ms: 4200 }),
        set(3, 0b0010, "A control on the qubit 1 restricts the gate to the pairs whose indices have a 1 in this bit.", { s: done, ms: 3800 }),
        set(3, 0b0010, "The other four pairs keep their values, which corresponds to rows of the matrix with a single 1 on the diagonal.", { s: next, old: done, run: true, ms: 5000 })];
    };

    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), half = 1 << f.t, u = radius(f.s), low = (i) => i & ~half, chosen = over != null ? low(over) : f.c && active(f, half) ? f.c & ~half : (f.c & ~half), move = { time: 0.7, ease: "io" };
      // The arcs.
      range(N, (i) => {
        if (i & half) return;
        const j = i | half, on = active(f, i | half) && active({ c: f.c & ~half }, i), hot = i === chosen, same = Y(i) === Y(j), far = X(j) - X(i), rise = same ? 10 + 0.17 * far + (far > 300 ? 0 : 6) : 0;
        const y = Y(i) - r - 3, c = !on ? "" : hot ? "is-cur is-bold" : "is-cur";
        L.push(same ? { k: `a${i}`, t: "line", x: X(i), y, x2: X(j), y2: y, q: [(X(i) + X(j)) / 2, y - 2 * rise], c, o: on ? (hot ? 1 : 0.62) : 0.22, g: f.run && on ? 0.35 : hot ? 0.12 : 0, ...move }
          : { k: `a${i}`, t: "line", x: X(i), y: Y(i) + r + 26, x2: X(j), y2: Y(j) - r - 3, q: [X(i), (Y(i) + Y(j)) / 2], c, o: on ? (hot ? 1 : 0.62) : 0.22, g: f.run && on ? 0.35 : hot ? 0.12 : 0, ...move });
      });
      range(N, (i) => {
        L.push(...index("i", i, n, X(i), Y(i) + r + 15, (q) => (q === f.t ? `is-strong ${TARGET}` : (f.c >> q) & 1 ? `is-strong ${CONTROL}` : ""), small ? 12 : 13.5));
        L.push({ k: `h${i}`, t: "area", x: X(i) - step / 2 + 1, y: Y(i) - r - 6, w: step - 2, h: 2 * r + 34, r: 6, c: "is-soft is-pick", o: 0.01, say: `the amplitude ${bits(i, n)}` });
      });
      const dim = (i) => (active({ c: f.c & ~half }, i) ? 1 : 0.42);
      const D = range(N, (i) => ({ k: i, x: X(i), y: Y(i), r, re: f.s[2 * i] / u, im: f.s[2 * i + 1] / u, o: dim(i), g: f.run && dim(i) === 1 ? 0.25 : 0 }));
      text("rad", small ? 10 : W / 2 - 8 * step + 4, small ? 12 : 12, `a circle has the radius ${u === 1 ? 1 : fixed(u, 1)}`, { f: 12 });
      // The product for one pair.
      const a = chosen, b = chosen | half, on = dim(a) === 1, before = f.run && f.old ? f.old : f.s, m = on ? f.m : [1, 0, 0, 0, 0, 0, 1, 0], after = apply(before, f.m, f.t, f.c), put = (k, x, y, re, im, v = 1) => D.push({ k, x, y, r: P.r, re: re / v, im: im / v });
      const mx = P.x, my = P.y, d = P.d, vx = mx + d + (small ? 47 : 78), wx = vx + (small ? 65 : 206), bracket = (k, x1, x2, y1 = my - P.r - 6, y2 = my + d + P.r + 6) => L.push({ k: `${k}l`, t: "path", d: `M${x1 + 6} ${y1}H${x1}V${y2}H${x1 + 6}`, c: "is-c7" }, { k: `${k}r`, t: "path", d: `M${x2 - 6} ${y1}H${x2}V${y2}H${x2 - 6}`, c: "is-c7" });
      put("ma", mx, my, m[0], m[1]); put("mb", mx + d, my, m[2], m[3]); put("mc", mx, my + d, m[4], m[5]); put("md", mx + d, my + d, m[6], m[7]);
      put("x", vx, my, before[2 * a], before[2 * a + 1], u); put("y", vx, my + d, before[2 * b], before[2 * b + 1], u);
      put("x2", wx, my, after[2 * a], after[2 * a + 1], u); put("y2", wx, my + d, after[2 * b], after[2 * b + 1], u);
      bracket("bm", mx - P.r - P.b, mx + d + P.r + P.b); bracket("bv", vx - P.r - P.b, vx + P.r + P.b); bracket("bw", wx - P.r - P.b, wx + P.r + P.b);
      text("eq", small ? (vx + wx) / 2 : wx - P.r - 32, my + d / 2, "=", { a: "middle", f: 18, c: "is-strong" });
      const head = my - P.r - (small ? 38 : 44);
      text("pt", mx - P.r - P.b, head, on ? `the pair ${bits(a, n)} and ${bits(b, n)}` : `${bits(a, n)} and ${bits(b, n)} don't change`, { c: "is-strong" });
      text("mt", mx + d / 2, head + (small ? 18 : 21), on ? f.title : "no gate", { a: "middle", c: "is-code", f: small ? 11.5 : 13 });
      text("vt", vx, head + (small ? 18 : 21), "before", { a: "middle", f: 12 }); text("wt", wx, head + (small ? 18 : 21), "after", { a: "middle", f: 12 });
      if (!small) [["x", vx, before, a, my], ["y", vx, before, b, my + d], ["x2", wx, after, a, my], ["y2", wx, after, b, my + d]].forEach(([k, x, s, i, y]) => text(`n${k}`, x + P.r + 16, y + 1, complex(s[2 * i], s[2 * i + 1]), { c: "is-num", f: 12.5 }));
      // The full matrix.
      const qx = (j) => Q.x + (j + 0.5) * Q.d, qy = (i) => Q.y + (i + 0.5) * Q.d, S = N * Q.d;
      L.push({ k: "qb", t: "area", x: Q.x - 4, y: Q.y - 4, w: S + 8, h: S + 8, r: 6, c: "is-soft" });
      for (const [k, i] of [["qa", a], ["qc", b]]) L.push({ k, t: "area", x: Q.x - 2, y: Q.y + i * Q.d, w: S + 4, h: Q.d, r: 3, c: "bd-solid", tone: "var(--vz-c5)", o: 0.2, ...move });
      text("qt", Q.x - 4, Q.y - 17, small ? "the full matrix" : "the matrix for the whole state", { c: "is-strong" });
      const C = [];
      range(N, (i) => {
        const go = active(f, i | half) && active({ c: f.c & ~half }, i), one = (i >> f.t) & 1, own = go ? (one ? [6, 7] : [0, 1]) : null, other = one ? [4, 5] : [2, 3];
        C.push({ k: `d${i}`, x: qx(i), y: qy(i), r: 0.5 * Q.d, re: own ? f.m[own[0]] : 1, im: own ? f.m[own[1]] : 0, o: own && Math.hypot(f.m[own[0]], f.m[own[1]]) < 1e-9 ? 0 : go ? 1 : 0.5 });
        C.push({ k: `o${i}`, x: qx(i ^ half), y: qy(i), r: 0.5 * Q.d, re: go ? f.m[other[0]] : 0, im: go ? f.m[other[1]] : 0, o: go && Math.hypot(f.m[other[0]], f.m[other[1]]) > 1e-9 ? 1 : 0 });
      });
      cells.set(C, { instant, time: 0.7 });
      dials.set(D, { instant, time: f.run ? 1.1 : 0.6 });
      board.draw(L, instant);
      last = f;
      const pairs = 8 >> [...f.c.toString(2)].filter((x) => x === "1").length, full = C.filter((q) => q.o).length;
      show([[small ? "pairs that change" : "pairs that the gate changes", `${pairs} of 8`], ["distance", String(half)], [small ? "not 0 in the matrix" : "elements of the matrix that aren't 0", `${full} of 256`]]);
      ui.setCaption(f.say);
    }
    const now = () => player.frames[player.i];
    const again = (say) => player.add([frameOf(now().s, say)]);
    const T = tools(ui);
    const gates = T.toggle("Gate", ["H", "X", "Z", "phase", "rotate_x"].map((g) => [g, g]), name, (v) => { name = v; slide.el.hidden = !/phase|rotate/.test(v); again(v === "Z" || v === "phase" ? `Since the matrix of \`${v}\` is diagonal, no amplitude requires its partner.` : v === "X" ? "The gate `X` merely exchanges the two amplitudes of each pair." : `The gate \`${v}\` mixes the two amplitudes of each pair.`); });
    const slide = T.slider("Angle", { min: 0, max: 2, step: 0.05, value: angle, format: (v) => nb(`${fixed(v, 2)}π`) }, (v) => { angle = v; const f = now(); player.touched = true; player.pause(); Object.assign(f, { m: matrix(), title: title(), run: false }); draw(f, false); });
    slide.el.hidden = true;
    const goal = T.toggle("Target", range(4, (q) => [q, String(q)]), target, (v) => { target = v; controls.delete(v); ctl.show([v]); again(pairSay(v)); });
    const ctl = flags(T, "Controls", [0, 1, 2, 3], controls, () => { const k = controls.size; ctl.show([target]); again(k === 0 ? "Without a control, the gate changes all eight pairs." : `Each control halves the number of pairs, leaving ${8 >> k === 1 ? "a single one" : `${word(8 >> k)} of them`}.`); });
    ctl.show([target]);
    const run = (m, say) => { const old = now().s; player.add([frameOf(apply(old, m, target, mask()), say, { run: true, old })]); };
    group(T, "", [["Run", () => run(matrix(), "All pairs change at the same time, since none of them requires the result of another one.")], ["Inverse", () => run(inverse(matrix()), "The inverse arises from exchanging rows and columns and conjugating each element. Applied right after the gate, it restores the old state.")]]);
    player = story(fig, intro(), draw, 2600);
    // The buttons follow the film.
    const sync = () => { const f = now(); target = f.t; controls.clear(); range(4, (q) => (f.c >> q) & 1 && controls.add(q)); name = f.gate; gates.set(name); goal.set(target); ctl.show([target]); slide.el.hidden = !/phase|rotate/.test(name); };
    const base = player.apply; player.apply = function (f, i, instant) { base.call(this, f, i, instant); sync(); };
    board.pick((k) => { over = +k.slice(1); player.touched = true; player.pause(); draw(now(), false); });
    board.hover((k, moved) => { if (moved === false || !k || k[0] !== "h") return; const i = +k.slice(1); if (i !== over) { over = i; draw(now(), false); } });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------- blocks-of-gates */
  /* A circuit for a grid with 3 x 3 qubits, and its groups. Each group is one pass over the state with 512 amplitudes: the rows of a tile
     are copied into a small array, all gates of the group run there, and the rows go back. */
  register("blocks-of-gates", (fig) => {
    const n = 9, N = 512, small = narrow(fig), W = small ? 430 : 860, H = small ? 640 : 428, F = small ? 12.5 : 13;
    let room = 6, only = false, dense = false, gates = null, X = null, plan = null, states = null, player = null, last = null, asked = null;
    const ui = frame(fig, { title: "Which gates can run in the same pass?" }), board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board, { plain: true });
    const C = small ? { x: 36, y: 52, d: 26, box: 19, u: 35, z: 20, gap: 13 } : { x: 38, y: 58, d: 37, box: 25, u: 37, z: 22, gap: 14 };
    const P = small ? { x: 12, y: 316, c: 12.7 } : { x: 452, y: 50, c: 12.4 }, Q = small ? { x: 12, y: 562, c: 11.6, gap: 5.1 } : { x: 452, y: 302, c: 11.4, gap: 5.1 };
    const start = (() => { const rand = rng(8), z = Float64Array.from({ length: 2 * N }, () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand())), l = Math.sqrt(sum([...z].map((x) => x * x))); return z.map((x) => x / l); })();
    const y = (q) => C.y + q * C.d;

    // The second circuit has a Z on all 12 pairs of neighbours in each layer. There, many diagonal gates have a qubit in common.
    function make() {
      if (!dense) gates = grid(3, 3, 4);
      else { const rand = rng(6), edges = [[0, 1], [3, 4], [6, 7], [1, 2], [4, 5], [7, 8], [0, 3], [4, 7], [1, 4], [5, 8], [2, 5], [3, 6]]; gates = range(2).flatMap((layer) => [...range(n, (q) => gate("U", GATE.random(rand), q, [], { layer })), ...edges.map(([a, b]) => gate("Z", GATE.Z(), a, [b], { layer }))]); }
      // The places of the gates: each layer begins with a column of boxes, and a Z takes the first column in which its lines are free.
      let x = C.x + C.box / 2, layer = 0, free = null, widest = 0;
      X = gates.map((g) => {
        if (g.layer !== layer) { x += C.u / 2 + widest * C.z + C.gap + C.u / 2; layer = g.layer; free = null; widest = 0; }
        if (g.u === "U") return x;
        free = free || range(n, () => 0);
        const [a, b] = qubitsOf(g), lines = range(b - a + 1, (i) => a + i), at = Math.max(...lines.map((q) => free[q]));
        lines.forEach((q) => (free[q] = at + 1)); widest = Math.max(widest, at + 1);
        return x + C.u / 2 + (at + 0.5) * C.z;
      });
      build();
    }
    const reason = (i, w) => {
      const g = gates[i], j = w.by != null ? gates[w.by] : null, a = nameOf(g), A = a[0].toUpperCase() + a.slice(1);
      return { room: `Since the ${word(room)} places of the tile are already taken, ${a} has to wait for a later pass.`,
        apart: `${A} has no qubit in common with the skipped gates, which means that it may run before them.`,
        both: `${A} may run before the skipped ${j && nameOf(j).slice(4)}, since both of them only read the qubit ${w.q}.`,
        changed: `${A} reads the qubit ${w.q}, which a skipped gate still has to change. It therefore has to wait as well.`,
        read: `${A} would change a qubit that the skipped ${j && nameOf(j).slice(4)} still has to read, which forces it to wait as well.`,
        same: `${A} has to wait as well, since a skipped gate changes the same qubit before it.` }[w.kind];
    };
    const tiles = (p) => N >> count(p.tile), most = (s) => Math.sqrt(Math.max(...chances(s)));
    function build() {
      plan = groupsOf(gates, room, only);
      states = plan.reduce((l, p) => [...l, run(l[l.length - 1], p.taken.map((i) => gates[i]))], [start]);
      asked = null;
    }
    function film_() {
      const told = new Set(), L = [{ phase: "start", g: 0, upto: 0, ms: 3600, say: `Each of the ${gates.length} gates changes the whole state, which means ${gates.length} passes over the memory if they run one after the other.` }];
      plan.forEach((p, g) => {
        const all = p.taken.length, left = p.skipped.length, low = p.tile === 2 ** count(p.tile) - 1, T = tiles(p), some = all === 1 ? "this one gate" : `these ${word(all)} gates`;
        let from = 0;
        p.rest.forEach((i, at) => {
          const w = p.why.get(i), kind = w && (w.kind === "same" ? "changed" : w.kind);
          if (!w || told.has(kind)) return;
          told.add(kind);
          L.push({ phase: "scan", g, from, upto: at + 1, event: i, by: w.kind === "apart" ? p.skipped.filter((j) => j < i) : w.by != null ? [w.by] : [], say: reason(i, w), ms: 3600 + 70 * (at + 1 - from) }); from = at + 1;
        });
        const first = g === 0 ? `In this way, the first group takes ${word(all)} of the ${gates.length} gates, leaving ${word(left)} for later passes.` : `Group ${g + 1} begins with the first gate that had to wait, and it takes ${left ? `${word(all)} of the ${word(p.rest.length)} gates that are left` : all === 1 ? "the last gate" : `the last ${word(all)} gates`}.`;
        const detail = g < 2;
        if (from < p.rest.length || !detail) L.push({ phase: "scan", g, from, upto: p.rest.length, say: first, ms: (detail ? 2400 : 1500) + 60 * (p.rest.length - from) });
        else L.push({ phase: "scan", g, from, upto: from, say: first, ms: 2400 });
        if (detail) L.push({ phase: "load", g, upto: p.rest.length, say: low ? `The first tile consists of ${1 << count(p.tile)} neighbouring amplitudes, which are copied into a small array.` : `Since this tile has some of the higher qubits, its rows of four amplitudes are spread over the whole state. They are copied into the small array as well.`, ms: 3600 },
          { phase: "run", g, upto: p.rest.length, say: all === 1 ? "The gate only changes amplitudes inside of the tile, so it runs in the small array." : `None of the ${word(all)} gates changes anything outside of the tile, which allows all of them to run in the small array.`, ms: 2000 + 90 * all });
        L.push({ phase: "pass", g, upto: p.rest.length, say: detail ? `The rows go back, and the other ${word(T - 1)} tiles follow, which completes a single pass over the memory for ${some}.` : `${all === 1 ? "The gate" : `The ${word(all)} gates`} of this group require${all === 1 ? "s" : ""} another pass over all ${word(T)} tiles.`, ms: detail ? 4600 : 3000 });
      });
      const end = plan[plan.length - 1], read = !only && end.taken.every((i) => gates[i].diag);
      L.push({ phase: "end", g: plan.length - 1, upto: end.rest.length, ms: 6000, say: read ? `The state is read and written ${word(plan.length)} times instead of ${gates.length}. The gates of the last pass only read their qubits, however, and wouldn't need a place in the tile.`
        : only ? `If only changed qubits need a place, ${plan.length === 1 ? "one pass is" : `${word(plan.length)} passes are`} enough. For all other qubits, the number of the tile already determines the bit.` : `The groups replace ${gates.length} passes over the memory by ${word(plan.length)}.` });
      return L.map((f) => ({ ...f, hold: f.ms / 1000 }));      // film() counts in steps of one second
    }

    const home = (i) => [P.x + ((i & 31) + 0.5) * P.c, P.y + ((i >> 5) + 0.5) * P.c];
    const inner = (j) => { const r = j >> 2; return [Q.x + (r % 8) * (4 * Q.c + Q.gap) + ((j & 3) + 0.5) * Q.c, Q.y + (r >> 3) * (Q.c + 7) + 0.5 * Q.c]; };
    let timer = 0;
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), p = plan[f.g], hue = HUE[f.g % 6], idle = f.phase === "start" || f.phase === "end", now = idle ? 0 : p.tile, live = !instant;
      clearInterval(timer);
      const owner = new Map(); plan.forEach((q, g) => q.taken.forEach((i) => owner.set(i, g)));
      // The circuit.
      text("t1", small ? 8 : 12, small ? 13 : 14, `${gates.length} gates on ${n} qubits`, { c: "is-strong" }); text("t2", small ? 420 : 430, small ? 13 : 14, "U is a random matrix", { a: "end", f: 12 });
      for (let q = 0; q < n; q++) {
        const on = (now >> q) & 1;
        L.push({ k: `w${q}`, t: "line", x: C.x - 8, y: y(q), x2: small ? 420 : 430, y2: y(q), c: on ? hue : "is-axis", w: on ? 2 : 1, o: on ? 0.75 : 1 });
        text(`n${q}`, C.x - 16, y(q) + 0.5, String(q), { a: "end", c: on ? `is-code ${hue}` : "is-code", f: on ? 14 : 12.5 });
      }
      const order = new Map(p.rest.map((i, k) => [i, k])), beat = f.phase === "scan" ? 0.07 : 0;
      gates.forEach((g, i) => {
        const o = owner.get(i), k = order.get(i), done = f.phase === "end" ? true : o < f.g, seen = !idle && k != null && k < f.upto, fresh = seen && k >= (f.from || 0) && f.phase === "scan";
        const look = f.phase === "start" ? {} : done ? { c: `is-f ${HUE[o % 6]}`, v: String(o + 1), o: f.phase === "end" ? 1 : 0.34 } : seen && o === f.g ? { c: `is-f ${hue}`, v: String(o + 1), light: f.phase === "run" ? 0.5 : 0.08 } : seen ? { c: "is-ghost", o: 0.8 } : { o: f.phase === "scan" ? 1 : 0.55 };
        drawGate(L, `g${i}`, g, X[i], y, { size: C.box, r: small ? 3.8 : 4.6, delay: fresh && live ? (k - f.from) * beat : f.phase === "run" && live && o === f.g ? 0.09 * p.taken.indexOf(i) : 0, ...look });
        const [a, b] = [qubitsOf(g)[0], qubitsOf(g).at(-1)], m = C.box / 2 + (g.c.length ? -2 : 3);
        L.push({ k: `x${i}`, t: "area", x: X[i] - m, y: y(a) - C.d / 2 + 2, w: 2 * m, h: y(b) - y(a) + C.d - 4, r: 6, c: "is-soft is-pick", o: 0.01, say: nameOf(g).replace(/`/g, "") });
      });
      const mark = (k, i, c, wait) => { const all = qubitsOf(gates[i]), m = C.box / 2 + 4; L.push({ k, t: "area", x: X[i] - m, y: y(all[0]) - m, w: 2 * m, h: y(all.at(-1)) - y(all[0]) + 2 * m, r: 9, c: `is-line ${c}`, g: 0.2, delay: live ? wait : 0 }); };
      const event = f.event ?? asked;
      if (event != null) { const wait = f.event != null ? (f.upto - 1 - f.from) * beat + 0.25 : 0; mark("e", event, "is-cur", wait); (f.event != null ? f.by : asked != null ? blame(f, asked) : []).slice(0, 12).forEach((j) => mark(`e${j}`, j, "is-c7", wait)); }

      // The state, and the small array with the present tile.
      const before = states[Math.min(f.g, states.length - 1)], after = states[f.g + 1], mask = now, outer = inMask(N - 1 & ~mask), inside = inMask(mask), T = 1 << outer.length;
      const number = (i, l) => l.reduce((a, q, k) => a | (((i >> q) & 1) << k), 0), away = f.phase === "load" || f.phase === "run", s = f.phase === "run" || f.phase === "pass" || f.phase === "end" ? after : before, top = most(s), pass = f.phase === "pass", step = Math.min(0.32, 2.6 / T);
      text("t3", P.x, P.y - 14, small ? "the state, 512 amplitudes" : "the state with 512 amplitudes", { c: "is-strong" });
      L.push({ k: "bp", t: "area", x: P.x - 3, y: P.y - 3, w: 32 * P.c + 6, h: 16 * P.c + 6, r: 7, c: "is-soft" });
      const size = 1 << inside.length, lines = Math.max(1, Math.ceil(size / 32));
      text("t4", Q.x, Q.y - 16, idle ? "a small array" : `a small array for one tile: ${size} amplitudes`, { c: idle ? "" : "is-strong" });
      L.push({ k: "bq", t: "area", x: Q.x - 3, y: Q.y - 5, w: 8 * 4 * Q.c + 7 * Q.gap + 6, h: (idle ? 1 : lines) * (Q.c + 7) + 3, r: 7, c: "is-soft" });
      if (!idle) for (let r = 0; r < size / 4; r++) {
        const i = inside.reduce((a, q, k) => a | (((4 * r) >> k & 1) << q), 0), [x, yy] = home(i);
        L.push({ k: `r${r}`, t: "area", x: x - P.c / 2 - 1, y: yy - P.c / 2 - 1, w: 4 * P.c + 2, h: P.c + 2, r: 4, c: `is-line ${hue}`, o: f.phase === "scan" ? 0.6 : 1, g: away ? 0.15 : 0, time: 0.6, ease: "io" });
      }
      if (f.phase === "run") text("t5", Q.x + 8 * 4 * Q.c + 7 * Q.gap, Q.y - 16, plural(p.taken.length, "gate"), { a: "end", c: "is-num is-strong", ...(live ? { from: 0, time: 0.09 * p.taken.length } : {}) });
      const cells = (s, top, quick) => range(N, (i) => {
        const t = number(i, outer), here = away && t === 0, j = number(i, inside), [x, yy] = here ? inner(j) : home(i);
        return { k: i, x, y: yy, r: 0.5 * (here ? Q.c : P.c) - 0.4, re: s[2 * i] / top, im: s[2 * i + 1] / top, o: away ? (here ? 1 : 0.3) : f.phase === "scan" && t ? 0.62 : 1,
          delay: quick ? 0 : f.phase === "load" && here ? 0.05 * (j >> 2) : pass ? (t === 0 ? 0.04 * (j >> 2) : 1 + step * t) : 0, time: quick || (pass ? 0.6 : 0.8), hop: pass && t ? 9 : 0, g: here ? 0.35 : 0 };
      });
      if (f.phase === "run" && live) {
        // The gates of the group, one after the other: the state after each of them is calculated here.
        let k = 0, now_ = before; const list = p.taken.map((i) => gates[i]);
        timer = setInterval(() => { if (k === list.length || !board.wrap.isConnected) { clearInterval(timer); return; } const g = list[k++]; now_ = apply(now_, g.m, g.t, g.mask); dials.set(cells(now_, most(now_), 0.085)); }, 90);
      } else dials.set(cells(s, top), { instant });
      board.draw(L, instant);
      last = f;
      const past = f.phase === "end" ? plan.length : f.g + (pass ? 1 : 0), ready = sum(plan.slice(0, past).map((q) => q.taken.length));
      show([[small ? "gates done" : "gates that are done", `${f.phase === "start" ? 0 : ready} of ${gates.length}`], [small ? "passes" : "passes so far", String(f.phase === "start" ? 0 : past)], [small ? "all" : "passes for the whole circuit", `${plan.length} instead of ${gates.length}`]]);
      ui.setCaption(asked != null && f.event == null ? answer(asked) : f.say);
    }
    // Why is a gate in its group? The last reason to wait tells it.
    const groupOf = (i) => plan.findIndex((p) => p.taken.includes(i));
    const blame = (f, i) => { const g = groupOf(i), w = g > 0 ? plan[g - 1].why.get(i) : plan[0].why.get(i); return w && w.by != null ? [w.by] : []; };
    function answer(i) {
      const g = groupOf(i), w = g > 0 ? plan[g - 1].why.get(i) : null, a = nameOf(gates[i]), A = a[0].toUpperCase() + a.slice(1);
      return w ? `${A} belongs to group ${g + 1}. ${{ room: `In group ${g}, there was no place left for the qubit ${w.q}.`, changed: `In group ${g}, a skipped gate still had to change the qubit ${w.q}.`, same: `In group ${g}, a skipped gate still had to change the same qubit.`, read: `In group ${g}, the skipped ${nameOf(gates[w.by]).slice(4)} still had to read the qubit ${w.q}.` }[w.kind]}` : `${A} belongs to the first group, since all its qubits have a place in the tile and no skipped gate stands in its way.`;
    }
    const T = tools(ui), fresh = () => { build(); V.kit.replay(player, film_()); };
    T.toggle(small ? "Qubits in a tile" : "Qubits in a tile", [4, 5, 6, 7].map((q) => [q, String(q)]), room, (v) => { room = v; fresh(); });
    T.toggle("A place for", [[false, "all qubits"], [true, "the changed ones"]], only, (v) => { only = v === true || v === "true"; fresh(); });
    T.toggle("A `Z` for".replace(/`/g, ""), [[false, "some neighbours"], [true, "all neighbours"]], dense, (v) => { dense = v === true || v === "true"; make(); V.kit.replay(player, film_()); });
    T.button("Next group", () => { const f = player.frames[player.i], i = player.frames.findIndex((q, k) => k > player.i && q.phase === "scan" && q.g > (f.phase === "start" ? -1 : f.g)); player.touched = true; player.pause(); player.go(i < 0 ? player.frames.length - 1 : i); });
    make();
    player = film(fig, film_(), 1000, draw);
    board.pick((k) => { asked = +k.slice(1); player.touched = true; player.pause(); draw({ ...player.frames[player.i], event: undefined }, false); asked = null; });
    player.playWhenVisible();
  });
})();
