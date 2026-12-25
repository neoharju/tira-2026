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
  // Shows another film from its beginning. The shapes that both films have move to their new places.
  function change(player, frames, i = 0) {
    player.touched = true; player.soft = true; player.i = i; player.setFrames(frames, true); player.soft = false;
    if (reduced.matches) player.go(frames.length - 1, true); else player.play();
  }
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

  /* --------------------------------------------------------- register-pairs */
  /* Registers with four amplitudes. For the qubits 2 and 3, the partners are in a second register. For the qubits 0 and 1, they're in the same
     one, so the second register is a copy with other places. The other view is the function `times` of the chapter, with exact numbers. */
  register("register-pairs", (fig) => {
    const n = 4, N = 16, small = narrow(fig), W = small ? 430 : 860, H = small ? 448 : 420, F = small ? 12.5 : 13;
    let view = "pairs", target = 2, control = null, player = null, state = null;
    const ui = frame(fig, { title: "Pairs in the registers", tabs: [["pairs", "The pairs"], ["product", "One product"]], tab: view, onTab: (v) => { view = v; [goal, held, more].forEach((t) => (t.el.hidden = v !== "pairs")); change(player, film_()); } });
    const board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board);
    const matrix = GATE.random(rng(21)), first = () => { const rand = rng(4), s = new Float64Array(2 * N); range(N, (i) => { const a = 2 * Math.PI * rand(), l = 0.17 + 0.16 * rand(); s[2 * i] = l * Math.cos(a); s[2 * i + 1] = l * Math.sin(a); }); return s; }, UNIT = 0.4;
    const r = small ? 18 : 19, X = (i) => (small ? 34 + (i % 8) * 50 + ((i % 8) >> 2) * 12 : 57 + i * 47 + (i >> 2) * 14), Y = (i) => (small ? 32 + (i >> 3) * 70 : 48);
    const lane = small ? 48 : 66, LEFT = small ? 34 : 74, RIGHT = small ? 252 : 588, ROW = small ? { reg: 216, by: 265, prod: 306, sum: 390 } : { reg: 164, by: 217, prod: 268, sum: 358 };

    /* One use of the registers, beginning at the place i: x and y with their factors, and the results. With a control on the qubit 0 or 1, the
       lanes in which its bit is 0 get the factors 1 and 0. */
    const starts = (t, c) => range(4, (i) => 4 * i).filter((i) => (t < 2 || !((i >> t) & 1)) && (c == null || c < 2 || (i >> c) & 1));
    function use(s, t, c, i0) {
      const far = 1 << t, xs = range(4, (j) => i0 + j), ys = xs.map((i) => i ^ far), on = (i) => c == null || (i >> c) & 1, get = (l) => l.map((i) => [s[2 * i], s[2 * i + 1]]), E = { a: [matrix[0], matrix[1]], b: [matrix[2], matrix[3]], c: [matrix[4], matrix[5]], d: [matrix[6], matrix[7]], 1: [1, 0], 0: [0, 0] };
      const own = (i) => (on(i) ? ((i >> t) & 1 ? "d" : "a") : "1"), other = (i) => (on(i) ? ((i >> t) & 1 ? "c" : "b") : "0"), times = ([a, b], [p, q]) => [a * p - b * q, a * q + b * p], add = (p, q) => p.map((z, j) => [z[0] + q[j][0], z[1] + q[j][1]]);
      const xv = get(xs), yv = get(ys), f1 = xs.map(own), g1 = xs.map(other), p1 = xv.map((z, j) => times(E[f1[j]], z)), q1 = yv.map((z, j) => times(E[g1[j]], z)), f2 = ys.map(other), g2 = ys.map(own), p2 = xv.map((z, j) => times(E[f2[j]], z)), q2 = yv.map((z, j) => times(E[g2[j]], z));
      const o = { t, c, i0, xs, ys, xv, yv, f1, g1, p1, q1, f2, g2, p2, q2, r1: add(p1, q1), r2: add(p2, q2), before: s, after: Float64Array.from(s) };
      xs.forEach((i, j) => o.after.set(o.r1[j], 2 * i)); if (t > 1) ys.forEach((i, j) => o.after.set(o.r2[j], 2 * i));
      return o;
    }
    const load = (t, c) => (c != null && c > 1 ? `With a control on the qubit ${c}, half of the registers contain no pair of this gate. We don't even load them.`
      : t > 1 ? `For the qubit ${t}, the partners of four neighbours are four neighbours as well. We load both groups and get a complete pair in every lane.`
        : t === 1 ? "For the qubit 1, the partners sit in the other half of the same register. We take a copy and exchange its halves, which brings both amplitudes of a pair into the same lane."
          : "For the qubit 0, both amplitudes of a pair sit in the same register. We take a copy and exchange the neighbours, which brings the partners into the same lane.");
    const work = (t, c) => (c != null && c < 2 ? `The gate now has a control on the qubit ${c}. Where this bit is 0, we use the factors 1 and 0 and the amplitude comes out unchanged. This costs us nothing.`
      : t > 1 ? "Every lane multiplies its two amplitudes by a and b and adds the results. These are the new values of the first register."
        : "Where the bit of the target is 0, an amplitude gets the factor a and its partner b. Where it's 1, the factors are d and c.");
    const steps = (s, t, c, i0, short) => {
      const o = use(s, t, c, i0), make = (phase, say, ms) => ({ view: "pairs", o, phase, say, ms: short ? 0.55 * ms : ms });
      return t > 1 ? [make("load", load(t, c), 4200), make("mul", work(t, c), 2600), make("add", work(t, c), 3400), make("mul2", "With c and d in place of a and b, the same two registers also give us the partners. Then both results go back to the array.", 2400), make("add2", "With c and d in place of a and b, the same two registers also give us the partners. Then both results go back to the array.", 1800), make("store", "With c and d in place of a and b, the same two registers also give us the partners. Then both results go back to the array.", 2600)]
        : [make("load", load(t, c), 2600), make("swap", load(t, c), 4400), make("mul", work(t, c), 3000), make("add", work(t, c), 2200), make("store", work(t, c), 3200)];
    };
    const last = (l) => l[l.length - 1].o.after;
    // The film of the pairs goes through three cases. With a setting of the reader, it goes through all registers.
    let own = false;
    function pairs() {
      if (!own) { const a = steps(first(), 2, null, 0), b = steps(last(a), 0, null, 0), c = steps(last(b), 0, 1, 0); return [...a, ...b, ...c.slice(1)]; }
      let s = state || first(); const l = [];
      starts(target, control).forEach((i0, k) => { const a = steps(s, target, control, i0, k > 0); s = last(a); l.push(...a); });
      return l;
    }

    /* The product of four amplitudes with r + is. All numbers have at most two decimals, so nothing is rounded. */
    const R = 0.6, S = 0.8, A = [0.5, 0.2, -0.3, 0.4, 0.1, -0.6, 0.2, 0.3], turned = A.map((_, k) => A[k ^ 1]), cross = A.map((_, k) => (k & 1 ? S : -S)), part = turned.map((v, k) => v * cross[k]), same = A.map((v) => v * R), result = same.map((v, k) => v + part[k]);
    const product = () => [["x", "We want to multiply four amplitudes by the same number r + is. In the register, their real and imaginary parts take turns.", 4200], ["turned", "For the terms with s, we need the two parts of every amplitude in the opposite order.", 3400], ["cross", "They are multiplied by \u2212s and s in turn, where the minus sign comes from i\u00b2 = \u22121.", 3800],
      ["same", "A single FMA does the rest. It multiplies the first register by r and adds what we already have.", 2400], ["sum", "A single FMA does the rest. It multiplies the first register by r and adds what we already have.", 5000]].map(([phase, say, ms], i) => ({ view: "product", phase, at: i, say, ms }));
    const film_ = () => (view === "pairs" ? pairs() : product());

    function drawPairs(f, instant) {
      const { o, phase } = f, { t, c } = o, L = [], D = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, f: F, ...m }), at = ["load", "swap", "mul", "add", "mul2", "add2", "store"].indexOf(phase), two = t > 1, stored = phase === "store", s = stored ? o.after : o.before;
      const xl = (j) => LEFT + j * lane, xr = (j) => RIGHT + j * lane, look = (q) => (q === t ? `is-strong ${TARGET}` : q === c ? `is-strong ${CONTROL}` : ""), far = (1 << t) & 3;
      const never = (i) => c != null && c > 1 && !((i >> c) & 1), now = new Set(two ? [...o.xs, ...o.ys] : o.xs);
      range(N, (i) => { D.push({ k: i, x: X(i), y: Y(i), r, re: s[2 * i] / UNIT, im: s[2 * i + 1] / UNIT, o: never(i) ? 0.22 : now.has(i) ? 1 : 0.5, delay: stored && now.has(i) ? 0.55 : 0, time: stored ? 0.3 : 0.5 }); L.push(...index("i", i, n, X(i), Y(i) + r + 13, look, small ? 11.5 : 12.5).map((q) => ({ ...q, o: never(i) ? 0.4 : 1 }))); });
      const box = (k, l, x0, x1, y, h, hue, more) => L.push({ k, t: "area", x: x0 - l, y: y - h / 2, w: x1 - x0 + 2 * l, h, r: 9, c: hue, ...more });
      box("bx", small ? 23 : 25, X(o.i0), X(o.i0 + 3), Y(o.i0) + 8, small ? 66 : 74, "is-line is-cur");
      if (two) box("by", small ? 23 : 25, X(o.ys[0]), X(o.ys[3]), Y(o.ys[0]) + 8, small ? 66 : 74, "is-line is-c1");
      // The registers, the factors, the products and the sums.
      const pad = lane / 2 + 4, name = two ? "the register y" : phase === "load" ? "a copy of x" : t === 0 ? "neighbours exchanged" : "halves exchanged";
      box("rx", pad, xl(0), xl(3), ROW.reg, small ? 66 : 70, "is-cur"); box("ry", pad, xr(0), xr(3), ROW.reg, small ? 66 : 70, two ? "is-c1" : "");
      text("nx", xl(0) - pad + 2, ROW.reg - (small ? 44 : 48), "the register x", { a: "start", c: "is-strong" }); text("ny", xr(0) - pad + 2, ROW.reg - (small ? 44 : 48), name, { a: "start", c: "is-strong" });
      const second = phase === "mul2" || phase === "add2" || (stored && two), fac = second ? [o.f2, o.g2] : [o.f1, o.g1], works = at >= 2;
      const order = phase === "load" && !two ? o.xs : o.ys, place = (i) => order.indexOf(i);
      range(4, (j) => {
        const lab = (k, i, x) => L.push(...index(k, i, n, x, ROW.reg + (small ? 24 : 26), look, small ? 11 : 12).map((q) => ({ ...q, time: 0.8, ease: "io" })));
        D.push({ k: `x${j}`, x: xl(j), y: ROW.reg - 8, r, re: o.xv[j][0] / UNIT, im: o.xv[j][1] / UNIT, ...(phase === "load" ? {} : {}) });
        const i = o.ys[j], jr = place(i); D.push({ k: `y${i}`, x: xr(jr), y: ROW.reg - 8, r, re: o.yv[j][0] / UNIT, im: o.yv[j][1] / UNIT, hop: phase === "swap" ? (jr % 2 ? 12 : -12) : 0 });
        lab("lx", o.xs[j], xl(j)); lab("ly", i, xr(jr));
        if (works) for (const [k, x, v] of [["f", xl(j), fac[0][j]], ["g", xr(j), fac[1][j]]]) L.push({ k: `${k}${j}`, t: "cell", x, y: ROW.by, w: small ? 26 : 32, h: small ? 22 : 24, r: 6, s: `\u00b7 ${v}`, f: small ? 12 : 13, c: v === "0" || v === "1" ? `is-mono ${CONTROL}` : "is-mono", delay: 0.05 * j });
      });
      const goal = (list, side, y) => range(4, (j) => [side(j), y, list[j]]), put = (k, list, o_ = 1, more) => list.forEach(([x, y, v], j) => D.push({ k: `${k}${j}`, x, y, r, re: v[0] / UNIT, im: v[1] / UNIT, o: o_, ...more }));
      const reg = ROW.reg - 8, home = (l, v) => l.map((i, j) => [X(i), Y(i), v[j]]);
      if (at < 2) { put("p", goal(o.xv, xl, reg), 0); put("q", goal(o.ys.map((i, j) => o.yv[j]), xr, reg), 0); }
      if (phase === "mul") { put("p", goal(o.p1, xl, ROW.prod)); put("q", goal(o.q1, xr, ROW.prod)); }
      if (at >= 3 && !stored) { put("p", goal(o.r1, xl, ROW.sum)); if (phase === "add") put("q", goal(o.r1, xl, ROW.sum), 0); }
      if (two && phase === "add") { put("P", goal(o.xv, xl, reg), 0); put("Q", goal(o.yv, xr, reg), 0); }
      if (phase === "mul2") { put("P", goal(o.p2, xl, ROW.prod)); put("Q", goal(o.q2, xr, ROW.prod)); }
      if (phase === "add2") { put("P", goal(o.r2, xr, ROW.sum), 0); put("Q", goal(o.r2, xr, ROW.sum)); }
      if (stored) { put("p", home(o.xs, o.r1), 1, { time: 0.8 }); if (two) put("Q", home(o.ys, o.r2), 1, { time: 0.8 }); }
      const sum1 = at >= 3, sum2 = at >= 5 && two;
      box("sx", pad, xl(0), xl(3), ROW.sum, small ? 48 : 52, sum1 ? "is-cur" : "", { o: at >= 2 ? 1 : 0.4 }); text("tx", xl(0) - pad + 2, ROW.sum - (small ? 35 : 38), two ? "the new x" : "the new x", { a: "start", c: sum1 ? "is-strong" : "", o: at >= 2 ? 1 : 0.4 });
      if (two) { box("sy", pad, xr(0), xr(3), ROW.sum, small ? 48 : 52, sum2 ? "is-c1" : "", { o: at >= 2 ? 1 : 0.4 }); text("ty", xr(0) - pad + 2, ROW.sum - (small ? 35 : 38), "the new y", { a: "start", c: sum2 ? "is-strong" : "", o: at >= 2 ? 1 : 0.4 }); }
      if (works && !small) text("plus", (xl(3) + xr(0)) / 2, ROW.prod, "+", { f: 20, c: "is-strong", o: phase === "mul" || phase === "mul2" ? 1 : 0 });
      dials.set(D, { instant, time: 0.8 }); board.draw(L, instant);
      const used = starts(t, c).length * (two ? 2 : 1);
      show([["pairs in one step", two ? "4" : "2"], [small ? "registers" : "registers that the gate loads", used === 4 ? "4" : `${used} of 4`]]);
    }

    function drawProduct(f, instant) {
      const L = [], q = small ? { x: 29, w: 45, h: 27, step: 49, gap: 5, y: [52, 118, 172, 232, 312, 388], left: 6 } : { x: 236, w: 66, h: 32, step: 72, gap: 10, y: [44, 112, 164, 216, 290, 364], left: 24 }, x = (k) => q.x + k * q.step + (k >> 1) * q.gap, cell = (k, i, y, v, c, more) => L.push({ k: `${k}${i}`, t: "cell", x: x(i), y, w: q.w, h: q.h, r: 6, s: num(fixed(v, 2).replace(/^-?0\.00$/, "0.00")), f: small ? 11.5 : 13, c: `is-mono ${c}`, ...more });
      const label = (k, y, s, on) => L.push({ k, t: "text", x: q.left, y: small ? y - 24 : y, s, a: "start", f: F, c: on ? "is-strong" : "" }), at = f.at, imag = (i) => (i & 1 ? "is-c6" : "is-c5");
      label("l0", q.y[0], small ? "x: real and imaginary parts" : "four amplitudes x", at === 0);
      A.forEach((v, i) => cell("a", i, q.y[0], v, imag(i)));
      if (at >= 1) { label("l1", q.y[1], small ? "the two parts exchanged" : "the two parts exchanged", at === 1); A.forEach((v, i) => cell("t", i ^ 1, q.y[1], v, imag(i), { k: `t${i}`, ...(instant ? {} : { start: [x(i), q.y[0]], time: 0.9, ease: "io" }) })); }
      if (at >= 2) { label("l2", q.y[2] + (small ? 6 : 0), small ? "" : "times \u2212s and s", at === 2); cross.forEach((v, i) => L.push({ k: `c${i}`, t: "text", x: x(i), y: q.y[2], s: `\u00b7 ${num(v)}`, f: small ? 11.5 : 13, c: "is-code" })); label("l3", q.y[3], small ? "times \u2212s and s" : "", at === 2); part.forEach((v, i) => cell("p", i, q.y[3], v, "", instant ? {} : { start: [x(i), q.y[1]], time: 0.7, ease: "io" })); }
      if (at >= 3) { label("l4", q.y[4], small ? `x times r = ${R}` : `x times r = ${R}`, at === 3); same.forEach((v, i) => cell("s", i, q.y[4], v, "", instant ? {} : { start: [x(i), q.y[0]], time: 0.9, ease: "io" })); }
      if (at >= 4) { label("l5", q.y[5], small ? "the sum: (r + is) x" : "the sum: (r + is) x", true); result.forEach((v, i) => cell("r", i, q.y[5], v, `is-f ${imag(i)}`, { g: 0.12, delay: instant ? 0 : 0.05 * i })); }
      dials.set([], { instant: true }); board.draw(L, instant);
      show([["r", String(R)], ["s", String(S)], ["exchanges", at >= 1 ? "1" : "0"], ["multiplications", at >= 3 ? "2" : at === 2 ? "1" : "0"], [small ? "with FMA" : "of these with an FMA", at >= 3 ? "1" : "0"]]);
    }
    // The buttons follow the film.
    const draw = (f, instant) => { (f.view === "pairs" ? drawPairs : drawProduct)(f, instant); ui.setCaption(f.say); if (f.o) { goal.set(f.o.t); held.set(f.o.c == null ? "none" : f.o.c); } };
    const T = tools(ui), renew = () => { own = true; state = first(); change(player, film_()); };
    const goal = T.toggle("Target", range(4, (q) => [q, String(q)]), target, (v) => { target = +v; if (control === target) { control = null; held.set("none"); } renew(); });
    const held = T.toggle("Control", [["none", "none"], ...range(4, (q) => [q, String(q)])], "none", (v) => { control = v === "none" ? null : +v; if (control === target) { target = (target + 1) % 4; goal.set(target); } renew(); });
    const more = { el: T.button("Next register", () => { const f = player.frames[player.i], i = player.frames.findIndex((g, k) => k > player.i && g.o !== f.o); if (i < 0) player.go(0); else player.go(i); player.touched = true; player.play(); }) };
    player = story(fig, film_(), draw, 2000);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------ pairs-for-threads */
  /* The 16 pairs of a gate and four threads, in two versions of the loop. Whole blocks are divided as in OpenMP with a static schedule. With
     numbers, a thread gets four pairs for every target, and it finds them by putting a 0 between the bits of the number. */
  register("pairs-for-threads", (fig) => {
    const n = 5, N = 32, P = 16, TH = 4, small = narrow(fig), W = small ? 430 : 860, H = small ? 532 : 424, F = small ? 12.5 : 13;
    let view = "blocks", target = 4, chosen = 13, own = false, player = null;
    const ui = frame(fig, { title: "Who gets which pairs?", tabs: [["blocks", "Whole blocks"], ["pairs", "Numbered pairs"]], tab: view, onTab: (v) => { view = v; own = false; change(player, film_()); } });
    const board = new Board(ui, W, H), show = facts(ui.stage), hue = (t) => `var(--vz-c${t})`;
    const step = small ? 26 : 26, X = (i) => (small ? 7 + ((i % 16) + 0.5) * step : 14 + (i + 0.5) * step), Y = (i) => (small ? 92 + (i >> 4) * 86 : 118);
    // Without the bits of a number, the lines of the threads have more room.
    const room = (v) => (small ? { x: 72, y: 254, w: 22, ...(v === "blocks" ? { d: 50, h: 30 } : { d: 26, h: 18 }) } : { x: 104, w: 45, ...(v === "blocks" ? { y: 206, d: 50, h: 32 } : { y: 190, d: 27, h: 19 }) });
    const lowOf = (j, t) => ((j >> t) << (t + 1)) | (j & ((1 << t) - 1));                 // the first index of the pair j
    // The pairs of each thread, in the order in which it works on them.
    function plan(t, v) {
      if (v === "pairs") return range(TH, (w) => range(P / TH, (k) => (w * P) / TH + k));
      const size = 1 << t, blocks = P / size, most = Math.ceil(blocks / TH), l = range(TH, () => []);
      range(blocks, (b) => { const w = blocks >= TH ? Math.floor(b / most) : b; range(size, (k) => l[w].push(b * size + k)); });
      return l;
    }
    const BLOCKS = [(b) => "For the qubit 0, a block is just a single pair and every thread gets four of them.", () => "For the qubit 1, there are eight blocks with two pairs each. Dividing them among four threads is still easy.", () => "A loop over the blocks can be divided among the threads. For the qubit 2, every thread gets one block and all of them finish together.",
      () => "For the qubit 3, there are only two blocks left. Two of the threads get nothing at all and wait for the others (red).", () => "The highest qubit leaves us with a single block, which means that one thread does all the work. The other three wait (red)."];
    const PAIRS = (t, k) => (k === 0 ? "We number the pairs and divide the numbers. Every thread gets four of them, no matter which qubit is the target." : k === 1 ? "But where is the pair with a given number? We open a gap between its bits, at the place of the target, and put a 0 into it (yellow). This is the index of the first amplitude." : "Another target only moves the gap (yellow). With a 0 in it we get the first amplitude of the pair, with a 1 its partner.");
    function film_() {
      const L = [], list = own ? [target] : view === "blocks" ? [2, 3, 4] : [2, 3, 4];
      list.forEach((t, k) => {
        const p = plan(t, view), end = Math.max(...p.map((l) => l.length));
        if (view === "blocks") { L.push({ view, t, p, end, now: 0, say: BLOCKS[t](), hold: 1.6 }); range(end, (i) => L.push({ view, t, p, end, now: i + 1, say: BLOCKS[t](), hold: i + 1 < end ? (end > 8 ? 0.26 : 0.42) : 2.6 })); }
        else {
          if (!k && !own) { L.push({ view, t, p, end, now: 0, say: PAIRS(t, 0), hold: 1.6 }); range(end, (i) => L.push({ view, t, p, end, now: i + 1, say: PAIRS(t, 0), hold: i + 1 < end ? 0.5 : 2.4 })); }
          for (const gap of [0, 1]) L.push({ view, t, p, end, now: end, j: chosen, gap, say: PAIRS(t, k && !own ? 2 : 1), hold: gap ? (k || own ? 3.6 : 5) : 1.6 });
        }
      });
      return L;
    }
    function draw(f, instant) {
      const { t, p, now, end } = f, C = room(f.view), half = 1 << t, L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), live = !instant, who = new Map(), when = new Map();
      p.forEach((l, w) => l.forEach((j, k) => { who.set(j, w); when.set(j, k); }));
      const pairOf = (i) => { const low = i & ~half; return ((low >> (t + 1)) << t) | (low & (half - 1)); }, mark = f.j != null ? f.j : null;
      text("t0", small ? 8 : 14, 13, "a state with 32 amplitudes", { c: "is-strong" });
      // The pairs as arcs. On a phone, the two halves of the state are below each other.
      range(P, (j) => {
        const a = lowOf(j, t), b = a | half, w = who.get(j), k = when.get(j), done = k < now, hot = k === now - 1 && now <= end && mark == null, same = Y(a) === Y(b), far = X(b) - X(a), on = mark == null || mark === j, rise = same ? 8 + 0.155 * far : 0, y = Y(a) - 14;
        const more = { c: `is-c${w}${on && mark === j ? " is-bold" : ""}`, o: mark != null ? (on ? 1 : 0.16) : done ? 0.95 : 0.26, g: hot || mark === j ? 0.3 : 0, time: 0.6, ease: "io" };
        L.push(same ? { k: `a${j}`, t: "line", x: X(a), y, x2: X(b), y2: y, q: [(X(a) + X(b)) / 2, y - 2 * rise], ...more } : { k: `a${j}`, t: "line", x: X(a), y: Y(a) + 28, x2: X(b), y2: Y(b) - 14, q: [X(a), (Y(a) + Y(b)) / 2 + 7], ...more });
      });
      range(N, (i) => {
        const j = pairOf(i), w = who.get(j), k = when.get(j), done = k < now, hot = k === now - 1 && mark == null, on = mark == null || mark === j;
        L.push({ k: `c${i}`, t: "cell", x: X(i), y: Y(i), w: step - 3, h: 22, r: 5, c: `is-thin ${done || mark === j ? "is-f " : ""}is-c${w}`, o: mark != null ? (on ? 1 : 0.3) : 1, g: hot || mark === j ? 0.3 : 0 });
        text(`n${i}`, X(i), Y(i) + 20, String(i), { a: "middle", f: small ? 10.5 : 11, c: mark === j ? "is-num is-strong" : "is-tick" });
        L.push({ k: `h${i}`, t: "area", x: X(i) - step / 2, y: Y(i) - 13, w: step, h: 42, r: 4, c: "is-soft is-pick", o: 0.01, say: `the amplitude ${i}` });
      });
      // One line of time for each thread, with a place for each pair.
      text("t1", small ? 8 : 14, C.y - C.h / 2 - 12, "time", { c: "is-strong" });
      p.forEach((l, w) => {
        const y = C.y + w * C.d;
        text(`w${w}`, small ? 8 : 14, y + 0.5, `thread ${w}`, { c: `is-c${w}` });
        L.push({ k: `r${w}`, t: "area", x: C.x, y: y - C.h / 2, w: P * C.w, h: C.h, r: 4, c: "is-soft" });
        range(P, (k) => { const j = l[k], on = j != null && k < now; L.push({ k: `s${w}-${k}`, t: "area", x: C.x + k * C.w + 1, y: y - C.h / 2, w: C.w - 2, h: C.h, r: 4, c: "bd-solid", tone: hue(w), o: on ? 1 : 0.001, g: on && k === now - 1 && mark == null ? 0.3 : 0 }); });
        const idle = Math.max(0, now - l.length);
        L.push({ k: `i${w}`, t: "area", x: C.x + l.length * C.w + 1, y: y - C.h / 2, w: Math.max(0.01, idle * C.w - 2), h: C.h, r: 4, c: "is-bad", o: idle ? 1 : 0, time: 0.25, ease: "lin" });
        if (idle * C.w > 60) text(`v${w}`, C.x + l.length * C.w + 9, y + 0.5, "waits", { f: 11.5, c: "is-bad" });
      });
      // The number of a pair, and the index of its first amplitude.
      if (mark != null) {
        const B = small ? { x: 62, y: 400, d: 40, w: 32 } : { x: 430, y: 340, d: 46, w: 36 }, bx = (q) => B.x + (n - 1 - q) * B.d, open = f.gap, i = lowOf(mark, t);
        const yb = B.y + (small ? 62 : 0), xb = small ? 0 : 0, tone = `is-c${who.get(mark)}`;
        text("m0", small ? 8 : 14, B.y - (small ? 32 : 0), small ? `the pair number ${mark}` : `the pair number ${mark} and its bits`, { c: "is-strong" });
        range(4, (q) => { const up = open && q >= t; L.push({ k: `b${q}`, t: "cell", x: bx(q + (up ? 1 : 0)), y: B.y, w: B.w, h: B.w, r: 6, s: String((mark >> q) & 1), f: 16, c: `is-mono ${tone}`, time: 0.7, ease: "io" }); });
        L.push({ k: "gap", t: "cell", x: bx(t), y: B.y, w: B.w, h: B.w, r: 6, s: "0", f: 16, c: "is-mono is-f is-c3", o: open ? 1 : 0, g: open ? 0.3 : 0, delay: live && open ? 0.55 : 0, ...(live ? { start: [bx(t), B.y - 40] } : {}) });
        text("m1", small ? 8 : 700, small ? B.y + 46 : B.y - 11, open ? `first amplitude: ${i}` : "", { c: "is-strong", delay: live ? 0.8 : 0 }); text("m2", small ? 200 : 700, small ? B.y + 46 : B.y + 11, open ? `partner: ${i} + ${half} = ${i + half}` : "", { delay: live ? 0.8 : 0 });
        if (!small) text("m3", 14, B.y + 38, "Click on an amplitude to see the number of its pair.", { f: 12, c: "is-screen" });
      }
      board.draw(L, instant);
      goal.set(t);                                                      // the buttons follow the film
      show([["target", `qubit ${t}`], ...(view === "blocks" ? [["blocks", String(P >> t)]] : []), [small ? "slowest thread" : "pairs of the slowest thread", String(end)], ["waiting", `${p.filter((l) => l.length < end).length} threads`]]);
      ui.setCaption(f.say);
    }
    const T = tools(ui);
    const goal = T.toggle("Target", range(5, (q) => [q, String(q)]), null, (v) => { target = +v; own = true; change(player, film_()); });
    player = film(fig, film_(), 1000, draw);
    board.pick((k) => { const i = +k.slice(1), f = player.frames[player.i], t = f.t, low = i & ~(1 << t); chosen = ((low >> (t + 1)) << t) | (low & ((1 << t) - 1)); if (view !== "pairs") return; target = t; own = true; const l = film_(); player.touched = true; player.pause(); swap(player, l, l.length - 1); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- fused-matrix */
  /* A circuit with 4 qubits and 17 gates. The gates that only have marked qubits are multiplied into one matrix, up to the first gate that
     connects a marked qubit with another one. Then each group of amplitudes goes through this matrix once. */
  register("fused-matrix", (fig) => {
    const n = 4, N = 16, small = narrow(fig), W = small ? 430 : 860, H = small ? 520 : 420, F = small ? 12.5 : 13;
    const ui = frame(fig, { title: "Many gates in one matrix" }), board = new Board(ui, W, H), show = facts(ui.stage), cells = new Dials(board, { plain: true }), dials = new Dials(board);
    const rand = rng(12), U = (...l) => l.map((q) => gate("U", GATE.random(rand), q)), Z = (a, b) => [gate("Z", GATE.Z(), a, [b])], gates = [...U(0, 1, 2, 3), ...Z(0, 1), ...Z(1, 2), ...U(0, 1, 2), ...Z(0, 1), ...U(0, 1), ...Z(2, 3), ...U(0, 1, 2, 3)];
    const C = small ? { x: 48, y: 40, w: 57, d: 27, box: 20 } : { x: 62, y: 44, w: 63, d: 34, box: 25 }, y = (q) => C.y + q * C.d;
    const X = (() => { const free = range(n, () => 0); return gates.map((g) => { const [a, b] = [qubitsOf(g)[0], qubitsOf(g).at(-1)], l = range(b - a + 1, (i) => a + i), at = Math.max(...l.map((q) => free[q])); l.forEach((q) => (free[q] = at + 1)); return C.x + at * C.w; }); })();
    const Q = small ? { x: 10, y: 292, s: 164 } : { x: 40, y: 212, s: 184 }, V1 = small ? 198 : 262, V2 = small ? 236 : 336;
    const place = (i) => (small ? [289 + (i % 4) * 37, 304 + (i >> 2) * 46] : [462 + (i % 8) * 51, 244 + (i >> 3) * 92]), r = small ? 14 : 19;
    const start = (() => { const q = rng(15), s = new Float64Array(2 * N); range(N, (i) => { const a = 2 * Math.PI * q(), l = 0.14 + 0.2 * q(); s[2 * i] = l * Math.cos(a); s[2 * i + 1] = l * Math.sin(a); }); return s; })(), UNIT = 0.42;
    const marked = new Set([0, 1, 2]);
    let player = null, plan = null;

    function build() {
      const M = [...marked].sort((a, b) => a - b), m = M.length, size = 1 << m, taken = []; let stop = null;
      for (let i = 0; i < gates.length && stop == null; i++) { const own = qubitsOf(gates[i]).filter((q) => marked.has(q)).length; if (own === qubitsOf(gates[i]).length) taken.push(i); else if (own) stop = i; }
      // The columns of the matrix are the results for the unit vectors, so each gate changes all of them.
      const local = (g) => ({ ...g, t: M.indexOf(g.t), mask: sum(g.c.map((q) => 1 << M.indexOf(q))) }), mats = [range(size, (c) => begin(m, c))];
      taken.forEach((i) => mats.push(mats[mats.length - 1].map((col) => run(col, [local(gates[i])]))));
      const outer = range(n).filter((q) => !marked.has(q)), groups = range(N / size, (g) => range(size, (l) => sum(M.map((q, k) => ((l >> k) & 1) << q)) + sum(outer.map((q, k) => ((g >> k) & 1) << q))));
      const states = [start]; groups.forEach((g) => { const s = Float64Array.from(states[states.length - 1]), M_ = mats[mats.length - 1]; g.forEach((i, row) => { let a = 0, b = 0; g.forEach((j, c) => { const [p, q] = [M_[c][2 * row], M_[c][2 * row + 1]], [u, v] = [start[2 * j], start[2 * j + 1]]; a += p * u - q * v; b += p * v + q * u; }); s[2 * i] = a; s[2 * i + 1] = b; }); states.push(s); });
      const random = taken.filter((i) => gates[i].u === "U").length;
      plan = { M, m, size, taken, stop, mats, groups, states, ops: [14 * random, 8 * size - 2], bytes: [16 * taken.length, 16], full: mats.map((q) => sum(q.map((c) => chances(c).filter((p) => p > 1e-18).length))) };
    }
    function film_() {
      build();
      const { taken, groups, size, ops } = plan, k = taken.length, rows = word(size), ratio = ops[1] / ops[0];
      const s1 = `We have marked ${word(plan.m)} qubits. As long as a gate has no other qubits, we can multiply it into a single matrix with ${rows} rows.`, s2 = plan.stop == null ? s1 : `${nameOf(gates[plan.stop]).replace(/^t/, "T")} connects a marked qubit with another one. This is where we have to stop.`;
      const s3 = `Now the state goes through the matrix, ${rows} amplitudes at a time. Their indices only differ in the marked bits (yellow).`;
      const s4 = `A single pass over the memory now does the work of ${word(k)}. ${ratio < 0.9 ? "It even saves some of the arithmetic." : ratio < 1.15 ? "The arithmetic stays about the same." : "The price is a little more arithmetic."}`;
      return [{ k: 0, say: s1, hold: 2.6 }, ...taken.map((_, i) => ({ k: i + 1, say: s1, hold: i < 2 ? 1.1 : k > 5 ? 0.7 : 1.1 })), { k, stop: true, say: s2, hold: 3.6 },
        ...groups.flatMap((_, g) => [{ k, g, phase: "pick", say: s3, hold: g ? 0.9 : 2.2 }, { k, g, phase: "times", say: s3, hold: g ? 0.8 : 1.8 }]), { k, g: groups.length, phase: "end", say: s4, hold: 5 }];
    }
    function draw(f, instant) {
      const L = [], { M, m, size, taken, groups, states } = plan, text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), end = f.phase === "end", busy = f.phase === "pick" || f.phase === "times";
      // The circuit. The marked lines are yellow, and the gates in the matrix are blue.
      range(n, (q) => { const on = marked.has(q); L.push({ k: `w${q}`, t: "line", x: C.x - 26, y: y(q), x2: C.x + 6 * C.w + 26, y2: y(q), c: on ? TARGET : "is-axis", w: on ? 2.2 : 1, o: on ? 0.8 : 1 }); text(`n${q}`, C.x - 34, y(q) + 0.5, String(q), { a: "end", c: on ? `is-code ${TARGET}` : "is-code", f: on ? 15 : 13 }); });
      gates.forEach((g, i) => { const k = taken.indexOf(i), on = k >= 0 && k < f.k, now = k >= 0 && k === f.k - 1 && !f.stop && f.g == null, stop = f.stop && i === plan.stop, later = plan.stop != null && i >= plan.stop; drawGate(L, `g${i}`, g, X[i], y, { size: C.box, r: small ? 4 : 4.8, c: on ? "is-f is-c5" : "", o: on || stop ? 1 : k >= 0 ? 0.9 : later || (f.k && k < 0) ? 0.45 : 0.75, light: now ? 0.6 : 0 });
        if (stop) { const q = qubitsOf(g), e = C.box / 2 + 2; L.push({ k: "stop", t: "area", x: X[i] - e, y: y(q[0]) - e, w: 2 * e, h: y(q.at(-1)) - y(q[0]) + 2 * e, r: 8, c: "is-line is-cur", g: 0.4 }); } });
      // What the gates cost for each amplitude, one by one and together.
      const B = small ? { x: 92, w: 268, y: [178, 196, 236, 254], t: [160, 218], h: 12, left: 10 } : { x: 606, w: 196, y: [48, 70, 124, 146], t: [28, 104], h: 15, left: 520 }, done = taken.slice(0, f.k).filter((i) => gates[i].u === "U").length, vals = [14 * done, f.k ? plan.ops[1] : 0, 16 * f.k, f.k ? 16 : 0], most = [Math.max(...plan.ops), 0, Math.max(...plan.bytes)];
      text("b0", B.left, B.t[0], "operations for each amplitude", { c: "is-strong" }); text("b1", B.left, B.t[1], "bytes for each amplitude", { c: "is-strong" });
      vals.forEach((v, i) => { const w = (B.w * v) / most[i & 2]; text(`bn${i}`, B.left, B.y[i], i & 1 ? "one matrix" : "one by one", { f: 12 }); L.push({ k: `bb${i}`, t: "area", x: B.x, y: B.y[i] - B.h / 2, w: Math.max(w, 0.01), h: B.h, r: 3, c: "bd-solid", tone: i & 1 ? "var(--vz-c5)" : BAR, time: 0.5, ease: "io" }); text(`bv${i}`, B.x + w + 7, B.y[i], String(v), { c: "is-num", o: f.k ? 1 : 0, time: 0.5, ease: "io" }); });
      // The matrix.
      const A = plan.mats[f.k], q = Q.s / size;
      text("t1", Q.x - 2, Q.y - 17, "the matrix", { c: "is-strong" }); L.push({ k: "qb", t: "area", x: Q.x - 4, y: Q.y - 4, w: Q.s + 8, h: Q.s + 8, r: 7, c: "is-soft" });
      cells.set(range(size * size, (i) => { const row = Math.floor(i / size), c = i % size, re = A[c][2 * row], im = A[c][2 * row + 1], l = Math.hypot(re, im); return { k: `${m}-${i}`, x: Q.x + (c + 0.5) * q, y: Q.y + (row + 0.5) * q, r: q / 2 - 0.6, re, im, o: l > 1e-9 ? 1 : 0 }; }), { instant, time: 0.45 });
      // The state, and the group that goes through the matrix.
      const g = f.g ?? -1, s = states[Math.max(0, Math.min(g + (f.phase === "times" ? 1 : 0), groups.length))], now = busy ? groups[g] : [], vy = (row) => Q.y + (row + 0.5) * q, vr = Math.min(q / 2 - 1.5, r);
      text("t2", small ? 270 : 440, Q.y - (small ? 17 : 17), "the state", { c: "is-strong" });
      dials.set(range(N, (i) => { const row = now.indexOf(i), [x, yy] = row < 0 ? place(i) : [f.phase === "pick" ? V1 : V2, vy(row)]; return { k: i, x, y: yy, r: row < 0 ? r : vr, re: s[2 * i] / UNIT, im: s[2 * i + 1] / UNIT, o: busy && row < 0 ? 0.75 : 1, g: row >= 0 ? 0.25 : 0 }; }), { instant, time: 0.8 });
      range(N, (i) => { const [x, yy] = place(i); L.push(...index("i", i, n, x, yy + r + (small ? 11 : 14), (b) => (marked.has(b) ? `is-strong ${TARGET}` : ""), small ? 10.5 : 12.5)); if (now.includes(i)) L.push({ k: `h${i}`, t: "dot", x, y: yy, r: r - 1, c: "is-ghost" }); });
      if (busy && !small) text("eq", (V1 + V2) / 2, Q.y + Q.s / 2, "\u2192", { a: "middle", f: 17, c: "is-strong", o: f.phase === "times" ? 1 : 0.3 });
      board.draw(L, instant);
      show([[small ? "gates in the matrix" : "gates in the matrix", String(f.k)], [small ? "not 0" : "elements that aren't 0", `${plan.full[f.k]} of ${size * size}`], ["passes", end ? `1 instead of ${taken.length}` : "0"]]);
      ui.setCaption(f.say);
    }
    const T = tools(ui), off = () => [0, 1, 2, 3].filter((q) => (marked.size > 2 ? !marked.has(q) : marked.has(q)));
    const pick = flags(T, "Marked qubits", [0, 1, 2, 3], marked, () => { pick.show(off()); change(player, film_()); });
    pick.show(off());
    T.button("Fuse", () => { player.go(0); player.touched = true; player.play(); });
    player = film(fig, film_(), 1000, draw);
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

  /* ------------------------------------------------------------ qubit-limit */
  /* The memory for a state. With a logarithmic scale, each doubling is one more cell. With a linear scale, one can see what a doubling is.
     A state has to be smaller than a memory, because the program needs some room as well. */
  register("qubit-limit", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 442 : 398, F = small ? 12.5 : 13, LOW = 3, CELLS = 52;      // from 8 bytes to 36 PB
    const MEM = [["L2 cache", "the L2 cache", 2 ** 18, "256 KB"], ["L3 cache", "the L3 cache", 2 ** 24, "16 MB"], ["GPU", "the memory of the GPU", 6 * 2 ** 30, "6 GB"], ["laptop", "the memory of the laptop", 2 ** 36, "64 GB"], ["supercomputer", "the supercomputer", 1e15, "1 PB"]].map(([name, full, bytes, size]) => ({ name, full, bytes, size }));
    let type = 8, arrays = 1, n = 29, player = null;
    const ui = frame(fig, { title: "How many qubits fit?" }), board = new Board(ui, W, H), show = facts(ui.stage);
    const bytes = (q) => 2 ** q * type * arrays, room = (m) => range(60).filter((q) => bytes(q) < m.bytes).pop(), extra = () => Math.log2((type * arrays) / 8);
    // As in the chapter: 1 KB is 1,024 bytes, because caches are measured like this, and from 1 MB on, the units are decimal.
    const size = (b) => { if (b < 1e6) return nb(b < 1024 ? `${b} bytes` : `${comma(b / 1024)} KB`); let u = 0; b /= 1e6; while (b >= 999.5 && u < 3) { b /= 1000; u++; } return nb(`${b < 10 ? fixed(b, 1) : comma(b)} ${["MB", "GB", "TB", "PB"][u]}`); };
    const x0 = small ? 9 : 27, cw = small ? 7.9 : 15.5, X = (b) => x0 + (Math.log2(b) - LOW) * cw, y = small ? 124 : 94, h = small ? 22 : 26;
    const B = small ? { x: 74, w: 272, y: 274, d: 32, h: 20 } : { x: 122, w: 620, y: 236, d: 32, h: 21 };
    const LAB = small ? [["middle", 0], ["middle", 1], ["end", 0], ["start", 1], ["end", 0]] : [["middle", 0], ["middle", 0], ["end", 0], ["start", 0], ["middle", 0]];
    const own = () => { const m = MEM.find((q) => bytes(n) < q.bytes), more = m ? room(m) - n : 0; return !m ? "A state of this size doesn't even fit into the supercomputer." : more ? `This state fits into ${m.full}, with room for ${word(more)} more ${more > 1 ? "qubits" : "qubit"}.` : `This is the largest state that fits into ${m.full}. One more qubit (dashed) would already be too much.`; };
    function draw(f, instant) {
      const L = [], text = (k, x, yy, s, m) => L.push({ k, t: "text", x, y: yy, s, a: "start", f: F, ...m }), lit = n + extra(), end = x0 + lit * cw, limit = MEM.find((m) => bytes(n) < m.bytes);
      // One cell for each doubling. The cell of the next qubit is dashed.
      range(CELLS, (i) => { const on = i < lit; L.push({ k: `c${i}`, t: "area", x: x0 + i * cw + 0.7, y, w: cw - 1.4, h, r: small ? 2 : 3, c: "bd-solid", tone: on ? "var(--vz-c5)" : EMPTY, g: i === lit - 1 ? 0.3 : 0, delay: !instant ? 0.012 * Math.abs(i - lit) : 0, time: 0.25 }); });
      L.push({ k: "next", t: "area", x: x0 + lit * cw + 1, y, w: cw - 2, h, r: small ? 2 : 3, c: "is-ghost", o: lit < CELLS ? 1 : 0 });
      [["1 KB", 1e3], ["1 MB", 1e6], ["1 GB", 1e9], ["1 TB", 1e12], ["1 PB", 1e15]].forEach(([s, b]) => { L.push({ k: `k${s}`, t: "line", x: X(b), y: y + h + 2, x2: X(b), y2: y + h + 8, c: "is-axis" }); text(`t${s}`, X(b), y + h + 18, s, { a: "middle", c: "is-tick", f: small ? 11 : 12 }); });
      // The memories. One that is too small for this state is pale.
      MEM.forEach((m, i) => {
        const [a, up] = LAB[i], xm = X(m.bytes), top = small ? 10 + 52 * up : 24, holds = bytes(n) < m.bytes, is = m === limit, o = holds ? 1 : 0.34, tx = xm + (a === "end" ? 5 : a === "start" ? -5 : 0);
        L.push({ k: `m${i}`, t: "line", x: xm, y: top + (small ? 38 : 46), x2: xm, y2: y + h + 1, c: is ? "is-cur" : "is-v", tone: "var(--fg-mute)", w: is ? 2.4 : 1.4, o });
        text(`n${i}`, tx, top, m.name, { a, c: "is-strong", o }); text(`s${i}`, tx, top + (small ? 14 : 17), m.size, { a, f: small ? 11.5 : 12, o });
        text(`q${i}`, tx, top + (small ? 28 : 34), `${room(m)} qubits`, { a, f: small ? 11.5 : 12, c: is ? "is-cur is-strong" : "", o });
      });
      // The last four states and the next one with a linear scale.
      const full = bytes(n + 1), W1 = (b) => (B.w * b) / full;
      text("lin", x0, B.y - 38, "the same with a linear scale", { c: "is-strong" });
      range(5, (i) => { const q = n - 3 + i, b = bytes(q), yy = B.y + i * B.d, on = q > 0, w = Math.max(1.5, W1(b)); text(`l${i}`, x0, yy, on ? `${q} ${q === 1 ? "qubit" : "qubits"}` : "", { c: i === 3 ? "is-strong" : "", f: small ? 12 : 13 }); L.push({ k: `b${i}`, t: "area", x: B.x, y: yy - B.h / 2, w, h: B.h, r: 4, c: i === 4 ? "is-ghost" : "bd-solid", tone: i === 4 ? undefined : "var(--vz-c5)", o: on ? (i === 3 || i === 4 ? 1 : 0.62) : 0 }); text(`v${i}`, B.x + w + 9, yy, on ? size(b) : "", { c: i === 3 ? "is-num is-strong" : "is-num", f: small ? 12 : 13 }); });
      const hit = limit && limit.bytes <= full, xl = B.x + (hit ? W1(limit.bytes) : B.w * 1.01);
      L.push({ k: "lim", t: "line", x: xl, y: B.y - 24, x2: xl, y2: B.y + 4 * B.d + B.h / 2 + 6, c: "is-cur", w: 2.2, o: hit ? 1 : 0 }); text("limt", xl - 7, B.y - 20, hit ? limit.name : "", { a: "end", c: "is-cur is-strong", o: hit ? 1 : 0 });
      range(50, (i) => L.push({ k: `h${i + 1}`, t: "area", x: x0 + (i + extra()) * cw, y: y - 4, w: cw, h: h + 8, r: 2, c: "is-soft is-pick", o: 0.01, say: plural(i + 1, "qubit") }));
      board.draw(L, instant);
      show([["amplitudes", 2 ** n < 1e6 ? comma(2 ** n) : `${fixed(2 ** n / 10 ** (3 * Math.floor(Math.log10(2 ** n) / 3)), 1)} ${{ 2: "million", 3: "billion", 4: "trillion", 5: "quadrillion" }[Math.floor(Math.log10(2 ** n) / 3)]}`], ["memory", size(bytes(n))]]);
      ui.setCaption(f.say || own());
    }
    const film_ = [[14, "Each further qubit doubles the state. On this scale, however, that's merely one more cell."], [20, "The L3 cache is 64 times as large as the L2 cache, which is worth no more than six qubits."], [29, "Here the memory of our GPU ends, since the next qubit (dashed) would no longer fit. A second array would cost us a qubit as well."], [32, "The laptop has ten times as much memory as its GPU, but this only gives us three more qubits."], [46, "Even a supercomputer with a petabyte doesn't take us much further. With `double`, it ends one qubit earlier."]].map(([q, say], i) => ({ q, say, hold: i ? 5 : 4 }));
    const T = tools(ui), take = () => { player.touched = true; player.pause(); slide.set(n); draw({}, false); };
    const slide = T.slider("Qubits", { min: 1, max: 50, value: n }, (v) => { n = v; take(); });
    T.toggle("Type", [[8, "float"], [16, "double"]], type, (v) => { type = +v; take(); });
    T.toggle("Arrays", [[1, "one"], [2, "two"]], arrays, (v) => { arrays = +v; take(); });
    player = film(fig, film_, 1000, (f, instant) => { n = f.q; slide.set(n); draw(type === 8 && arrays === 1 ? f : {}, instant); });
    board.pick((k) => { n = +k.slice(1); take(); });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------- gpu-tiles */
  /* A circuit with 25 qubits and 280 gates in 8 passes. A tile has 128 rows with 16 amplitudes. In each step, a thread has 8 of its 2,048
     amplitudes in registers. The amplitudes of the tile are a random state, and the gates of the pass really run on them. */
  register("gpu-tiles", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 600 : 424, F = small ? 12.5 : 13, N = 25, ROOM = 11, SIZE = 1 << ROOM;
    let view = "tiles", pass = 2, who = 93, player = null, timer = null, last = null;
    const ui = frame(fig, { title: "A circuit in the shared memory", tabs: [["tiles", "Many gates in a pass"], ["single", "One gate in a pass"]], tab: view, onTab: (v) => { view = v; [pick.el, more].forEach((e) => (e.hidden = v !== "tiles")); change(player, film_()); } });
    const board = new Board(ui, W, H), show = facts(ui.stage);
    const gates = grid(5, 5, 8), SHADES = 48;
    // The qubits of a tile: the four lowest ones, those of the group, and then the lowest free ones. `at` has the place of each qubit in it.
    const fill = (mask, n, of) => { let m = mask; for (const q of of) if (count(m) < n) m |= 1 << q; return inMask(m); };
    const passes = groupsOf(gates, ROOM, true, 15).map((g) => {
      const qubits = fill(g.tile, ROOM, range(N)), at = new Map(qubits.map((q, i) => [q, i])), list = g.taken.map((i) => gates[i]);
      return { qubits, at, list, steps: groupsOf(list, 3, true, 0).map((s) => { const three = fill(s.tile, 3, qubits); return { three, bits: three.map((q) => at.get(q)), list: s.taken.map((i) => list[i]), rest: range(ROOM).filter((b) => !three.map((q) => at.get(q)).includes(b)) }; }) };
    });
    const STEPS = sum(passes.map((p) => p.steps.length)), FIXED = 0b1011010011101100101101001;           // the other bits of the tile that the figure shows
    const outside = (p) => FIXED & ~sum(p.qubits.map((q) => 1 << q)), full = (p, i) => outside(p) | sum(p.qubits.map((q, b) => ((i >> b) & 1) << q));
    // A gate on the 2,048 amplitudes. A control that isn't in the tile has the same bit for all of them.
    function onTile(s, g, p) {
      const inside = g.c.filter((q) => p.at.has(q)), out = g.c.filter((q) => !p.at.has(q)); if (out.some((q) => !((FIXED >> q) & 1))) return s;
      if (p.at.has(g.t)) return apply(s, g.m, p.at.get(g.t), sum(inside.map((q) => 1 << p.at.get(q))));
      if (!((FIXED >> g.t) & 1)) return s;
      const mask = sum(inside.map((q) => 1 << p.at.get(q)));                                             // a Z whose target has a fixed bit 1
      return s.map((v, k) => ((((k >> 1) & mask) === mask) ? -v : v));
    }
    const threadOf = (st, i) => sum(st.rest.map((b, k) => ((i >> b) & 1) << k)), eight = (st, w) => range(8, (e) => sum(st.rest.map((b, k) => ((w >> k) & 1) << b)) | sum(st.bits.map((b, k) => ((e >> k) & 1) << b)));

    const M = small ? { x: 8, y: 44, dx: 8, dy: 4, w: 6 } : { x: 16, y: 58, dx: 9.4, dy: 5.2, w: 7 }, S = small ? { x: 170, y: 44, d: 4 } : { x: 214, y: 58, d: 5.2 };
    const TH = small ? { x: 326, y: 44, d: 6 } : { x: 440, y: 58, d: 9 }, RG = small ? { x: 338, y: 190, dx: 34, dy: 34, r: 14, cols: 2 } : { x: 452, y: 282, dx: 40, dy: 58, r: 17, cols: 4 }, P = small ? { x: 62, y: 362, d: 27, h: 15, w: 4.3, gap: 7 } : { x: 670, y: 66, d: 41, h: 20, w: 1.75, gap: 5 };
    const cloud = new Points(board, [0, 0, W, H], { palette: [...range(SHADES, (i) => ramp(i / (SHADES - 1))), "var(--fg)", mix("var(--vz-c5)", 88), mix("var(--fg-mute)", 50)], size: small ? 3.3 : 4.2, arc: 0.04 }), men = new Points(board, [0, 0, W, H], { palette: [...range(SHADES, (i) => ramp(i / (SHADES - 1))), "var(--fg)"], size: small ? 4 : 5.6, arc: 0 });
    const dials = new Dials(board), shade = (w) => Math.floor((w * SHADES) / 256), dash = (d) => [M.x + (d & 15) * M.dx, M.y + (d >> 4) * M.dy], cellOf = (i) => [S.x + ((i & 31) + 0.5) * S.d, S.y + ((i >> 5) + 0.5) * S.d];
    // The gates of all passes: a row for each pass, a gap for each barrier.
    const ticks = passes.flatMap((p, r) => { let x = P.x, k = 0; return p.steps.flatMap((s, j) => { const l = s.list.map(() => { const q = { r, j, k: k++, x }; x += P.w * 1.22; return q; }); x += P.gap; return l; }); }), first = passes.map((p, r) => ticks.findIndex((t) => t.r === r));
    { const k = (W - 14 - P.x) / (Math.max(...ticks.map((t) => t.x)) - P.x); ticks.forEach((t) => (t.x = P.x + (t.x - P.x) * k)); }

    const SAY = {
      load: () => (new Set(range(128, (r) => full(passes[pass], r << 4) >> 15)).size > 100 ? "The 128 rows of a tile are spread over the whole state. A block copies them into its shared memory, where they lie next to each other." : "In this pass, the 128 rows of a tile lie closer together. A block copies them into its shared memory."),
      take: () => "Each of the 256 threads takes 8 amplitudes into its registers (the same colour). They only differ in the bits of three qubits.",
      run: () => "As long as the gates change nothing but these three qubits, the threads can stay in their registers. They don't touch the shared memory.",
      wait: () => "The next gate changes another qubit. All threads store their amplitudes and wait at a barrier until the last one has finished.",
      next: () => "With three other qubits, every thread gets another set of 8 amplitudes. You can click on a thread to see where they are.",
      store: () => "After the last step, the rows go back to their old places in the memory. Meanwhile, thousands of other blocks do the same with their own tiles.",
      all: () => "Each row of gates is a pass, with a gap at every barrier. The whole circuit goes over the memory only as often as there are rows.",
    };
    function film_() {
      if (view === "single") { const a = "Without tiles, every gate loads the whole state from the memory and stores it again."; return [{ view, k: 0, say: a, hold: 1.5 }, ...[1, 2, 3].map((k) => ({ view, k, sweep: true, say: a, hold: 1.5 })), { view, k: gates.length, say: "At the end, the state has been through the memory once for each gate. With tiles, it's only once for each row of gates.", fast: true, hold: 7 }]; }
      const p = passes[pass]; let s = tileState(); const L = [{ view, phase: "load", s, step: 0, k: first[pass], say: SAY.load(), hold: 5 }]; let k = first[pass];
      p.steps.forEach((st, j) => { const say = (a) => (j ? SAY.next() : SAY[a]()); L.push({ view, phase: "take", s, step: j, k, say: say("take"), hold: j ? 2 : 4.6 }); const old = s; st.list.forEach((g) => (s = onTile(s, g, p))); k += st.list.length; L.push({ view, phase: "run", old, s, step: j, k, from: k - st.list.length, say: say("run"), hold: 0.7 + (j ? 0.12 : 0.24) * st.list.length + (j ? 0 : 1.6) }); if (j + 1 < p.steps.length) L.push({ view, phase: "wait", s, step: j, k, say: say("wait"), hold: j ? 0.9 : 4 }); });
      L.push({ view, phase: "store", s, step: p.steps.length - 1, k, say: SAY.store(), hold: 4.6 }, { view, phase: "all", s, step: p.steps.length - 1, k: gates.length, say: SAY.all(), hold: 6 });
      return L;
    }
    const tileState = (() => { const r = rng(31), s = new Float64Array(2 * SIZE); range(SIZE, (i) => { const a = 2 * Math.PI * r(), l = 0.35 + 0.5 * r(); s[2 * i] = l * Math.cos(a); s[2 * i + 1] = l * Math.sin(a); }); return () => s; })();
    const grey = range(1024, (d) => { const [x, y] = dash(d); return `M${x.toFixed(1)} ${y.toFixed(1)}h${M.w}`; }).join("");

    function draw(f, instant) {
      clearInterval(timer);
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), tiles = f.view === "tiles", p = passes[pass], st = tiles ? p.steps[f.step] : null, inside = tiles && ["take", "run", "wait"].includes(f.phase), home = f.phase === "load" && !f.there || f.phase === "store" || f.phase === "all";
      text("t0", M.x - 2, 14, small ? "GPU memory" : "memory of the GPU", { c: "is-strong" }); text("t0b", M.x - 2, small ? 30 : 33, small ? "a dash: 2,048 rows" : "each dash: 2,048 rows", { f: 12 });
      L.push({ k: "mem", t: "path", x: 0, y: 0, d: grey, c: "is-v", tone: mix("var(--fg-mute)", 46), w: 1.6 });
      // The passes on the right.
      text("t3", small ? 8 : P.x - 40, small ? P.y - 26 : 14, small ? "all gates, one row for each pass" : "all gates", { c: "is-strong" }); if (!small) text("t3b", P.x - 40, 33, "one row for each pass", { f: 12 });
      passes.forEach((q, r) => { const on = tiles && r === pass && f.phase !== "all"; text(`p${r}`, small ? 8 : P.x - 40, P.y + r * P.d + P.h / 2, small ? `pass ${r + 1}` : String(r + 1), { f: 12, c: on ? "is-cur is-strong" : "" }); });
      const tick = (t, i, k) => { const done = tiles ? (f.phase === "all" ? true : i < k && (t.r === pass || t.r < pass)) : i < k, y = P.y + t.r * P.d; return { k: `g${i}`, t: "line", x: t.x + P.w / 2, y: y + 1, x2: t.x + P.w / 2, y2: y + P.h - 1, c: "is-v is-butt", w: P.w, tone: done ? "var(--vz-c5)" : mix("var(--fg-mute)", 42), time: 0.15, delay: f.phase === "all" && !instant && t.r > pass ? 0.012 * (i - first[pass]) : 0 }; };
      const gatesAt = (k) => ticks.map((t, i) => tick(t, i, k));
      if (tiles) {
        if (f.phase !== "all") L.push({ k: `mine${pass}`, t: "path", x: 0, y: 0, d: range(128, (r) => dash(full(p, r << 4) >> 15)).map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}h${M.w}`).join(""), c: "is-v", tone: mix("var(--vz-c5)", 62), w: 2 });
        text("t1", S.x, 14, "shared memory", { c: "is-strong" }); text("t1b", S.x, small ? 30 : 33, small ? "128 rows, one block" : "of one block, 128 rows", { f: 12 });
        L.push({ k: "sm", t: "area", x: S.x - 5, y: S.y - 5, w: 32 * S.d + 10, h: 64 * S.d + 10, r: 7, c: home ? "is-soft" : "is-line" });
        text("t2", TH.x, 14, small ? "256 threads" : "its 256 threads", { c: "is-strong" }); if (!small) text("t2b", TH.x, 33, inside ? `the qubits ${list_(st.three)}` : "", { f: 12 });
        // The amplitudes fly to their places in the shared memory. While the threads work, each has its own colour.
        const own = inside ? new Set(eight(st, who)) : new Set(), x = new Float32Array(SIZE), y = new Float32Array(SIZE), c = new Uint16Array(SIZE), size = new Float32Array(SIZE), delay = new Float32Array(SIZE);
        range(SIZE, (i) => { const [hx, hy] = dash(full(p, i) >> 15), [sx, sy] = cellOf(i), at = home && f.phase !== "load"; x[i] = (at ? hx + ((i & 15) / 15) * M.w : sx) / W; y[i] = (at ? hy : sy) / H; c[i] = own.has(i) ? SHADES : inside ? shade(threadOf(st, i)) : SHADES + 1; size[i] = own.has(i) ? 1.5 : at ? 0.62 : inside ? 0.86 : 0.9; delay[i] = f.phase === "load" || f.phase === "store" ? 0.35 + 0.008 * (i >> 5) : 0; });
        if (f.phase === "load" && !instant) { const hx = new Float32Array(SIZE), hy = new Float32Array(SIZE); range(SIZE, (i) => { const [a, b] = dash(full(p, i) >> 15); hx[i] = (a + ((i & 15) / 15) * M.w) / W; hy[i] = b / H; }); cloud.set({ x: hx, y: hy, c, size: size.map(() => 0.62) }, { instant: true, grow: true }); }
        cloud.set({ x, y, c, size, delay }, { time: f.phase === "load" || f.phase === "store" ? 1.8 : 0.5, instant, grow: true });
        // The threads, and the registers of one of them.
        const idle = !inside; men.set({ x: Float32Array.from({ length: 256 }, (_, w) => (TH.x + ((w & 15) + 0.5) * TH.d) / W), y: Float32Array.from({ length: 256 }, (_, w) => (TH.y + ((w >> 4) + 0.5) * TH.d) / H), c: Uint16Array.from({ length: 256 }, (_, w) => (w === who && inside ? SHADES : shade(w))), size: Float32Array.from({ length: 256 }, (_, w) => (w === who && inside ? 1.35 : idle ? 0.5 : f.phase === "wait" ? 0.72 : 1)) }, { time: 0.4, instant, grow: true });
        L.push({ k: "men", t: "area", x: TH.x - 3, y: TH.y - 3, w: 16 * TH.d + 6, h: 16 * TH.d + 6, r: 5, c: "is-soft is-pick", o: 0.35, say: "the threads" });
        if (inside) {
          const [wx, wy] = [TH.x + ((who & 15) + 0.5) * TH.d, TH.y + ((who >> 4) + 0.5) * TH.d]; L.push({ k: "me", t: "dot", x: wx, y: wy, r: small ? 5 : 7.5, c: "is-line is-cur", w: 1.6 });
          text("t4", RG.x - RG.r, RG.y - (small ? 36 : 42), small ? `thread ${who}` : `the registers of thread ${who}`, { c: "is-strong" });
          eight(st, who).forEach((i, e) => { const [sx, sy] = cellOf(i), rx = RG.x + (e % RG.cols) * RG.dx, ry = RG.y + Math.floor(e / RG.cols) * RG.dy; L.push({ k: `e${e}`, t: "cell", x: sx, y: sy, w: S.d + 4, h: S.d + 4, r: 3, c: "is-line is-cur" }); if (!small) L.push(...index(`x${e}`, e, 3, rx, ry + RG.r + 13, () => `is-strong ${TARGET}`, 12)); });
        }
        if (f.phase === "wait") { const y = TH.y + 16 * TH.d + (small ? 9 : 11); L.push({ k: "bar", t: "line", x: TH.x - 3, y, x2: TH.x + 16 * TH.d + 3, y2: y, c: "is-cur", w: 3.4, g: 0.6 }); }
        const regs = (s) => (inside ? eight(st, who).map((i, e) => ({ k: `${f.step}-${e}`, x: RG.x + (e % RG.cols) * RG.dx, y: RG.y + Math.floor(e / RG.cols) * RG.dy, r: RG.r, re: s[2 * i], im: s[2 * i + 1], o: f.phase === "wait" ? 0.35 : 1 })) : []);
        if (f.phase === "run" && !instant && !reduced.matches) {
          let k = f.from, s = f.old; dials.set(regs(s), { time: 0.1 });
          timer = setInterval(() => { if (k === f.k || !board.wrap.isConnected) { clearInterval(timer); return; } s = onTile(s, gates_(k), p); k++; dials.set(regs(s), { time: 0.2 }); ticks_(k); }, (f.step ? 0.12 : 0.24) * 1000);
          L.push(...gatesAt(f.from));
        } else { dials.set(regs(f.s), { instant, time: 0.5 }); L.push(...gatesAt(f.k)); }
      } else {
        cloud.clear(); men.clear(); dials.set([], { instant: true });
        const at = { x: small ? 150 : 214, y: small ? 66 : 92, w: small ? 270 : 380 }, all = gates.length, bar = (k, y, v, name, tone) => { const w = Math.max(v ? 2 : 0.01, (at.w * v) / all); text(`${k}n`, at.x, y - 20, name, { c: "is-strong" }); L.push({ k: `${k}b`, t: "area", x: at.x, y: y - 9, w: at.w, h: 20, r: 4, c: "is-soft" }, { k, t: "area", x: at.x, y: y - 9, w, h: 20, r: 4, c: "bd-solid", tone, time: f.fast ? 4 : 0.8, ease: f.fast ? "lin" : "io" }); text(`${k}v`, at.x, y + 27, v ? `${v * 0.537 < 10 ? fixed(v * 0.537, 1) : comma(v * 0.537)} GB` : "", { c: "is-num" }); };
        bar("one", at.y + 20, f.k, small ? "one gate in a pass" : "bytes of the memory, with one gate in a pass", "var(--vz-c0)"); bar("til", at.y + 110, f.fast ? passes.length : 0, small ? "with tiles" : "with tiles", "var(--vz-c5)");
        const [mx, my] = [M.x - 5, M.y - 5], hot = f.k > 0; L.push({ k: "whole", t: "path", x: 0, y: 0, d: grey, c: "is-v", tone: "var(--vz-c0)", w: 1.8, o: hot ? 0.75 : 0 });                 // a line that goes over the whole memory for each gate
        if (f.sweep && !instant) L.push({ k: `scan${f.k}`, t: "area", x: mx, y: my + 64 * M.dy + 2, w: 16 * M.dx + 7, h: 4, r: 2, c: "bd-solid", tone: "var(--vz-c0)", g: 0.28, start: [mx, my], time: 1.25, ease: "lin" });
        if (f.fast && !instant && !reduced.matches) { let k = 3; L.push(...gatesAt(3)); timer = setInterval(() => { k = Math.min(f.k, k + 4); ticks_(k); if (k === f.k || !board.wrap.isConnected) clearInterval(timer); }, 57); } else L.push(...gatesAt(f.k));
      }
      board.draw(L, instant);
      last = L;
      const all = f.phase === "all", done = tiles ? (all ? passes.length : pass + (f.phase === "store" ? 1 : 0)) : f.k, steps = sum(passes.slice(0, all ? passes.length : pass).map((q) => q.steps.length)) + (all ? 0 : f.phase === "load" ? 0 : f.step + (["wait", "store"].includes(f.phase) ? 1 : 0));
      show(tiles ? [["passes", `${done} of ${passes.length}`], ["steps", `${steps} of ${STEPS}`], ["gates", `${all ? gates.length : f.k} of ${gates.length}`]] : [["passes", comma(f.k)], ["gates", `${f.k} of ${gates.length}`]]);
      ui.setCaption(f.say);
      // Only the marks of the gates change here, between two steps of the film.
      function ticks_(k) { board.draw([...last.filter((q) => !/^g\d/.test(q.k)), ...gatesAt(k)], false); }
      function gates_(k) { const j = k - f.from; return st.list[j]; }
    }
    const T = tools(ui), pick = T.slider("Pass", { min: 1, max: passes.length, value: pass + 1 }, (v) => { pass = v - 1; change(player, film_()); });
    const more = T.button("Next step", () => { const i = player.frames.findIndex((f, k) => k > player.i && (f.phase === "take" || f.phase === "all")); player.touched = true; player.go(i < 0 ? 0 : i); player.play(); });
    player = film(fig, film_(), 1000, draw);
    board.pick((k, e) => { if (k !== "men" || view !== "tiles") return; const [x, y] = board.at(e), a = clamp(Math.floor((x - TH.x) / TH.d), 0, 15), b = clamp(Math.floor((y - TH.y) / TH.d), 0, 15); who = 16 * b + a; const f = player.frames[player.i]; player.touched = true; player.pause(); if (["take", "run", "wait"].includes(f.phase)) draw({ ...f, phase: f.phase === "run" ? "take" : f.phase }, false); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------- grover-steps */
  /* Grover's search as bars, as an arrow in the plane of the marked and the unmarked numbers, and as a curve. All amplitudes are real here.
     The state is given by the number of steps t and by `half`: after the first part of the next step, the arrow is mirrored. */
  register("grover-steps", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 556 : 430, F = small ? 12.5 : 13;
    let n = 5, M = 1, player = null;
    const ui = frame(fig, { title: "Two reflections are a rotation" }), board = new Board(ui, W, H), show = facts(ui.stage);
    const B = small ? { x: 10, w: 410, y: 128, h: 100 } : { x: 14, w: 452, y: 150, h: 116 }, C = small ? { x: 116, y: 410, r: 88 } : { x: 676, y: 160, r: 108 }, G = small ? { x: 296, y: 330, w: 126, h: 150 } : { x: 50, y: 322, w: 790, h: 74 };
    const theta = () => Math.asin(Math.sqrt(M / 2 ** n)), angle = (t, half) => (half ? -1 : 1) * (2 * t + 1) * theta(), prob = (t) => Math.sin((2 * t + 1) * theta()) ** 2, best = () => Math.PI / 4 / theta() - 0.5, end = () => Math.max(4, Math.round(Math.PI / 2 / theta()));
    const marks = () => { const r = rng(9), s = new Set([11 % 2 ** n]); while (s.size < M) s.add(Math.floor(r() * 2 ** n)); return s; };
    let marked = marks(), last = null;
    const TURN = "The first part turns the marked amplitude down (orange). In the plane, this is a reflection at the horizontal axis.", FLIP = "In the second part, all amplitudes are reflected at their mean. Since the marked one lies far below, it comes out far above.", MANY = "The two reflections together are a rotation. In each step, the arrow turns by the same angle towards the marked numbers.", OVER = "We've missed the best moment. The arrow keeps turning at the same speed, and the marked numbers become less likely again.";
    const plur = (s) => (M > 1 ? s.replace("the marked amplitude down", "the marked amplitudes down").replace("the marked one lies far below, it comes", "the marked ones lie far below, they come") : s);
    function say(t, half, k) {
      if (4 * M === 2 ** n && t === 1 && !half) return "With a quarter of the numbers marked, a single step takes the arrow exactly to the vertical axis. The measurement can't fail.";
      if (2 * M === 2 ** n) return t || half ? "With half of the numbers marked, their mean is always 0 after the first part. The search gets us nowhere, and a measurement is like tossing a coin." : "At the beginning, all amplitudes are equal. Here, half of the numbers are marked.";
      if (!t && !half) return "At the beginning, all amplitudes are equal. A measurement would rarely give us the marked number (orange).".replace("the marked number", M > 1 ? "a marked number" : "the marked number");
      if (!t || (t === 1 && !half && k)) return plur(half ? TURN : FLIP);
      return t + (half ? 1 : 0) > Math.round(best()) ? OVER : MANY;
    }
    const at = (t, half, k, ms) => ({ t, half, mean: half, say: say(t, half, k), ms });
    function film_() { const L = [at(0, false, 0, 3600)]; for (let t = 0; t < end(); t++) { const long = t === 0, ms = t < 3 ? 1300 : 800; L.push(at(t, true, 1, long ? 4200 : ms), at(t + 1, false, 1, long ? 5000 : t + 1 === Math.round(best()) ? 3000 : ms)); } return L; }
    function draw(f, instant) {
      const L = [], N = 2 ** n, text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), phi = angle(f.t, f.half), th = theta(), u = Math.cos(phi) / Math.sqrt(N - M), v = Math.sin(phi) / Math.sqrt(M), mean = ((N - M) * u + M * v) / N, sy = B.h * Math.min(3, Math.sqrt(M)), Y = (a) => B.y - sy * a, move = { time: 0.75, ease: "io" };
      // The amplitudes, up and down.
      const d = B.w / N, wide = Math.max(1.6, Math.min(26, d - (N > 64 ? 1 : N > 32 ? 1.6 : 3)));
      // A bar has a part above and one below the line, so that its end goes through 0 when it's reflected.
      const bar = (i, x, a, m, w) => { for (const up of [1, -1]) { const h = Math.max(0, up * a) * sy, was = (last && last.n === n ? up * (m ? last.v : last.u) : 0) > 1e-9, turns = !!last && last.n === n && (m ? last.v : last.u) * a < 0; L.push({ k: `b${i}${up > 0 ? "u" : "d"}`, t: "area", x: x - w / 2, y: up > 0 ? B.y - h : B.y, w, h: Math.max(h, 0.01), r: Math.min(3, w / 4), c: "bd-solid", tone: m ? "var(--vz-c0)" : "var(--vz-c5)", g: m && h > 1 ? 0.3 : 0, o: h > 0.2 || was ? 1 : 0, time: turns ? 0.4 : 0.75, delay: turns && !was && !instant ? 0.36 : 0, ease: turns ? (was ? "in" : "out") : "io" }); } };
      text("t0", B.x - 2, 14, `the amplitudes of ${N} numbers`, { c: "is-strong" });
      L.push({ k: "zero", t: "line", x: B.x - 2, y: B.y, x2: B.x + B.w + 2, y2: B.y, c: "is-axis" });
      range(N, (i) => { const m = marked.has(i), a = m ? v : u, x = B.x + (i + 0.5) * d; bar(i, x, a, m, wide); if (m) text(`m${i}`, x, B.y + (a >= 0 ? 13 : -13), String(i), { a: "middle", f: 11.5, c: "is-num is-c0 is-strong", o: N > 64 && M > 1 ? 0 : 1 }); });
      const show_ = f.half; L.push({ k: "mean", t: "line", x: B.x - 2, y: Y(mean), x2: B.x + B.w + 2, y2: Y(mean), c: "is-dash is-c3", w: 2, o: show_ ? 1 : 0, delay: show_ && !instant ? 0.7 : 0 }); text("meant", B.x + B.w, Y(mean) - 11, "mean", { a: "end", c: "is-c3 is-strong is-over", o: show_ ? 1 : 0, delay: show_ && !instant ? 0.7 : 0 });
      // The same state as an arrow.
      const p = (a, r = C.r) => [C.x + r * Math.cos(a), C.y - r * Math.sin(a)], [ax, ay] = p(phi), [sx, s_] = p(th, C.r + 12), [ox, oy] = p(th + Math.PI, C.r + 12), old = f.half ? angle(f.t, false) : f.t ? angle(f.t - 1, true) : phi, [gx, gy] = p(old);
      text("t1", small ? 8 : C.x - C.r - 62, small ? 272 : 14, small ? "the same state as an arrow" : "the same state as an arrow", { c: "is-strong" });
      L.push({ k: "ring", t: "dot", x: C.x, y: C.y, r: C.r, c: "is-hair is-line" }, { k: "axu", t: "line", x: C.x - C.r - 8, y: C.y, x2: C.x + C.r + 8, y2: C.y, c: f.half ? "is-c3" : "is-axis", w: f.half ? 2 : 1.2 }, { k: "axm", t: "line", x: C.x, y: C.y + C.r + 8, x2: C.x, y2: C.y - C.r - 8, c: "is-axis" }, { k: "first", t: "line", x: ox, y: oy, x2: sx, y2: s_, c: !f.half && f.t ? "is-c3" : "is-dash", w: !f.half && f.t ? 2 : 1.4 });
      text("axut", C.x + C.r + (small ? 10 : 14), C.y, "unmarked", { f: small ? 11 : 12 }); text("axmt", C.x, C.y - C.r - 17, "marked", { a: "middle", f: 12, c: "is-c0" });
      L.push({ k: "old", t: "line", x: C.x, y: C.y, x2: gx, y2: gy, c: "is-ghost", o: f.t || f.half ? 0.75 : 0 }, { k: "arrow", t: "line", x: C.x, y: C.y, x2: ax, y2: ay, head: 13, c: "is-cur is-bold", w: 3.4, g: 0.3, ...move }, { k: "tip", t: "line", x: ax, y: ay, x2: C.x, y2: ay, c: "is-dash is-c0", ...move });
      // The probability after each step.
      const T = end(), X = (t) => G.x + (G.w * (t + 0.25)) / (T + 0.5), P = (q) => G.y + G.h * (1 - q), fine = small ? 60 : 120, seen = f.half ? f.t : f.t;
      text("t2", G.x - (small ? 6 : 36), G.y - (small ? 46 : 24), small ? "probability of a" : `probability to measure a marked number`, { c: "is-strong" }); if (small) text("t2b", G.x - 6, G.y - 29, "marked number", { c: "is-strong" });
      (small ? [0, 1] : [0, 0.5, 1]).forEach((q) => { L.push({ k: `y${q}`, t: "line", x: G.x, y: P(q), x2: G.x + G.w, y2: P(q), c: q ? "is-hair is-grid" : "is-axis" }); text(`yt${q}`, G.x - 7, P(q), String(q), { a: "end", c: "is-tick", f: 11.5 }); });
      L.push(...curve("cu", range(fine + 1, (i) => { const t = -0.25 + ((T + 0.5) * i) / fine; return [X(t), P(Math.sin((2 * t + 1) * th) ** 2)]; }), "is-hair is-v", { tone: mix("var(--fg-mute)", 60), w: 1.4 }));
      range(T + 1, (t) => { const on = t <= seen, now = t === seen; if (T <= 12 || !(t % (small ? 4 : 2))) text(`xt${t}`, X(t), G.y + G.h + 14, String(t), { a: "middle", c: now ? "is-num is-strong" : "is-tick", f: 11.5 }); L.push({ k: `pt${t}`, t: "dot", x: X(t), y: P(prob(t)), r: now ? 5.4 : 4, c: on ? "is-f is-c0" : "is-line", o: on ? 1 : 0.4, g: now ? 0.3 : 0, delay: now && !instant && !f.half ? 0.5 : 0, time: 0.3 }); });
      text("xn", G.x + G.w, G.y + G.h + (small ? 31 : 14), "steps", { a: "end", f: 12, o: small ? 1 : 0 });
      board.draw(L, instant); last = { n, u, v };
      show([["steps", String(f.t)], ["probability", fixed(prob(f.t), 3)], ["angle of a step", nb(`${fixed((2 * th * 180) / Math.PI, 1)}\u00b0`)]]);
      ui.setCaption(f.say);
      goal.set(M); [...goal.el.querySelectorAll("button")].forEach((b, i) => (b.disabled = 2 * 2 ** i > N));
    }
    // The two parts as buttons. Each one undoes itself, so the same part twice goes back.
    const now = () => player.frames[player.i], one = (f) => ({ t: f.t, half: !f.half }), two = (f) => (f.half ? { t: f.t + 1, half: false } : f.t ? { t: f.t - 1, half: true } : { t: 0, half: false }), BACK = "The same reflection once more, and we're back where we were.";
    const free = (g, back) => ({ ...at(g.t, g.half, g.t < 2, 1300), ...(back ? { say: BACK } : {}) }), limit = (g) => g.t <= end() || (g.t === 0);
    const T = tools(ui), renew = () => { marked = marks(); change(player, film_()); };
    T.button("Part 1", () => { const f = now(); player.add([free(one(f), f.half)]); });
    T.button("Part 2", () => { const f = now(), g = two(f); if (limit(g)) player.add([free(g, !f.half)]); });
    T.button("Next step", () => { const f = now(), a = f.half ? f : one(f), b = two(a); if (limit(b)) player.add(f.half ? [free(b)] : [free(a), free(b)]); });
    T.toggle("Qubits", range(5, (i) => [i + 3, String(i + 3)]), n, (v) => { n = +v; while (2 * M > 2 ** n) M /= 2; renew(); });
    const goal = T.toggle("Marked", [1, 2, 4, 8].map((k) => [k, String(k)]), M, (v) => { M = +v; renew(); });
    player = story(fig, film_(), draw, 1300);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ search-work */
  /* The steps of Grover's algorithm, the calls of a simple loop, and the amplitudes that a simulation of Grover's algorithm changes. */
  register("search-work", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 536 : 392, F = small ? 12.5 : 13, LO = 4, HI = 40;
    let n = 20, player = null;
    const ui = frame(fig, { title: "Three ways to find a number" }), board = new Board(ui, W, H), show = facts(ui.stage);
    const steps = (q) => Math.max(1, Math.round((Math.PI / 4) * Math.sqrt(2 ** q))), KIND = [
      { name: "steps of a quantum computer", of: steps, line: (q) => (Math.PI / 4) * 2 ** (q / 2), hue: "is-c1", tone: "var(--vz-c1)" }, { name: "calls in a simple loop", of: (q) => 2 ** q, line: (q) => 2 ** q, hue: "is-c2", tone: "var(--vz-c2)" }, { name: "amplitudes in our simulation", of: (q) => steps(q) * 2 ** q, line: (q) => (Math.PI / 4) * 2 ** (1.5 * q), hue: "is-c5", tone: "var(--vz-c5)" }];
    const big = (v) => (v < 1e7 ? comma(v) : v < 1e9 ? `${comma(v / 1e6)} million` : v < 1e12 ? `${v < 1e10 ? fixed(v / 1e9, 1) : comma(v / 1e9)} billion` : v < 1e15 ? `${v < 1e13 ? fixed(v / 1e12, 1) : comma(v / 1e12)} trillion` : `${comma(v / 1e12)} trillion`);
    const G = small ? { x: 66, y: 34, w: 350, h: 236 } : { x: 74, y: 40, w: 424, h: 296 }, ax = chart({ k: "ax", x: G.x, y: G.y, w: G.w, h: G.h, xs: [LO, HI], ys: [1, 1e18], logy: true, xt: [4, 10, 20, 30, 40], yt: [1, 1e3, 1e6, 1e9, 1e12, 1e15], yf: (v) => ({ 1: "1", 1e3: "1,000", 1e6: "1 million", 1e9: "1 billion", 1e12: "1 trillion", 1e15: "" })[v], xname: "qubits" });
    const P = small ? { x: 12, y: 358, w: 404, d: 62 } : { x: 560, y: 86, w: 286, d: 88 };
    const SAY = { 10: "The lowest line counts the steps of a quantum computer. Nobody knows yet how long such a step will take, so this isn't a time.", 20: "A simple loop has more to do, but our simulation has even more. For every step of the quantum computer, it goes through all amplitudes.", 30: "Simulating the fast search (blue) is by far the slowest way to find the number. The lowest line only counts steps, and nobody knows yet how long one of them will take." };
    const own = () => (n <= 9 ? "With so few qubits, there's still room for all three numbers in a picture with a linear scale." : n < 14 ? "With a linear scale, our simulation leaves hardly any room for the other two." : "With a linear scale, only the simulation is left. The other two bars are much too short to be seen.");
    function draw(f, instant) {
      const L = [...ax.shapes], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), X = ax.X(n), most = KIND[2].of(n);
      KIND.forEach((q, i) => L.push(...curve(`l${i}`, [LO, 10, 16, 22, 28, 34, HI].map((v) => [ax.X(v), ax.Y(q.line(v))]), q.hue, { w: 2.6 })));
      L.push({ k: "now", t: "line", x: X, y: G.y - 6, x2: X, y2: G.y + G.h, c: "is-dash is-v", tone: "var(--fg-mute)", w: 1.5 }); text("nowt", X, G.y - 15, plural(n, "qubit"), { a: "middle", c: "is-strong" });
      KIND.forEach((q, i) => L.push({ k: `d${i}`, t: "dot", x: X, y: ax.Y(Math.max(1, q.of(n))), r: 5.6, c: `is-f ${q.hue}`, g: 0.28 }));
      range(HI - LO + 1, (i) => L.push({ k: `h${LO + i}`, t: "area", x: ax.X(LO + i) - G.w / 72, y: G.y - 8, w: G.w / 36, h: G.h + 8, r: 2, c: "is-soft is-pick", o: 0.01, say: plural(LO + i, "qubit") }));
      text("lin", P.x, P.y - 42, "the same with a linear scale", { c: "is-strong" });
      KIND.forEach((q, i) => { const y = P.y + i * P.d, v = q.of(n), w = (P.w * v) / most; text(`n${i}`, P.x, y, q.name, { c: q.hue }); L.push({ k: `r${i}`, t: "area", x: P.x, y: y + 12, w: P.w, h: 16, r: 4, c: "is-soft" }, { k: `b${i}`, t: "area", x: P.x, y: y + 12, w: Math.max(w, 0.01), h: 16, r: Math.min(4, w / 2), c: "bd-solid", tone: q.tone, o: w >= 0.3 ? 1 : 0 }); text(`v${i}`, small ? P.x + P.w : P.x, small ? y : y + 42, big(v), { a: small ? "end" : "start", c: "is-num is-strong" }); });
      board.draw(L, instant);
      show([["qubits", String(n)], ["numbers", big(2 ** n)]]);
      ui.setCaption(f.say || own());
    }
    const T = tools(ui), take = (v) => { n = v; slide.set(n); player.touched = true; player.pause(); draw({}, false); };
    const slide = T.slider("Qubits", { min: LO, max: HI, value: n }, take);
    player = film(fig, [10, 20, 30].map((q) => ({ q, say: SAY[q], hold: 6 })), 1000, (f, instant) => { n = f.q; slide.set(n); draw(f, instant); });
    board.pick((k) => take(+k.slice(1)));
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ qft-circuit */
  /* The quantum Fourier transform with 4 qubits as a circuit, the same as an FFT, and a state with a period. The places of the gates and
     the columns of the FFT have the same scale, so an H with its phases is above its stage. */
  register("qft-circuit", (fig) => {
    const n = 4, N = 16, small = narrow(fig), W = small ? 430 : 860, F = small ? 12.5 : 13, H = small ? 500 : 424;
    let view = "circuit", start = "wave", at = 3, q = 8, from = 0, player = null, shown = null;
    const ui = frame(fig, { title: "The Fourier transform as a circuit", tabs: [["circuit", "Gate by gate"], ["fft", "The FFT"], ["period", "A period"]], tab: view, onTab: (v) => { view = v; mode(); change(player, film_()); } });
    const board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board);
    const gates = (() => { const l = []; for (let t = n - 1; t >= 0; t--) { l.push(gate("H", GATE.H(), t, [], { stage: n - 1 - t })); for (let c = t - 1; c >= 0; c--) l.push(gate("P", GATE.phase(Math.PI / 2 ** (t - c)), t, [c], { stage: n - 1 - t, part: 2 ** (t - c) })); } for (const [a, b] of [[0, 3], [1, 2]]) for (const [c, t] of [[a, b], [b, a], [a, b]]) l.push(gate("X", GATE.X(), t, [c], { stage: n })); return l; })();
    const STAGES = range(n + 1, (s) => gates.filter((g) => g.stage === s)), ends = STAGES.reduce((l, s) => [...l, l[l.length - 1] + s.length], [0]);
    const initial = () => { const s = new Float64Array(2 * N); if (start === "wave") range(N, (x) => { const a = (2 * Math.PI * x * 3) / N; s[2 * x] = Math.cos(a) / 4; s[2 * x + 1] = Math.sin(a) / 4; }); else s[2 * at] = 1; return s; };
    const full = (s) => 1 / Math.sqrt(Math.max(...chances(s))), rev = (i) => sum(range(n, (b) => ((i >> b) & 1) << (n - 1 - b)));
    const C = small ? { x: 38, d: 24, y: 30, dy: 27, size: 18 } : { x: 70, d: 47, y: 34, dy: 30, size: 25 }, gx = (i) => C.x + (i + 0.5) * C.d, gy = (b) => C.y + b * C.dy;

    const SAY = {
      wave: ["At the beginning, the state is a wave. The hands turn by the same angle from each amplitude to the next, and all probabilities are equal.", "The `H` adds and subtracts the two halves of the state. For a wave, half of the results are zero.", "The phases turn the hands of the upper half, until the state is a shorter wave again.", "Each further `H` halves the number of amplitudes once more, and its phases prepare the next one.", "A single amplitude is left, but it's in the wrong place. The last gates reverse the order of the qubits, and with it the bits of the index."],
      one: ["At the beginning, there's a single amplitude. A measurement would always give us this number.", "The `H` divides the amplitude into two halves of the state.", "The phases turn the hands of the upper half. The angle depends on the lower bits of the index.", "Each further `H` doubles the number of amplitudes, and its phases turn some of them.", "All probabilities are equal now, but the hands aren't in the right order yet. The last gates reverse the order of the qubits, and with it the bits of the index."],
      fft: ["The same transform once more, now as an FFT. Every column has all 16 amplitudes, and the first one is the state at the beginning.", "An `H` with its phases is one stage. It connects pairs of amplitudes, and the distance between them becomes smaller from one stage to the next.", "The last gates don't calculate anything. They only bring the amplitudes into their usual order."],
    };
    function film_() {
      if (view === "period") return [{ view, q: 8, from: 0, say: "Only a few amplitudes aren't zero, and they all have the same distance. The transform turns this distance into the number of peaks.", hold: 5 }, ...[1, 2, 3].map((a) => ({ view, q: 8, from: a, say: "If we move the amplitudes to other places, only the hands of the result turn. No measurement can see this.", hold: a < 3 ? 1.6 : 3.4 })), ...[4, 16].map((v) => ({ view, q: v, from: 3 % v, say: "The transform turns the distance of the amplitudes into the number of peaks. This is how one can find a period.", hold: 3 })), { view, q: 10, from: 3, say: "Here the distance isn't a divisor of 64, meaning that the peaks would lie between two numbers. They become a little wider instead.", hold: 5 }, { view, q: 8, from: 3, say: "The transform turns the distance of the amplitudes into the number of peaks. Moving the amplitudes only turns the hands, and the probabilities stay the same.", hold: 5 }];
      let s = initial(); const L = [], states = [s]; gates.forEach((g) => { s = apply(s, g.m, g.t, g.mask); states.push(s); });
      if (view === "fft") return range(n + 2, (k) => ({ view, k, states, say: SAY.fft[k === 0 ? 0 : k <= n ? 1 : 2], hold: k === 0 || k === 1 || k > n ? 4.4 : 2.2 }));
      const say = SAY[start], of = (i) => { const g = gates[i]; return g.stage === n ? 4 : g.stage ? 3 : g.u === "H" ? 1 : 2; };
      return [{ view, i: -1, s: states[0], states, say: say[0], hold: 4.6 }, ...gates.map((g, i) => ({ view, i, s: states[i + 1], old: states[i], states, say: say[of(i)], hold: i === 0 || i === 1 || i === 4 ? 3.6 : g.stage === n ? (i === gates.length - 1 ? 5 : 1.5) : 1.5 }))];
    }
    // The circuit. `lit` says which gates are done, and `hot` which ones run now.
    function circuit(L, text, lit, hot) {
      range(n, (b) => { L.push({ k: `w${b}`, t: "line", x: C.x - 12, y: gy(b), x2: gx(15) + C.d / 2, y2: gy(b), c: "is-axis" }); text(`q${b}`, C.x - 20, gy(b) + 0.5, String(b), { a: "end", c: "is-code" }); });
      gates.forEach((g, i) => drawGate(L, `g${i}`, g, gx(i), gy, { size: C.size, r: small ? 4 : 5, c: hot(i) ? "is-f is-c5" : lit(i) ? "is-c5" : "", v: g.u, o: lit(i) || hot(i) ? 1 : 0.72, light: hot(i) ? 0.3 : 0 }));
      gates.forEach((g, i) => { if (g.part && !small) text(`a${i}`, gx(i), gy(g.t) + (g.t === 3 ? 18 : 15), `\u03c0/${g.part}`, { a: "middle", f: 11, o: hot(i) ? 1 : 0.65 }); });
    }
    function drawCircuit(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), { s, i } = f, g = gates[i], big = full(s), r = small ? 20 : 21, px = (x) => (small ? 28 + (x % 8) * 53.4 : 32 + x * 53), py = (x) => (small ? 232 + (x >> 3) * 104 : 262);
      circuit(L, text, (k) => k < i, (k) => k === i);
      text("t1", small ? 8 : 12, small ? 176 : 200, "the 16 amplitudes", { c: "is-strong" });
      dials.set(range(N, (x) => ({ k: x, x: px(x), y: py(x), r, re: s[2 * x] * big, im: s[2 * x + 1] * big, ...(g && g.part ? { turn: undefined } : {}) })), { instant, time: 0.8 });
      const p = chances(s), mark = (b) => (g && b === g.t ? `is-strong ${TARGET}` : g && g.c.includes(b) ? `is-strong ${CONTROL}` : "");
      range(N, (x) => { L.push(...index("i", x, n, px(x), py(x) + r + 14, mark, 12.5)); const h = (small ? 34 : 70) * p[x], y = py(x) + r + 26; L.push({ k: `b${x}`, t: "area", x: px(x) - 11, y, w: 22, h: Math.max(h, 0.01), r: 3, c: "bd-solid", tone: BAR, o: h > 0.2 ? 1 : 0 }, { k: `h${x}`, t: "area", x: px(x) - 25, y: py(x) - r - 4, w: 50, h: 2 * r + 30, r: 6, c: "is-soft is-pick", o: 0.01, say: `the amplitude ${x}` }); });
      text("t2", small ? 8 : 12, small ? 448 : 408, small ? "bars: the probabilities" : "The bars are the probabilities. You can click on an amplitude to begin with it.", { f: 12, c: "is-screen" });
      // The pairs of an H, and the places that an X exchanges.
      if (g && !g.diag && !small) range(N, (x) => { const y = x | (1 << g.t); if (x & (1 << g.t) || (x & g.mask) !== g.mask) return; const rise = 12 + 0.055 * (px(y) - px(x)); L.push({ k: `arc${g.t}-${x}`, t: "line", x: px(x), y: py(x) - r - 4, x2: px(y), y2: py(y) - r - 4, q: [(px(x) + px(y)) / 2, py(x) - r - 4 - 2 * rise], c: "is-c5", o: 0.8 }); });
      board.draw(L, instant);
      show([["gates", `${i + 1} of ${gates.length}`], ["amplitudes that aren't 0", String(p.filter((v) => v > 1e-9).length)]]);
    }
    function drawFFT(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), { k, states } = f, X = (c) => (c ? C.x + ends[c] * C.d : C.x - 4) + (small ? 2 : 0), top = small ? 156 : 172, Y = (i) => top + i * (small ? 20.6 : 16), r = small ? 7 : 7.2, D = [];
      circuit(L, text, (i) => gates[i].stage < k - 1, (i) => gates[i].stage === k - 1);
      range(n + 1, (s) => {                                                            // the lines between two columns
        const half = 1 << (n - 1 - s), on = s < k, hot = s === k - 1, more = { c: "is-v", tone: hot ? "var(--vz-c5)" : on ? mix("var(--vz-c5)", 55) : mix("var(--fg-mute)", 34), w: hot ? 1.7 : 1.1 };
        range(N, (i) => { const ends_ = s < n ? [i, i ^ half] : [rev(i)]; ends_.forEach((j, e) => L.push({ k: `l${s}-${i}-${e}`, t: "line", x: X(s) + r + 1, y: Y(i), x2: X(s + 1) - r - 1, y2: Y(j), ...more })); });
        L.push({ k: `s${s}`, t: "area", x: gx(ends[s]) - C.d / 2 + 2, y: C.y - 17, w: STAGES[s].length * C.d - 4, h: 3 * C.dy + 34, r: 8, c: "is-line is-c5", o: hot ? 1 : 0 });
      });
      range(n + 2, (c) => { const s = states[ends[c]], b = full(s); range(N, (i) => { const on = c <= k; if (on) D.push({ k: `${c}-${i}`, x: X(c), y: Y(i), r, re: s[2 * i] * b, im: s[2 * i + 1] * b, delay: c === k && !instant ? 0.35 : 0 }); else L.push({ k: `o${c}-${i}`, t: "dot", x: X(c), y: Y(i), r: 2.4, c: "is-soft" }); }); });
      dials.set(D, { instant });
      range(N, (i) => { text(`x${i}`, X(0) - r - 7, Y(i), String(i), { a: "end", f: 11, c: "is-tick" }); if (!small) text(`y${i}`, X(n + 1) + r + 7, Y(i), String(i), { f: 11, c: "is-tick" }); });
      board.draw(L, instant);
      show([["stages", `${Math.min(k, n)} of ${n}`], [small ? "distance" : "distance between the partners", k && k <= n ? String(1 << (n - k)) : "\u2013"]]);
    }
    /* A state with 64 amplitudes that isn't 0 at every q-th place, and its transform. */
    const M = 64;
    function transform(q, a) { const places = range(M).filter((x) => x >= a && (x - a) % q === 0), l = 1 / Math.sqrt(places.length), s = new Float64Array(2 * M); range(M, (y) => places.forEach((x) => { const t = (2 * Math.PI * x * y) / M; s[2 * y] += (l * Math.cos(t)) / 8; s[2 * y + 1] += (l * Math.sin(t)) / 8; })); return { places, l, s }; }
    function drawPeriod(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), { places, l, s } = transform(f.q, f.from), p = chances(s), top = Math.max(...p), set = new Set(places), d = small ? 6.45 : 13, x0 = small ? 9 : 14, X = (i) => x0 + (i + 0.5) * d, wide = d - (small ? 1.4 : 3), A = small ? { a: 96, b: 300, h: 62, hp: 112 } : { a: 104, b: 300, h: 66, hp: 118 };
      text("t1", x0, small ? 14 : 16, "64 amplitudes at the beginning", { c: "is-strong" }); text("t2", x0, A.b - A.hp - 26, "the probabilities after the transform", { c: "is-strong" });
      for (const [k, y] of [["za", A.a], ["zb", A.b]]) L.push({ k, t: "line", x: x0, y, x2: x0 + M * d, y2: y, c: "is-axis" });
      range(M, (i) => { const on = set.has(i), h = on ? A.h : 0, hp = (A.hp * p[i]) / top; L.push({ k: `a${i}`, t: "area", x: X(i) - wide / 2, y: A.a - h, w: wide, h: Math.max(h, 0.01), r: 2.5, c: "bd-solid", tone: "var(--vz-c5)", o: on ? 1 : 0 }, { k: `p${i}`, t: "area", x: X(i) - wide / 2, y: A.b - hp, w: wide, h: Math.max(hp, 0.01), r: 2.5, c: "bd-solid", tone: BAR, o: hp > 0.3 ? 1 : 0 }); });
      range(9, (j) => { const i = Math.min(63, 8 * j); for (const [k, y] of [["ta", A.a], ["tb", A.b]]) if (8 * j < M) text(`${k}${i}`, X(i), y + 13, String(i), { a: "middle", f: 11, c: "is-tick" }); });
      const big = 1 / Math.sqrt(top), hand = (i) => (small ? [16 + (i % 32) * 12.9, A.b + 66 + (i >> 5) * 30] : [X(i), A.b + 78]);
      text("t3", x0, A.b + 38, "the amplitudes after the transform", { c: "is-strong" });
      dials.set(range(M, (i) => { const [x, y] = hand(i); const on = p[i] > 1e-9; return { k: i, x, y, r: M % f.q ? (small ? 6 : 6.1) : on ? Math.min(small ? 13 : 19, (d * M) / f.q / (small ? 1 : 2) - 1.5) : 2, re: s[2 * i] * big, im: s[2 * i + 1] * big, o: on ? 1 : 0.35 }; }), { instant, time: 0.8 });
      board.draw(L, instant);
      show([["distance", String(f.q)], ["first place", String(f.from)], ["largest probability", fixed(top, 3)]]);
    }
    function draw(f, instant) {
      if (shown && shown !== f.view) dials.set([], { instant: true });
      shown = f.view; (f.view === "circuit" ? drawCircuit : f.view === "fft" ? drawFFT : drawPeriod)(f, instant); ui.setCaption(f.say);
      if (f.view === "period") { q = f.q; from = f.from; far.set(q); first.input.max = q - 1; first.set(from); }
    }
    const T = tools(ui), again = () => change(player, film_());
    const kind = T.toggle("Begin with", [["wave", "a wave"], ["one", "one amplitude"]], start, (v) => { start = v; again(); });
    const next = T.button("Next gate", () => { player.touched = true; player.pause(); player.go(player.i + 1 < player.frames.length ? player.i + 1 : 0); });
    const mine = (moved) => { player.touched = true; player.pause(); from = Math.min(from, q - 1); draw({ view, q, from, say: M % q ? "This distance isn't a divisor of 64, meaning that the peaks would lie between two numbers. They become a little wider instead." : moved ? "Moving the amplitudes only turns the hands of the result. The probabilities stay the same." : "The transform turns the distance of the amplitudes into the number of peaks." }, false); };
    const far = T.slider("Distance", { min: 2, max: 32, value: q }, (v) => { q = v; mine(false); }), first = T.slider("First place", { min: 0, max: q - 1, value: from }, (v) => { from = v; mine(true); });
    const mode = () => { kind.el.hidden = view === "period"; next.hidden = view !== "circuit"; far.el.hidden = first.el.hidden = view !== "period"; };
    mode();
    player = film(fig, film_(), 1000, draw);
    board.pick((k) => { if (view !== "circuit") return; at = +k.slice(1); start = "one"; kind.set("one"); again(); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ maxcut-qaoa */
  /* QAOA for a graph with 8 vertices. All 256 divisions are really in the state. A layer has two parts: a phase for each edge that is cut, and
     a rotation for each vertex. The map shows the expected cut for all angles of the last layer. */
  register("maxcut-qaoa", (fig) => {
    const small = narrow(fig), W = small ? 430 : 860, H = small ? 640 : 396, F = small ? 12.5 : 13, n = 8, N = 256, GRID = 40;
    const EDGES = [[0, 3], [1, 5], [0, 2], [3, 6], [5, 6], [1, 7], [4, 7], [1, 6], [0, 7], [3, 4], [2, 4], [2, 5]], cut = range(N, (z) => EDGES.filter(([a, b]) => ((z >> a) ^ (z >> b)) & 1).length), BEST = Math.max(...cut);
    const FOUND = { 1: [[0.598], [0.375]], 2: [[0.467, 0.85], [0.528, 0.291]], 3: [[0.451, 0.831, 1.018], [0.546, 0.423, 0.224]] };
    let gammas = [...FOUND[1][0]], betas = [...FOUND[1][1]], z0 = 0b01100011, player = null, trail = [];
    const ui = frame(fig, { title: "A cut from two angles" }), board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board), rand = rng(77);
    const begin_ = () => { const s = new Float64Array(2 * N); range(N, (z) => (s[2 * z] = 1 / 16)); return s; };
    const phases = (s, g) => { const r = Float64Array.from(s); for (let z = 0; z < N; z++) { const c = Math.cos(g * cut[z]), d = -Math.sin(g * cut[z]); r[2 * z] = s[2 * z] * c - s[2 * z + 1] * d; r[2 * z + 1] = s[2 * z] * d + s[2 * z + 1] * c; } return r; };
    // rotate_x(2 beta) on the vertex v, in place: cos and −i · sin
    const turn = (s, b, v) => { const c = Math.cos(b), d = Math.sin(b), half = 1 << v; for (let z = 0; z < N; z++) if (!(z & half)) { const i = 2 * z, j = 2 * (z | half), [p, q, x, y] = [s[i], s[i + 1], s[j], s[j + 1]]; s[i] = c * p + d * y; s[i + 1] = c * q - d * x; s[j] = c * x + d * q; s[j + 1] = c * y - d * p; } return s; };
    const layer = (s, g, b) => { const r = phases(s, g); for (let v = 0; v < n; v++) turn(r, b, v); return r; };
    const after = (gs, bs) => gs.reduce((s, g, l) => layer(s, g, bs[l]), begin_()), expect = (s) => { let e = 0; for (let z = 0; z < N; z++) e += (s[2 * z] ** 2 + s[2 * z + 1] ** 2) * cut[z]; return e; }, lucky = (s) => sum(range(N, (z) => (cut[z] === BEST ? s[2 * z] ** 2 + s[2 * z + 1] ** 2 : 0)));

    // The places: the graph as a ring, one column of points for each number of cut edges, and the map.
    const A = small ? { x: 104, y: 132, r: 80 } : { x: 124, y: 176, r: 92 }, RING = [0, 3, 4, 7, 1, 6, 5, 2], spot = range(n, (v) => { const a = -Math.PI / 2 + (2 * Math.PI * RING.indexOf(v)) / n; return [A.x + A.r * Math.cos(a), A.y + A.r * Math.sin(a)]; });
    const D = small ? { x: 10, w: 37.2, y: 594, p: 11.4, r: 5.2 } : { x: 268, w: 29.6, y: 318, p: 9.4, r: 4.4 }, order = (() => { const seen = Array(13).fill(0); return range(N, (z) => seen[cut[z]]++); })(), place = (z) => [D.x + cut[z] * D.w + D.w / 2 + ((order[z] % 3) - 1) * D.p, D.y - D.r - 2 - Math.floor(order[z] / 3) * D.p], X = (c) => D.x + (c + 0.5) * D.w;
    const K = small ? { x: 238, y: 52, s: 168 } : { x: 636, y: 66, s: 206 }, pitch = K.s / GRID, SHADES = 16, map = new Points(board, [K.x, K.y, K.s, K.s], { palette: [...range(SHADES, (i) => mix("var(--vz-c1)", 88 - (76 * i) / SHADES)), ...range(SHADES, (i) => mix("var(--vz-c2)", 12 + (76 * (i + 1)) / SHADES))], size: pitch - 0.5, arc: 0, under: true });
    const gAt = (u) => u * Math.PI, bAt = (v) => (v * Math.PI) / 2, onMap = (g, b) => [K.x + (K.s * g) / Math.PI, K.y + K.s - (K.s * b) / (Math.PI / 2)];
    let drawn = "";
    function paintMap() {
      const key = JSON.stringify([gammas.slice(0, -1), betas.slice(0, -1)]); if (key === drawn) return; drawn = key;
      const s0 = after(gammas.slice(0, -1), betas.slice(0, -1)), x = [], y = [], v = [];
      range(GRID, (i) => { const p = phases(s0, gAt((i + 0.5) / GRID)); range(GRID, (j) => { const s = Float64Array.from(p); for (let q = 0; q < n; q++) turn(s, bAt((j + 0.5) / GRID), q); x.push((i + 0.5) / GRID); y.push(1 - (j + 0.5) / GRID); v.push(expect(s)); }); });
      const lo = Math.min(...v), hi = Math.max(...v); map.set({ x, y, c: v.map((e) => (e < 6 ? Math.min(SHADES - 1, Math.floor((SHADES * (e - lo)) / (6 - lo + 1e-9))) : SHADES + Math.min(SHADES - 1, Math.floor((SHADES * (e - 6)) / (hi - 6 + 1e-9))))) }, { instant: true });
    }

    const SAY = { start: "Each point is one way to divide the graph, in the column for the number of edges that it cuts. At the beginning, all of them are equally likely.", phase: "The first part only turns the hands, a little further for every edge that is cut. No probability changes.", mix: "Now each vertex changes its side in turn, mixing the amplitudes of two divisions. With good angles, the ones that cut many edges grow.", end: "The expected cut (the line) has moved to the right. The map tells us what other angles would have given.", next: "The second layer does the same with two angles of its own, and most of the probability moves on to the best divisions.", };
    const state = (more) => ({ gammas: [...gammas], betas: [...betas], z: z0, ...more });
    function film_() {
      let s = begin_(); const L = [state({ s, say: SAY.start, ms: 5000 })];
      gammas.forEach((g, l) => { const say = l ? SAY.next.replace("second", ["", "second", "third"][l]) : null; s = phases(s, g); L.push(state({ s, part: "phase", g, l, say: say || SAY.phase, ms: l ? 1800 : 3600 })); range(n, (v) => { s = turn(Float64Array.from(s), betas[l], v); L.push(state({ s, part: "mix", v, l, say: say || SAY.mix, ms: l ? 450 : v ? 800 : 1800 })); }); });
      L.push(state({ s, part: "end", say: SAY.end, ms: 5000 }), measured(s));
      return L;
    }
    function measured(s) { const p = chances(s); let t = rand(), z = 0; while (z < N - 1 && (t -= p[z]) > 0) z++; const c = cut[z]; z0 = z; return state({ s, part: "measure", z, say: c === BEST ? "The measurement gives us a single division, and this one is as good as it gets. There's no better cut in this graph." : `The measurement gives us a single division. This one isn't the best, but we can simply prepare the state once more and measure again.`, ms: 4000 }); }
    function draw(f, instant) {
      const L = [], text = (k, x, y, s, m) => L.push({ k, t: "text", x, y, s, a: "start", f: F, ...m }), { s, z } = f, g = f.gammas.at(-1), b = f.betas.at(-1), top = Math.sqrt(Math.max(...chances(s))), side = (v) => (z >> v) & 1, E = expect(s);
      gammas = [...f.gammas]; betas = [...f.betas]; paintMap(); sg.set(g); sb.set(b); lay.set(gammas.length);
      // The graph with one division.
      text("t0", small ? 8 : 12, 14, "one of the divisions", { c: "is-strong" }); text("t0b", A.x, small ? 238 : 304, `it cuts ${cut[z]} of the ${EDGES.length} edges`, { a: "middle", f: 12.5 });
      EDGES.forEach(([p, q], i) => { const on = side(p) !== side(q); L.push({ k: `e${i}`, t: "line", x: spot[p][0], y: spot[p][1], x2: spot[q][0], y2: spot[q][1], c: on ? "is-cur" : "is-soft", w: on ? 3 : 1.4, o: on ? 1 : 0.75 }); });
      range(n, (v) => L.push({ k: `v${v}`, t: "dot", x: spot[v][0], y: spot[v][1], r: small ? 13 : 15, s: String(v), f: 13, c: `is-f ${side(v) ? "is-c0" : "is-c3"} is-pick`, say: `the vertex ${v}`, g: f.part === "mix" && f.v === v ? 0.3 : 0 }));
      if (f.part === "mix") L.push({ k: "ring", t: "dot", x: spot[f.v][0], y: spot[f.v][1], r: small ? 18 : 21, c: "is-line is-cur", w: 2 });
      // All divisions.
      text("t1", D.x, small ? 292 : 14, small ? "all 256 divisions" : "all 256 divisions, sorted by their cut", { c: "is-strong" }); L.push({ k: "base", t: "line", x: D.x, y: D.y, x2: D.x + 11 * D.w, y2: D.y, c: "is-axis" }); range(BEST + 1, (c) => text(`c${c}`, X(c), D.y + 14, String(c), { a: "middle", c: "is-tick", f: 12 })); text("xn", D.x + 11 * D.w, D.y + 32, "edges that are cut", { a: "end", f: 12 });
      dials.set(range(N, (q) => { const [x, y] = place(q); return { k: q, x, y, r: D.r, re: s[2 * q] / top, im: s[2 * q + 1] / top, ...(f.part === "phase" && !instant ? { turn: -f.g * cut[q] } : {}) }; }), { instant, time: f.part === "phase" ? (f.l ? 1.3 : 2.4) : f.part === "mix" ? (f.l ? 0.35 : 0.6) : f.fast ? 0.2 : 0.6 });
      const [mx, my] = place(z); L.push({ k: "me", t: "dot", x: mx, y: my, r: D.r + 2.6, c: "is-line is-cur", w: 2, g: f.part === "measure" ? 0.3 : 0 });
      if (f.part === "mix") { const [nx, ny] = place(z ^ (1 << f.v)); L.push({ k: "to", t: "line", x: mx, y: my, x2: nx, y2: ny, c: "is-cur", w: 2 }, { k: "you", t: "dot", x: nx, y: ny, r: D.r + 2.6, c: "is-line is-cur", w: 2 }); }
      const ex = X(E); L.push({ k: "ex", t: "line", x: ex, y: small ? 322 : 48, x2: ex, y2: D.y + 3, c: "is-c2", w: 2.4 }); text("ext", ex + (E > 7 ? -7 : 7), small ? 324 : 52, `expected cut ${fixed(E, 2)}`, { a: E > 7 ? "end" : "start", c: "is-c2 is-strong is-over" });
      for (let q = 0; q < N; q++) { const [x, y] = place(q); L.push({ k: `h${q}`, t: "dot", x, y, r: D.p / 2, c: "is-soft is-pick", o: 0.01, say: `a division that cuts ${cut[q]} edges` }); }
      // The map, with the angles of the last layer and the way of the search.
      text("t2", K.x - 2, 14, small ? "expected cut" : "the expected cut for all angles", { c: "is-strong" }); text("t2b", K.x - 2, small ? 31 : 33, gammas.length > 1 ? (small ? "last layer" : "of the last layer") : "", { f: 12 });
      text("g0", K.x, K.y + K.s + 15, "0", { a: "middle", c: "is-tick" }); text("g1", K.x + K.s, K.y + K.s + 15, "\u03c0", { a: "middle", c: "is-tick" }); text("gn", K.x + K.s / 2, K.y + K.s + 15, "\u03b3", { a: "middle", c: "is-strong", f: 15 }); text("b0", K.x - 8, K.y + K.s - 4, "0", { a: "end", c: "is-tick" }); text("b1", K.x - 8, K.y + 6, "\u03c0/2", { a: "end", c: "is-tick" }); text("bn", K.x - 8, K.y + K.s / 2, "\u03b2", { a: "end", c: "is-strong", f: 15 });
      const way = f.way || []; way.slice(1).forEach((p, i) => { const [x, y] = onMap(...way[i]), [x2, y2] = onMap(...p); L.push({ k: `y${i}`, t: "line", x, y, x2, y2, c: "is-v is-over", tone: "var(--fg)", w: 1.8 }); });
      const [px, py] = onMap(g, b); L.push({ k: "at", t: "dot", x: px, y: py, r: 7, c: "is-line is-cur", w: 2.6, time: f.fast ? 0.2 : 0.5 }, { k: "map", t: "area", x: K.x, y: K.y, w: K.s, h: K.s, r: 2, c: "is-soft is-grab", o: 0.01, say: "the two angles", grip: [px, py] });
      board.draw(L, instant);
      show([["expected cut", fixed(E, 2)], ["best cut", `${BEST} of ${EDGES.length}`], ["probability of a best cut", fixed(lucky(s), 3)]]);
      ui.setCaption(f.say);
    }
    const T = tools(ui), own = (E) => (E > 6.02 ? "With these angles, we get a better cut than by putting every vertex on a random side." : E < 5.98 ? "These angles do harm. The expected cut is smaller than for vertices on random sides." : "With these angles, we could as well put every vertex on a random side.");
    // The angles of the last layer. The figure shows the result at once.
    function set(g, b) { gammas[gammas.length - 1] = clamp(g, 0, Math.PI); betas[betas.length - 1] = clamp(b, 0, Math.PI / 2); player.touched = true; player.pause(); const s = after(gammas, betas); draw(state({ s, part: "end", say: own(expect(s)), fast: true }), false); }
    const sg = T.slider("\u03b3", { min: 0, max: 3.14, step: 0.01, value: gammas[0], format: (v) => fixed(v, 2) }, (v) => set(v, betas.at(-1))), sb = T.slider("\u03b2", { min: 0, max: 1.57, step: 0.01, value: betas[0], format: (v) => fixed(v, 2) }, (v) => set(gammas.at(-1), v));
    const lay = T.toggle("Layers", [[1, "1"], [2, "2"], [3, "3"]], 1, (v) => { [gammas, betas] = FOUND[+v].map((l) => [...l]); trail = []; change(player, film_()); });
    /* The search of the chapter: change one angle after the other by a small step, as long as this helps, and then make the step smaller. With
       a single layer, it begins at the present angles, or far away if they are the best ones already. */
    T.button("Look for the best angles", () => {
      const p = gammas.length, near = Math.hypot(gammas[0] - FOUND[1][0][0], betas[0] - FOUND[1][1][0]) < 0.06; let gs = p > 1 ? range(p, (l) => 0.4 + (0.5 * (l + 0.5)) / p) : near ? [0.12] : [...gammas], bs = p > 1 ? range(p, (l) => 0.6 - (0.4 * (l + 0.5)) / p) : near ? [0.08] : [...betas];
      const way = [], note = () => way.push([[...gs], [...bs]]); let best = expect(after(gs, bs)); note();
      for (let step = 0.1; step > 0.001; step /= 2) for (let better = true; better;) { better = false; for (const l of [gs, bs]) for (let i = 0; i < p; i++) for (const d of [step, -step]) { const old = l[i]; l[i] += d; const e = expect(after(gs, bs)); if (e > best + 1e-6) { best = e; better = true; note(); break; } l[i] = old; } }
      const frames = way.map(([g, b], i) => { const s = after(g, b); return { gammas: g, betas: b, z: z0, s, part: "end", fast: true, way: way.slice(0, i + 1).map(([x, y]) => [x.at(-1), y.at(-1)]), ms: 260, say: "The search changes one angle after the other by a small step, as long as the expected cut grows. Then it takes a smaller step." }; });
      frames[frames.length - 1].ms = 4000; player.add(frames);
    });
    T.button("Measure", () => { const f = player.frames[player.i], s = after(gammas, betas); player.add([{ ...measured(s), way: f.way }]); });
    player = story(fig, film_(), draw, 1500);
    board.pick((k) => { const f = player.frames[player.i]; player.touched = true; player.pause(); z0 = k[0] === "v" ? z0 ^ (1 << +k.slice(1)) : +k.slice(1); draw({ ...f, gammas: [...gammas], betas: [...betas], z: z0, part: "look", s: f.part === "mix" || f.part === "phase" ? f.s : after(gammas, betas), say: `This division cuts ${cut[z0] === BEST ? "as many edges as possible" : `${word(cut[z0])} ${cut[z0] === 1 ? "edge" : "edges"}`}. You can also click on a vertex to put it on the other side.` }, false); });
    board.drag((k, x, y) => { if (k === "map") set(((x - K.x) / K.s) * Math.PI, ((K.y + K.s - y) / K.s) * (Math.PI / 2)); });
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------- two-gpus */
  /* A state with 4 qubits on two GPUs. The highest bit of a place is the number of the GPU. Each amplitude keeps its key, so it really flies
     to its new place when two bits are exchanged. */
  register("two-gpus", (fig) => {
    const n = 4, N = 16, small = narrow(fig), W = small ? 430 : 860, H = small ? 588 : 432, F = small ? 12.5 : 13;
    let way = "late", player = null;
    const ui = frame(fig, { title: "Which qubit becomes global?" }), board = new Board(ui, W, H), show = facts(ui.stage), dials = new Dials(board);
    const gates = grid(2, 2, 4), first = (() => { const r = rng(8), s = new Float64Array(2 * N); range(N, (i) => { const a = 2 * Math.PI * r(), l = 0.15 + 0.2 * r(); s[2 * i] = l * Math.cos(a); s[2 * i + 1] = l * Math.sin(a); }); const k = Math.sqrt(sum(chances(s))); return s.map((v) => v / k); })();
    const groups = groupsOf(gates, 3, true, 0), WAYS = [["back", "back at once"], ["late", "needed the latest"], ["groups", "groups first"]];
    const order = (w) => (w === "groups" ? groups.flatMap((g, j) => g.taken.map((i) => ({ i, j }))) : gates.map((_, i) => ({ i, j: 0 })));
    const place = (i, pos) => sum(range(n, (q) => ((i >> q) & 1) << pos[q])), swapped = (pos, a, b) => { const p = [...pos]; [p[a], p[b]] = [p[b], p[a]]; return p; }, global = (pos) => pos.indexOf(n - 1);
    // The next gate after k that changes the qubit q. The best qubit to give away is the one that is changed again the latest.
    const nextUse = (list, k, q) => { const i = list.findIndex((x, l) => l > k && changes(gates[x.i]) === 1 << q); return i < 0 ? 1e9 : i; };
    const latest = (list, k, pos) => range(n).filter((q) => pos[q] < n - 1).reduce((a, q) => (nextUse(list, k, q) > nextUse(list, k, a) ? q : a));

    const SAY = {
      start: "A state with 4 qubits is divided between two GPUs. The highest bit of a place (yellow) is the number of the GPU.", local: "The target is local. Both GPUs have complete pairs, and each of them does the gate with its own half.", read: "This `Z` only reads the global qubit. No amplitude has to move, but only the GPU with the number 1 has something to do.", readLocal: "Both qubits of this `Z` are local, so each GPU changes the signs in its own half.",
      swap: "This gate changes the global qubit. We exchange it with a local one, and the amplitudes whose two bits are different fly to the other GPU.", then: "The qubit is local now, and the gate is an ordinary one. The table remembers which qubit is at which bit.",
      back: "Exchanging the qubits back at once keeps the usual order. However, the link is then needed twice for each of these gates.", late: "We give away the qubit that is changed again the latest. It can stay global for as long as possible.", groups: "Within a group (one colour), no gate changes the global qubit. An exchange is only needed between two groups.",
    };
    function plan(w) {
      const list = order(w), L = []; let pos = range(n), s = first, count = 0, seen = new Set(); const once = (k, a, b) => { if (seen.has(k)) return b; seen.add(k); return a; }, own = SAY[w];
      list.forEach(({ i, j }, k) => {
        const g = gates[i], G = global(pos), old = pos;
        const need = w === "groups" ? k === 0 || list[k - 1].j !== j ? groups[j].taken.some((x) => changes(gates[x]) === 1 << G) : false : changes(g) === 1 << G;
        if (need) { const all = w === "groups" ? range(n).filter((q) => q !== G && !groups[j].taken.some((x) => changes(gates[x]) === 1 << q)) : null, q = w === "groups" ? all[0] : w === "back" ? old.indexOf(n - 2) : latest(list, k, pos); pos = swapped(pos, G, q); count++; L.push({ k, i, j, phase: "swap", pair: [G, q], pos, s, count, say: once("swap", SAY.swap, own), hold: L.length < 12 ? 3.6 : 2.4 }); }
        const inner = pos; s = apply(s, g.m, g.t, g.mask); const reads = g.diag && qubitsOf(g).includes(global(pos));
        L.push({ k, i, j, phase: "gate", pos, s, count, say: need ? once("then", SAY.then, own) : seen.has("swap") ? own : g.diag ? (reads ? SAY.read : SAY.readLocal) : SAY.local, hold: need ? 2.2 : k === 0 ? 3.6 : g.diag && !seen.has("swap") ? 2.6 : 1.1 });
        if (need && w === "back") { pos = old; count++; L.push({ k, i, j, phase: "swap", pair: [G, inner.indexOf(n - 1)], pos, s, count, say: own, hold: 2.6 }); }
      });
      return L;
    }
    const PLANS = Object.fromEntries(WAYS.map(([w]) => [w, plan(w)])), total = (w) => PLANS[w][PLANS[w].length - 1].count;
    const END = { back: `Exchanging the qubits back at once is simple, but the link is needed twice for every gate that changes the global qubit.`, late: "If the qubit that is changed again the latest becomes global, we need fewer exchanges. The table remembers where each qubit is.", groups: "Dividing the gates into groups first saves most of the exchanges, since all gates of a group (one colour) are local." };
    const film_ = () => [{ k: -1, i: -1, j: 0, phase: "start", pos: range(n), s: first, count: 0, say: SAY.start, hold: 4.4 }, ...PLANS[way], { ...PLANS[way][PLANS[way].length - 1], k: gates.length, phase: "end", say: END[way], hold: 6 }];

    const C = small ? { x: 34, y: 26, d: 25, w: 54, box: 19 } : { x: 46, y: 28, d: 29, w: 54, box: 24 }, y = (q) => C.y + q * C.d;
    const X = (() => { const free = range(n, () => 0); return gates.map((g) => { const qs = qubitsOf(g), l = range(qs[qs.length - 1] - qs[0] + 1, (i) => qs[0] + i), at = Math.max(...l.map((q) => free[q])); l.forEach((q) => (free[q] = at + 1)); return C.x + (at + 0.5) * C.w; }); })();
    const B = small ? { x: 48, y: 186, d: 34, h: 28 } : { x: 484, y: 62, d: 38, h: 32 }, Q = small ? { x: 322, y: 160, d: 23, s: 9.5 } : { x: 750, y: 38, d: 29, s: 10.5 }, NAME = small ? 220 : 640;
    const R = small ? { w: 414, h: 138, x: [8, 8], y: [246, 446], row: 92, r: 18, p: 49, x0: 35 } : { w: 390, h: 214, x: [8, 462], y: [192, 192], row: 158, r: 19, p: 46.5, x0: 32 };
    const at = (p) => { const u = p >> 3, l = p & 7; return [R.x[u] + R.x0 + l * R.p, R.y[u] + R.row]; }, most = 0.62;
    function draw(f, instant) {
      const L = [], text = (k, x, yy, s, m) => L.push({ k, t: "text", x, y: yy, s, a: "start", f: F, ...m }), g = f.i >= 0 && f.phase !== "end" ? gates[f.i] : null, { pos, s } = f, swap_ = f.phase === "swap", run = f.phase === "gate", list = order(way), done = new Set(list.slice(0, f.phase === "end" ? gates.length : Math.max(0, f.k)).map((x) => x.i));
      // The circuit. With groups, each group has its colour.
      range(n, (q) => { const on = pos[q] === n - 1; L.push({ k: `w${q}`, t: "line", x: C.x - 6, y: y(q), x2: C.x + 7 * C.w + 4, y2: y(q), c: on ? TARGET : "is-axis", w: on ? 2.4 : 1 }); text(`q${q}`, C.x - 14, y(q) + 0.5, String(q), { a: "end", c: on ? `is-code ${TARGET} is-strong` : "is-code" }); });
      const hue = (i) => (way === "groups" ? HUE[groups.findIndex((x) => x.taken.includes(i))] : "is-c5");
      gates.forEach((x, i) => { const now = i === f.i && f.phase !== "end", on = done.has(i); drawGate(L, `g${i}`, x, X[i], y, { size: C.box, r: small ? 4 : 4.8, c: now ? `is-f ${hue(i)}` : on || way === "groups" ? hue(i) : "", o: now || on ? 1 : 0.6, light: now ? 0.3 : 0 }); });
      // The table: which qubit is at which bit?
      text("bt", small ? 8 : B.x - 18, B.y - (small ? 40 : 48), "the qubit at each bit", { c: "is-strong" });
      range(n, (b) => { const x = B.x + (n - 1 - b) * B.d + (b === n - 1 ? -10 : 0); L.push({ k: `bs${b}`, t: "area", x: x - B.d / 2 + 2, y: B.y - B.h / 2, w: B.d - 4, h: B.h, r: 6, c: b === n - 1 ? "is-line is-c3" : "is-soft" }); text(`bn${b}`, x, B.y - B.h / 2 - 9, String(b), { a: "middle", c: "is-tick", f: 11.5 }); });
      range(n, (q) => { const b = pos[q]; L.push({ k: `bq${q}`, t: "cell", x: B.x + (n - 1 - b) * B.d + (b === n - 1 ? -10 : 0), y: B.y, w: B.d - 10, h: B.h - 6, r: 5, s: String(q), f: 15, c: b === n - 1 ? "is-mono is-f is-c3" : "is-mono", hop: swap_ && f.pair.includes(q) ? (f.pair[0] === q ? 16 : -16) : 0 }); });
      text("bg", B.x - 10, B.y + B.h / 2 + 12, "GPU", { a: "middle", f: 11.5, c: TARGET }); text("bl", B.x + 2 * B.d, B.y + B.h / 2 + 12, "place in the GPU", { a: "middle", f: 11.5 });
      // One square for each exchange.
      text("ct", NAME, small ? Q.y - 14 : 14, "exchanges", { c: "is-strong" });
      WAYS.forEach(([w, name], r) => { const yy = Q.y + r * Q.d + (small ? 8 : 0), mine = w === way; text(`cn${r}`, NAME, yy, name, { f: small ? 11.5 : 12, c: mine ? "is-cur is-strong" : "" }); range(total(w), (i) => L.push({ k: `cs${r}-${i}`, t: "area", x: Q.x + (small ? 6 : 0) + i * (Q.s + 2.5), y: yy - Q.s / 2, w: Q.s, h: Q.s, r: 3, c: "bd-solid", tone: mine ? (i < f.count ? "var(--vz-c5)" : mix("var(--vz-c5)", 26)) : mix("var(--fg-mute)", 42), g: mine && swap_ && i === f.count - 1 ? 0.3 : 0 })); });
      // The two GPUs and the link between them.
      const reads = g && g.diag, idle = run && reads && qubitsOf(g).includes(global(pos));
      range(2, (u) => { L.push({ k: `gpu${u}`, t: "area", x: R.x[u], y: R.y[u], w: R.w, h: R.h, r: 12, c: "is-line", o: idle && !u ? 0.45 : 1 }); text(`gn${u}`, R.x[u] + 14, R.y[u] + 18, `GPU ${u}`, { c: "is-strong", o: idle && !u ? 0.5 : 1 }); if (idle && !u) text("idle", R.x[u] + R.w - 14, R.y[u] + 18, "has nothing to do", { a: "end", f: 12 }); });
      const K = small ? [R.x[0] + R.w / 2 - 74, R.y[0] + R.h, 148, R.y[1] - R.y[0] - R.h] : [R.x[0] + R.w, R.y[0] + R.row - 32, R.x[1] - R.x[0] - R.w, 64];
      L.push({ k: "link", t: "area", x: K[0], y: K[1], w: K[2], h: K[3], r: 2, c: swap_ ? "is-cur" : "is-soft", g: swap_ ? 0.3 : 0 }); text("linkt", K[0] + K[2] / 2, small ? K[1] + K[3] / 2 : K[1] - 11, "link", { a: "middle", f: 12, c: swap_ ? "is-cur is-strong" : "" });
      const look = (b) => (b === n - 1 ? `is-strong ${TARGET}` : "");
      range(N, (p) => { const [x, yy] = at(p); L.push(...index("p", p, n, x, yy + R.r + 14, look, small ? 11.5 : 12.5)); });
      const both = (p) => g && qubitsOf(g).every((q) => (p >> pos[q]) & 1), far = swap_ ? (i) => ((i >> f.pair[0]) & 1) !== ((i >> f.pair[1]) & 1) : () => false;
      dials.set(range(N, (i) => { const p = place(i, pos), [x, yy] = at(p), sign = run && reads && both(p); return { k: i, x, y: yy, r: R.r, re: s[2 * i] / most, im: s[2 * i + 1] / most, o: idle && p < 8 ? 0.4 : 1, g: sign ? 0.5 : 0, hop: far(i) ? (small ? 0 : p > 7 ? 13 : -13) : 0 }; }), { instant, time: swap_ ? 1.5 : 0.8 });
      if (run && !reads) { const b = pos[g.t], half = 1 << b; range(N, (p) => { if (p & half) return; const [x1, y1] = at(p), [x2] = at(p | half), top = y1 - R.r - 4, rise = 9 + 0.14 * (x2 - x1); L.push({ k: `a${b}-${p}`, t: "line", x: x1, y: top, x2, y2: top, q: [(x1 + x2) / 2, top - 2 * rise], c: "is-c5", w: 1.8 }); }); }
      board.draw(L, instant);
      show([["gates", `${f.phase === "end" ? gates.length : f.k + (run ? 1 : 0) < 0 ? 0 : f.k + (run ? 1 : 0)} of ${gates.length}`], ["exchanges", String(f.count)]]);
      ui.setCaption(f.say);
    }
    const T = tools(ui);
    T.toggle("The global qubit", [["back", "Exchange back at once"], ["late", "Needed the latest"], ["groups", "Groups first"]], way, (v) => { way = v; change(player, film_()); });
    T.button("Next gate", () => { const i = player.frames.findIndex((f, k) => k > player.i && (f.phase === "gate" || f.phase === "end")); player.touched = true; player.pause(); player.go(i < 0 ? 0 : i); });
    player = film(fig, film_(), 1000, draw);
    player.playWhenVisible();
  });
})();
