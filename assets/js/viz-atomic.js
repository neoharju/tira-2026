/* Figures for Part V, chapter 38: two store buffers, the arrow between two threads, the
   indexes of a ring, a queue whose cells know whose turn it is, a stack whose address
   comes back, the tree of all executions, work that is stolen, a deque with one owner,
   epochs, a leaf with a version, and the search for an order.
   Each figure runs a small model of the chapter. No number in them is a measurement. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame } = V;
  const { Board, Points, tools, rng, facts, plural, comma, range } = V.kit;
  const sum = (a) => a.reduce((s, v) => s + v, 0);

  // The first step of a kind gets a caption of its own. The state of a walk remembers which kinds have had theirs.
  const first = (s, what) => !(s.told ||= {})[what] && (s.told[what] = true);

  /* Threads that go on in any order. `step(state, who)` changes a copy of the present state, and returns false if this
     thread can't go on. The states are the frames of a player: a click cuts the path behind the present state and adds
     a new one. `run` plays an example, and `buttons` get grey while their thread can't go on. */
  function walk(fig, { start, step, draw, interval = 1500 }) {
    const buttons = [];
    const can = (s, who) => step(structuredClone(s), who) !== false;
    const player = new Player(fig, { frames: [start()], interval, apply: (s, i, instant) => { draw(s, i, instant); for (const [who, b] of buttons) b.disabled = !can(s, who); } });
    const put = (frames, keep) => { player.setFrames(frames, keep); player.bar.hidden = false; };
    return {
      player,
      button(tool, text, who) { const b = tool.button(text, () => this.go(who)); buttons.push([who, b]); return b; },
      go(who) {
        const s = structuredClone(player.frames[player.i]);
        if (step(s, who) === false) return;
        player.touched = true;
        put([...player.frames.slice(0, player.i + 1), s], true);
        player.go(player.frames.length - 1);
      },
      run(list, play = true) {
        const frames = [start()];
        for (const who of list) { const s = structuredClone(frames[frames.length - 1]); if (step(s, who) !== false) frames.push(s); }
        put(frames);
        if (play) player.play();
      },
    };
  }

  /* ============================================ how can both threads read 0? */
  register("store-buffer", (fig) => {
    const W = 872, H = 384, PW = 268, PX = { A: 16, B: W - 16 - PW }, LY = 84, LH = 36, SY = 218, MY = 334, MX = { x: 360, y: 536 }, RX = 304, TONE = { A: "is-c5", B: "is-c0" }, OTHER = { A: "B", B: "A" };
    let fences = "none", program = "puzzle", counts = null, fresh = false;
    const ui = frame(fig, { title: "Two cores and their store buffers" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const st = (v) => ({ op: "st", v, text: `${v} = 1` }), ld = (r, v) => ({ op: "ld", v, r, text: `${r} = ${v}` }), FENCE = { op: "fence", text: "full fence" };
    function prog(c) {
      if (program === "own") return c === "A" ? [st("x"), ld("a", "x")] : [ld("b", "x")];
      const f = fences === "both" || fences === c;
      return c === "A" ? [st("x"), ...(f ? [FENCE] : []), ld("a", "y")] : [st("y"), ...(f ? [FENCE] : []), ld("b", "x")];
    }
    const start = () => ({ pc: { A: 0, B: 0 }, buf: { A: null, B: null }, mem: { x: null, y: null }, reg: { a: null, b: null }, now: null, say: program === "own" ? "Core A writes `x` and then reads the same variable again, while core B only reads it. You decide which core goes on." : "Both variables are 0. Each core writes 1 into one of them and then reads the other one. You decide which core goes on." });
    function step(s, who) {
      const c = who.toUpperCase();
      if (who !== c) {   // the oldest store of this core goes to the memory
        const v = s.buf[c];
        if (!v) return false;
        s.mem[v] = c; s.buf[c] = null; s.now = { c, op: "drain", v };
        s.say = s.reg[OTHER[c].toLowerCase()] == null ? `The store of core ${c} reaches the memory, where core ${OTHER[c]} can see it from now on.`
          : first(s, "late") ? `The store of core ${c} reaches the memory, **too late** for core ${OTHER[c]}, which has already read \`${v}\`.` : `The store of core ${c} follows, which is too late as well.`;
      } else {
        const I = prog(c)[s.pc[c]];
        if (!I) return false;
        s.now = { c, op: I.op, v: I.v };
        if (I.op === "st") {
          const two = s.buf[OTHER[c]] && s.mem.x == null && s.mem.y == null;
          s.buf[c] = I.v;
          s.say = two ? `Core ${c} does the same with \`${I.v}\`. Both stores are waiting now, and the memory hasn't changed at all.` : `Core ${c} leaves its store in its **own buffer** and goes on with the next line. In memory, \`${I.v}\` is still 0.`;
        }
        else if (I.op === "fence") {
          const v = s.buf[c];
          if (v) { s.mem[v] = c; s.buf[c] = null; s.now.v = v; }
          s.say = v ? `The **full fence** makes core ${c} wait until its buffer is empty. By then, \`${v}\` is 1 in memory, where everyone can see it.` : `The buffer of core ${c} is already empty, and the fence has nothing to wait for.`;
        } else {
          const own = s.buf[c] === I.v, one = own || s.mem[I.v] != null;
          s.reg[I.r] = one ? 1 : 0; s.now.own = own;
          s.say = own ? `Core ${c} looks into its own buffer first and finds the 1 there. In memory, \`${I.v}\` is still 0.`
            : one ? `Core ${c} reads \`${I.v}\` from memory and gets 1.`
            : s.buf[OTHER[c]] === I.v ? `Core ${c} reads \`${I.v}\` from memory and gets 0. The 1 is still in the **buffer of core ${OTHER[c]}**, where only ${OTHER[c]} can see it.`
            : `Core ${c} reads \`${I.v}\` and gets 0, since core ${OTHER[c]} hasn't written anything yet.`;
        }
        s.pc[c]++;
      }
      const { a, b } = s.reg, both = a === 0 && b === 0;
      if (both && who === c) s.say = "**Both cores have read 0**, although no order of these lines allows it. A store was still waiting in its buffer when the other core read the memory.";
      return true;
    }
    // A thousand runs. In each step, one of the events that are possible now happens.
    function random() {
      const rand = rng(7), out = [0, 0, 0, 0];
      for (let r = 0; r < 1000; r++) {
        const s = start();
        for (;;) {
          const go = ["A", "B"].filter((c) => { const I = prog(c)[s.pc[c]]; return I && !(I.op === "fence" && s.buf[c]); }).concat(["A", "B"].filter((c) => s.buf[c]).map((c) => c.toLowerCase()));
          if (!go.length) break;
          step(s, go[Math.floor(rand() * go.length)]);
        }
        out[2 * s.reg.a + s.reg.b]++;
      }
      return out;
    }
    // Core B is the mirror image of core A: `in_` counts from the outer side of a core.
    const in_ = (c, d) => (c === "A" ? PX.A + d : PX.B + PW - d), slot = (c) => in_(c, PW - 74), line = (c, j) => [in_(c, 90), LY + (prog(c).length < 3 ? LH / 2 : 0) + j * LH], reg = (c) => [in_(c, PW - 46), LY + LH];
    function draw(s, _, instant) {
      const list = [], now = s.now || {}, both = s.reg.a === 0 && s.reg.b === 0;
      // The memory.
      list.push({ k: "mem", t: "area", x: MX.x - 62, y: MY - 34, w: MX.y - MX.x + 124, h: 68, r: 18, c: "is-soft" }, { k: "memn", t: "text", x: (MX.x + MX.y) / 2, y: MY, s: "memory", c: "is-strong", f: 13 });
      for (const v of ["x", "y"]) {
        if (program === "own" && v === "y") continue;
        list.push({ k: `mn${v}`, t: "text", x: MX[v] - 46, y: MY, s: v, c: "is-code", f: 14 }, { k: `ms${v}`, t: "cell", x: MX[v], y: MY, w: 74, h: 46, r: 12, c: "is-slot", z: 0 });
        if (s.mem[v] == null) list.push({ k: `m0${v}`, t: "cell", x: MX[v], y: MY, w: 66, h: 40, r: 10, s: "0", c: "", z: 0.3 });
      }
      for (const c of ["A", "B"]) {
        const x = PX[c], P = prog(c), [rx, ry] = reg(c), r = c.toLowerCase(), v = s.reg[r], sx = slot(c);
        list.push({ k: `p${c}`, t: "area", x, y: 34, w: PW, h: 158, r: 16, c: "is-soft" }, { k: `n${c}`, t: "text", x: in_(c, 16), y: 53, s: `core ${c}`, a: c === "A" ? "start" : "end", c: `is-strong ${TONE[c]}`, f: 14 });
        P.forEach((I, j) => { const [lx, ly] = line(c, j), next = j === s.pc[c]; list.push({ k: `i${c}${j}-${I.op}`, t: "cell", x: lx, y: ly, w: 148, h: 28, r: 8, s: I.text, c: `is-mono ${next ? `${TONE[c]} is-pick` : "is-slot"}`, o: j < s.pc[c] ? 0.55 : 1, g: next ? 0.35 : 0, z: next ? 0.4 : 0.1 }); });
        list.push({ k: `rn${c}`, t: "text", x: rx, y: ry - 34, s: r, c: "is-code", f: 13.5 }, { k: `r${c}`, t: "cell", x: rx, y: ry, w: 56, h: 42, r: 10, c: "is-slot", z: 0 });
        // The store buffer, and its way down to the memory.
        const side = c === "A" ? -1 : 1, down = now.c === c && (now.op === "drain" || (now.op === "fence" && now.v));
        list.push({ k: `w${c}`, t: "path", d: `M${sx} ${SY + 18}C${sx} ${MY} ${sx} ${MY} ${(c === "A" ? MX.x - 62 : MX.y + 62)} ${MY}`, c: down ? `${TONE[c]} is-bold` : "is-hair", g: down ? 0.8 : 0 });
        list.push({ k: `bt${c}`, t: "text", x: in_(c, 16), y: SY, s: "store buffer", a: c === "A" ? "start" : "end", c: "is-strong", f: 13 }, { k: `b${c}`, t: "cell", x: sx, y: SY, w: 112, h: 36, r: 11, c: "is-slot", z: 0 });
        const mine = s.buf[c], done = Object.keys(s.mem).find((q) => s.mem[q] === c);
        if (mine) list.push({ k: `st${c}`, t: "cell", x: sx, y: SY, w: 92, h: 27, r: 8, s: `${mine} = 1`, c: `is-mono is-f ${TONE[c]} is-pick`, g: 0.55, z: 0.7, start: line(c, 0), hop: 8 });
        if (done) list.push({ k: `st${c}`, t: "cell", x: MX[done], y: MY, w: 66, h: 40, r: 10, s: "1", c: `is-f ${TONE[c]}`, g: now.op === "drain" || now.op === "fence" ? (now.v === done ? 0.9 : 0) : 0, z: 0.7 });
        if (v != null) {
          const from = now.op === "ld" && now.c === c ? (now.own ? [sx, SY] : [MX[now.v], MY]) : null;
          list.push({ k: `v${c}`, t: "cell", x: rx, y: ry, w: 48, h: 34, r: 8, s: v, c: both ? "is-bad is-f" : v ? `is-f ${TONE[now.own || (program === "own" && c === "A") ? c : OTHER[c]]}` : "", g: both ? 0.9 : from ? 0.5 : 0, z: 1, ...(from ? { start: from, hop: 14 } : {}) });
          if (from) list.push({ k: `rd${c}`, t: "line", x: from[0], y: from[1] - (now.own ? 20 : 25), x2: rx, y2: ry + 25, q: now.own ? [rx + side * 4, SY - 40] : [rx - side * 52, 245], c: `is-dash ${both ? "is-bad" : TONE[c]}`, head: 8, g: 0.3 });
        }
      }
      // The four results.
      const top = counts ? Math.max(...counts) : 1, res = s.reg.a != null && s.reg.b != null ? 2 * s.reg.a + s.reg.b : -1;
      list.push({ k: "tn", t: "text", x: W / 2, y: 53, s: counts ? "1,000 random orders" : "the four results", c: "is-strong", f: 13 });
      range(4).forEach((i) => {
        const y = 84 + i * 34, bad = i === 0, n = counts ? counts[i] : 0;
        list.push({ k: `h${i}`, t: "area", x: RX, y: y - 15, w: W - 2 * RX, h: 30, r: 10, c: i === res ? (bad ? "is-bad" : "is-cur") : "is-soft", o: i === res ? 1 : 0.45 }, { k: `ht${i}`, t: "text", x: RX + 12, y, s: `a = ${i >> 1}, b = ${i & 1}`, a: "start", c: `is-code ${bad ? "is-bad" : ""}`, f: 12.5 });
        list.push({ k: `hb${i}`, t: "area", x: RX + 108, y: y - 5, w: Math.max(0.5, (100 * n) / top), h: 10, r: 5, c: `bd-solid ${bad ? "is-bad" : "is-c7"}`, o: n ? 1 : 0, ...(fresh ? { time: 1.1, ease: "out", start: [RX + 108, y - 5, 0.5, 10] } : {}) });
        list.push({ k: `hn${i}`, t: "text", x: W - RX - 10, y, s: counts ? n : "–", a: "end", c: "is-num", f: 12.5 });
      });
      fresh = false;
      board.draw(list, instant);
      ui.setCaption(s.say);
    }
    const w = walk(fig, { start, step, draw });
    const example = () => (program === "own" ? ["A", "A", "B", "a"] : fences === "A" ? ["B", "B", "A", "A", "A", "b"] : fences === "both" ? ["A", "B", "A", "B", "A", "B"] : ["A", "B", "A", "B", "a", "b"]);
    board.pick((key) => { if (key.startsWith("st")) w.go(key[2].toLowerCase()); else if (key[0] === "i") w.go(key[1]); });
    const tool = tools(ui);
    w.button(tool, "Core A goes on", "A"); w.button(tool, "Core B goes on", "B");
    w.button(tool, "The store of A leaves", "a"); w.button(tool, "The store of B leaves", "b");
    tool.button("1,000 random orders", () => {
      counts = random(); fresh = true;
      w.player.pause(); draw(w.player.frames[w.player.i], 0, false);
      ui.setCaption(program === "own" ? "Core A reads 1 in all of the orders, since it looks into its own buffer first. (These orders are random, and a real CPU gives us other numbers.)" : counts[0] ? `Both cores read 0 in ${comma(counts[0])} of the 1,000 orders. (These orders are random, and a real CPU gives us other numbers.)` : "With a full fence in **both** cores, the two zeros never appear.");
    });
    const change = () => { counts = null; w.run(example()); };
    tool.toggle("Full fence", [["none", "none"], ["both", "in both cores"], ["A", "only in core A"]], fences, (v) => { fences = v; program = "puzzle"; P.set("puzzle"); change(); });
    const P = tool.toggle("Program", [["puzzle", "the puzzle"], ["own", "a core reads its own store"]], program, (v) => { program = v; change(); });
    w.run(example(), false);
    w.player.playWhenVisible();
  });

  /* ============================================ what does the consumer know? */
  register("happens-before", (fig) => {
    const W = 872, H = 404, TOP = 62, END = 384, BH = 40;
    let three = false, rel = true, acq = true, loadY = 232;
    const ui = frame(fig, { title: "What one thread knows about another" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    /* The events of all threads, in the order of the time. */
    function events() {
      const word = (on, a) => (on ? a : "relaxed");
      if (three) return [
        { k: "w", c: "A", y: 96, s: "value = 42" }, { k: "s1", c: "A", y: 154, s: `f.store(true, ${word(rel, "release")})` }, { k: "l1", c: "B", y: 196, s: `f.load(${word(acq, "acquire")})`, got: "true" },
        { k: "s2", c: "B", y: 252, s: "g.store(true, release)" }, { k: "l2", c: "C", y: 294, s: "g.load(acquire)", got: "true" }, { k: "r", c: "C", y: 354, s: "read value" }];
      const late = loadY > 178, y = Math.max(92, Math.min(276, loadY));
      return [{ k: "w", c: "A", y: 100, s: "value = 42" }, { k: "s1", c: "A", y: 178, s: `ready.store(true, ${word(rel, "release")})` }, { k: "l1", c: "B", y, s: `ready.load(${word(acq, "acquire")})`, got: late ? "true" : "false" }, { k: "r", c: "B", y: y + 74, s: late ? "read value" : "don't read value", off: !late }].sort((a, b) => a.y - b.y);
    }
    const X = () => (three ? { A: 158, B: 436, C: 714 } : { A: 226, B: 626 }), WIDE = () => (three ? 226 : 268);
    function draw(f, _, instant) {
      const E = events(), at = (k) => E.findIndex((e) => e.k === k), ev = (k) => E.find((e) => e.k === k), done = (k) => at(k) < f, x = X(), bw = WIDE(), list = [];
      const late = three || loadY > 178, sync = late && rel && acq, race = late && !sync && done("r"), last = three ? "C" : "B";
      const NAMES = three ? { A: "thread A", B: "thread B", C: "thread C" } : { A: "producer", B: "consumer" };
      // What is known: everything above the store, and everything below the load that reads its value.
      if (sync && done("l1")) {
        const s1 = ev("s1").y, l1 = ev("l1").y;
        list.push({ k: "ka", t: "area", x: x.A - bw / 2 - 14, y: TOP + 6, w: bw + 28, h: s1 - TOP + 22, r: 18, c: "is-ok", time: 0.5, o: 0.9 });
        list.push({ k: "kb", t: "area", x: x.B - bw / 2 - 14, y: l1 - 28, w: bw + 28, h: (three && done("s2") ? ev("s2").y + 28 : END) - l1 + (three && done("s2") ? 28 : 22), r: 18, c: "is-ok", start: [x.B - bw / 2 - 14, l1 - 28, bw + 28, 20], time: 0.5, o: 0.9 });
      }
      if (three && done("l2") && sync) list.push({ k: "kc", t: "area", x: x.C - bw / 2 - 14, y: ev("l2").y - 28, w: bw + 28, h: END - ev("l2").y + 26, r: 18, c: "is-ok", start: [x.C - bw / 2 - 14, ev("l2").y - 28, bw + 28, 20], time: 0.5, o: 0.9 });
      Object.keys(x).forEach((c) => list.push({ k: `n${c}`, t: "text", x: x[c], y: 34, s: NAMES[c], c: "is-strong", f: 14 }, { k: `t${c}`, t: "line", x: x[c], y: TOP - 8, x2: x[c], y2: END + 12, c: "is-axis", head: 8 }));
      list.push({ k: "time", t: "text", x: x.A - 12, y: END + 8, s: "time", a: "end" });
      // An arrow from a store to the load that has read it.
      const arrow = (k, a, b, on) => { const p = ev(a), q = ev(b); list.push({ k, t: "line", x: x[p.c] + bw / 2 + 3, y: p.y, x2: x[q.c] - bw / 2 - 5, y2: q.y, q: [(x[p.c] + x[q.c]) / 2, p.y + (q.y - p.y) * 0.2], c: on ? "is-ok is-bold" : "is-c7 is-dash", head: 10, g: on ? 0.9 : 0, start: [x[p.c] + bw / 2 + 3, p.y], time: 0.5, ease: "out" }); };
      if (late && done("l1")) arrow("a1", "s1", "l1", sync);
      if (three && done("l2")) arrow("a2", "s2", "l2", true);
      E.forEach((e, i) => {
        const now = i === f - 1, on = i < f, bad = race && (e.k === "w" || e.k === "r"), c = e.off ? "is-ghost" : bad ? "is-bad" : !on ? "is-slot" : e.k === "r" && sync ? "is-ok" : e.k === "w" && sync && done("l1") ? "is-ok" : "is-c5";
        list.push({ k: e.k, t: "cell", x: x[e.c], y: e.y, w: bw, h: BH, r: 11, s: e.s, c: `is-mono ${c} ${!three && e.k === "l1" ? "is-grab" : ""}`, g: bad ? 0.7 : now && !e.off ? 0.5 : 0, z: now ? 0.7 : 0.35, o: on || e.k === "l1" ? 1 : 0.8 });
        const out = e.k === "r" ? (e.off ? "" : race ? "42 or 0" : "42") : e.got;
        if (on && out) list.push({ k: `o${e.k}`, t: "cell", x: x[e.c] + bw / 2 - 4, y: e.y - BH / 2, w: out.length * 9 + 20, h: 25, r: 12, s: out, c: `is-f ${bad ? "is-bad" : out === "false" ? "is-c7" : e.k === "r" ? "is-ok" : "is-c5"}`, g: now ? 0.6 : 0, z: 1 });
      });
      if (race) { const p = ev("w"), q = ev("r"); list.push({ k: "race", t: "line", x: x.A - bw / 2 - 2, y: p.y + 8, x2: x[last] - bw / 2 + 24, y2: q.y + BH / 2 + 2, q: [x.A - bw / 2 - 40, q.y + 30], c: "is-bad is-dash", start: [x.A - bw / 2 - 2, p.y + 8], time: 0.6 }, { k: "racet", t: "text", x: three ? 296 : 330, y: q.y - (three ? 24 : 15), s: "a data race", c: "is-bad", f: 14 }); }
      board.draw(list, instant);
      ui.setCaption(say(f));
    }
    function say(f) {
      const E = events(), done = (k) => E.findIndex((e) => e.k === k) < f, late = three || loadY > 178, sync = late && rel && acq;
      if (!f) return three ? "Thread A sends a flag to B, which then sends another one to C. The buttons change the store of A and the load of B." : "The producer writes a value and then sets a flag. If the consumer finds the flag set, it reads the value. (You can drag the load up and down.)";
      if (!done("l1")) return `${three ? "Thread A" : "The producer"} writes the value before it sets the flag. So far, nobody else knows about this.`;
      if (!late) return "**The load comes too early.** It reads `false`, and the consumer leaves the value alone. There's only an arrow if the load reads the `true` that the producer has stored.";
      if (three && done("r")) return sync ? "The two arrows form a **chain**. C knows what A has written, although these two threads never use the same flag."
        : `The chain is **broken**, because ${rel ? "the load of B" : "the store of A"} is relaxed. C knows what B has done, but not what A has done. The write and the read of \`value\` have no order.`;
      if (three) return sync ? "B has read the flag, and the store of A **synchronizes with** this load. B now knows everything that A did before the store."
        : `B has read the flag. However, since ${!rel && !acq ? "both operations are" : rel ? "its load is" : "the store of A is"} relaxed, this tells B nothing else about A.`;
      return sync ? "The load has read the `true` of the release store. Everything above this store **happens before** everything below the load, and the consumer can only read 42."
        : `The load has read \`true\`, but ${!rel && !acq ? "both operations are" : rel ? "the load is" : "the store is"} relaxed. **Nothing orders** the write and the read of \`value\`, which is a data race.`;
    }
    const frames = () => range(events().length + 1);
    const player = new Player(fig, { frames: frames(), interval: 1250, say, apply: draw });
    const show = () => { player.touched = true; player.pause(); player.frames = frames(); player.i = player.frames.length - 1; draw(player.i, 0, false); player.go(player.i); };
    const tool = tools(ui);
    tool.toggle("Threads", [["2", "two"], ["3", "three"]], "2", (v) => { three = v === "3"; player.setFrames(frames()); player.play(); });
    tool.toggle("Store", [["release", "release"], ["relaxed", "relaxed"]], "release", (v) => { rel = v === "release"; show(); });
    tool.toggle("Load", [["acquire", "acquire"], ["relaxed", "relaxed"]], "acquire", (v) => { acq = v === "acquire"; show(); });
    board.drag((key, x, y, phase) => { if (three) return; loadY = phase === "end" ? (loadY > 178 ? Math.max(232, Math.min(276, loadY)) : 118) : y; show(); });
    player.playWhenVisible();
  });

  /* ============================================ what does a copy of the other index save? */
  register("ring-indexes", (fig) => {
    const W = 872, H = 402, N = 64, CX = 176, CY = 152, R = 98, HOME = { P: 500, C: 752 }, YL = { P: 104, C: 182 }, BY = 348, TONE = { P: "is-c5", C: "is-c0" };
    let cap = 8, copies = true, pace = "same", film;
    const ui = frame(fig, { title: "Looks at the index of the other side" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    /* Both sides at work. Each of the two indexes has its own cache line, and `at` says which core used the line last. */
    function simulate() {
      const s = { head: 0, tail: cap / 2, seenHead: 0, seenTail: cap / 2, at: { P: "P", C: "C" }, looks: { P: 0, C: 0 }, moves: 0, ops: { P: [], C: [] }, got: 0, sent: 0, now: null }, out = [{ ...structuredClone(s), hold: 7 }], told = new Set();
      const use = (line, who) => { if (s.at[line] !== who) { s.at[line] = who; s.moves++; } };
      const order = pace === "P" ? ["P", "P", "C"] : pace === "C" ? ["P", "C", "C"] : ["P", "C"];
      for (let i = 0; s.got < N && i < 400; i++) {
        const who = order[i % order.length], push = who === "P";
        if (push && s.sent >= N) continue;
        let look = !copies;
        if (copies && (push ? s.tail - s.seenHead === cap : s.head === s.seenTail)) look = true;
        use(who, who);
        if (look) { use(push ? "C" : "P", who); if (push) s.seenHead = s.head; else s.seenTail = s.tail; s.looks[who]++; }
        const ok = push ? s.tail - s.seenHead < cap : s.head < s.seenTail;
        if (ok) { if (push) { s.tail++; s.sent++; } else { s.head++; s.got++; } }
        s.ops[who].push({ look, ok });
        // The first look of each side, and the first one that finds nothing, get a caption of their own and stay longer.
        const news = !ok ? `${who} failed` : look && copies ? `${who} looked` : "", first = news && !told.has(news);
        if (first) told.add(news);
        s.now = { who, look, ok, first };
        out.push({ ...structuredClone(s), ...(first ? { hold: 7 } : {}) });
      }
      return out;
    }
    const angle = (i) => 2 * Math.PI * ((i % cap) / cap) - Math.PI / 2, spot = (i, r) => [CX + r * Math.cos(angle(i)), CY + r * Math.sin(angle(i))];
    function draw(s, _, instant) {
      const list = [], live = !instant && player && player.playing, glide = live ? { time: 0.2, ease: "out" } : {}, size = cap > 16 ? 16 : cap > 8 ? 30 : 44, now = s.now || {};
      // The ring.
      range(cap).forEach((i) => { const [x, y] = spot(i, R); list.push({ k: `s${i}`, t: "cell", x, y, w: size, h: size, r: size / 3.4, c: "is-slot", z: 0 }); });
      for (let i = s.head; i < s.tail; i++) { const [x, y] = spot(i, R), fresh = now.who === "P" && now.ok && i === s.tail - 1; list.push({ k: `v${i}`, t: "cell", x, y, w: size - 7, h: size - 7, r: size / 4, s: cap > 16 ? "" : i + 1, f: cap > 8 ? 11 : 13, c: `is-f ${TONE.P}`, o: 0.9, g: fresh ? 0.6 : 0, z: 0.5, start: spot(i, R + 46), ...glide }); }
      if (now.who === "C" && now.ok) { const i = s.head - 1, [x, y] = spot(i, R - 48); list.push({ k: `v${i}`, t: "cell", x, y, w: size - 12, h: size - 12, r: size / 4, s: cap > 16 ? "" : i + 1, f: 11, c: `is-f ${TONE.C}`, o: 0, ...glide }); }
      const [tx, ty] = spot(s.tail, R + size / 2 + 18), [hx, hy] = spot(s.head, R - size / 2 - 17);
      list.push({ k: "tail", t: "cell", x: tx, y: ty, w: 40, h: 22, r: 11, s: "tail", f: 12, c: `is-f ${TONE.P}`, g: 0.3, z: 0.9, ...glide }, { k: "head", t: "cell", x: hx, y: hy, w: 42, h: 22, r: 11, s: "head", f: 12, c: `is-f ${TONE.C}`, g: 0.3, z: 0.9, ...glide });
      list.push({ k: "full", t: "text", x: CX, y: CY - 8, s: `${s.tail - s.head} of ${cap}`, c: "is-num", f: 15 }, { k: "full2", t: "text", x: CX, y: CY + 11, s: "are full", f: 12 });
      // The two cores and the two cache lines.
      for (const c of ["P", "C"]) list.push({ k: `core${c}`, t: "area", x: HOME[c] - 108, y: 24, w: 216, h: 208, r: 18, c: now.who === c ? TONE[c] : "is-soft", ...glide }, { k: `cn${c}`, t: "text", x: HOME[c], y: 46, s: `core of the ${c === "P" ? "producer" : "consumer"}`, c: `is-strong ${TONE[c]}`, f: 13 });
      const lines = { P: [["tail", s.tail], ["seen head", s.seenHead]], C: [["head", s.head], ["seen tail", s.seenTail]] };
      for (const l of ["P", "C"]) {
        const x = HOME[s.at[l]], y = YL[l], away = s.at[l] !== l;
        list.push({ k: `l${l}`, t: "cell", x, y, w: 184, h: 52, r: 12, c: TONE[l], g: away ? 0.8 : 0, z: 0.4, ...glide });
        lines[l].forEach(([name, v], j) => { if (j && !copies) return; const at = copies ? x - 45 + j * 90 : x; list.push({ k: `ln${l}${j}`, t: "text", x: at, y: y - 12, s: name, f: 11.5, c: "is-code", ...glide }, { k: `lv${l}${j}`, t: "text", x: at, y: y + 10, s: v, c: `is-num ${j ? "" : TONE[l]}`, f: 15, ...glide }); });
      }
      list.push({ k: "ln", t: "text", x: (HOME.P + HOME.C) / 2, y: 250, s: "the two cache lines, each on the core that used it last", f: 12.5 });
      // Each operation as a tile: it shines if it had to look at the other index.
      const most = Math.max(film[film.length - 1].ops.P.length, film[film.length - 1].ops.C.length), X0 = 118, dx = (W - 24 - X0) / most;
      ["P", "C"].forEach((c, r) => {
        const y = BY + r * 34;
        list.push({ k: `on${c}`, t: "text", x: X0 - 14, y, s: c === "P" ? "producer" : "consumer", a: "end", c: `is-strong ${TONE[c]}`, f: 13 });
        range(film[film.length - 1].ops[c].length).forEach((i) => { const o = s.ops[c][i]; list.push({ k: `o${c}${i}`, t: "cell", x: X0 + (i + 0.5) * dx, y, w: Math.max(3, dx - 2.4), h: 24, r: Math.min(4, dx / 3), c: o && o.look ? `is-f ${TONE[c]} bd-flat` : "is-slot bd-flat", o: o ? 1 : 0.35, g: o && o.look ? 0.4 : 0, z: o && o.look ? 0.5 : 0.1, ...glide }); });
      });
      list.push({ k: "ont", t: "text", x: X0, y: BY - 28, s: "all operations, bright if they looked at the other index", a: "start", f: 12.5 });
      board.draw(list, instant);
      show([["operations", s.ops.P.length + s.ops.C.length], ["looks at the other index", s.looks.P + s.looks.C, "is-cur"], ["moves of a cache line", s.moves]]);
      ui.setCaption(say(s));
    }
    function say(s) {
      const now = s.now || {}, P = now.who === "P", looks = s.looks.P + s.looks.C;
      if (!now.who) return copies ? "Each side keeps a copy of the other index in its own cache line. Since the real index can only be **larger**, an old copy does no harm." : "In the ring of the textbook, every `push` and every `pop` reads both indexes.";
      if (s.got >= N) return !copies ? `Every operation has looked at both indexes, which makes **${looks} looks** for 64 values.`
        : pace === "C" ? "Since the consumer is faster, the ring soon stays **empty**. From then on, the consumer must look at the real `tail` for every value, and its copy saves little."
        : pace === "P" ? "Since the producer is faster, the ring soon stays **full**. From then on, the producer must look at the real `head` for every value, and its copy saves little."
        : `With the copies, the 64 values required only **${looks} looks** at the other index. Without them, there would be 128.`;
      if (now.first && !now.ok) return `This time, the ring **really is** ${P ? "full, and the producer" : "empty, and the consumer"} must try again.`;
      if (now.first) return P ? `According to its copy, the ring is **full**. The producer must look at the real \`head\`, which has reached ${s.head} in the meantime.` : `According to its copy, the ring is **empty**. The consumer must look at the real \`tail\`, which has reached ${s.tail} in the meantime.`;
      return !copies ? "Since every operation reads the index of the other side, the two cache lines keep **moving between the cores**."
        : !looks ? "So far, the copies tell both sides all that they need to know, and nobody touches the cache line of the other side."
        : "Most of the time, the old copy is good enough. A side only looks at the real index when the ring **seems** to be full or empty.";
    }
    let player = null;
    film = simulate();
    player = new Player(fig, { frames: film, interval: 420, say, apply: draw });
    const again = () => { film = simulate(); player.setFrames(film); player.play(); };
    const tool = tools(ui);
    tool.toggle("Each side", [["copy", "keeps a copy"], ["look", "looks every time"]], "copy", (v) => { copies = v === "copy"; again(); });
    tool.toggle("Slots", [["4", "4"], ["8", "8"], ["16", "16"], ["32", "32"]], "8", (v) => { cap = +v; again(); });
    tool.toggle("Faster", [["same", "neither"], ["P", "the producer"], ["C", "the consumer"]], "same", (v) => { pace = v; again(); });
    player.playWhenVisible();
  });

  /* ============================================ for whom is the cell free? */
  register("queue-turns", (fig) => {
    const W = 872, H = 412, CW = 128, X = (i) => 212 + i * 170, CY = 208, TONE = { A: "is-c5", B: "is-c1", C: "is-c0", D: "is-c3" }, NAME = { A: "Producer A", B: "Producer B", C: "Consumer C", D: "Consumer D" }, PROD = ["A", "B"], CONS = ["C", "D"];
    let turns = true, example = "stop";
    const ui = frame(fig, { title: "A queue with turns" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    // What the producers and the consumers do again and again, with turns and with flags.
    const FILL = ["The producers fill the cells one by one. The turn only moves on when the value **is really there**.", "Ticket by ticket, the producers fill the cells and set the flags to “full”."];
    const EMPTY = ["The consumers take the values in the order of the tickets. They leave every cell with the turn of its **next producer**.", "The consumers take the values in the order of the tickets and set the flags back to “free”."];
    const start = () => ({ tail: 0, head: 0, cells: range(4, (i) => ({ turn: i, full: false, v: null })), at: { A: null, B: null, C: null, D: null }, n: { A: 0, B: 0 }, note: null, out: [], lost: [], now: null, say: "Two counters hand out the tickets, one for the producers and one for the consumers. A thread with the ticket t uses the cell t mod 4. You decide who goes on." });
    function step(s, who) {
      const push = PROD.includes(who), t = s.at[who];
      s.note = null; s.out = s.out.slice(-7);
      if (t == null) {   // the thread comes, and wants a ticket
        const ticket = push ? s.tail : s.head, i = ticket % 4, c = s.cells[i], need = push ? ticket : ticket + 1, ok = turns ? c.turn === need : push ? !c.full : c.full;
        s.now = { who, i, ok };
        if (!ok) { s.note = { who, i, text: push ? "full" : "empty" }; }
        if (ok) { s.at[who] = ticket; if (push) s.tail++; else s.head++; }
        const wrong = !turns && ok && push && PROD.some((p) => p !== who && s.at[p] != null && s.at[p] % 4 === i);
        const name = NAME[who], others = s.cells.some((q) => q.v) ? ", although other cells already contain values" : "";
        if (turns) s.say = ok && push ? first(s, "ticket") ? `${name} reads ticket ${ticket} and finds the turn ${c.turn} in cell ${i}. The two numbers agree, and the ticket **belongs to this producer**.`
            : ticket > 3 && first(s, "round") ? `${name} reads ticket ${ticket}, which leads to cell ${i} again. The turn there is ${c.turn} by now, so the cell is free **for this very ticket**.` : FILL[0]
          : ok ? first(s, "value") ? `${name} reads ticket ${ticket} and finds the turn ${c.turn} in cell ${i}. This is one more than the ticket, which means that the **value is there**.` : EMPTY[0]
          : push ? `${name} would get ticket ${ticket}, but cell ${i} still has the turn ${c.turn}. The **last round isn't over** in this cell, and the answer is “full”.`
          : `${name} needs the turn ${need} in cell ${i}, which still has the turn ${c.turn}. The answer is “empty”${others}.`;
        else s.say = wrong ? `${name} gets ticket ${ticket}. The flag of cell ${i} says “free”, although the producer with ticket ${ticket - 4} **hasn't written its value yet**.`
          : ok && push ? first(s, "ticket") ? `${name} gets ticket ${ticket}. The flag of cell ${i} says “free”, and the producer is allowed to write its value there.` : FILL[1]
          : ok ? first(s, "value") ? `${name} gets ticket ${ticket}. The flag of cell ${i} says “full”, which means that there's a value.` : EMPTY[1]
          : push ? `The flag of cell ${i} says “full”, and so does the answer. ${name} must come back later.` : `${name} finds that the flag of cell ${i} is still “free”. The answer is “empty”${others}.`;
        return true;
      }
      const i = t % 4, c = s.cells[i];
      if (push) {
        const v = `${who.toLowerCase()}${++s.n[who]}`;
        if (c.v) s.lost.push(c.v);
        const lost = c.v, late = s.cells.some((q, j) => j !== i && q.v && q.turn > t + 1);   // others have overtaken this producer
        c.v = { id: v, by: who }; c.full = true; if (turns) c.turn = t + 1;
        s.now = { who, i, wrote: v };
        s.say = lost ? `${NAME[who]} writes into cell ${i} as well, and the value ${lost.id} is lost. The flag only said that the cell is free, but not **for whom**.`
          : turns && late ? `${NAME[who]} finally writes its value. Cell ${i} gets the turn ${t + 1}, and the consumer with ticket ${t} can go on.`
          : !turns ? FILL[1] : !first(s, "write") ? FILL[0]
          : `${NAME[who]} writes its value into cell ${i} and then sets the turn to ${t + 1}. This is the **signal** for the consumer with ticket ${t}.`;
      } else {
        s.out.push({ ...c.v, c: who });
        s.now = { who, i, took: c.v && c.v.id };
        s.say = !turns ? EMPTY[1] : !first(s, "take") ? EMPTY[0]
          : `${NAME[who]} takes the value and sets the turn to ${t + 4}. This is the ticket of the producer that uses the cell in the **next round**.`;
        c.v = null; c.full = false; if (turns) c.turn = t + 4;
      }
      s.at[who] = null;
      return true;
    }
    function draw(s, _, instant) {
      const list = [], now = s.now || {};
      // The counters.
      [["tail", s.tail, 74, "is-c5"], ["head", s.head, 342, "is-c0"]].forEach(([name, v, y, c]) => list.push({ k: `n${name}`, t: "text", x: 62, y: y - 32, s: name, c: "is-code", f: 13 }, { k: `c${name}`, t: "cell", x: 62, y, w: 62, h: 40, r: 11, s: v, f: 16, c, g: 0.2, z: 0.4 }));
      list.push({ k: "tn", t: "text", x: 62, y: 106, s: "next ticket", f: 11.5 }, { k: "hn", t: "text", x: 62, y: 374, s: "next ticket", f: 11.5 });
      // The cells.
      s.cells.forEach((c, i) => {
        const x = X(i), lit = now.i === i, bad = !turns && s.lost.length && lit && now.wrote;
        list.push({ k: `cn${i}`, t: "text", x: x - CW / 2 + 4, y: CY - 57, s: `cell ${i}`, a: "start", f: 12 }, { k: `c${i}`, t: "cell", x, y: CY, w: CW, h: 92, r: 16, c: bad ? "is-bad is-thick" : "is-slot", g: bad ? 0.9 : 0, z: 0 });
        const changed = lit && (now.wrote || now.took);
        list.push({ k: `t${i}`, t: "cell", x: x, y: CY + 29, w: CW - 22, h: 24, r: 8, s: turns ? `turn ${c.turn}` : c.full ? "full" : "free", f: 12.5, c: `is-mono ${changed ? "is-cur" : ""}`, g: changed ? 0.6 : 0, z: 0.3 });
        if (c.v) list.push({ k: `v${c.v.id}`, t: "cell", x, y: CY - 14, w: 66, h: 38, r: 10, s: c.v.id, f: 15, c: `is-f ${TONE[c.v.by]}`, g: lit && now.wrote ? 0.8 : 0, z: 0.8, start: [x, 118] });
      });
      if (s.lost.length) { const v = s.lost[s.lost.length - 1], x = X(now.i == null ? 0 : now.i); list.push({ k: `v${v.id}`, t: "cell", x: x - 18, y: CY + 70, w: 50, h: 28, r: 9, s: v.id, c: "is-bad is-f", o: 0.9, g: 0.7, z: 1 }, { k: "lost", t: "text", x: x + 16, y: CY + 70, s: "is lost", a: "start", c: "is-bad", f: 13 }); }
      // The threads: at home, or at the cell of their ticket.
      const place = Object.fromEntries(["A", "B", "C", "D"].map((who) => [who, s.at[who] != null ? s.at[who] % 4 : s.note && s.note.who === who ? s.note.i : now.who === who && (now.wrote || now.took) ? now.i : -1]));
      for (const who of ["A", "B", "C", "D"]) {
        const push = PROD.includes(who), t = s.at[who], second = who === "B" || who === "D", home = [420 + (second ? 170 : 0) - 85, push ? 40 : 374], asks = s.note && s.note.who === who;
        const i = place[who], pair = i >= 0 && ["A", "B", "C", "D"].some((q) => q !== who && PROD.includes(q) === push && place[q] === i);
        const [x, y] = i < 0 ? home : [X(i) + (pair ? (second ? 24 : -24) : 0), push ? 112 : 304];
        list.push({ k: `th${who}`, t: "dot", x, y, r: 17, s: who, f: 14, c: `is-f ${TONE[who]}`, g: now.who === who ? 0.9 : 0, z: 0.9 });
        if (t != null) list.push({ k: `tk${who}`, t: "cell", x: x + (second || !pair ? 50 : -50), y, w: 58, h: 22, r: 8, s: `ticket ${t}`, f: 11.5, c: TONE[who], z: 0.6, start: [62, push ? 74 : 342] });
        if (asks) list.push({ k: `as${who}`, t: "cell", x: x + 46, y, w: 52, h: 23, r: 11, s: s.note.text, f: 12.5, c: "is-bad", g: 0.4, z: 0.9 });
        if (i < 0) list.push({ k: `hm${who}`, t: "text", x: x + (second ? 26 : -26), y, s: push ? "producer" : "consumer", a: second ? "start" : "end", f: 12.5 });
      }
      // What came out.
      list.push({ k: "on", t: "text", x: W - 16, y: 342, s: s.out.length ? "came out" : "", a: "end", f: 12.5 });
      s.out.forEach((v, j) => { const x = W - 34 - (s.out.length - 1 - j) * 44, fresh = j === s.out.length - 1 && now.took; list.push({ k: `v${v.id}`, t: "cell", x, y: 370, w: 38, h: 28, r: 8, s: v.id, f: 12.5, c: `is-f ${TONE[v.by]}`, o: x < 680 ? 0 : 1, g: fresh ? 0.6 : 0, z: 0.5 }); });
      board.draw(list, instant);
      ui.setCaption(s.say);
    }
    const w = walk(fig, { start, step, draw, interval: 1700 });
    const LIST = () => (example === "fill" ? ["A", "A", "B", "B", "A", "A", "B", "B", "A", "C", "C", "A", "A", "D", "D"] : turns ? ["A", "B", "B", "B", "B", "B", "B", "C", "B", "A", "C", "C", "B", "B"] : ["A", "B", "B", "B", "B", "B", "B", "C", "B", "B", "A"]);
    const tool = tools(ui);
    for (const who of ["A", "B", "C", "D"]) w.button(tool, `${NAME[who]} goes on`, who);
    const again = () => w.run(LIST());
    tool.toggle("Each cell has", [["turn", "a turn"], ["flag", "only a flag"]], "turn", (v) => { turns = v === "turn"; again(); });
    tool.toggle("Example", [["stop", "A stops in the middle"], ["fill", "the queue fills"]], example, (v) => { example = v; again(); });
    w.run(LIST(), false);
    w.player.playWhenVisible();
  });

  /* ============================================ why does nobody notice that the stack has changed? */
  register("aba-stack", (fig) => {
    const W = 872, H = 408, NY = 192, NX = { X: 272, Y: 424, Z: 576, W: 728 }, NW = 92, TONE = { A: "is-c5", B: "is-c0", C: "is-c3" };
    let epochs = false;
    const ui = frame(fig, { title: "A stack whose address comes back" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    /* The states of the example. `at`: what is at each address, `next`: the pointers, `free`: the addresses that nobody uses. */
    function film() {
      const s = { head: "X", next: { X: "Y", Y: "Z", Z: null, W: null }, val: { X: 1, Y: 2, Z: 3, W: null }, free: [], wait: [], a: null, who: null, ok: null, inside: [], say: "" }, out = [];
      const put = (o, say) => { Object.assign(s, o); s.say = say; out.push(structuredClone(s)); };
      const e = epochs;
      put({}, e ? "With **epochs**, which we'll meet later in this chapter, a removed node isn't freed at once. It must wait until all threads that may still know it have left." : "The stack contains three nodes. A box is a block of memory, and its name stands for the address.");
      put({ who: "A", a: { head: "X", next: "Y", at: 1 }, inside: e ? ["A"] : [] }, "Thread A wants to take the first value. It reads that `head` is X and that the next node is Y, and then it **loses its core**.");
      put({ who: "B", head: "Y", next: { ...s.next, X: null }, free: e ? [] : ["X"], wait: e ? ["X"] : [], val: { ...s.val, X: e ? 1 : null } }, e ? "Thread B takes X out of the stack. Since A is still inside, X **can't be freed** and must wait." : "In the meantime, thread B takes X out of the stack and frees it.");
      put({ who: "C", head: "Z", next: { ...s.next, Y: null }, free: e ? [] : ["X", "Y"], wait: e ? ["X", "Y"] : [], val: { ...s.val, Y: e ? 2 : null } }, e ? "Thread C takes Y, which must wait as well." : "Thread C does the same with Y.");
      const n = e ? "W" : "X";
      put({ who: "B", head: n, next: { ...s.next, [n]: "Z" }, val: { ...s.val, [n]: 4 }, free: e ? [] : ["Y"] }, e ? "Thread B pushes the value 4. X isn't free, and the new node gets a **different address**, W." : "Thread B pushes the value 4. The allocator hands out the block that this thread has just freed, and the new node has the **address X again**.");
      if (e) {
        put({ who: "A", ok: false }, "Thread A goes on. `head` is W rather than X, the compare-exchange **fails**, and A must look again.");
        put({ who: "A", ok: null, a: { head: "W", next: "Z", at: 2 } }, "In the second round, A finds W and Z.");
        put({ who: "A", ok: true, head: "Z", next: { ...s.next, W: null }, wait: ["X", "Y", "W"], a: s.a }, "The compare-exchange succeeds, and A gets the value 4. Only Z is left, as it should be.");
        put({ who: null, inside: [], wait: [], free: ["X", "Y", "W"], ok: null, a: null, val: { ...s.val, X: null, Y: null, W: null } }, "As soon as A has left, nobody can hold X, Y or W any more, and all three of them are **freed**.");
      } else {
        put({ who: "A", ok: true }, "Thread A goes on. `head` is X, just as expected, and the compare-exchange **succeeds**. It only compares the address and doesn't notice that this is another node.");
        put({ who: "A", head: "Y", next: { ...s.next, X: null }, ok: true, val: { ...s.val, X: null }, free: ["Y", "X"] }, "Now `head` points to Y, which was **freed long ago**. The node Z still exists, but nothing in the stack leads to it any more.");
      }
      return out;
    }
    function draw(s, _, instant) {
      const list = [], bad = s.head && s.free.includes(s.head);
      // The four blocks of memory.
      for (const n of epochs ? ["X", "Y", "Z", "W"] : ["X", "Y", "Z"]) {
        const x = NX[n], waits = s.wait.includes(n), free = s.free.includes(n) || s.val[n] == null, lost = !epochs && bad && n === "Z", y = NY;
        list.push({ k: `n${n}`, t: "cell", x, y, w: NW, h: 60, r: 14, c: free ? "is-ghost" : waits ? "is-c7 is-dash" : lost ? "is-bad" : s.val[n] === 4 ? "is-c0" : "is-c1", g: !free && s.head === n ? 0.35 : 0, z: free ? 0 : 0.4, o: waits ? 0.7 : 1 });
        list.push({ k: `a${n}`, t: "text", x, y: y - 44, s: `address ${n}`, c: "is-code", f: 12 });
        list.push({ k: `v${n}`, t: "text", x, y: y - (free ? 0 : 7), s: free ? "free" : `value ${s.val[n]}`, c: free ? "" : "is-strong", f: 13.5 });
        if (!free) list.push({ k: `p${n}`, t: "text", x, y: y + 13, s: s.next[n] ? `next: ${s.next[n]}` : waits ? "" : "next: –", c: "is-code", f: 11.5 });
        if (waits) list.push({ k: `w${n}`, t: "text", x, y: y + 44, s: "waits", c: "is-cur", f: 12.5 });
        if (lost) list.push({ k: "lost", t: "text", x, y: y + 44, s: "lost", c: "is-bad", f: 13 });
      }
      // The pointers.
      const link = (k, a, b, c) => { const x1 = NX[a] + NW / 2 + 3, x2 = NX[b] - NW / 2 - 4, far = Math.abs(NX[a] - NX[b]) > 160, back = NX[b] < NX[a]; return { k, t: "line", x: far || back ? NX[a] : x1, y: far || back ? NY - 57 : NY, x2: far || back ? NX[b] - (back ? -14 : 14) : x2, y2: far || back ? NY - 56 : NY, q: far || back ? [(NX[a] + NX[b]) / 2, NY - 112] : [(x1 + x2) / 2, NY], c, head: 9 }; };
      for (const n of ["X", "Y", "Z", "W"]) if (s.next[n] && !s.wait.includes(n) && !s.free.includes(n)) list.push(link(`l${n}`, n, s.next[n], "is-c1"));
      const hx = 76;
      list.push({ k: "hn", t: "text", x: hx, y: NY - 38, s: "head", c: "is-code", f: 13 }, { k: "h", t: "cell", x: hx, y: NY, w: 66, h: 44, r: 11, s: s.head || "–", f: 16, c: bad ? "is-bad is-mono" : "is-c1 is-mono", g: bad ? 0.8 : 0.2, z: 0.5 });
      if (s.head) { const x2 = NX[s.head] - NW / 2 - 5, far = s.head !== "X"; list.push({ k: "hl", t: "line", x: hx + 36, y: NY + (far ? 8 : 0), x2: far ? NX[s.head] - 12 : x2, y2: far ? NY + 33 : NY, q: far ? [(hx + NX[s.head]) / 2 - 10, NY + (s.head === "Y" ? 96 : s.head === "W" ? 138 : 122)] : [(hx + x2) / 2, NY], c: bad ? "is-bad is-bold is-dash" : "is-c1 is-bold", head: 10, g: bad ? 0.8 : 0.2 }); }
      // The threads, and the note of A.
      [["A", 90], ["B", 420], ["C", 640]].forEach(([w, x]) => { const on = s.who === w; list.push({ k: `t${w}`, t: "dot", x, y: 44, r: 18, s: w, f: 14, c: `is-f ${TONE[w]}`, o: on ? 1 : 0.4, g: on ? 0.9 : 0, z: on ? 0.9 : 0.2 }, { k: `tn${w}`, t: "text", x: x + 28, y: 44, s: w === "A" && s.a && s.who !== "A" ? "thread A sleeps" : `thread ${w}`, a: "start", c: on ? "is-strong" : "", f: 13 }); if (s.inside.includes(w)) list.push({ k: `in${w}`, t: "cell", x: x + 184, y: 44, w: 92, h: 24, r: 12, s: "is inside", f: 12, c: "is-cur", z: 0.4 }); });
      list.push({ k: "note", t: "area", x: 32, y: 300, w: 510, h: 84, r: 16, c: s.a ? "is-c5" : "is-soft" }, { k: "notet", t: "text", x: 50, y: 321, s: "what thread A has read", a: "start", c: "is-strong is-c5", f: 13 });
      if (s.a) {
        [["head", s.a.head, 110], ["next", s.a.next, 228]].forEach(([n, v, x]) => list.push({ k: `an${n}`, t: "text", x: x - 24, y: 356, s: n, a: "end", c: "is-code", f: 12.5 }, { k: `av${n}${s.a.at}`, t: "cell", x: x + 4, y: 356, w: 44, h: 32, r: 9, s: v, f: 14.5, c: "is-c5 is-mono", z: 0.6, start: [n === "head" ? hx : NX[s.a.head], NY], hop: 10 }));
        if (s.ok != null) list.push({ k: "cas", t: "text", x: 288, y: 346, s: s.ok ? "compare-exchange: succeeds" : "compare-exchange: fails", a: "start", c: s.ok ? (epochs ? "is-ok" : "is-bad") : "is-cur", f: 14 }, { k: "cas2", t: "text", x: 288, y: 367, s: s.ok ? (epochs ? "head was still W" : "the same address, but another node") : "head is another address now", a: "start", f: 12.5 });
      }
      // What the stack really is.
      const chain = []; let n = s.head; while (n && chain.length < 5 && !s.free.includes(n)) { chain.push(n); n = s.next[n]; }
      list.push({ k: "rt", t: "text", x: 580, y: 321, s: "the stack now", a: "start", c: "is-strong", f: 13 }, { k: "r", t: "text", x: 580, y: 356, s: bad ? "Y, which is free" : chain.length ? chain.join(" → ") : "empty", a: "start", c: `is-num ${bad ? "is-bad" : ""}`, f: 16 });
      board.draw(list, instant);
      ui.setCaption(s.say);
    }
    const player = new Player(fig, { frames: film(), interval: 2300, apply: draw });
    const tool = tools(ui);
    tool.toggle("Free a node", [["now", "at once"], ["epoch", "with epochs"]], "now", (v) => { epochs = v === "epoch"; player.setFrames(film()); player.play(); });
    player.playWhenVisible();
  });

  /* ============================================ how does the checker reach every execution? */
  register("every-order", (fig) => {
    const W = 872, H = 418, TX = 26, TW = 820, TY = 36, TH = 38, OPS = { A: [["w", "x"], ["r", "y"]], B: [["w", "y"], ["r", "x"]] }, TONE = { A: "is-c5", B: "is-c0" };
    let seq = false, fewer = false, tree;
    const ui = frame(fig, { title: "All executions of the puzzle" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    const text = (c, [kind, v], got) => (kind === "w" ? `${v} = 1` : `${v === "y" ? "a" : "b"} = ${v}${got == null ? "" : ` → ${got}`}`);
    /* All executions, as a tree. A node has a step in front of it: a thread, and for a read also the value that it gets.
       With `fewer`, a set of sleeping threads leaves out the orders that differ only in steps that don't touch each other. */
    function build() {
      const root = { kids: [], steps: [] }, leaves = [];
      const other = (p, q) => p[1] === q[1] && (p[0] === "w" || q[0] === "w");
      const go = (node, pc, mem, sleep) => {
        const next = ["A", "B"].filter((c) => pc[c] < 2);
        if (!next.length) { const got = Object.fromEntries(node.steps.filter((q) => q.got != null).map((q) => [q.c, q.got])); node.res = got.A + got.B; node.no = leaves.length; leaves.push(node); return; }
        const asleep = new Set(sleep);
        for (const c of next) {
          if (fewer && asleep.has(c)) continue;
          const op = OPS[c][pc[c]], values = op[0] === "w" ? [null] : mem[op[1]] ? (seq ? [1] : [1, 0]) : [0];
          for (const got of values) {
            const kid = { kids: [], steps: [...node.steps, { c, op, got, old: got === 0 && mem[op[1]] }] };
            node.kids.push(kid);
            const after = [...asleep].filter((q) => q !== c && !other(OPS[q][pc[q]], op));
            go(kid, { ...pc, [c]: pc[c] + 1 }, op[0] === "w" ? { ...mem, [op[1]]: true } : mem, after);
          }
          asleep.add(c);
        }
      };
      go(root, { A: 0, B: 0 }, { x: false, y: false }, []);
      const prune = (n) => { n.kids = n.kids.filter(prune); return n.kids.length > 0 || n.no != null; };   // a branch without an end: all of its threads sleep
      prune(root);
      const place = (n, d) => { n.y = TY + d * TH; n.x = n.kids.length ? (n.kids.forEach((q) => place(q, d + 1)), (n.kids[0].x + n.kids[n.kids.length - 1].x) / 2) : TX + (TW * (n.no + 0.5)) / leaves.length; };
      place(root, 0);
      let id = 0; const name = (n) => { n.id = id++; n.kids.forEach(name); }; name(root);
      return { root, leaves };
    }
    // The walk of the checker: down to a leaf, back to the last question with another answer, and down again from the root.
    const RES = ["is-bad", "is-c3", "is-ok"], WORD = ["both read 0", "one reads 0", "both read 1"];
    function film() {
      const out = [{ leaf: -1, d: 0 }];
      tree.leaves.forEach((l, i) => { if (i < 3) range(4).forEach((d) => out.push({ leaf: i, d: d + 1 })); else out.push({ leaf: i, d: 4 }); });
      return out;
    }
    function draw(f, _, instant) {
      const list = [], leaf = tree.leaves[f.leaf], steps = leaf ? leaf.steps.slice(0, f.d) : [], on = new Set(), full = f.d === 4;
      { let n = tree.root; on.add(n.id); for (const q of steps) { n = n.kids.find((k) => k.steps[k.steps.length - 1] === q || (k.steps[k.steps.length - 1].c === q.c && k.steps[k.steps.length - 1].got === q.got)); on.add(n.id); } }
      const seen = f.leaf + (full ? 1 : 0), R = tree.leaves.length > 10 ? 9 : 12;
      const walkAll = (n, d) => {
        for (const k of n.kids) {
          const q = k.steps[k.steps.length - 1], path = on.has(k.id), first = tree.leaves.findIndex((l) => l.steps.length > d && l.steps.slice(0, d + 1).every((z, i) => z === k.steps[i])), old = first >= 0 && first < seen;
          list.push({ k: `e${k.id}`, t: "line", x: n.x, y: n.y, x2: k.x, y2: k.y, c: path ? `${TONE[q.c]} is-bold` : old ? TONE[q.c] : "is-hair", o: path || !old ? 1 : 0.45, g: path ? 0.35 : 0 });
          walkAll(k, d + 1);
        }
      };
      walkAll(tree.root, 0);
      const dots = (n, d) => {
        const path = on.has(n.id), end = !n.kids.length, done = end && n.no < seen;
        list.push({ k: `d${n.id}`, t: "dot", x: n.x, y: n.y, r: end ? R : d ? 4 : 7, c: end ? (done ? `is-f ${RES[n.res]}` : "is-slot") : path ? "is-f is-cur" : "is-c7", s: "", g: end && done && n.no === f.leaf ? 0.9 : 0, z: end ? 0.6 : 0.4 });
        n.kids.forEach((k) => dots(k, d + 1));
      };
      dots(tree.root, 0);
      // The present execution, and what each thread knows about the two variables.
      const Y0 = 246;
      list.push({ k: "xt", t: "text", x: TX, y: Y0, s: f.leaf < 0 ? "no execution yet" : `execution ${f.leaf + 1}`, a: "start", c: "is-strong", f: 13 });
      range(4).forEach((i) => {
        const q = steps[i], x = TX + 88 + i * 124, y = Y0 + 40;
        list.push({ k: `st${i}`, t: "cell", x: x - 26, y, w: 114, h: 34, r: 10, s: q ? `${q.c}:  ${text(q.c, q.op, q.got)}` : "", f: 12.5, c: q ? `is-mono ${q.old ? "is-bad" : TONE[q.c]}` : "is-slot", g: q && i === steps.length - 1 ? 0.5 : 0, z: q ? 0.5 : 0 });
        if (q && q.old) list.push({ k: `so${i}`, t: "text", x: x - 26, y: y + 27, s: "an old value", c: "is-bad", f: 11.5 });
      });
      const knows = { A: { x: 0, y: 0 }, B: { x: 0, y: 0 } }, stores = { x: 1, y: 1 };
      steps.forEach((q) => { if (q.op[0] === "w") { stores[q.op[1]] = 2; knows[q.c][q.op[1]] = 1; } else if (q.got) knows[q.c][q.op[1]] = 1; });
      list.push({ k: "kt", t: "text", x: 536, y: Y0, s: "the stores, and the last one that each thread knows", a: "start", c: "is-strong", f: 13 });
      ["x", "y"].forEach((v, r) => {
        const y = Y0 + 40 + r * 56;
        list.push({ k: `kv${v}`, t: "text", x: 556, y, s: v, c: "is-code", f: 14 });
        range(2).forEach((i) => { const there = i < stores[v]; list.push({ k: `kc${v}${i}`, t: "cell", x: 616 + i * 112, y, w: 58, h: 34, r: 10, s: there ? i : "", f: 14, c: there ? (i ? TONE[v === "x" ? "A" : "B"] : "") : "is-slot", z: there ? 0.4 : 0 }); });
        for (const c of ["A", "B"]) list.push({ k: `kk${v}${c}`, t: "dot", x: 616 + knows[c][v] * 112 + (c === "A" ? -12 : 12), y: y + 25, r: 8, s: c, f: 10.5, c: `is-f ${TONE[c]}`, g: 0, z: 0.9 });
      });
      // The results so far.
      const count = [0, 0, 0]; tree.leaves.slice(0, seen).forEach((l) => count[l.res]++);
      range(3).forEach((i) => { const x = TX + 12 + i * 160, y = Y0 + 122; list.push({ k: `rd${i}`, t: "dot", x, y, r: 9, c: `is-f ${RES[i]}`, g: 0, o: count[i] ? 1 : 0.35 }, { k: `rt${i}`, t: "text", x: x + 18, y, s: WORD[i], a: "start", f: 13 }, { k: `rn${i}`, t: "text", x: x + 98, y, s: count[i], a: "start", c: "is-num", f: 14 }); });
      board.draw(list, instant);
      show([["executions in this tree", tree.leaves.length], ["seen so far", seen, "is-cur"]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const n = tree.leaves.length, zeros = tree.leaves.filter((l) => l.res === 0).length, full = f.d === 4;
      if (f.leaf < 0) return "At every branch, the checker must choose which thread goes next, or which value a load returns. A path from the top to the bottom is **one execution**.";
      if (full && f.leaf === n - 1) return seq ? `With \`seq_cst\`, a load always returns the last store. Only **${n} executions** remain, and in none of them do both threads read 0.`
        : fewer ? `These **${n} executions** give the same results as all 20. The others only change the order of steps that have nothing to do with each other.`
        : `The checker has seen **all ${n} executions**. In ${zeros} of them, both threads read 0.`;
      if (f.leaf > 2) return "In this way, the checker tries all of the choices. Every leaf at the bottom is an execution, and its colour shows the result.";
      if (!full) return f.leaf ? "The checker returns to the **last choice** that has another answer, and runs the program again from the beginning." : "In the first execution, thread A runs to its end before thread B begins.";
      if (tree.leaves[f.leaf].res === 0) return "**Both threads read 0**, which is what we were looking for. The checker could stop here, but we let it go on until it has seen everything.";
      return f.leaf ? "In this way, the checker tries all of the choices. Every leaf at the bottom is an execution, and its colour shows the result."
        : seq ? "Thread B reads `x`. With `seq_cst`, it must get the last store, and the checker has **no choice** here."
        : "Thread B reads `x`, and the checker has a choice. Since nobody has told B about the store, the new value 1 and the old value 0 are **both allowed**.";
    }
    tree = build();
    const player = new Player(fig, { frames: film(), interval: 900, say, apply: draw });
    const again = () => { tree = build(); player.setFrames(film()); player.play(); };
    const tool = tools(ui);
    const F = tool.toggle("Orders", [["all", "all of them"], ["fewer", "only different ones"]], "all", (v) => { fewer = v === "fewer"; again(); });
    tool.toggle("Memory order", [["relaxed", "relaxed"], ["seq", "seq_cst"]], "relaxed", (v) => { seq = v === "seq"; if (seq) { fewer = true; F.set("fewer"); } again(); });
    player.playWhenVisible();
  });

  /* ============================================ who works, and who waits? */
  register("steal-scheduler", (fig) => {
    const W = 872, H = 424, X0 = 84, X1 = W - 14, BY = 148, BH = 100, RY = 188, RH = 196, AY = RY + RH + 6, STEPS = 24, LOCK = 4, SEEDS = [1, 33, 57, 36, 18];
    const PAL = ["var(--vz-c5)", "var(--vz-c1)", "var(--vz-c3)", "var(--vz-c2)", "var(--vz-c6)", "var(--vz-c7)"];
    let way = "equal", P = 8, seed = 0, tree, run, soft = false, wait = 0;
    const ui = frame(fig, { title: "Three ways to share the work" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const cloud = new Points(board, [0, 0, W, H], { palette: PAL, size: 1.75, arc: 0.12 });

    // The hash of RandomTree (tasking.hpp) has 64 bits: `hi` and `lo` are its two halves.
    let hi = 0, lo = 0;
    function times(bh, bl) {
      const a0 = lo & 65535, a1 = lo >>> 16, b0 = bl & 65535, b1 = bl >>> 16, t = a1 * b0 + ((a0 * b0) >>> 16), w = a0 * b1 + (t & 65535);
      hi = (a1 * b1 + (t >>> 16) + (w >>> 16) + Math.imul(hi, bl) + Math.imul(lo, bh)) >>> 0; lo = Math.imul(lo, bl) >>> 0;
    }
    function mix(n) { lo = (lo ^ ((lo >>> n) | (hi << (32 - n)))) >>> 0; hi = (hi ^ (hi >>> n)) >>> 0; }
    function hash() { const l = lo + 0x7F4A7C15; hi = (hi + 0x9E3779B9 + (l > 4294967295 ? 1 : 0)) >>> 0; lo = l >>> 0; mix(30); times(0xBF58476D, 0x1CE4E5B9); mix(27); times(0x94D049BB, 0x133111EB); mix(31); }
    // The nodes, level by level. A node has 8 children or none, only the root has 500. `sub` is the child of the root above a node.
    function grow(seed) {
      const H1 = [], L1 = [], first = [], count = [500], sub = [-1];
      hi = 0; lo = seed; hash(); H1.push(hi); L1.push(lo);
      for (let k = 0; k < H1.length; k++) {
        first.push(H1.length);
        for (let i = 0; i < count[k]; i++) { hi = H1[k]; lo = (L1[k] ^ (i + 1)) >>> 0; for (let r = 0; r < 20; r++) hash(); H1.push(hi); L1.push(lo); count.push((hi * 2097152 + (lo >>> 11)) * 2 ** -53 < 0.98 / 8 ? 8 : 0); sub.push(k ? sub[k] : i); }
      }
      const n = H1.length, below = new Array(n).fill(1), size = new Array(500).fill(0), rank = new Uint32Array(n);
      for (let k = n - 1; k > 0; k--) for (let i = 0; i < count[k]; i++) below[k] += below[first[k] + i];
      for (let k = 1; k < n; k++) rank[k] = size[sub[k]]++;
      const order = range(500).sort((a, b) => size[b] - size[a]), tone = new Array(500).fill(5);
      order.slice(0, 5).forEach((i, c) => { tone[i] = c; });
      return { n, first, count, sub, below, size, rank, order, tone, runs: {} };
    }
    // Who does which node, and when? One node is one step.
    const HOW = {
      equal(t, P, at, by) {
        let all = 0;
        by[0] = 0; at[0] = 0;
        for (let w = 0; w < P; w++) {
          let time = 0;
          for (let i = Math.floor((500 * w) / P); i < Math.floor((500 * (w + 1)) / P); i++) for (const open = [1 + i]; open.length;) { const v = open.pop(); at[v] = time++; by[v] = w; for (let j = 0; j < t.count[v]; j++) open.push(t.first[v] + j); }
          all = Math.max(all, time);
        }
        return { all };
      },
      // One list with a lock. Each use of the lock takes 1 / LOCK steps, and only one worker at a time can have it.
      central(t, P, at, by) {
        const list = [0], left = new Array(P).fill(0), put = new Array(P).fill(0), node = new Array(P).fill(0), line = range(P);
        let done = 0, k = 0;
        for (; done < t.n || left.some((q) => q > 0); k++) {
          for (let w = 0; w < P; w++) if (left[w] > 0 && --left[w] === 0) { put[w] = t.count[node[w]]; line.push(w); }
          if (!line.length) continue;
          const w = line.shift();
          if (put[w]) { list.push(t.first[node[w]] + --put[w]); line.push(w); }
          else if (list.length) { const v = list.pop(); node[w] = v; at[v] = (k + 1) / LOCK; by[v] = w; left[w] = LOCK + 1; done++; } else line.push(w);
        }
        return { all: Math.ceil(k / LOCK) };
      },
      // A deque for each worker. A try to steal that finds nothing is one step too.
      steal(t, P, at, by) {
        const deque = range(P, () => []), head = new Array(P).fill(0), steals = [];
        let done = 0, step = 0;
        deque[0].push(0); hi = 0; lo = 1;
        for (; done < t.n; step++) for (let w = 0; w < P; w++) {
          let v;
          if (deque[w].length > head[w]) v = deque[w].pop();
          else { hash(); const q = ((hi % P) * (4294967296 % P) + (lo % P)) % P; if (deque[q].length <= head[q]) continue; v = deque[q][head[q]++]; steals.push({ at: step, from: q, to: w, below: t.below[v] }); }
          at[v] = step; by[v] = w; done++;
          for (let i = 0; i < t.count[v]; i++) deque[w].push(t.first[v] + i);
        }
        return { all: step, steals };
      },
    };
    function simulate(way) {
      const key = `${way}${P}`;
      if (tree.runs[key]) return tree.runs[key];
      const at = new Float32Array(tree.n), by = new Uint8Array(tree.n), r = { at, by, ...HOW[way](tree, P, at, by) };
      return (tree.runs[key] = r);
    }
    const rowH = () => Math.min(38, RH / P), rowY = (w) => RY + (RH - P * rowH()) / 2 + w * rowH();
    let axis = 1, bars = null, rows = null;
    /* The places of all nodes: `bars` is the tree before the work begins, and `rows` are the workers on the axis of the time. */
    function places() {
      const n = tree.n, most = tree.size[tree.order[0]];
      bars = { x: new Float32Array(n), y: new Float32Array(n), c: new Uint8Array(n) };
      for (let k = 0; k < n; k++) {
        const s = tree.sub[k], u = (k * 0.61803399) % 1, wide = s < 0 ? 0 : 0.8 + 3.4 * Math.sqrt(tree.size[s] / most);
        bars.x[k] = (s < 0 ? (X0 + X1) / 2 : X0 + ((s + 0.5) / 500) * (X1 - X0) + (u - 0.5) * 2 * wide) / W;
        bars.y[k] = (s < 0 ? BY - BH : BY - (tree.rank[k] / most) * BH) / H;
        bars.c[k] = s < 0 ? 5 : tree.tone[s];
      }
    }
    function work() {
      run = simulate(way);
      axis = Math.max(simulate("equal").all, simulate("central").all, simulate("steal").all) * 1.015;
      const n = tree.n, BIN = axis / 260, part = range(P, () => new Float32Array(264)), h = rowH() - Math.min(4, rowH() * 0.2);
      for (let k = 0; k < n; k++) part[run.by[k]][Math.floor(run.at[k] / BIN)] += 1 / BIN;
      rows = { x: new Float32Array(n), y: new Float32Array(n) };
      const nth = new Array(P).fill(0);
      for (let k = 0; k < n; k++) {
        const w = run.by[k], full = way === "equal" ? 1 : Math.min(1, part[w][Math.floor(run.at[k] / BIN)]), u = (nth[w]++ * 0.61803399 + ((k * 7) % 11) / 90) % 1;
        rows.x[k] = (X0 + (run.at[k] / axis) * (X1 - X0)) / W;
        rows.y[k] = (rowY(w) + h - 1 - u * full * (h - 2)) / H;
      }
    }
    const X = (t) => X0 + (t / axis) * (X1 - X0);
    function draw(f, _, instant) {
      if (soft) instant = false;
      const list = [], n = tree.n, T = run.all, now = (f / STEPS) * T, before = (Math.max(0, f - 1) / STEPS) * T, most = tree.size[tree.order[0]], h = rowH() - Math.min(4, rowH() * 0.2), best = Math.ceil(n / P), end = f === STEPS;
      const x = new Float32Array(n), y = new Float32Array(n), delay = new Float32Array(n), done = f > 0;
      for (let k = 0; k < n; k++) { const on = done && run.at[k] < now; x[k] = on ? rows.x[k] : bars.x[k]; y[k] = on ? rows.y[k] : bars.y[k]; delay[k] = on ? Math.min(1, Math.max(0, (run.at[k] - before) / (now - before))) : 0; }
      cloud.set({ x, y, c: bars.c, delay }, { time: f ? 0.75 : 1, instant });
      // The children of the root.
      list.push({ k: "bt", t: "text", x: X0, y: 26, s: "the 500 children of the root, and the number of nodes below each one", a: "start", c: "is-strong", f: 13 });
      const tall = tree.order.filter((i) => tree.size[i] > most / 60);
      list.push({ k: "shape", t: "path", d: tall.map((i) => { const cx = X0 + ((i + 0.5) / 500) * (X1 - X0), wide = 0.8 + 3.4 * Math.sqrt(tree.size[i] / most), top = BY - (tree.size[i] / most) * BH; return `M${cx - wide} ${BY}V${top}H${cx + wide}V${BY}Z`; }).join(""), c: "is-fill is-c7", o: 0.9 }, { k: "base", t: "line", x: X0, y: BY + 2, x2: X1, y2: BY + 2, c: "is-axis" });
      const high = tall.filter((i) => tree.size[i] > most / 9), px = (i) => X0 + ((i + 0.5) / 500) * (X1 - X0);
      high.forEach((i, j) => { const left = high.some((q) => q > i && px(q) - px(i) < 66 && tree.size[q] > tree.size[i] * 0.85); list.push({ k: `bn${j}`, t: "text", x: px(i) + (left ? -9 : 9), y: BY - (tree.size[i] / most) * BH + 5, s: comma(tree.size[i]), a: left ? "end" : "start", c: "is-num", f: 12 }); });
      if (way === "equal") range(P).forEach((w) => { const a = X0 + (Math.floor((500 * w) / P) / 500) * (X1 - X0), b = X0 + (Math.floor((500 * (w + 1)) / P) / 500) * (X1 - X0); list.push({ k: `eq${w}`, t: "area", x: a + 1.5, y: BY + 6, w: b - a - 3, h: 4, r: 2, c: "bd-solid is-c7", o: 0.7 }, { k: `eqn${w}`, t: "text", x: (a + b) / 2, y: BY + 20, s: P > 10 ? w + 1 : `worker ${w + 1}`, f: 11.5 }); });
      // The workers. What isn't covered by nodes is the time that a worker has waited.
      range(P).forEach((w) => {
        const y = rowY(w);
        list.push({ k: `wn${w}`, t: "text", x: X0 - 12, y: y + h / 2, s: P > 10 ? w + 1 : `worker ${w + 1}`, a: "end", f: P > 12 ? 10.5 : 12 }, { k: `wr${w}`, t: "area", x: X0, y, w: X1 - X0, h, r: 4, c: "is-soft", o: 0.55 });
        if (way !== "equal") list.push({ k: `wo${w}`, t: "area", x: X0, y, w: Math.max(1, X(now) - X0), h, r: Math.min(4, h / 3), c: "bd-solid is-c0", o: f ? 0.75 : 0, ...(f ? { time: 0.45, ease: "lin" } : {}) });
      });
      const tick = [500, 1000, 2500, 5000, 10000, 20000].find((t) => axis / t < 7);
      list.push({ k: "axis", t: "line", x: X0, y: AY, x2: X1, y2: AY, c: "is-axis" });
      for (let t = 0; t < axis * 0.97; t += tick) list.push({ k: `at${t}`, t: "text", x: X(t), y: AY + 14, s: comma(t), c: "is-tick" });
      list.push({ k: "atn", t: "text", x: X0 - 12, y: AY + 14, s: "steps", a: "end", f: 11.5 });
      // The steals of this moment, the largest first.
      if (run.steals && f && !end) run.steals.filter((q) => q.at >= before && q.at < now).sort((a, b) => b.below - a.below).slice(0, 9).forEach((q, j) => { const px = X(q.at) + 3, up = q.from > q.to; list.push({ k: `st${f}-${j}`, t: "line", x: px, y: rowY(q.from) + h / 2, x2: px + 3, y2: rowY(q.to) + (up ? h : 0), q: [px + 34, (rowY(q.from) + rowY(q.to) + h) / 2], c: "is-cur", head: 7, g: 0.5, z: 0.8, start: [px, rowY(q.from) + h / 2], time: 0.3 }); });
      if (end) {
        const xe = X(T), right = xe + 112 < X1, ends = range(P, () => 0);
        if (!right) for (let k = 1; k < n; k++) ends[run.by[k]] = Math.max(ends[run.by[k]], run.at[k]);
        const last = ends.indexOf(Math.max(...ends)), free = ends.indexOf(Math.min(...ends)), next = last === P - 1 ? last - 1 : last + 1, ly = right ? RY + RH / 2 - 9 : rowY(next) + h / 2;
        const left = !right && free === next && X(best) + 300 > xe;     // both labels are in one row, so the second one goes to the other side of its line
        if (P > 1) list.push({ k: "bestl", t: "line", x: X(best), y: RY - 6, x2: X(best), y2: AY, c: "is-ok is-dash" });
        list.push({ k: "endl", t: "line", x: xe, y: RY - 6, x2: xe, y2: AY, c: "is-cur is-bold", g: 0.5 }, { k: "endt", t: "text", x: right ? xe + 14 : xe - 14, y: P > 1 ? ly : rowY(0) + h + 18, s: `${comma(T)} steps`, a: right ? "start" : "end", c: "is-strong", f: 15 });
        const text = "the best possible:", wide = xe + 170 < X1;
        if (P > 1 && right) list.push({ k: "endb", t: "text", x: xe + 14, y: ly + 21, s: wide ? `${text} ${comma(best)}` : text, a: "start", c: "is-ok", f: 12.5 }, ...(wide ? [] : [{ k: "endc", t: "text", x: xe + 14, y: ly + 38, s: comma(best), a: "start", c: "is-ok", f: 12.5 }]));
        else if (P > 1) list.push({ k: "endb", t: "text", x: X(best) + (left ? -9 : 9), y: rowY(free) + h / 2, s: `${text} ${comma(best)}`, a: left ? "end" : "start", c: "is-ok is-over", f: 12.5 });
      }
      board.draw(list, instant);
      show([["steps", comma(f ? now : 0)], ...(way === "steal" ? [["steals", comma(run.steals.filter((q) => q.at < now).length)]] : []), ...(end ? [["the workers were busy", `${Math.round((100 * n) / (P * T))}%`], ["times faster than one worker", (n / T).toFixed(2), "is-cur"]] : [])]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const n = tree.n, end = f === STEPS;
      if (way === "equal") return !f ? `The tree has ${comma(n)} nodes. In the first way, every worker simply gets an **equal part** of the 500 children.`
        : P < 2 ? "A single worker does all of the work." : end ? `One worker had **${comma(run.all)} nodes** in its part, while all others were waiting. Nobody could have known this before the work began.`
        : "All workers begin at the same time, but their parts are anything but equal.";
      if (way === "central") return !f ? "In the second way, all tasks are in **one list** with a lock."
        : P < 2 ? "A single worker never has to wait for the lock." : "Only one worker at a time can use the list, and the others **must wait** (orange). In this model, the lock is held for a quarter of the time that a node takes.";
      return !f ? "In the third way, every worker has a **deque** of its own. At the beginning, the root is the only task, and worker 1 has it."
        : P < 2 ? "A single worker has nobody to steal from."
        : end ? `All workers are busy **almost until the end**. There were ${comma(run.steals.length)} steals, which leaves ${100 - Math.round((100 * run.steals.length) / n)}% of the nodes with the worker that found them.`
        : "A worker takes the **newest** task of its own deque. If there is none, it steals the **oldest** task of a random other worker, as the arrows show.";
    }
    function plant() { tree = grow(SEEDS[seed]); places(); }
    plant(); work();
    const player = new Player(fig, { frames: range(STEPS + 1), interval: 330, say, apply: draw });
    const again = () => { work(); clearTimeout(wait); soft = true; player.setFrames(range(STEPS + 1)); soft = false; wait = setTimeout(() => { if (player.i === 0 && !player.playing) player.play(); }, 750); };
    const tool = tools(ui);
    tool.toggle("Share the work", [["equal", "equal parts"], ["central", "one list with a lock"], ["steal", "work stealing"]], way, (v) => { way = v; again(); });
    tool.slider("Workers", { min: 1, max: 16, value: P }, (v) => { P = v; again(); });
    tool.button("Another tree", () => { seed = (seed + 1) % SEEDS.length; plant(); again(); });
    player.playWhenVisible();
  });

  /* ============================================ why does pop need the full fence? */
  register("steal-deque", (fig) => {
    const W = 872, H = 412, N = 8, SW = 66, SX = (i) => W / 2 + (i - (N - 1) / 2) * SW, SY = 290, PW = 252, PY = 18, PH = 166, LY = 65, LH = 31, TONE = { o: "is-c5", t: "is-c0" }, NAME = { o: "owner", t: "thief" };
    let fence = false, example = "two";
    const ui = frame(fig, { title: "An owner and a thief at one deque" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const LINES = { o: ["b = bottom − 1", "bottom = b", "t = top", "take slot b"], t: ["t = top", "b = bottom", "v = slot t", "top = t + 1"] };
    const start = () => ({ top: 2, bottom: example === "one" ? 3 : 4, buf: null, slots: { 2: "a", ...(example === "two" ? { 3: "b" } : {}) }, o: { pc: 0 }, t: { pc: 0 }, out: [], next: example === "one" ? 1 : 2, how: null, now: null, say: `The deque contains ${example === "one" ? "a single value, in slot 2" : "two values, in the slots 2 and 3"}. The owner takes values at \`bottom\`, and a thief at \`top\`. You decide who goes on.` });
    const take = (s, who, i) => { const v = s.slots[i], twice = s.out.some((q) => q.v === v); s.out.push({ v, who, i, twice }); if (twice) s.out.forEach((q) => { if (q.v === v) q.twice = true; }); return twice; };
    function step(s, who) {
      const { o, t } = s;
      s.how = who === "o" ? null : s.how;
      if (who === "d") { if (s.buf == null) return false; s.bottom = s.buf; s.buf = null; s.now = { who: "o", op: "drain" }; s.say = `The store leaves the buffer. From now on, the thief can see that \`bottom\` is ${s.bottom}.`; return true; }
      if (who === "p") {
        if (o.pc || s.bottom >= N - 2 || s.buf != null) return false;
        const v = "abcdefghij"[s.next++]; s.slots[s.bottom] = v; s.bottom++; s.now = { who: "o", op: "push", i: s.bottom - 1 };
        s.say = `The owner writes the value ${v} into slot ${s.bottom - 1} before it stores \`bottom = ${s.bottom}\`. No thief looks at this slot until \`bottom\` has moved.`; return true;
      }
      if (who === "o") {
        const seen = s.buf != null ? s.buf : s.bottom;
        if (o.pc === 0) { o.b = seen - 1; o.t = null; o.pc = 1; s.now = { who, op: "b" }; s.say = seen > s.top ? `The owner wants the **newest** value. Since \`bottom\` is ${seen}, this is the one in slot ${o.b}.` : `The owner reads \`bottom = ${seen}\` and tries slot ${o.b}. It doesn't know yet that the deque is empty.`; }
        else if (o.pc === 1) {
          if (fence) { s.bottom = o.b; s.say = `The owner stores \`bottom = ${o.b}\`. The **full fence** makes it wait until this store has reached the memory, where a thief can see it.`; }
          else { s.buf = o.b; s.say = `The owner stores \`bottom = ${o.b}\`, but this store is still in its **store buffer**. In memory, \`bottom\` is ${s.bottom}.`; }
          o.pc = 2; s.now = { who, op: "store" };
        } else if (o.pc === 2) {
          o.t = s.top; o.pc = 3; s.now = { who, op: "t" }; s.how = o.t < o.b ? 0 : o.t === o.b ? 1 : 2;
          s.say = o.t < o.b ? `The owner reads \`top = ${o.t}\`, which is smaller than ${o.b}. There are other values in front of slot ${o.b}, and no thief **should be able** to reach it.` : o.t === o.b ? `The owner reads \`top = ${o.t}\`. This is the **last value**, and a thief may be after it too.` : `The owner reads \`top = ${o.t}\`, which is larger than ${o.b}. The deque is already **empty**.`;
        } else {
          s.now = { who, op: "take", i: o.b }; s.how = o.t < o.b ? 0 : o.t === o.b ? 1 : 2;
          if (o.t < o.b) { const twice = take(s, "o", o.b); s.say = twice ? `The owner takes the value ${s.slots[o.b]} **as well**, and the same task runs twice.` : `The owner takes the value ${s.slots[o.b]}. With another value in front of it, this requires no compare-exchange.`; }
          else {
            if (s.buf != null) { s.bottom = s.buf; s.buf = null; }
            const won = o.t === o.b && s.top === o.t;
            if (won) { take(s, "o", o.b); s.top++; }
            s.bottom = o.b + 1;
            s.say = o.t > o.b ? "There's nothing to take, and the owner puts `bottom` back." : won ? `The owner moves \`top\` from ${o.t} to ${o.t + 1} with a compare-exchange. The value **belongs to it**, and it puts \`bottom\` back.` : `The compare-exchange of the owner **fails**, since \`top\` isn't ${o.t} any more. A thief has the value, and the owner puts \`bottom\` back.`;
          }
          o.pc = 0;
        }
        return true;
      }
      if (t.pc === 0) { t.t = s.top; t.b = t.v = null; t.pc = 1; s.now = { who, op: "t" }; s.say = first(s, "thief") ? `The thief begins at the other end, where \`top\` is ${t.t}.` : `The thief comes back, and \`top\` is ${t.t} now.`; }
      else if (t.pc === 1) {
        t.b = s.bottom; s.now = { who, op: "b" };
        if (t.t >= t.b) { t.pc = 0; s.say = `The thief reads \`bottom = ${t.b}\`. Since this isn't larger than \`top\`, there's nothing to steal.`; }
          else {
            t.pc = 2;
            s.say = s.buf == null ? `The thief reads \`bottom = ${t.b}\`, which means that there's a value in slot ${t.t}.`
              : t.t < s.buf ? `The thief reads \`bottom = ${t.b}\`, since the ${s.buf} is still hidden in the buffer of the owner. For slot ${t.t}, this makes no difference.`
              : `In memory, \`bottom\` is **still ${t.b}**. The thief finds a value in slot ${t.t}, and nothing tells it that the owner is about to take the same one.`;
          }
      } else if (t.pc === 2) { t.v = s.slots[t.t]; t.pc = 3; s.now = { who, op: "v", i: t.t }; s.say = `The thief reads the value ${t.v}. It isn't clear yet whether it may keep this value.`; }
      else {
        const won = s.top === t.t; s.now = { who, op: "take", i: t.t };
        if (won) { s.top++; const twice = take(s, "t", t.t); s.say = twice ? `The thief takes the value ${t.v}, which the owner has **already taken**. The same task runs twice.` : `The thief moves \`top\` from ${t.t} to ${t.t + 1} with a compare-exchange, and the value ${t.v} belongs to it.`; }
        else s.say = `The compare-exchange of the thief **fails**, since \`top\` isn't ${t.t} any more. It must throw its value away.`;
        t.pc = 0;
      }
      return true;
    }
    function draw(s, _, instant) {
      const list = [], now = s.now || {}, px = { t: 16, o: W - 16 - PW };
      // The two threads, with the line that comes next and what each line has read.
      for (const who of ["t", "o"]) {
        const x = px[who], q = s[who], got = who === "o" ? [q.b, q.pc >= 2 || (q.pc === 0 && q.t != null) ? q.b : null, q.t, null] : [q.t, q.b, q.v, null];
        list.push({ k: `p${who}`, t: "area", x, y: PY, w: PW, h: PH, r: 16, c: "is-soft" }, { k: `pn${who}`, t: "text", x: x + 16, y: PY + 19, s: who === "t" ? "thief: steal" : `owner: pop${fence ? ", with the fence" : ", without the fence"}`, a: "start", c: `is-strong ${TONE[who]}`, f: 13.5 });
        LINES[who].forEach((text, j) => {
          const y = LY + j * LH, next = q.pc === j, seen = got[j];
          list.push({ k: `l${who}${j}`, t: "cell", x: x + 84, y, w: 136, h: 25, r: 7, s: text, f: 12, c: `is-mono ${next ? `${TONE[who]} is-pick` : "is-slot"}`, g: next ? 0.3 : 0, z: next ? 0.4 : 0.1 });
          if (seen != null) list.push({ k: `g${who}${j}`, t: "text", x: x + 172, y, s: `→ ${seen}`, a: "start", c: "is-num", f: 13 });
        });
      }
      const sx = px.o + 172, sy = PY + PH + 25;
      list.push({ k: "bt", t: "text", x: px.o + 16, y: sy, s: "store buffer", a: "start", c: "is-strong", f: 13 }, { k: "bb", t: "cell", x: sx, y: sy, w: 126, h: 32, r: 10, c: "is-slot", z: 0 });
      if (s.buf != null) list.push({ k: "buf", t: "cell", x: sx, y: sy, w: 112, h: 24, r: 7, s: `bottom = ${s.buf}`, f: 12, c: `is-mono is-f ${TONE.o} is-pick`, g: 0.6, z: 0.8, start: [px.o + 84, LY + LH], hop: 6 });
      // What the owner sees: the three cases of the text.
      const cx = W / 2;
      list.push({ k: "ct", t: "text", x: cx, y: PY + 19, s: "what the owner sees", c: "is-strong", f: 13 });
      [["t < b", "take the value"], ["t = b", "the last one: both try to move top"], ["t > b", "empty: put bottom back"]].forEach(([a, b], j) => { const y = LY + 8 + j * 36, on = s.how === j; list.push({ k: `c${j}`, t: "area", x: cx - 152, y: y - 15, w: 304, h: 30, r: 9, c: on ? "is-c5" : "is-soft", o: on ? 1 : 0.5 }, { k: `ca${j}`, t: "text", x: cx - 138, y, s: a, a: "start", c: "is-code", f: 12.5 }, { k: `cb${j}`, t: "text", x: cx - 86, y, s: b, a: "start", c: on ? "is-strong" : "", f: 12.5 }); });
      // The slots and the two indexes.
      const inside = (i) => i >= s.top && i < s.bottom;
      range(N).forEach((i) => list.push({ k: `s${i}`, t: "cell", x: SX(i), y: SY, w: SW - 8, h: 50, r: 11, c: "is-slot", z: 0 }, { k: `sn${i}`, t: "text", x: SX(i), y: SY - 36, s: i, c: "is-tick", f: 11.5 }));
      Object.entries(s.slots).forEach(([i, v]) => { i = +i; const outs = s.out.filter((q) => q.v === v && q.i === i); if (!outs.length) list.push({ k: `v${v}`, t: "cell", x: SX(i), y: SY, w: SW - 20, h: 38, r: 9, s: v, f: 15, c: inside(i) ? "is-c1 is-f" : "is-c1", g: now.i === i && now.op !== "take" ? 0.6 : 0, z: 0.5, start: now.op === "push" ? [px.o + 40, 230] : [SX(i), SY] }); });
      const tag = (k, i, name, c, y, up) => list.push({ k: `${k}l`, t: "line", x: SX(i) - SW / 2, y: y - (up ? 13 : -13), x2: SX(i) - SW / 2, y2: SY + (up ? 29 : -29), c, head: 8 }, { k, t: "cell", x: SX(i) - SW / 2, y, w: 104, h: 25, r: 12, s: name, f: 12.5, c: `is-f is-mono ${c}`, g: 0.3, z: 0.8 });
      tag("top", s.top, `top = ${s.top}`, TONE.t, SY + 62, true); tag("bot", s.bottom, `bottom = ${s.bottom}`, TONE.o, SY - 78, false);
      // What came out.
      for (const who of ["t", "o"]) {
        const mine = s.out.filter((q) => q.who === who), x0 = who === "t" ? 32 : W - 32, d = who === "t" ? 1 : -1, y = 384;
        list.push({ k: `on${who}`, t: "text", x: x0 - d * 14, y: y - 34, s: `the ${NAME[who]} has`, a: who === "t" ? "start" : "end", c: `is-strong ${TONE[who]}`, f: 13 });
        if (!mine.length) list.push({ k: `oe${who}`, t: "text", x: x0 - d * 14, y, s: "nothing", a: who === "t" ? "start" : "end", f: 12.5 });
        mine.forEach((q, j) => { const both = q.twice && s.out.find((r) => r.v === q.v) !== q, fresh = q === s.out[s.out.length - 1] && now.op === "take"; list.push({ k: both ? `w${q.v}` : `v${q.v}`, t: "cell", x: x0 + d * (8 + j * 52), y, w: 44, h: 34, r: 9, s: q.v, f: 15, c: q.twice ? "is-bad is-f" : `is-f ${TONE[who]}`, g: q.twice ? 0.9 : fresh ? 0.6 : 0, z: 0.8, start: [SX(q.i), SY], hop: 12 }); });
      }
      board.draw(list, instant);
      ui.setCaption(s.say);
    }
    const w = walk(fig, { start, step, draw, interval: 1900 });
    const LIST = () => (example === "one" ? ["t", "t", "t", "o", "o", "o", "o", "t"] : ["o", "o", "o", "t", "t", "t", "t", "t", "t", "t", "t", "o"]);
    board.pick((key) => { if (key === "buf") w.go("d"); else if (key[0] === "l") w.go(key[1]); });
    const tool = tools(ui), again = () => w.run(LIST());
    w.button(tool, "The thief goes on", "t"); w.button(tool, "The owner goes on", "o"); w.button(tool, "The store leaves the buffer", "d"); w.button(tool, "The owner pushes a value", "p");
    tool.toggle("Example", [["two", "two values"], ["one", "one value left"]], example, (v) => { example = v; again(); });
    tool.toggle("Full fence", [["no", "without"], ["yes", "with"]], "no", (v) => { fence = v === "yes"; again(); });
    w.run(LIST(), false);
    w.player.playWhenVisible();
  });

  /* ============================================ when can a node be freed? */
  register("epoch-clock", (fig) => {
    const W = 872, H = 412, CX = W / 2, CY = 98, CR = 62, NX = [152, 268, 384], NY = 334, TONE = { R: "is-c5", S: "is-c2", W: "is-c0" }, HOME = { R: [16, 20], S: [W - 250, 20] }, TX = (i) => 562 + (i % 8) * 38, TY = (i) => 326 + Math.floor(i / 8) * 46;
    let need = 2, example = "slow";
    const ui = frame(fig, { title: "The clock of the epochs" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    const start = () => ({ epoch: 5, slot: { R: null, S: null }, phase: 0, holds: null, asleep: false, bad: false, list: ["A", "B", "C"], wait: [], freed: [], made: 0, now: null, say: "Two readers and a writer share a list. A reader that comes in writes the current epoch into its slot. You decide who goes on." });
    const stops = (s) => ["R", "S"].filter((r) => s.slot[r] != null && s.slot[r] !== s.epoch);
    function step(s, who) {
      s.now = { who };
      if (who === "R") {
        if (s.slot.R == null) { s.slot.R = s.epoch; s.holds = s.list[1]; s.phase = 1; s.bad = false; s.asleep = example === "asleep"; s.say = `R comes in and writes ${s.epoch} into its slot. It now holds the node ${s.holds}${s.asleep ? ", but then it **falls asleep**" : ""}.`; }
        else if (s.phase === 1) { s.phase = 2; s.asleep = false; s.bad = s.freed.includes(s.holds); s.say = s.bad ? `R reads the node ${s.holds}, whose memory has **already been given back**. Waiting for a single epoch isn't enough.` : `R reads the node ${s.holds}.${s.wait.some((w) => w.n === s.holds) ? " This node has left the list, but its memory is **still there**." : ""}`; }
        else { s.slot.R = null; s.holds = null; s.phase = 0; s.bad = false; s.say = "R leaves and no longer holds a node."; }
      } else if (who === "S") {
        if (s.slot.S == null) { s.slot.S = s.epoch; s.say = `S comes in and writes ${s.epoch} into its slot.`; } else { s.slot.S = null; s.say = "S leaves."; }
      } else if (who === "W") {
        if (s.wait.length >= 16) return false;
        const i = (1 + s.made) % 3, old = s.list[i], fresh = "DEFGHIJKLMNOPQTUV"[s.made % 17];
        s.made++; s.list[i] = fresh; s.wait.push({ n: old, e: s.epoch }); s.now.n = old; s.now.fresh = fresh;
        s.say = first(s, "write") ? `W replaces the node ${old} by a new one. Since a reader may still hold ${old}, this node goes into the **waiting room**, together with the epoch ${s.epoch}.`
          : s.wait.length > 2 ? "W goes on replacing nodes, and the waiting room **fills up**." : `The node ${old} is replaced as well and goes into the waiting room with the epoch ${s.epoch}.`;
      } else {
        const q = stops(s);
        if (q.length) { s.now.stop = q[0]; s.say = `The clock must stay at ${s.epoch}, since the slot of ${q[0]} still says ${s.slot[q[0]]}.${s.asleep ? ` As long as ${q[0]} is asleep, **no node at all** can be freed, not even one that ${q[0]} has never seen.` : ""}`; }
        else {
          s.epoch++;
          const out = s.wait.filter((w) => w.e + need <= s.epoch).map((w) => w.n);
          s.wait = s.wait.filter((w) => w.e + need > s.epoch); s.freed.push(...out); s.now.out = out;
          s.say = `${s.slot.R != null || s.slot.S != null ? `Everyone inside has seen the epoch ${s.epoch - 1}` : "Nobody is inside"}, and the clock moves on to ${s.epoch}.${out.length ? ` ${out.length > 1 ? `The nodes ${out.join(", ")} are` : `The node ${out[0]} is`} **finally freed**.` : s.wait.length ? ` The node ${s.wait[0].n} must still wait for the epoch ${s.wait[0].e + need}.` : ""}`;
        }
      }
      return true;
    }
    function draw(s, _, instant) {
      const list = [], now = s.now || {}, stop = stops(s);
      // The clock.
      list.push({ k: "ring", t: "dot", x: CX, y: CY, r: CR, c: "is-slot", z: 0 });
      range(8).forEach((i) => { const e = 5 + i + 8 * Math.floor((s.epoch - 5) / 8), a = (i / 8) * 2 * Math.PI - Math.PI / 2, on = e === s.epoch; list.push({ k: `ct${i}`, t: "text", x: CX + (CR - 15) * Math.cos(a), y: CY + (CR - 15) * Math.sin(a), s: e, c: on ? "is-cur is-num" : "is-tick", f: on ? 15 : 11 }); });
      { const a = ((s.epoch - 5) / 8) * 2 * Math.PI - Math.PI / 2; list.push({ k: "hand", t: "dot", x: CX + (CR + 1) * Math.cos(a), y: CY + (CR + 1) * Math.sin(a), r: 7, c: "is-f is-cur", g: 0.9, z: 0.8 }); }
      list.push({ k: "ce", t: "text", x: CX, y: CY - 4, s: s.epoch, c: "is-strong", f: 27 }, { k: "cn", t: "text", x: CX, y: CY + 17, s: "epoch", f: 12 });
      list.push({ k: "why", t: "text", x: CX, y: CY + CR + 27, s: stop.length ? `the clock can't move: ${stop[0]} has ${s.slot[stop[0]]}` : "the clock can move", c: stop.length ? "is-bad" : "is-ok", f: 13.5 });
      // The readers and their slots.
      for (const r of ["R", "S"]) {
        const [x, y] = HOME[r], v = s.slot[r], bad = r === "R" && s.bad, late = stop.includes(r);
        list.push({ k: `p${r}`, t: "area", x, y, w: 234, h: 92, r: 16, c: bad ? "is-bad" : "is-soft" }, { k: `d${r}`, t: "dot", x: x + 30, y: y + 30, r: 17, s: r, f: 14, c: `is-f ${TONE[r]}`, g: now.who === r ? 0.9 : 0, o: r === "R" && s.asleep ? 0.5 : 1, z: 0.8 }, { k: `n${r}`, t: "text", x: x + 58, y: y + 30, s: `reader ${r}`, a: "start", c: "is-strong", f: 13.5 });
        list.push({ k: `s${r}`, t: "cell", x: x + 182, y: y + 30, w: 82, h: 32, r: 10, s: v == null ? "outside" : v, f: v == null ? 12.5 : 15, c: v == null ? "is-slot" : `${late ? "is-bad" : TONE[r]} is-mono`, g: now.who === r && v != null ? 0.6 : late ? 0.4 : 0, z: v == null ? 0 : 0.6 });
        list.push({ k: `h${r}`, t: "text", x: x + 16, y: y + 69, s: bad ? `reads ${s.holds}, which is freed` : r === "R" && s.asleep ? `is asleep and holds ${s.holds}` : r === "R" && s.holds ? `holds ${s.holds}` : v == null ? "holds nothing" : "is inside", a: "start", c: bad ? "is-bad" : "", f: 12.5 });
      }
      // The list.
      list.push({ k: "lp", t: "area", x: 16, y: 246, w: 456, h: 146, r: 18, c: "is-soft" }, { k: "lt", t: "text", x: 34, y: 268, s: "the list", a: "start", c: "is-strong", f: 13 }, { k: "hd", t: "text", x: 54, y: NY, s: "head", c: "is-code", f: 13 });
      NX.forEach((x, i) => list.push({ k: `la${i}`, t: "line", x: i ? NX[i - 1] + 38 : 76, y: NY, x2: x - 39, y2: NY, c: "is-c1", head: 8 }));
      s.list.forEach((n, i) => list.push({ k: `n-${n}`, t: "cell", x: NX[i], y: NY, w: 70, h: 44, r: 12, s: n, f: 16, c: now.fresh === n ? "is-c1 is-f" : "is-c1", g: now.fresh === n ? 0.6 : 0, z: 0.5, start: [NX[i], NY + 62] }));
      // The writer and its waiting room.
      list.push({ k: "wp", t: "area", x: 490, y: 246, w: W - 506, h: 146, r: 18, c: "is-soft" }, { k: "dW", t: "dot", x: 518, y: 274, r: 17, s: "W", f: 14, c: `is-f ${TONE.W}`, g: now.who === "W" || now.who === "C" ? 0.9 : 0, z: 0.8 }, { k: "nW", t: "text", x: 546, y: 274, s: "writer W, with its waiting room", a: "start", c: "is-strong", f: 13.5 });
      if (!s.wait.length && !(s.holds && s.freed.includes(s.holds))) list.push({ k: "wn", t: "text", x: 546, y: 326, s: "nobody waits", a: "start", f: 12.5 });
      s.wait.forEach((w, i) => list.push({ k: `n-${w.n}`, t: "cell", x: TX(i), y: TY(i), w: 32, h: 28, r: 8, s: w.n, f: 13, c: w.n === s.holds ? `is-f ${TONE.R}` : "is-c0", g: now.n === w.n ? 0.7 : 0, z: 0.6, hop: 14 }, { k: `we${w.n}`, t: "text", x: TX(i), y: TY(i) + 22, s: w.e, c: "is-tick", f: 11 }));
      // The node that R holds, wherever it is.
      if (s.holds) {
        const i = s.list.indexOf(s.holds), j = s.wait.findIndex((w) => w.n === s.holds), gone = i < 0 && j < 0, to = i >= 0 ? [NX[i], NY - 26] : j >= 0 ? [TX(j) - 6, TY(j) - 18] : [578, 312];
        if (gone) list.push({ k: `n-${s.holds}`, t: "cell", x: 578, y: 330, w: 34, h: 30, r: 8, s: s.holds, f: 13, c: "is-ghost", z: 0 }, { k: "gt", t: "text", x: 604, y: 330, s: "freed", a: "start", c: "is-bad", f: 12.5 });
        list.push({ k: "hold", t: "line", x: 132, y: 114, x2: to[0], y2: to[1], q: i >= 0 ? [150, 240] : [220, 262], c: `is-dash ${gone ? "is-bad" : TONE.R}`, head: 9, g: gone ? 0.8 : 0.3 });
      }
      board.draw(list, instant);
      show([["epoch", s.epoch], ["nodes that wait", s.wait.length, s.wait.length > 5 ? "is-bad" : ""], ["nodes that were freed", s.freed.length]]);
      ui.setCaption(s.say);
    }
    const w = walk(fig, { start, step, draw, interval: 1900 });
    const LIST = () => (example === "asleep" ? ["R", "W", "S", "C", "S", "W", "W", "C", "W", "W", "S", "W", "W", "W", "C"] : need === 1 ? ["R", "W", "S", "C", "R"] : ["R", "W", "S", "C", "S", "S", "C", "R", "R", "C"]);
    const tool = tools(ui), again = () => w.run(LIST());
    w.button(tool, "R goes on", "R"); w.button(tool, "S comes or goes", "S"); w.button(tool, "W replaces a node", "W"); w.button(tool, "W tries to move the clock", "C");
    tool.toggle("A node waits for", [["2", "two epochs"], ["1", "one epoch"]], "2", (v) => { need = +v; again(); });
    tool.toggle("Reader R", [["slow", "is slow"], ["asleep", "falls asleep"]], "slow", (v) => { example = v; again(); });
    w.run(LIST(), false);
    w.player.playWhenVisible();
  });

  /* ============================================ how does the reader notice the writer? */
  register("version-read", (fig) => {
    const W = 872, H = 424, PW = 254, PY = 18, LY = 64, LH = 28, TONE = { R: "is-c5", W: "is-c0" };
    let check = true, example = "leaf";
    const ui = frame(fig, { title: "A reader that looks at the version twice" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    const LINES = {
      leaf: { R: ["v = version", "i = lower(30)", "r = values[i]", "version == v ?"], W: ["version = 5", "move 40", "move 30", "write 25", "version = 6"] },
      child: { R: ["p = parent version", "c = child for 40", "v = child version", "parent still p ?", "look for 40 in it"], W: ["lock both nodes", "move 30 and 40", "30 to the parent", "unlock both nodes"] },
    };
    const VAL = { 10: "a", 20: "b", 25: "x", 30: "c", 40: "d" };
    const start = () => ({ r: { pc: 0, got: {}, tries: 1, out: null, state: "" }, w: 0, v: 4, pv: 8, keys: [10, 20, 30, 40, null, null], old: [], split: 0, now: null, say: example === "leaf" ? "The reader looks for the key 30, while the writer wants to insert the key 25. You decide who goes on." : "The reader looks for the key 40, while the writer splits the node that contains this key. You decide who goes on." });
    const again = (s, why) => { s.r.pc = 0; s.r.got = {}; s.r.tries++; s.r.out = null; s.r.state = ""; s.say = why; };
    function reader(s) {
      const { r } = s, g = r.got;
      if (r.state === "ok" || r.state === "bad") return false;
      s.now = { who: "R", pc: r.pc };
      if (example === "leaf") {
        if (r.pc === 0) { if (s.v % 2) { s.say = `The version is ${s.v}, which is odd. A writer is inside, and the reader **must wait**.`; return true; } g[0] = s.v; r.pc = 1; s.say = r.tries > 1 ? `The reader begins again with the version, which is ${s.v} this time.` : `The reader begins with the version. Since ${s.v} is an **even** number, no writer is inside.`; }
        else if (r.pc === 1) { const i = s.keys.findIndex((k) => k == null || k >= 30); g[1] = i; r.pc = 2; s.say = `The reader searches the keys and ${s.keys[i] === 30 ? "finds 30" : "stops"} at place ${i}.`; }
        else if (r.pc === 2) {
          const k = s.keys[g[1]]; g[2] = VAL[k] || "?"; r.out = g[2]; r.pc = 3; r.state = "guess";
          if (!check) { r.state = k === 30 && !s.old.includes(g[1]) ? "ok" : "bad"; r.pc = 4; s.say = r.state === "ok" ? "The reader returns the value c. This is the right one, but the reader **can't be sure** of it." : `The reader returns the value ${g[2]}, which **belongs to the key ${k}**. Without the second look, nothing tells the reader that a writer was there.`; }
          else s.say = `The reader reads the value ${g[2]} at place ${g[1]}. Until it has looked at the version again, this is **only a guess**.${k !== 30 ? ` (In fact, the value belongs to the key ${k}.)` : ""}`;
        } else { g[3] = s.v; if (s.v !== g[0]) again(s, `The version is ${s.v} rather than ${g[0]}, so a writer **was there**. The reader throws its result away and starts again.`); else { r.state = "ok"; r.pc = 4; s.say = `The version is still ${s.v}. No writer was there in the meantime, and the value ${r.out} **is right**.`; } }
      } else {
        if (r.pc === 0) { if (s.pv % 2) { s.say = `The version of the parent is ${s.pv}, which is odd. A writer is inside, and the reader **must wait**.`; return true; } g[0] = s.pv; r.pc = 1; s.say = `The reader begins${r.tries > 1 ? " again" : ""} with the version of the parent, which is ${s.pv}.`; }
        else if (r.pc === 1) { if (s.pv !== g[0]) { again(s, `The version of the parent is ${s.pv} rather than ${g[0]}, and the reader must start again.`); return true; } g[1] = s.split > 1 ? "N" : "L"; r.pc = 2; s.say = `According to the parent, the key 40 is in the child ${g[1]}. The version of the parent is still ${s.pv}, so this pointer is right.`; }
        else if (r.pc === 2) { if (s.v % 2) { s.say = `The version of the child is ${s.v}, which is odd. A writer is inside, and the reader **must wait**.`; return true; } g[2] = g[1] === "N" ? 0 : s.v; r.pc = check ? 3 : 4; s.say = `The reader reads the version of the child, which is ${g[2]}.${g[1] === "L" && s.split ? " However, this is the version **after** the split." : ""}`; }
        else if (r.pc === 3) { if (s.pv !== g[0]) again(s, `The version of the parent is ${s.pv} rather than ${g[0]}, so the child **may have been split**. The reader must start again.`); else { g[3] = s.pv; r.pc = 4; s.say = "The parent hasn't changed. The version therefore belongs to the **right child**."; } }
        else { const there = g[1] === "N" || !s.split; if (g[1] === "L" && s.v !== g[2]) { again(s, `The version of the child is ${s.v} rather than ${g[2]}, and the reader must start again.`); return true; } r.out = there ? "d" : "none"; r.state = there ? "ok" : "bad"; r.pc = 5; s.say = there ? `The reader **finds the key 40** in the child ${g[1]}, whose version is still the same.` : "The key 40 **isn't in this child**, and the reader claims that it doesn't exist. The version was right, but it belonged to the wrong child."; }
      }
      return true;
    }
    function writer(s) {
      const n = LINES[example].W.length;
      if (s.w >= n) return false;
      s.now = { who: "W", pc: s.w };
      if (example === "leaf") {
        if (s.w === 0) { s.v = 5; s.say = "The writer begins by making the version **odd**, which tells everyone that a writer is inside."; }
        else if (s.w === 1) { s.keys[4] = 40; s.old = [3]; s.now.at = 4; s.say = "To make room for the new key, the writer moves the larger keys one place to the right."; }
        else if (s.w === 2) { s.keys[3] = 30; s.old = [2]; s.now.at = 3; s.say = "To make room for the new key, the writer moves the larger keys one place to the right."; }
        else if (s.w === 3) { s.keys[2] = 25; s.old = []; s.now.at = 2; s.say = `The writer puts the key 25 and its value into place 2${s.r.got[1] === 2 ? ", which is **where the reader found 30**" : ""}.`; }
        else { s.v = 6; s.say = "The version is **even** again, and the insert is done."; }
      } else {
        if (s.w === 0) { s.pv = 9; s.v = 5; s.say = "The writer makes both versions **odd**, that of the parent and that of the child."; }
        else if (s.w === 1) { s.split = 1; s.say = "The keys 30 and 40 move into a new node N."; }
        else if (s.w === 2) { s.split = 2; s.say = "The parent gets the key 30 and a pointer to the new node."; }
        else { s.pv = 10; s.v = 6; s.say = "Both versions are **even** again, and the split is done."; }
      }
      s.w++;
      return true;
    }
    const step = (s, who) => (who === "R" ? reader(s) : writer(s));
    function draw(s, _, instant) {
      const list = [], now = s.now || {}, { r } = s, L = LINES[example], px = { R: 16, W: W - 16 - PW };
      for (const who of ["R", "W"]) {
        const x = px[who], pc = who === "R" ? r.pc : s.w, lines = L[who];
        list.push({ k: `p${who}`, t: "area", x, y: PY, w: PW, h: 178, r: 16, c: "is-soft" }, { k: `pn${who}`, t: "text", x: x + 16, y: PY + 20, s: who === "R" ? "reader" : "writer", a: "start", c: `is-strong ${TONE[who]}`, f: 13.5 });
        lines.forEach((text, j) => {
          const off = who === "R" && !check && j === 3, next = j === pc && !off, seen = who === "R" ? r.got[j] : null;
          list.push({ k: `l${who}${example}${j}`, t: "cell", x: x + 90, y: LY + j * LH, w: 148, h: 23, r: 7, s: off ? "no second look" : text, f: 11.5, c: `is-mono ${off ? "is-ghost" : next ? `${TONE[who]} is-pick` : "is-slot"}`, g: next ? 0.3 : 0, z: next ? 0.4 : 0.1 });
          if (seen != null) list.push({ k: `g${j}`, t: "text", x: x + 176, y: LY + j * LH, s: `→ ${seen}`, a: "start", c: "is-num", f: 13 });
        });
      }
      // The answer of the reader.
      const cx = W / 2, st = r.state, LOOK = { guess: ["is-c3", "only a guess"], ok: ["is-ok", "the right answer"], bad: ["is-bad", "a wrong answer"] }[st] || ["is-slot", "no answer yet"];
      list.push({ k: "at", t: "text", x: cx, y: PY + 20, s: `the answer for the key ${example === "leaf" ? 30 : 40}`, c: "is-strong", f: 13.5 }, { k: "aw", t: "cell", x: cx, y: 92, w: 112, h: 58, r: 15, s: r.out || "", f: r.out === "none" ? 16 : 24, c: `${LOOK[0]} ${st && st !== "guess" ? "is-f" : ""}`, g: st ? 0.8 : 0, z: st ? 0.7 : 0 }, { k: "as", t: "text", x: cx, y: 142, s: LOOK[1], c: LOOK[0] === "is-slot" ? "" : LOOK[0], f: 13 }, { k: "an", t: "text", x: cx, y: 166, s: r.tries > 1 ? "in the second round" : "in the first round", f: 12 });
      // A node: its version, and its places.
      const KW = example === "leaf" ? 64 : 52;
      const node = (k, x, y, keys, version, name, vals) => {
        const n = keys.length, w = n * KW + 24, x0 = x - (n * KW) / 2, odd = version % 2, h = vals ? 144 : 80;
        list.push({ k: `f${k}`, t: "area", x: x - w / 2, y: y - 38, w, h, r: 16, c: odd ? "is-c0" : "is-soft", start: [x - w / 2, y - 38] });
        list.push({ k: `vn${k}`, t: "text", x: x - w / 2 + 14, y: y - 20, s: name, a: "start", c: "is-strong", f: 12.5 }, { k: `v${k}`, t: "cell", x: x + w / 2 - (vals ? 62 : 56), y: y - 20, w: vals ? 104 : 94, h: 23, r: 11, s: `version ${version}`, f: 12.5, c: odd ? "is-c0 is-f" : "", g: odd ? 0.7 : 0, z: 0.5 });
        keys.forEach((key, i) => { const xi = x0 + (i + 0.5) * KW; list.push({ k: `sl${k}${i}`, t: "cell", x: xi, y: y + 14, w: KW - 6, h: 34, r: 8, c: "is-slot", z: 0 }); if (vals) list.push({ k: `sv${k}${i}`, t: "cell", x: xi, y: y + 52, w: KW - 6, h: 34, r: 8, c: "is-slot", z: 0 }); });
        return (i) => x0 + (i + 0.5) * KW;
      };
      if (example === "leaf") {
        const y = 266, at = node("leaf", cx, y, s.keys, s.v, "a leaf", true), i = r.got[1];
        list.push({ k: "kn", t: "text", x: cx - 3 * KW - 24, y: y + 14, s: "keys", a: "end", f: 12.5 }, { k: "vl", t: "text", x: cx - 3 * KW - 24, y: y + 52, s: "values", a: "end", f: 12.5 });
        s.keys.forEach((key, j) => {
          const x = at(j), old = s.old.includes(j), hot = now.at === j;
          list.push({ k: `pl${j}`, t: "text", x, y: y + 82, s: j, c: "is-tick", f: 11 });
          if (key == null) return;
          const kk = old ? `o${j}` : key, c = key === 25 ? "is-c0" : key === 30 ? "is-c5" : "is-c1", from = key === 25 ? [x, y + 110] : [at(j - (hot ? 1 : 0)), y + 14];
          list.push({ k: `k${kk}`, t: "cell", x, y: y + 14, w: KW - 14, h: 26, r: 7, s: key, c, o: old ? 0.4 : 1, g: hot ? 0.6 : 0, z: 0.5, start: from }, { k: `w${kk}`, t: "cell", x, y: y + 52, w: KW - 14, h: 26, r: 7, s: VAL[key], c: st && i === j ? (st === "bad" ? "is-bad is-f" : st === "ok" ? "is-ok is-f" : "is-c3 is-f") : c, o: old ? 0.4 : 1, g: st && i === j ? 0.6 : hot ? 0.6 : 0, z: 0.5, start: [from[0], from[1] + (key === 25 ? 0 : 38)] });
        });
        if (i != null) list.push({ k: "ptr", t: "cell", x: at(i), y: y + 113, w: 54, h: 24, r: 12, s: `i = ${i}`, f: 12.5, c: `is-f ${TONE.R}`, g: 0.4, z: 0.7 }, { k: "ptl", t: "line", x: at(i), y: y + 100, x2: at(i), y2: y + 91, c: TONE.R, head: 7 });
      } else {
        const py = 246, y = 368, split = s.split, atp = node("par", cx, py, [null, null, null, null], s.pv, "the parent"), xl = 178, xn = cx, xq = W - 178;
        const atl = node("L", xl, y, [null, null, null, null], s.v, "child L"), atq = node("Q", xq, y, [null, null, null, null], 2, "child Q");
        const key = (k, x, yy, on, start) => list.push({ k: `k${k}`, t: "cell", x, y: yy + 14, w: KW - 14, h: 26, r: 7, s: k, c: k === 40 ? "is-c5" : "is-c1", g: on ? 0.6 : 0, z: 0.5, start: start || [x, yy + 14] });
        list.push({ k: "k50", t: "cell", x: atp(split > 1 ? 1 : 0), y: py + 14, w: KW - 14, h: 26, r: 7, s: 50, c: "is-c1", z: 0.5 });
        if (split > 1) list.push({ k: "kp30", t: "cell", x: atp(0), y: py + 14, w: KW - 14, h: 26, r: 7, s: 30, c: "is-c0", g: now.who === "W" && now.pc === 2 ? 0.6 : 0, z: 0.5, start: [atp(0), py + 60] });
        const atn = split ? node("N", xn, y, [null, null, null, null], 0, "new node N") : null;
        [10, 20].forEach((k, j) => key(k, atl(j), y)); [30, 40].forEach((k, j) => key(k, split ? atn(j) : atl(j + 2), y, now.who === "W" && now.pc === 1)); [50, 60, 70].forEach((k, j) => { if (k !== 50) key(k, atq(j), y); else list.push({ k: "kq50", t: "cell", x: atq(0), y: y + 14, w: KW - 14, h: 26, r: 7, s: 50, c: "is-c1", z: 0.5 }); });
        const edge = (k, x, xx, c) => list.push({ k, t: "line", x, y: py + 43, x2: xx, y2: y - 41, q: [x, y - 60], c, head: 8, g: c.includes("c5") ? 0.5 : 0 }), g = r.got[1];
        edge("eL", atp(0) - KW / 2, xl, g === "L" ? "is-c5 is-bold" : "is-c7"); if (split > 1) edge("eN", atp(0) + KW / 2, xn, g === "N" ? "is-c5 is-bold" : "is-c7"); edge("eQ", atp(split > 1 ? 1 : 0) + KW / 2, xq, "is-c7");
      }
      board.draw(list, instant);
      show([["rounds of the reader", r.tries], ["writes of the reader", 0, "is-cur"]]);
      ui.setCaption(s.say);
    }
    const w = walk(fig, { start, step, draw, interval: 1800 });
    const LIST = () => (example === "leaf" ? ["R", "R", "W", "W", "W", "W", "W", "R", "R", "R", "R", "R", "R"] : ["R", "R", "W", "W", "W", "W", "R", "R", "R", "R", "R", "R", "R"]);
    board.pick((key) => { if (key[0] === "l") w.go(key[1]); });
    const tool = tools(ui), rerun = () => w.run(LIST());
    w.button(tool, "The reader goes on", "R"); w.button(tool, "The writer goes on", "W");
    tool.toggle("Example", [["leaf", "an insert into a leaf"], ["child", "a split of the child"]], example, (v) => { example = v; rerun(); });
    tool.toggle("The second look", [["on", "with"], ["off", "without"]], "on", (v) => { check = v === "on"; rerun(); });
    w.run(LIST(), false);
    w.player.playWhenVisible();
  });

  /* ============================================ is there an order that explains the history? */
  register("history-search", (fig) => {
    const W = 872, H = 428, X0 = 82, HA = 44, HB = 72, TOP = 116, TH = 288, DEEP = 8;
    let k = 5, memory = false, fits = false;
    const ui = frame(fig, { title: "The search for an order" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    const dx = () => (W - X0 - 14) / (k + 1), x = (i) => X0 + i * dx(), y = (i, j) => TOP + (TH * (j + 0.5)) / 2 ** i;
    // The steps of the search until `leaf` paths are done: 2 writes for each branch, and 1 read for each path.
    const steps = (leaf) => leaf + 2 * sum(range(k, (i) => Math.ceil(leaf / 2 ** (k - i - 1))));
    function film() {
      if (fits) return [...range(k + 1, (i) => ({ go: i })), { go: k, fail: true }, { found: true }];
      if (memory) return [...range(k + 1, (i) => ({ go: i })), ...range(k, (i) => ({ back: i + 1 }))];
      const n = 2 ** k;
      return k <= 5 ? range(n + 1, (leaf) => ({ leaf })) : range(33, (f) => ({ leaf: Math.round((f * n) / 32) }));
    }
    const branch = (i, j, c) => { const a = x(i), b = x(i + 1), y1 = y(i, j), y2 = y(i + 1, 2 * j + c), m = (a + b) / 2; return `M${a.toFixed(1)} ${y1.toFixed(1)}C${m.toFixed(1)} ${y1.toFixed(1)} ${m.toFixed(1)} ${y2.toFixed(1)} ${b.toFixed(1)} ${y2.toFixed(1)}`; };
    function draw(f, _, instant) {
      const list = [], d = dx(), n = 2 ** k, f11 = d < 40 ? 10 : 12.5, impossible = 99, want = fits ? 2 * k - 1 : impossible;
      // The history: in each round, two writes overlap.
      list.push({ k: "ha", t: "text", x: X0 - 12, y: HA, s: "thread 1", a: "end", c: "is-c5", f: 12.5 }, { k: "hb", t: "text", x: X0 - 12, y: HB, s: "thread 2", a: "end", c: "is-c0", f: 12.5 });
      range(k).forEach((i) => {
        const big = d > 74;
        list.push({ k: `a${i}`, t: "area", x: x(i) + d * 0.05, y: HA - 11, w: d * 0.72, h: 22, r: Math.min(7, d / 6), c: "is-c5" }, { k: `at${i}`, t: "text", x: x(i) + d * 0.41, y: HA, s: `${big ? "write " : ""}${2 * i + 1}`, c: "is-strong", f: f11 });
        list.push({ k: `b${i}`, t: "area", x: x(i) + d * 0.2, y: HB - 11, w: d * 0.72, h: 22, r: Math.min(7, d / 6), c: "is-c0" }, { k: `bt${i}`, t: "text", x: x(i) + d * 0.56, y: HB, s: `${big ? "write " : ""}${2 * i + 2}`, c: "is-strong", f: f11 });
        if (f.found) { const last = i === k - 1, r = Math.min(5, d / 8); list.push({ k: `da${i}`, t: "dot", x: x(i) + d * (last ? 0.7 : 0.13), y: HA + 11, r, c: "is-ok is-f", g: 0.6, z: 0.8 }, { k: `db${i}`, t: "dot", x: x(i) + d * (last ? 0.27 : 0.84), y: HB + 11, r, c: "is-ok is-f", g: 0.6, z: 0.8 }); }
      });
      list.push({ k: "r", t: "area", x: x(k) + d * 0.08, y: HA - 11, w: d * 0.84, h: 22, r: Math.min(7, d / 6), c: fits ? "is-ok" : "is-bad" }, { k: "rt", t: "text", x: x(k) + d * 0.5, y: HA, s: `${d > 66 ? "read " : ""}${want}`, c: "is-strong", f: f11 });
      if (f.found) list.push({ k: "dr", t: "dot", x: x(k) + d * 0.5, y: HA + 11, r: Math.min(5, d / 8), c: "is-ok is-f", g: 0.6, z: 0.8 });
      list.push({ k: "ax", t: "line", x: X0, y: HB + 24, x2: W - 14, y2: HB + 24, c: "is-axis", head: 7 }, { k: "axt", t: "text", x: X0 - 12, y: HB + 24, s: "time", a: "end", f: 11.5 });
      let done = 0;
      if (fits || memory) {
        // Two states after each round: the last write was the even number (above), or the odd one (below).
        const E = TOP + TH * 0.34, O = TOP + TH * 0.72, to = f.go != null ? f.go : k, back = f.back || 0, S = (a, y1, b, y2, bow = 0) => { const m = (a + b) / 2; return `M${a.toFixed(1)} ${y1}C${m.toFixed(1)} ${y1 + bow} ${m.toFixed(1)} ${y2 + bow} ${b.toFixed(1)} ${y2}`; };
        list.push({ k: "ev", t: "text", x: X0 - 12, y: E, s: "start", a: "end", f: 12 });
        list.push({ k: "en", t: "text", x: X0 + 2, y: TOP + 8, s: "above: the even number was written last", a: "start", f: 12 }, { k: "on", t: "text", x: X0 + 2, y: TOP + TH - 12, s: "below: the odd number was written last", a: "start", f: 12 });
        range(k).forEach((i) => {
          const went = i < to, odd = f.found ? i === k - 1 : back > 0 && i >= k - back, live = went && (f.go === i + 1 || f.found);
          list.push({ k: `m${i}`, t: "path", d: S(x(i), E, x(i + 1), E), c: went ? (f.found && i < k - 1 ? "is-ok is-bold" : live && !f.found ? "is-cur is-bold" : "is-bad") : "is-hair", g: live ? 0.6 : 0, o: went ? 1 : 0.7 });
          list.push({ k: `o${i}`, t: "path", d: S(x(i), E, x(i + 1), O), c: odd ? (f.found ? "is-ok is-bold" : "is-bad") : "is-hair", g: odd && (f.found || i === k - back) ? 0.6 : 0, o: odd ? 1 : 0.7 });
          // The other state of this round: both of its first writes lead to something that the search already knows.
          if (memory && !fits && i > 0) { const hit = back > 0 && i > k - back; list.push({ k: `h${i}`, t: "path", d: S(x(i), O, x(i) + d * 0.5, E + 5) + S(x(i), O, x(i) + d * 0.5, E + (O - E) * 0.5), c: hit ? "is-c3 is-dash" : "is-hair", head: d > 40 && hit ? 7 : 0, g: hit && i === k - back + 1 ? 0.6 : 0, o: hit ? 0.95 : 0.35 }); }
        });
        const rr = Math.min(8, d / 5);
        range(k + 1).forEach((i) => { const on = i <= to, now = f.go === i && !f.fail; list.push({ k: `e${i}`, t: "dot", x: x(i), y: E, r: rr, c: on ? (f.found && i < k ? "is-ok is-f" : now ? "is-cur is-f" : "is-bad is-f") : "is-slot", g: now ? 0.9 : 0, z: 0.6 }); if (i) { const od = f.found ? i === k : back > 0 && i > k - back; list.push({ k: `q${i}`, t: "dot", x: x(i), y: O, r: rr, c: od ? (f.found ? "is-ok is-f" : "is-bad is-f") : "is-slot", g: od && (f.found || i === k - back + 1) ? 0.9 : 0, z: 0.6 }); } });
        done = f.found ? 2 * k + 4 : f.fail ? 2 * k + 1 : f.go != null ? 2 * f.go : 2 * k + 4 + 4 * (back - 1);
        const rd = (key, yy, on, ok) => { if (on) list.push({ k: key, t: "text", x: x(k) + rr + 8, y: yy, s: d > 66 ? (ok ? "fits" : "doesn't fit") : ok ? "✓" : "✗", a: "start", c: ok ? "is-ok" : "is-bad", f: 12.5 }); };
        rd("re", E, f.fail || f.found || back > 0, false); rd("ro", O, f.found || back > 0, fits);
      } else {
        const L = f.leaf, deep = Math.min(k, DEEP), now = L < n ? L : -1, visited = [], open = [], path = [];
        for (let i = 0; i < deep; i++) for (let j = 0; j < 2 ** i; j++) for (const c of [0, 1]) { const q = 2 * j + c, size = n / 2 ** (i + 1); if (now >= 0 && L > 0 && Math.floor((L - 1) / size) === q) path.push(branch(i, j, c)); if (q * size < L) visited.push(branch(i, j, c)); else open.push(branch(i, j, c)); }
        if (k > DEEP && L > 0 && L < n) { const yy = y(DEEP, Math.floor((L - 1) / 2 ** (k - DEEP))).toFixed(1); path.push(`M${x(DEEP).toFixed(1)} ${yy}L${x(k).toFixed(1)} ${yy}`); }
        if (k > DEEP) {   // the lines would lie closer than a pixel
          list.push({ k: "rest", t: "area", x: x(DEEP), y: TOP, w: x(k) - x(DEEP), h: TH, r: 3, c: "is-soft" }, { k: "rest2", t: "area", x: x(DEEP), y: TOP, w: x(k) - x(DEEP), h: Math.max(0.5, (TH * L) / n), r: 3, c: "bd-solid is-bad", o: 0.32 });
          list.push({ k: "many", t: "text", x: (x(DEEP) + x(k)) / 2, y: TOP + TH / 2, s: `${comma(n)} paths`, c: "is-strong", f: 15 });
        }
        list.push({ k: "open", t: "path", d: open.join("") || "M0 0L0 0", c: "is-hair", o: k > 5 ? 0.6 : 1 }, { k: "seen", t: "path", d: visited.join("") || "M0 0L0 0", c: "is-bad", o: k > 5 ? 0.45 : 0.7 }, { k: "path", t: "path", d: path.join("") || "M0 0L0 0", c: "is-cur is-bold", g: path.length ? 0.7 : 0, o: path.length ? 1 : 0 });
        list.push({ k: "ev", t: "text", x: X0 - 12, y: y(0, 0), s: "start", a: "end", f: 12 }, { k: "root", t: "dot", x: X0, y: y(0, 0), r: 7, c: "is-cur is-f", g: 0.3, z: 0.6 });
        if (k <= 5) range(k, (i) => range(2 ** (i + 1)).forEach((j) => { const size = n / 2 ** (i + 1), on = j * size < L, r = Math.min(12, TH / 2 ** (i + 1) / 2.6), label = k <= 3; list.push({ k: `d${i}-${j}`, t: label ? "cell" : "dot", x: x(i + 1), y: y(i + 1, j), r: label ? 8 : Math.max(2.5, r * 0.8), w: 30, h: 22, s: label ? 2 * i + (j % 2 ? 1 : 2) : "", f: 12, c: on ? (label ? "is-bad" : "is-bad is-f") : "is-slot", g: on && i === k - 1 && j === L - 1 ? 0.9 : 0, z: 0.5 }); }));
        if (L > 0) list.push({ k: "no", t: "text", x: x(k) + (k <= 3 ? 26 : 14), y: k <= 5 ? y(k, L - 1) : TOP + (TH * L) / n - 8, s: d > 66 ? "doesn't fit" : "✗", a: "start", c: "is-bad", f: 12.5 });
        done = steps(L);
      }
      board.draw(list, instant);
      show([["rounds", k], ["steps of the search", comma(done), "is-cur"], ["paths in the whole tree", comma(n)]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const n = 2 ** k;
      if (f.found) return `The search has found an order after **${2 * k + 4} steps**. The green points mark the moment at which every operation takes effect: in the last round, ${2 * k} is written before ${2 * k - 1}.`;
      if (fits) return "The read must return the last value that was written, which depends on the order of the **last round**. The search tries both orders.";
      if (memory) return f.back === k ? `With the memo, the search takes only **${6 * k} steps**. There are merely two states after every round, and none of them is searched twice.`
        : f.back === 1 ? "The other order of the last round doesn't fit either. From now on, the search remembers these states as **dead ends**."
        : f.back ? "The search tries the other order of this round. After one more write, it arrives at a state that it **already knows** (yellow), and stops there."
        : "The search chooses one order for every round until it comes to the read.";
      return f.leaf === n ? `The search has tried **all ${comma(n)} paths**, which took ${comma(steps(n))} steps. Nobody ever wrote 99, so no order can explain this history.`
        : f.leaf ? "The read **doesn't fit**, and the search goes back to the last round that has another order."
        : "In every round, two writes overlap, and either of them can be the first. The search must **choose** an order for each round before it comes to the read.";
    }
    const player = new Player(fig, { frames: film(), interval: 520, say, apply: draw });
    const again = () => { player.setFrames(film()); player.play(); };
    const tool = tools(ui);
    tool.slider("Rounds", { min: 1, max: 20, value: k }, (v) => { k = v; again(); });
    tool.toggle("Dead ends", [["no", "are forgotten"], ["yes", "are remembered"]], "no", (v) => { memory = v === "yes"; again(); });
    tool.toggle("The last read", [["no", "is impossible"], ["yes", "fits"]], "no", (v) => { fits = v === "yes"; again(); });
    player.playWhenVisible();
  });
})();
