/* Figures of chapters 1 and 2: counting steps, time complexity, Karatsuba's
   multiplication, lists in memory, how a list grows, values and references,
   linked lists, and a gap buffer. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { reduced } = V;
  const { Board, Points, Program, t, tools, facts, film, swap, replay, story, bracket, pointer, comma, fixed, plural, nb, range, rng, onView } = V.kit;

  /* ------------------------------------------------------------------------ count-steps
     The lines of the function are the rows, and the numbers of the list are the columns. Each run of a line puts one
     brick into its row. At the end, a copy of each brick falls into one long bar: 2n + 2 bricks are always there. */
  V.register("count-steps", (fig) => {
    const ui = V.frame(fig, { title: t("How many steps does this function take?", "Montako askelta funktio suorittaa?"), split: true });
    const W = 840, X0 = 188, board = new Board(ui, W, 336, { min: 600 });
    const program = new Program(ui, {
      cpp: `
int count_even(const std::vector<int>& numbers) {
    int result = 0;  §zero
    for (int x : numbers) {  §for
        if (x % 2 == 0) {  §if
            result += 1;  §add
        }
    }
    return result;  §return
}`,
      python: `
def count_even(numbers):
    result = 0  §zero
    for x in numbers:  §for
        if x % 2 == 0:  §if
            result += 1  §add
    return result  §return`,
    });
    const ROWS = [["zero", "result = 0", 0], ["for", "for", 0], ["if", "if", 1], ["add", "result += 1", 2], ["return", "return", 0]];
    const ROW = Object.fromEntries(ROWS.map(([name], i) => [name, i])), rowY = (i) => 114 + 31 * i, SUM = 288;
    const MIXED = [5, 4, 1, 7, 9, 6, 3, 8, 2, 5, 7, 4], even = (x) => x % 2 === 0, other = (x) => ((x - 1) ^ 1) + 1;   // 5 and 6, 3 and 4: the neighbour of the other kind
    const KINDS = { mixed: MIXED, even: MIXED.map((x) => (even(x) ? x : other(x))), none: MIXED.map((x) => (even(x) ? other(x) : x)) };
    let list = MIXED.slice(0, 6), runs = [], player = null, kind = null;

    function film() {
      const n = list.length, k = list.filter(even).length, F = [], seen = {};
      const step = (line, at, cap, hold) => { runs.push({ line, at }); F.push({ line, at, done: runs.length, cap, hold }); };
      const more = t("It goes on like this for each number. An odd number takes two steps, and an even number takes three.", "Sama toistuu jokaisen luvun kohdalla. Parittomaan lukuun kuluu kaksi askelta ja parilliseen kolme.");
      runs = [];
      F.push({ done: 0, at: -1, hold: 3.4, cap: t("The function counts the even numbers in a list. Each time one of its lines runs, we count this as one **step**.", "Funktio laskee, montako parillista lukua listassa on. Aina kun jokin sen riveistä suoritetaan, laskemme yhden **askeleen**.") });
      step("zero", -1, t("The first line runs once, before the loop begins.", "Ensimmäinen rivi suoritetaan kerran ennen silmukkaa."), 2.2);
      list.forEach((x, i) => {
        const fresh = !seen[even(x)] && i < 3, wait = fresh ? 2 : 0.55;
        step("for", i, !fresh ? more : i ? t(`The next number is ${x}.`, `Seuraava luku on ${x}.`) : t(`The loop takes the first number, so \`x\` is ${x}.`, `Silmukka ottaa listan ensimmäisen luvun, joten \`x\` on ${x}.`), wait);
        if (!even(x)) step("if", i, fresh ? t(`The line with \`if\` runs. The number ${x} is odd, so the line inside the \`if\` is skipped. This round of the loop took two steps.`, `Rivi \`if\` suoritetaan. Luku ${x} on pariton, joten ehdon sisällä oleva rivi jää väliin. Tähän kierrokseen kului kaksi askelta.`) : more, fresh ? 4 : wait);
        else {
          step("if", i, fresh ? t(`The line with \`if\` runs, and ${x} is even.`, `Rivi \`if\` suoritetaan, ja luku ${x} on parillinen.`) : more, wait);
          step("add", i, fresh ? t("So the line inside the `if` runs too, and this round took three steps.", "Siksi myös ehdon sisällä oleva rivi suoritetaan, ja tähän kierrokseen kului kolme askelta.") : more, fresh ? 3.4 : wait);
        }
        seen[even(x)] = true;
      });
      step("return", n, t("After the loop, the last line runs once.", "Silmukan jälkeen viimeinen rivi suoritetaan kerran."), 2.2);
      const all = comma(runs.length), low = 2 * n + 2, high = 3 * n + 2;
      F.push({ done: runs.length, at: n, end: true, cap: k === 0
        ? t(`None of the numbers is even, so the line inside the \`if\` never runs. This makes ${nb("2n + 2")} = **${low} steps**, and it can't be less.`, `Mikään luvuista ei ole parillinen, joten ehdon sisällä olevaa riviä ei suoriteta kertaakaan. Askelia on ${nb("2n + 2 =")}\u00a0**${low}**, eikä niitä voi olla vähempää.`)
        : k === n
          ? t(`All numbers are even, so the line inside the \`if\` runs each time. This makes ${nb("3n + 2")} = **${high} steps**, and it can't be more.`, `Kaikki luvut ovat parillisia, joten ehdon sisällä oleva rivi suoritetaan joka kerta. Askelia on ${nb("3n + 2 =")}\u00a0**${high}**, eikä niitä voi olla enempää.`)
          : t(`Together, this makes **${all} steps**. The turquoise ones are always there, ${nb(`2n + 2 = ${low}`)} of them, and each even number adds a green one.`, `Yhteensä askelia on **${all}**. Turkooseja askelia on aina ${nb(`2n + 2 = ${low}`)}, ja jokainen parillinen luku tuo lisää yhden vihreän.`) });
      return F;
    }

    function draw(f, instant) {
      const n = list.length, q = Math.min(72, 636 / (n + 2)), X = (col) => X0 + (col + 1.5) * q, wide = q - 8, L = [], on = f.line ? ROW[f.line] : -1;
      const p = Math.min(28, 620 / (3 * n + 2)), size = Math.min(22, p - 4), many = {}, k = list.filter(even).length;
      const loop = f.line === "for" || f.line === "if" || f.line === "add";
      // The line that runs now, and the number that it works on.
      if (on >= 0) L.push({ k: "band", t: "area", x: 12, y: rowY(on) - 14, w: W - 24, h: 28, r: 9, c: "is-cur is-soft" });
      if (loop) L.push({ k: "beam", t: "area", x: X(f.at) - q / 2 + 1, y: 34, w: q - 2, h: rowY(4) + 14 - 34, r: 9, c: "is-cur is-soft", o: 0.75 });
      ROWS.forEach(([name, text, deep], i) => {
        L.push({ k: `n${i}`, t: "text", x: 24 + 17 * deep, y: rowY(i), s: text, a: "start", f: 13, c: `is-code${i === on ? " is-cur" : ""}` });
        for (const col of i === 0 ? [-1] : i === 4 ? [n] : range(n)) L.push({ k: `s${i}-${col}`, t: "area", x: X(col) - wide / 2, y: rowY(i) - 10, w: wide, h: 20, r: 6, c: i === 3 ? "is-ok" : "is-done", o: 0.55 });
      });
      // The list. `x` is the present number.
      list.forEach((x, i) => L.push({ k: `e${i}`, t: "cell", x: X(i), y: 56, w: Math.min(46, wide), h: 34, r: 8, s: x, f: 15, sub: i, say: `${x}, ${even(x) ? t("even", "parillinen") : t("odd", "pariton")}`, c: `is-pick ${loop && i === f.at ? "is-cur" : even(x) && (i < f.at || f.end) ? "is-ok" : ""}`, g: loop && i === f.at ? 0.3 : 0, z: loop && i === f.at ? 0.5 : 0.15 }));
      if (loop) L.push({ k: "x", t: "text", x: X(f.at), y: 9, s: "x", c: "is-code is-cur", f: 14 }, { k: "xa", t: "line", x: X(f.at), y: 18, x2: X(f.at), y2: 33, head: 7, c: "is-cur" });
      // One brick for each run of a line.
      runs.slice(0, f.done).forEach(({ line, at }, j) => {
        const i = ROW[line], now = j === f.done - 1 && !f.end;
        many[i] = (many[i] || 0) + 1;
        L.push({ k: `t${i}-${at}`, t: "cell", x: X(at), y: rowY(i), w: wide, h: 20, r: 6, c: line === "add" ? "is-ok is-f" : now ? "is-cur is-f" : "is-done is-f", g: now ? 0.3 : 0, z: now ? 0.6 : 0.12, start: [X0 - 34, rowY(i), 12, 12], hop: 12 });
      });
      ROWS.forEach((_, i) => L.push({ k: `c${i}`, t: "text", x: X0 - 16, y: rowY(i), s: many[i] || 0, a: "end", f: 14, c: many[i] ? "is-num" : "is-tick" }));
      // The sum, and all bricks in one bar. The part at its right depends on the numbers.
      L.push({ k: "rule", t: "line", x: 24, y: rowY(4) + 21, x2: X0 - 12, y2: rowY(4) + 21, c: "is-axis" }, { k: "word", t: "text", x: 24, y: SUM, s: t("steps", "askelia"), a: "start", f: 13, c: "is-strong" }, { k: "sum", t: "text", x: X0 - 16, y: SUM, s: comma(f.done), a: "end", f: 26, c: "is-num" });
      const cut = X0 + (2 * n + 2) * p, end = cut + n * p;
      L.push({ k: "bar", t: "area", x: X0, y: SUM - 15, w: cut - X0 - 2, h: 30, r: 8, c: "is-done", o: 0.8 }, { k: "bar2", t: "area", x: cut + 2, y: SUM - 15, w: n * p - 2, h: 30, r: 8, c: "is-ok", o: 0.8 });
      const near = n * p < 160;       // the two marks are too close to each other for two texts that end there
      L.push({ k: "tick1", t: "line", x: cut, y: SUM + 19, x2: cut, y2: SUM + 25, c: "is-done" }, { k: "tick2", t: "line", x: end, y: SUM + 19, x2: end, y2: SUM + 25, c: "is-ok" },
        { k: "low", t: "text", x: cut + (near ? -4 : 2), y: SUM + 35, s: t(`at least 2n + 2 = ${2 * n + 2}`, `vähintään 2n + 2 = ${2 * n + 2}`), a: "end", f: 12.5, c: "is-done" },
        { k: "high", t: "text", x: near ? cut + 12 : end + 2, y: SUM + 35, s: t(`at most 3n + 2 = ${3 * n + 2}`, `enintään 3n + 2 = ${3 * n + 2}`), a: near ? "start" : "end", f: 12.5, c: "is-ok" });
      if (f.end) {
        const order = ["zero", "for", "if", "return", "add"], all = runs.map((r, j) => ({ ...r, j })).sort((a, b) => order.indexOf(a.line) - order.indexOf(b.line) || a.j - b.j);
        all.forEach(({ line, at }, j) => L.push({ k: `b${line}${at}`, t: "cell", x: line === "add" ? cut + 2 + (j - 2 * n - 2 + 0.5) * p : X0 + (j + 0.5) * p - 1, y: SUM, w: size, h: size, r: Math.min(6, size / 3), c: line === "add" ? "is-ok is-f" : "is-done is-f", g: 0, z: 0.3, start: [X(at), rowY(ROW[line]), wide, 20], hop: 10, delay: 0.022 * j }));
      }
      board.draw(L, instant);
      board.follow(loop ? X(f.at) : f.end ? cut - 60 : 0, instant);
      program.set(...(f.line ? [f.line] : []));
      ui.setCaption(f.cap);
    }

    // Another list: the result is there at once, and the button of the player shows the whole way.
    function change(next) {
      list = next;
      const F = film();
      if (kind) kind.set(["mixed", "even", "none"].find((key) => list.every((x, i) => x === KINDS[key][i])) || null);
      swap(player, F, F.length - 1);
    }
    player = new V.Player(fig, { frames: film(), interval: 700, apply(f, i, instant) { draw(f, instant && !(player && player.soft)); } });
    const T = tools(ui);
    kind = T.toggle(t("Numbers", "Luvut"), [["mixed", t("Some are even", "Osa parillisia")], ["even", t("All are even", "Kaikki parillisia")], ["none", t("None is even", "Ei parillisia")]], "mixed", (key) => change(KINDS[key].slice(0, list.length)));
    T.slider(t("Length n", "Pituus n"), { min: 1, max: 12, value: 6 }, (n) => { const key = ["mixed", "even", "none"].find((q) => list.every((x, i) => x === KINDS[q][i])) || "mixed"; change(range(n, (i) => (i < list.length ? list[i] : KINDS[key][i]))); });
    board.pick((key) => { const i = +key.slice(1); change(list.map((x, j) => (i === j ? other(x) : x))); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- complexity
     Five algorithms with n elements, and each step takes a nanosecond. The bars fill in real time: a bar for an hour
     needs an hour. So only the clock of the renderer runs here, and it stops after ten seconds. */
  const CLASSES = [
    ["log n", "is-c2", (n) => Math.log2(n)], ["n", "is-c5", (n) => n], ["n log n", "is-c1", (n) => n * Math.log2(n)],
    ["n²", "is-c3", (n) => n * n], ["n³", "is-c0", (n) => n ** 3],
  ];
  const YEAR = 365.25 * 86400;
  const UNITS = [
    [1e9 * YEAR, "billion years", "miljardia vuotta", "billion years", "miljardi vuotta"], [1e6 * YEAR, "million years", "miljoonaa vuotta", "million years", "miljoona vuotta"], [YEAR, "years", "vuotta", "year", "vuosi"],
    [86400, "days", "päivää", "day", "päivä"], [3600, "hours", "tuntia", "hour", "tunti"], [60, "minutes", "minuuttia", "minute", "minuutti"], [1, "s", "s"], [1e-3, "ms", "ms"], [1e-6, "µs", "µs"], [1e-9, "ns", "ns"],
  ];
  // A time in seconds as a person says it, with two digits: "17 minutes".
  function howLong(sec) {
    const two = (x) => Number(x.toPrecision(2));
    const [unit, en, fi, en1 = en, fi1 = fi] = UNITS.find(([u]) => two(sec / u) >= 1) || UNITS[UNITS.length - 1], v = two(sec / unit);
    return nb(`${v.toLocaleString(V.lang === "fi" ? "fi-FI" : "en-US")} ${v === 1 ? t(en1, fi1) : t(en, fi)}`);
  }
  V.register("complexity", (fig) => {
    const ui = V.frame(fig, { title: t("How long do we have to wait?", "Kuinka kauan pitää odottaa?") });
    const board = new Board(ui, 860, 392, { min: 620 });
    const NS = range(25, (i) => [1, 2, 5][i % 3] * 10 ** (1 + Math.floor(i / 3)));                      // 10, 20, 50, 100, … 10⁹
    const CX = 116, CY = 36, CW = 300, CH = 312, LX = 508, LW = 338, LAST = 27.4;                       // the chart, the lanes, and the last power of ten on the axis of time
    const X = (n) => CX + (CW * Math.log10(n)) / 9, Y = (sec) => CY + CH - (CH * Math.log10(sec * 1e9)) / LAST;
    const TIMES = [[1e-9, "1 ns"], [1e-6, "1 µs"], [1e-3, "1 ms"], [1, t("1 second", "sekunti")], [3600, t("1 hour", "tunti")], [YEAR, t("1 year", "vuosi")], [80 * YEAR, t("a human life", "ihmisikä")], [13.8e9 * YEAR, t("age of the universe", "universumin ikä")]];
    let at = NS.indexOf(1e6), run = 0, timer = 0, slider = null;

    const axes = [
      ...TIMES.flatMap(([sec, name], i) => [{ k: `g${i}`, t: "line", x: CX, y: Y(sec), x2: CX + CW, y2: Y(sec), c: "is-hair is-grid" }, { k: `gt${i}`, t: "text", x: CX - 9, y: Y(sec), s: name, a: "end", f: 11.5 }]),
      { k: "base", t: "line", x: CX, y: CY + CH, x2: CX + CW, y2: CY + CH, c: "is-axis" },
      ...[[1, "1"], [1e3, comma(1000)], [1e6, t("1 million", "miljoona")], [1e9, t("1 billion", "miljardi")]].map(([n, name], i) => ({ k: `x${i}`, t: "text", x: X(n), y: CY + CH + 16, s: name, f: 11.5 })),
    ];
    const curves = CLASSES.flatMap(([name, c, f], i) => {
      const from = f(1) > 0 ? 1 : 2, m = i === 0 || i === 2 ? 48 : 1;                                   // log 1 = 0 has no place on this axis
      const pts = range(m + 1, (j) => { const n = from * (1e9 / from) ** (j / m); return `${X(n).toFixed(1)} ${Y(f(n) * 1e-9).toFixed(1)}`; });
      return [{ k: `c${i}`, t: "path", d: `M${pts.join("L")}`, c: `${c} is-bold` }, { k: `cn${i}`, t: "text", x: CX + CW + 13, y: Y(f(1e9) * 1e-9), s: name, a: "start", f: 13, c }];
    });

    // The race: `going` is false while the reader still moves the slider. The bars are empty then.
    function draw(going, instant) {
      const n = NS[at], times = CLASSES.map(([, , f]) => f(n) * 1e-9), limit = times.find((s) => s > 10 && s < 31) || Math.min(10, times[4]), L = [...axes, ...curves];
      L.push({ k: "now", t: "line", x: X(n), y: CY - 10, x2: X(n), y2: CY + CH, c: "is-cur" });
      CLASSES.forEach(([, c], i) => L.push({ k: `d${i}`, t: "dot", x: X(n), y: Y(times[i]), r: 6, c: `${c} is-f`, g: 0.25, z: 0.4 }));
      L.push({ k: "n", t: "cell", x: Math.max(CX + 50, Math.min(CX + CW - 50, X(n))), y: CY - 20, w: 142, h: 26, r: 13, s: `n = ${comma(n)}`, f: 13.5, c: "is-cur is-f is-grab", g: 0.1, z: 0.5 });
      L.push({ k: "ct", t: "text", x: LX, y: CY - 20, s: t("time since the start", "aikaa kulunut"), a: "start", f: 13 });
      L.push({ k: going ? `clock${run}` : "clock", t: "text", x: LX + LW, y: CY - 20, s: `${fixed(going ? limit : 0, 1)} s`, a: "end", f: 16, c: "is-num", ...(going ? { from: 0, time: limit } : {}) });
      CLASSES.forEach(([name, c], i) => {
        const y = CY + 20 + 64 * i, by = y + 24, sec = times[i], share = Math.min(1, limit / sec), w = LW * share;
        L.push({ k: `l${i}`, t: "text", x: LX, y, s: name, a: "start", f: 16, c }, { k: `t${i}`, t: "text", x: LX + LW, y, s: howLong(sec), a: "end", f: 17, c: "is-strong" }, { k: `tr${i}`, t: "area", x: LX, y: by - 9, w: LW, h: 18, r: 6, c });
        if (!going) return;
        if (w > 0.4) L.push({ k: `b${run}-${i}`, t: "cell", x: LX + w / 2, y: by, w, h: 18, r: Math.min(6, w / 2), c: `${c} is-f`, start: [LX, by, 0, 18], time: Math.max(0.14, Math.min(sec, limit)), ease: "lin", g: 0.1, z: 0.25 });
        // The part that is done so far.
        if (share < 1e-4) L.push({ k: `s${run}-${i}`, t: "text", x: LX + 9, y: by, a: "start", s: t("less than 0.01 %", "alle 0,01 %"), f: 11.5, delay: 0.6 });
        else if (share < 1) L.push({ k: `s${run}-${i}`, t: "text", x: LX + w + 9, y: by, a: "start", f: 11.5, s: `${fixed(100 * share, 2)} %`, from: 0, start: [LX + 9, by], time: limit });
      });
      board.draw(L, instant);
      if (going) board.follow(LX + LW / 2, instant);
      ui.setCaption(caption(n, times));
    }
    function caption(n, times) {
      const N = comma(n), [, , nlog, square, cube] = times;
      if (cube < 0.3) return t(`With n = ${N}, all five algorithms are ready before you can blink. For such a small input it doesn't matter which one we take.`, `Kun n = ${N}, kaikki viisi algoritmia ovat valmiita silmänräpäyksessä. Näin pienellä syötteellä ei ole väliä, minkä niistä valitsemme.`);
      const real = t("The bars fill in real time, and each step takes a nanosecond.", "Palkit täyttyvät oikeassa ajassa, ja jokainen askel kestää nanosekunnin.");
      if (square < 0.3) return `${real} ${t(`With n = ${N}, only the algorithm with n³ steps takes long enough for us to see it. It needs **${howLong(cube)}**.`, `Kun n = ${N}, vain se algoritmi, joka suorittaa n³ askelta, on niin hidas, että sen ehtii nähdä. Aikaa kuluu **${howLong(cube)}**.`)}`;
      if (square <= 10) return `${real} ${t(`With n² steps, we have the answer after ${howLong(square)}. With n³ steps it takes **${howLong(cube)}**.`, `Kun askelia on n², vastaus saadaan ajassa ${howLong(square)}. Kun askelia on n³, aikaa kuluu **${howLong(cube)}**.`)}`;
      return `${real} ${t(`With ${nb("n log n")} steps, we have the answer after ${howLong(nlog)}. With n² steps it takes **${howLong(square)}**, and with n³ steps **${howLong(cube)}**.`, `Kun askelia on ${nb("n log n")}, vastaus saadaan ajassa ${howLong(nlog)}. Kun askelia on n², aikaa kuluu **${howLong(square)}**, ja kun niitä on n³, **${howLong(cube)}**.`)}`;
    }
    function race(instant) { clearTimeout(timer); run++; draw(true, instant === true); }
    function choose(i) {
      if (i === at) return;
      at = i;
      slider.set(at);
      draw(false, false);
      clearTimeout(timer);
      timer = setTimeout(race, 500);
    }
    const T = tools(ui);
    T.button(t("Start the clock", "Käynnistä kello"), race, "is-primary");
    slider = T.slider(t("Size of the input n", "Syötteen koko n"), { min: 0, max: NS.length - 1, value: at, format: (i) => comma(NS[i]) }, choose);
    board.drag((key, x) => { const e = (9 * (x - CX)) / CW, i = NS.reduce((best, n, j) => (Math.abs(Math.log10(n) - e) < Math.abs(Math.log10(NS[best]) - e) ? j : best), 0); choose(i); });
    draw(false, true);
    V.onPaper(() => { if (!run) race(true); });
    onView(fig, () => { timer = setTimeout(() => { if (!run) race(); }, 700); });
  });

  /* -------------------------------------------------------------------------- karatsuba
     Each square stands for all products of two numbers with n digits. When n doubles, a small square falls into four
     parts, and Karatsuba's method leaves one of the four out. Up to 16 digits the parts are cells. Then they are points,
     which know their place at each level, so they fly apart in the same way. */
  V.register("karatsuba", (fig) => {
    const ui = V.frame(fig, { title: t("Four products or three?", "Neljä kertolaskua vai kolme?") });
    const S = 312, LX = 52, RX = 440, Y = 70, LEVELS = 7, board = new Board(ui, 800, 392, { min: 600 });
    const show = facts(ui.stage);
    const QUARTERS = { left: [0, 1, 2, 3], right: [0, 1, 3] };             // 0 1 above, 2 3 below: the products of 4 · 5, 4 · 6, 7 · 5 and 7 · 6
    const kind = (q) => (q === 1 || q === 2 ? 1 : 0);                      // the products in the middle, of which only the sum is needed
    const PALETTE = ["var(--vz-c2)", "var(--vz-c1)"];

    // The parts of a square at level k: [the way to it, x, y] with places from 0 to 1.
    function parts(side, k) {
      let list = [["", 0, 0]];
      for (let j = 1; j <= k; j++) list = list.flatMap(([way, x, y]) => QUARTERS[side].map((q) => [way + q, x + (q & 1) * 2 ** -j, y + (q >> 1) * 2 ** -j]));
      return list;
    }
    // The clouds: the left square has two, because a cloud with more than 12,000 points loses some of them on paper.
    const clouds = [["left", LX, "01"], ["left", LX, "23"], ["right", RX, "013"]].map(([side, x, first]) => ({ side, x, first, points: null, on: false, places: {} }));
    function place(c, k) {
      if (!c.places[k]) {
        const all = (c.ends = c.ends || parts(c.side, LEVELS).filter(([way]) => c.first.includes(way[0]))), cell = 2 ** -k, mid = (v) => (Math.floor(v / cell + 1e-9) + 0.5) * cell;
        c.places[k] = { x: Float32Array.from(all, (q) => mid(q[1])), y: Float32Array.from(all, (q) => mid(q[2])), c: all.map((q) => kind(+q[0][0])) };
      }
      return c.places[k];
    }
    function scatter(k, instant) {
      for (const c of clouds) {
        const on = k > 4;
        if (!on && !c.on) continue;
        if (!c.points) c.points = new Points(board, [c.x, Y, S, S], { palette: PALETTE, size: 1, arc: 0 });
        const n = place(c, 4).x.length, size = (d) => new Float32Array(n).fill(d);
        if (on && !c.on) c.points.set({ ...place(c, 4), size: size(0) }, { instant: true });        // they begin in the middle of the cells
        c.points.set({ ...place(c, Math.max(4, k)), size: size(on ? (0.86 * S) / 2 ** k : 0) }, { time: 1, instant });
        c.on = on;
      }
    }

    let last = 0;
    function draw(f, instant) {
      const { k } = f, n = 2 ** k, cell = S / n, gap = [0, 8, 6, 4, 2.6][k] || 0, L = [];
      const counts = { left: 4 ** k, right: 3 ** k }, was = { left: 4 ** last, right: 3 ** last };
      for (const [side, x0, name] of [["left", LX, t("School method", "Koulussa opittu tapa")], ["right", RX, t("Karatsuba's method", "Karatsuban menetelmä")]]) {
        const many = counts[side], count = was[side] !== many;
        L.push({ k: `${side}-name`, t: "text", x: x0, y: 16, s: name, a: "start", f: 14, c: "is-strong" }, { k: `${side}-many`, t: "text", x: x0 + S, y: 16, s: plural(many, t("product", "tulo"), t("products", "tuloa")), a: "end", f: 15, c: "is-num", ...(count ? { from: was[side], time: 0.9, ease: "out" } : {}) });
        L.push({ k: `${side}-box`, t: "area", x: x0 - 5, y: Y - 5, w: S + 10, h: S + 10, r: 10 });
        if (side === "right" && k) L.push({ k: "empty", t: "area", x: x0 + 4, y: Y + S / 2 + 4, w: S / 2 - 8, h: S / 2 - 8, r: 9, c: "is-line is-dash" });
        if (k === 1 && side === "right") L.push({ k: "no", t: "text", x: x0 + S / 4, y: Y + 0.75 * S, s: t("not needed", "ei tarvita"), f: 14 });
        if (k > 4) continue;
        const texts = k === 0 ? { "": "4 · 5" } : k === 1 ? { 0: "4 · 5", 1: side === "left" ? "4 · 6" : "(4 + 7) · (5 + 6)", 2: "7 · 5", 3: "7 · 6" } : {};
        for (const [way, x, y] of parts(side, k)) {
          const w = cell - gap, up = way.slice(0, -1), size = 2 * cell, ox = Math.floor(x * n / 2) * size, oy = Math.floor(y * n / 2) * size;       // the square that it comes from
          L.push({ k: `${side}${way}`, t: "cell", x: x0 + x * S + cell / 2, y: Y + y * S + cell / 2, w, h: w, r: Math.min(10, w * 0.2), s: texts[way], f: k ? (side === "right" && way === "1" ? 16 : 24) : 32, c: `${way && kind(+way[0]) ? "is-c1" : "is-c2"} is-f`, g: 0.04, z: 0.2, start: k > last || !up ? [x0 + ox + size / 2, Y + oy + size / 2, size - gap, size - gap] : undefined });
        }
      }
      // The two numbers: their digits, or only how many there are.
      if (k < 2) {
        const [a, b] = k ? ["47", "56"] : ["4", "5"];
        [...b].forEach((d, i) => L.push({ k: `b${i}`, t: "text", x: LX + (i + 0.5) * cell, y: Y - 20, s: d, f: 18, c: "is-num" }));
        [...a].forEach((d, i) => L.push({ k: `a${i}`, t: "text", x: LX - 24, y: Y + (i + 0.5) * cell, s: d, f: 18, c: "is-num" }));
      } else {
        L.push(...bracket("top", LX, LX + S, Y - 15, "", {}), { k: "digits", t: "text", x: LX + S / 2, y: Y - 28, s: t(`${n} digits`, `${n} numeroa`), f: 13 });
        L.push({ k: "side", t: "line", x: LX - 15, y: Y, x2: LX - 15, y2: Y + S }, { k: "side-a", t: "line", x: LX - 15, y: Y, x2: LX - 9, y2: Y }, { k: "side-b", t: "line", x: LX - 15, y: Y + S, x2: LX - 9, y2: Y + S });
      }
      board.draw(L, instant);
      scatter(k, instant);
      const up = "⁰¹²³⁴⁵⁶⁷"[k];
      show([[t("digits", "numeroita"), n], [`4${up} =`, comma(4 ** k)], [`3${up} =`, comma(3 ** k)], [t("share", "osuus"), `${Math.round(100 * (3 / 4) ** k)} %`]]);
      board.follow(560, instant);
      ui.setCaption(f.cap);
      last = k;
    }
    const again = t("Each time the number of digits doubles, the school method needs **four times** as many products, and Karatsuba's method only **three times** as many.", "Aina kun numeroiden määrä kaksinkertaistuu, koulussa opittu tapa tarvitsee **neljä kertaa** niin monta kertolaskua, mutta Karatsuban menetelmä vain **kolme kertaa** niin monta.");
    const frames = [
      { k: 0, hold: 1.7, cap: t("Each square is one product of two digits. If both numbers have only one digit, there is nothing to save.", "Jokainen neliö on kahden numeron tulo. Jos luvuissa on vain yksi numero, säästettävää ei ole.") },
      { k: 1, hold: 4.4, cap: t("For 47 · 56, the school method takes four products. Karatsuba's method takes three, because the product of the two sums replaces **both** turquoise ones.", "Laskussa 47 · 56 koulussa opittu tapa tarvitsee neljä tuloa. Karatsuban menetelmä tarvitsee kolme, koska summien tulo korvaa **molemmat** turkoosit tulot.") },
      { k: 2, hold: 3, cap: t("With 4 digits, the halves have two digits each. The three products are calculated in the same way, so one quarter of each of them is empty again.", "Kun numeroita on 4, puolikkaissa on kaksi numeroa. Kolme tuloa lasketaan samalla tavalla, joten jokaisesta jää taas neljäsosa tyhjäksi.") },
      { k: 3, hold: 2.2, cap: again }, { k: 4, cap: again }, { k: 5, cap: again }, { k: 6, cap: again },
      { k: 7, cap: t(`With 128 digits, there are ${comma(4 ** 7)} products on the left and ${comma(3 ** 7)} on the right. This is only **13 %**, and the share gets smaller with each doubling.`, `Kun numeroita on 128, vasemmalla on ${comma(4 ** 7)} tuloa ja oikealla ${comma(3 ** 7)}. Se on enää **13 %**, ja osuus pienenee jokaisella kaksinkertaistuksella.`) },
    ];
    const player = new V.Player(fig, { frames, interval: 1500, apply: (f, i, instant) => draw(f, instant) });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ list-memory
     Two rows of memory. The list begins in the first one, with room for 8 elements and other data behind it. When it is
     full, it moves to the second one, which has 16 free places. Each operation is a few steps of a film that goes on. */
  V.register("list-memory", (fig) => {
    const ui = V.frame(fig, { title: t("Which elements have to move?", "Mitkä alkiot pitää siirtää?") });
    const X0 = 90, STEP = 47, SIZE = 40, ROOM = [8, 16], board = new Board(ui, 860, 326, { min: 620 });
    const show = facts(ui.stage), X = (j) => X0 + (j + 0.5) * STEP, Y = (row) => 108 + 148 * row, address = (row, j) => 100 * (row + 1) + t(4, 1) * j;     // an int has 4 bytes, and the Finnish page has one address for each element
    const START = { row: 0, items: [1, 2, 3, 4].map((v) => ({ id: v, v })), next: 5 };
    const python = () => V.lang === "fi" || document.documentElement.dataset.code === "python";
    const place = (i) => (i ? `numbers.begin() + ${i}` : "numbers.begin()");
    const CALL = {
      add: (o) => (python() ? `numbers.append(${o.v})` : `numbers.push_back(${o.v})`), insert: (o) => (python() ? `numbers.insert(${o.i}, ${o.v})` : `numbers.insert(${place(o.i)}, ${o.v})`),
      pop: () => (python() ? "numbers.pop()" : "numbers.pop_back()"), remove: (o) => (python() ? `numbers.pop(${o.i})` : `numbers.erase(${place(o.i)})`),
    };
    let at = 1, player = null, buttons = null;          // `at` is the index that the reader has chosen

    /* The steps of one operation. `now` says where each element is during the step, and `end` is the list after the
       whole operation: the next button goes on from there, also if the film is not at its end yet. */
    function operation(from, name, i) {
      const F = [], old = from.items, n = old.length, v = from.next, fresh = { id: v, v }, adds = name === "add" || name === "insert";
      if (name === "add") i = n;
      if (name === "pop") i = n - 1;
      const row = adds && n === ROOM[from.row] ? from.row + 1 : from.row, op = { name, i, v };
      const end = { row, items: adds ? [...old.slice(0, i), fresh, ...old.slice(i)] : old.filter((_, j) => j !== i), next: v + (adds ? 1 : 0) };
      const where = new Map(old.map((q, j) => [q.id, { ...q, j, row }])), arcs = [];
      let moved = 0;
      const step = (cap, ms, more = {}) => F.push({ now: [...where.values()].map((q) => ({ ...q })), row, op, arcs: arcs.map((a) => [...a]), moved, end, cap, ms, ...more });
      const many = (k) => plural(k, t("element", "alkio"), t("elements", "alkiota")), k = adds ? n - i : n - 1 - i;
      if (row !== from.row) {
        moved = n;
        for (const q of where.values()) q.c = "is-done";
        step(t(`The list is full, and the place behind it belongs to other data. So the list gets a new piece of memory with ${ROOM[row]} places, and **all ${n} elements** move there.`, `Lista on täynnä, ja sen jälkeinen paikka on muussa käytössä. Siksi lista saa uuden muistialueen, jossa on ${ROOM[row]} paikkaa, ja **kaikki ${n} alkiota** siirretään sinne.`), 4200, { flight: true });
        for (const q of where.values()) q.c = "";
      }
      if (adds) {
        where.set(v, { ...fresh, j: i, row, up: true, c: "is-ok" });
        const text = k ? t(`The number ${v} goes to index ${i}. The elements from there on have to make room, and the last one has to go first.`, `Luku ${v} lisätään indeksiin ${i}. Siitä alkaen alkioiden pitää väistyä, ja viimeinen siirtyy ensin.`) : t(`The number ${v} goes to the end of the list, where the next place is free.`, `Luku ${v} lisätään listan loppuun, jossa seuraava paikka on vapaa.`);
        step(text, k ? 2600 : 1700);
        for (let j = n - 1; j >= i; j--) { const q = where.get(old[j].id); for (const p of where.values()) if (p.c === "is-cur") p.c = "is-done"; q.j = j + 1; q.c = "is-cur"; arcs.push([j, j + 1]); moved++; step(text, j === n - 1 ? 900 : 520); }
        for (const p of where.values()) if (p.c === "is-cur") p.c = "is-done";
        where.get(v).up = false;
        const full = end.items.length === 16;
        step(full ? t("The list is full again. For the next element, it would have to move to 32 places, and this figure has no room for them.", "Lista on taas täynnä. Seuraavaa alkiota varten se pitäisi siirtää alueelle, jossa on 32 paikkaa, eikä se mahdu tähän kuvaan.")
          : row !== from.row ? (k ? t(`The whole list had to move first, and then ${many(k)} made room for the new one. This takes O(n) time.`, `Ensin piti siirtää koko lista ja sitten vielä ${many(k)} uuden alkion tieltä. Aikaa kuluu O(n).`) : t(`This time it took O(n) time, because the whole list had to move first. But now there are ${16 - n - 1} free places for the next elements.`, `Tällä kertaa aikaa kului O(n), koska ensin piti siirtää koko lista. Nyt seuraaville alkioille on ${16 - n - 1} vapaata paikkaa.`))
          : k === 0 ? t("No other element had to move. This takes **O(1)** time.", "Muita alkioita ei tarvinnut siirtää. Aikaa kuluu **O(1)**.")
          : k === n ? t(`At the beginning of the list, **all ${n} elements** had to move. This takes O(n) time.`, `Listan alussa **kaikki ${n} alkiota** piti siirtää. Aikaa kuluu O(n).`)
            : t(`To make room for one element, ${k} ${k === 1 ? "other" : "others"} had to move. At the end of the list, it would have been none.`, `Yhden alkion lisäämiseksi piti siirtää ${k === 1 ? "yhtä muuta alkiota" : `${k} muuta alkiota`}. Listan lopussa siirtoja ei olisi tarvittu.`), 2800, { last: true });
      } else {
        const gone = where.get(old[i].id);
        Object.assign(gone, { up: true, c: "is-bad" });
        const text = k ? t(`The element at index ${i} leaves a gap. The elements behind it move back, one after the other.`, `Indeksistä ${i} poistettu alkio jättää aukon. Sen jälkeiset alkiot siirtyvät taaksepäin yksi kerrallaan.`) : t("The last element leaves the list.", "Listan viimeinen alkio poistetaan.");
        step(text, k ? 2300 : 1300);
        where.delete(gone.id);
        for (let j = i + 1; j < n; j++) { const q = where.get(old[j].id); for (const p of where.values()) if (p.c === "is-cur") p.c = "is-done"; q.j = j - 1; q.c = "is-cur"; arcs.push([j, j - 1]); moved++; step(text, j === i + 1 ? 900 : 520); }
        for (const p of where.values()) if (p.c === "is-cur") p.c = "is-done";
        step(k === 0 ? t("All the others stay where they are. This takes **O(1)** time.", "Muut alkiot pysyvät paikoillaan. Aikaa kuluu **O(1)**.")
          : k === n - 1 ? t(`At the beginning of the list, **all ${k} other elements** had to move back. This takes O(n) time.`, `Listan alussa **kaikkia ${k} muuta alkiota** piti siirtää taaksepäin. Aikaa kuluu O(n).`)
            : t(`To close the gap, ${many(k)} had to move back by one place. At the end of the list, it would have been none.`, `Aukon täyttämiseksi piti siirtää ${k === 1 ? "yhtä alkiota" : `${k} alkiota`} yhden paikan taaksepäin. Listan lopussa siirtoja ei olisi tarvittu.`), 2800, { last: true });
      }
      return F;
    }

    function draw(f, instant) {
      const { row, op } = f, n = Math.max(-1, ...f.now.map((q) => q.j)) + 1, L = [], y = Y(row), mark = op && !f.last ? op.i : Math.min(at, f.end.items.length);
      for (const r of [0, 1]) {
        range(16, (j) => { const other = r === 0 && j >= 8; L.push({ k: `p${r}-${j}`, t: "area", x: X(j) - SIZE / 2, y: Y(r) - SIZE / 2, w: SIZE, h: SIZE, r: 9, o: other ? 0.3 : 1, c: other ? "is-c7 bd-solid" : r === row && f.last && j === f.end.items.length && j < ROOM[row] ? "is-pick" : "", say: t(`index ${j}, a free place`, `indeksi ${j}, vapaa paikka`) }); });
        range(16, (j) => L.push({ k: `a${r}-${j}`, t: "text", x: X(j), y: Y(r) + 54, s: address(r, j), c: "is-tick" }));
        L.push({ k: `at${r}`, t: "text", x: X0 - 12, y: Y(r) + 54, s: t("address", "muistipaikka"), a: "end", f: t(11.5, 11) });
      }
      L.push({ k: "other", t: "text", x: X(11.5), y: Y(0) - 35, s: t("other data", "muussa käytössä"), f: 12 }, { k: "free", t: "text", x: X(row ? 3.5 : 7.5), y: Y(1 - row) - 35, s: t("free memory", "vapaata muistia"), f: 12 });
      // The list: its places, its name, its elements, and the index that is chosen.
      L.push({ k: "frame", t: "area", x: X0 - 3, y: y - SIZE / 2 - 6, w: ROOM[row] * STEP + 6, h: SIZE + 12, r: 13, c: "is-cur is-line" });
      L.push({ k: "name", t: "text", x: X0 - 12, y, s: "numbers", a: "end", c: "is-code is-cur" }, { k: "index", t: "text", x: X0 - 12, y: y + 38, s: t("index", "indeksi"), a: "end", f: 11.5 });
      const chosen = f.end.items.length > 0;
      range(Math.max(n, mark + 1), (j) => !(chosen && j === mark) && L.push({ k: `i${j}`, t: "text", x: X(j), y: y + 38, s: j, f: 12 }));
      if (chosen) L.push({ k: "mark", t: "cell", x: X(mark), y: y + 38, w: 26, h: 17, r: 8.5, s: mark, f: 12, c: "is-cur is-f", g: 0, z: 0.1 });
      f.arcs.forEach(([a, b], i) => L.push({ k: `arc${op.name}${op.v}-${op.i}-${a}`, t: "line", x: X(a), y: y - 24, x2: X(b), y2: y - 24, q: [(X(a) + X(b)) / 2, y - 48], head: 7, c: i === f.arcs.length - 1 && !f.last ? "is-cur" : "is-done", start: [X(a), y - 24] }));
      f.now.forEach((q) => L.push({ k: `v${q.id}`, t: "cell", x: X(q.j), y: q.up ? y - 58 : y, w: SIZE - 4, h: SIZE - 4, r: 8, s: q.v, f: 15, c: `${q.c || ""}${q.up ? "" : " is-pick"}`, say: t(`${q.v} at index ${q.j}`, `${q.v} indeksissä ${q.j}`), hop: f.flight ? 0 : 7, delay: f.flight ? 0.09 * q.j : 0, ...(f.flight ? { time: 0.55, ease: "io" } : {}), g: q.c === "is-cur" ? 0.3 : 0.05, z: q.up || q.c === "is-cur" ? 0.7 : 0.2, start: q.up ? [X(q.j), y - 84] : undefined }));
      // What is called, and how many elements it moves.
      if (op) L.push({ k: "call", t: "text", x: X0 - 3, y: 12, s: CALL[op.name](op), a: "start", f: 14, c: "is-code" });
      const phone = fig.clientWidth < 560, right = phone ? X(8.7) : X0 + 16 * STEP;      // on a phone, the counter stands where the reader looks
      L.push({ k: "moves", t: "text", x: right, y: 12, s: f.moved, a: "end", f: 24, c: `is-num${f.moved ? " is-done" : op ? " is-ok" : ""}` }, { k: "movest", t: "text", x: right - (f.moved > 9 ? 38 : 24), y: 12, s: phone ? t("moved", "siirretty") : t("elements moved", "siirrettyjä alkioita"), a: "end", f: 13 });
      board.draw(L, instant);
      board.follow(op ? X(op.i + 2) : 0, instant);
      show([[t("elements", "alkioita"), f.end.items.length], [t("places", "paikkoja"), ROOM[row]]]);
      ui.setCaption(f.cap);
      if (buttons) {
        const size = f.end.items.length, last = Math.max(0, size - 1);
        buttons.insert.textContent = t(`Insert at index ${Math.min(at, size)}`, `Lisää indeksiin ${Math.min(at, size)}`);
        buttons.remove.textContent = t(`Remove index ${Math.min(at, last)}`, `Poista indeksistä ${Math.min(at, last)}`);
        buttons.add.disabled = buttons.insert.disabled = size >= 16;
        buttons.pop.disabled = buttons.remove.disabled = !size;
      }
    }

    const first = (cap) => ({ now: START.items.map((q, j) => ({ ...q, j })), row: 0, arcs: [], moved: 0, end: START, cap, last: true, ms: 3000 });
    function opening() {      // the four operations of the chapter
      const F = [first(t("The list has 4 elements, and there is room for 8 of them. The memory behind it belongs to other data.", "Listalla on 4 alkiota, ja sille on varattu 8 paikkaa. Sen jälkeinen muisti on muussa käytössä."))];
      for (const [name, i] of [["add"], ["insert", 1], ["pop"], ["remove", 1]]) F.push(...operation(F[F.length - 1].end, name, i));
      const end = F[F.length - 1];
      end.cap = t(`${end.cap} You can click an element to choose another index.`, `${end.cap} Voit valita toisen indeksin napsauttamalla alkiota.`);
      return F;
    }
    player = story(fig, opening(), draw);
    const now = () => player.frames[player.i].end, run = (name) => { const list = now().items.length; player.add(operation(now(), name, name === "insert" ? Math.min(at, list) : Math.min(at, list - 1))); };
    const T = tools(ui);
    buttons = {
      add: T.button(t("Add at the end", "Lisää loppuun"), () => run("add"), "is-primary"), insert: T.button("", () => run("insert")),
      pop: T.button(t("Remove the last", "Poista viimeinen"), () => run("pop")), remove: T.button("", () => run("remove")),
    };
    T.space();
    T.button(t("Start again", "Alusta"), () => { at = 1; player.touched = true; player.setFrames([first(t("The list has 4 elements again, and there is room for 8 of them. You can click an element to choose the index.", "Listalla on taas 4 alkiota, ja sille on varattu 8 paikkaa. Voit valita indeksin napsauttamalla alkiota."))]); });
    board.pick((key) => {
      const f = player.frames[player.i], j = key[0] === "v" ? f.end.items.findIndex((q) => `v${q.id}` === key) : +key.split("-")[1];
      if (j < 0) return;
      at = j;
      player.touched = true;
      player.pause();
      draw({ ...f, last: true }, false);
    });
    draw(player.frames[0], true);
    document.addEventListener("tira:code", () => draw(player.frames[player.i], true));
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------- vector-growth
     The memory and the chart below it have the same axis: the end of the list stands over the present point of the
     curve, and the end of its room stands over the next jump. When the list needs more room, both zoom out. */
  V.register("vector-growth", (fig) => {
    const ui = V.frame(fig, { title: t("How much more room should a full list get?", "Paljonko lisää tilaa täysi lista tarvitsee?") });
    const W = 860, CX = 58, CW = 760, BAND = [44, 102], TALL = 34, CY = 170, CH = 200, N = 100, board = new Board(ui, W, 406, { min: 620 });
    const show = facts(ui.stage);
    const ZOOM = [[36, 90, 10, 30], [72, 300, 20, 100], [144, 500, 40, 100]];        // elements and moves on the axes, and the distances of their numbers
    const RULES = {
      double: { c: "is-c2", more: (r) => 2 * r, first: 1, name: "×2" }, half: { c: "is-c1", more: (r) => Math.max(r + 1, Math.floor(1.5 * r)), first: 1, name: `×${fixed(1.5, 1)}` }, ten: { c: "is-c0", more: (r) => r + 10, first: 10, name: "+10" },
    };
    let rule = "double", player = null;
    const known = new Set();

    // Adds N elements by the rule. `jumps` has the number of elements at each move of the list, and the moves before it.
    function film(key) {
      const { more, first } = RULES[key], F = [];
      let n = 0, room = first, moves = 0, zoom = 0, jumps = [];
      const step = (what, ms) => F.push({ what, n, room, moves, zoom, jumps, ms });
      step("start", 2600);
      while (n < N) {
        if (n === room) {
          const next = more(room);
          if (next > ZOOM[zoom][0]) { zoom++; step("zoom", 420); }
          jumps = [...jumps, [n, moves]];
          moves += n;
          room = next;
          step("move", jumps.length < 4 ? 1700 : n < 40 ? 900 : 700);
        }
        n = Math.min(N, room, n + (n < 20 ? 1 : n < 64 ? 2 : 4));
        step("add", n < 5 ? 620 : n < 20 ? 300 : 160);
      }
      F[F.length - 1].what = "end";
      return F;
    }
    const FILMS = Object.fromEntries(Object.keys(RULES).map((key) => [key, film(key)]));

    // The stairs of a rule for the first n elements. `o` is the opacity: the part that comes later is pale.
    function stairs(k, c, { n, moves, jumps }, X, Y, o = 1) {
      const L = [];
      let from = 0;
      jumps.forEach(([at, before], i) => {
        L.push({ k: `${k}-h${i}`, t: "line", x: X(from), y: Y(before), x2: X(at), y2: Y(before), c, o }, { k: `${k}-v${i}`, t: "line", x: X(at), y: Y(before), x2: X(at), y2: Y(before + at), c, o, start: [X(at), Y(before)] });
        from = at;
      });
      L.push({ k: `${k}-h${jumps.length}`, t: "line", x: X(from), y: Y(moves), x2: X(Math.max(from, n)), y2: Y(moves), c, o });
      return L;
    }
    const upTo = (f, max) => { const jumps = f.jumps.filter(([at]) => at < max), last = jumps[jumps.length - 1]; return { n: Math.min(f.n, max), jumps, moves: last ? last[0] + last[1] : 0 }; };

    function caption(f, i) {
      const F = FILMS[rule], nth = f.jumps.length, rate = fixed(f.moves / f.n, 1);
      const more = { double: t("twice as many places", "kaksi kertaa niin monta paikkaa"), half: t("one and a half times as many places", "puolitoista kertaa niin monta paikkaa"), ten: t("10 more places", "10 paikkaa enemmän") }[rule];
      if (f.what === "start") return t(`The list is still empty. Each time it's full, it moves to a new piece of memory with ${more}.`, `Lista on vielä tyhjä. Aina kun se on täynnä, se siirretään uudelle muistialueelle, jossa on ${more}.`);
      if (f.what === "end") return t(`For ${f.n} elements, there were ${f.moves} moves, which is ${rate} for each element. `, `Kun alkioita on ${f.n}, siirtoja on tehty ${f.moves} eli ${rate} jokaista alkiota kohti. `) + {
        double: t("No matter how long the list gets, this number always stays **below 2**.", "Oli lista kuinka pitkä tahansa, tämä luku pysyy aina **alle kahdessa**."),
        half: t("No matter how long the list gets, this number never goes much above **3**.", "Oli lista kuinka pitkä tahansa, tämä luku ei koskaan nouse paljon yli **kolmen**."),
        ten: t("This number **keeps growing**, because the list has to move after every 10 elements.", "Tämä luku **kasvaa koko ajan**, koska lista pitää siirtää aina 10 alkion välein."),
      }[rule];
      if (nth === 0) return t("As long as there is a free place, a new element doesn't cost any moves.", "Niin kauan kuin tilaa on, uusi alkio ei aiheuta siirtoja.");
      if (nth < 3 && F[i].n < 25) return t("The list is full, so all its elements move to a larger piece of memory. The curve jumps up by their number.", "Lista on täynnä, joten kaikki sen alkiot siirretään suuremmalle muistialueelle. Käyrä hyppää ylöspäin alkioiden määrän verran.");
      return { double: t("The moves get larger, but they also get rarer. After each move, the list can double its length before the next one.", "Siirroista tulee suurempia mutta myös harvinaisempia. Jokaisen siirron jälkeen lista voi kasvaa kaksinkertaiseksi ennen seuraavaa."),
        half: t("The list moves more often than with twice the room, but here too the moves get rarer.", "Listaa siirretään useammin kuin silloin, kun tila kaksinkertaistuu, mutta siirrot harvinaistuvat tälläkin säännöllä."),
        ten: t("The moves get larger, but they don't get rarer. There are always 10 elements between two of them.", "Siirroista tulee suurempia, mutta ne eivät harvinaistu. Kahden siirron välissä on aina 10 alkiota.") }[rule];
    }

    function draw(f, i, instant) {
      const [span, top, dx, dy] = ZOOM[f.zoom], { c } = RULES[rule], X = (n) => CX + (CW * n) / span, Y = (m) => CY + CH - (CH * m) / top, L = [], pitch = CW / span, band = f.jumps.length % 2, move = f.what === "move";
      // The memory: two long bands, and the piece that belongs to the list.
      [0, 1].forEach((b) => L.push({ k: `m${b}`, t: "area", x: CX - 6, y: BAND[b] - TALL / 2, w: CW + 12, h: TALL, r: 10, c: "is-soft", o: 0.6 }));
      L.push({ k: "mt", t: "text", x: CX - 4, y: 12, s: t("memory", "muisti"), a: "start", f: 13 });
      L.push({ k: `box${f.jumps.length}`, t: "area", x: CX - 3, y: BAND[band] - TALL / 2, w: f.room * pitch + 6, h: TALL, r: 9, c });
      if (f.zoom === 0) range(f.room, (j) => L.push({ k: `s${f.jumps.length}-${j}`, t: "area", x: X(j) + 2, y: BAND[band] - 12, w: pitch - 4, h: 24, r: 5 }));
      // The chart: the axes, the line 2n, the curves of the rules that have been shown before, and the present one.
      for (let m = 0; m <= top; m += dy) L.push({ k: `gy${m}`, t: "line", x: CX, y: Y(m), x2: CX + CW, y2: Y(m), c: m ? "is-hair is-grid" : "is-axis" }, { k: `ty${m}`, t: "text", x: CX - 9, y: Y(m), s: m, a: "end", c: "is-tick" });
      for (let n = dx; n <= span; n += dx) L.push({ k: `tx${n}`, t: "text", x: X(n), y: CY + CH + 14, s: n, c: "is-tick" });
      L.push({ k: "xn", t: "text", x: CX + CW, y: CY + CH + 30, s: t("elements", "alkioita"), a: "end", f: 12 }, { k: "yn", t: "text", x: CX - 4, y: CY - 16, s: t("moves in total", "siirtoja yhteensä"), a: "start", f: 13 });
      L.push({ k: "two", t: "line", x: X(0), y: Y(0), x2: X(span), y2: Y(2 * span), c: "is-dash" }, { k: "twot", t: "text", x: CX + CW + 8, y: Y(2 * span), s: "2n", a: "start", f: 13 });
      for (const key of Object.keys(RULES)) {
        const all = FILMS[key][FILMS[key].length - 1], q = RULES[key], mine = key === rule, seen = upTo(all, span);
        if (!mine && !known.has(key)) continue;
        L.push(...stairs(`${key}-all`, q.c, seen, X, Y, mine ? 0.3 : 0.7));
        if (f.zoom === 1 && !mine) L.push({ k: `${key}-n`, t: "text", x: CX + CW - 6, y: Y(seen.moves) + (key === "ten" ? -11 : 12), s: q.name, a: "end", f: 13, c: q.c });
        if (f.zoom === 2 && (!mine || f.what === "end")) L.push({ k: `${key}-t`, t: "text", x: X(N) + 14, y: Y(all.moves), s: `${q.name}: ${all.moves}`, a: "start", f: 13, c: q.c });
      }
      const low = X(f.n) < CX + 130;            // the line from the list to the curve begins below the name of the axis
      if (f.n) L.push({ k: "drop", t: "line", x: X(f.n), y: low ? CY - 4 : BAND[band] + TALL / 2 + 2, x2: X(f.n), y2: Y(f.moves) - 8, c: "is-hair" });
      L.push(...stairs(rule, `${c} is-bold`, f, X, Y), { k: "now", t: "dot", x: X(f.n), y: Y(f.moves), r: 6, c: `${c} is-f`, g: 0.16, z: 0.5 });
      // The elements. When the list moves, they fly one after the other.
      const old = move ? f.n : i ? player.frames[i - 1].n : 0;
      range(f.n, (j) => L.push({ k: `e${j}`, t: "cell", x: X(j + 0.5), y: BAND[band], w: pitch * 0.8, h: 24, r: Math.min(5, pitch * 0.25), c: `${c} is-f`, g: move ? 0.12 : 0.03, z: move ? 0.6 : 0.2, ...(move ? { time: 0.5, ease: "io", delay: (0.45 * j) / f.n } : j >= old ? { start: [X(j + 0.5), BAND[band] - 30], delay: 0.03 * (j - old) } : {}) }));
      // How many moves there were for each element so far.
      const rate = fixed(f.n ? f.moves / f.n : 0, 1), right = fig.clientWidth < 560 ? Math.min(CX + CW, Math.max(CX + 420, X(f.n) + 190)) : CX + CW;
      L.push({ k: "rate", t: "text", x: right, y: 13, s: rate, a: "end", f: 24, c: `is-num ${c}` }, { k: "ratet", t: "text", x: right - 52, y: 13, s: t("moves for each element", "siirtoja alkiota kohti"), a: "end", f: 13 });
      board.draw(L, instant);
      board.follow(X(f.n), instant);
      show([[t("elements", "alkioita"), f.n], [t("places", "paikkoja"), f.room], [t("moves", "siirtoja"), comma(f.moves)]]);
      ui.setCaption(caption(f, i));
    }

    player = new V.Player(fig, { frames: FILMS[rule], interval: 500, apply(f, i, instant) { this.interval = f.ms; draw(f, i, instant); } });
    const T = tools(ui);
    T.toggle(t("A full list gets", "Täysi lista saa"), [["double", t("twice the room", "kaksinkertaisen tilan")], ["half", t("1.5 times the room", "1,5-kertaisen tilan")], ["ten", t("10 more places", "10 paikkaa lisää")]], rule, (key) => {
      if (key !== rule) known.add(rule);
      rule = key;
      player.touched = true;
      player.setFrames(FILMS[rule]);
      if (reduced.matches) player.go(FILMS[rule].length - 1, true); else player.play();
    });
    V.onPaper(() => { Object.keys(RULES).forEach((key) => known.add(key)); draw(player.frames[player.i], player.i, true); });      // on paper, all three curves are there
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------- value-reference
     The names are on the left, and the memory is on the right. The function is a box that opens at the call and closes
     at the end. With a value, the name `numbers` gets its own list. With a reference, it is an arrow to the list `a`. */
  V.register("value-reference", (fig) => {
    const ui = V.frame(fig, { title: t("Does the function get its own list?", "Saako funktio oman listan?"), split: true });
    const board = new Board(ui, 820, 284, { min: 556 }), X = (j) => 295 + 66 * j, Y = [96, 226], PLACES = 6, A = [1, 2, 3, 4];
    const program = new Program(ui, {
      cpp: {
        value: `
void add_zero_1(std::vector<int> numbers) {  §call
    numbers.push_back(0);  §add
}`,
        ref: `
void add_zero_2(std::vector<int>& numbers) {  §call
    numbers.push_back(0);  §add
}`,
        const: `
void add_zero_3(const std::vector<int>& numbers) {  §call
    numbers.push_back(0);  §add
}`,
      },
      python: {
        value: `
def add_zero_1(numbers):
    numbers = numbers.copy()  §call
    numbers.append(0)  §add`,
        ref: `
def add_zero_2(numbers):  §call
    numbers.append(0)  §add`,
        const: `
# Python has no const. A function can
# change every list that it gets.`,
      },
    });
    program.el.classList.add("is-wide");
    const VIEWS = V.lang === "fi" ? ["value", "ref"] : ["value", "ref", "const"], CALL = { value: "add_zero_1(a)", ref: "add_zero_2(a)", const: "add_zero_3(a)" };

    const n = A.length, FILMS = {
      value: [
        ["start", 2600, t("The list `a` has 4 elements, and we give it to the function `add_zero_1`.", "Listalla `a` on 4 alkiota, ja se annetaan funktiolle `add_zero_1`.")],
        ["call", 3400, t(`The function gets a list of its own. For this, **all ${n} elements are copied**.`, `Funktio saa oman listan. Sitä varten **kaikki ${n} alkiota kopioidaan**.`)],
        ["add", 2800, t("The function adds the zero to its own list, and `a` stays as it is.", "Funktio lisää nollan omaan listaansa, eikä lista `a` muutu.")],
        ["end", 3000, t("The function ends, and its list is thrown away. The list `a` is the same as before, and the call took O(n)\u00a0time.", "Kun funktio päättyy, sen oma lista häviää. Lista `a` on samanlainen kuin ennen, ja kutsuun kului aikaa O(n).")],
      ],
      ref: [
        ["start", 2600, t("The list `a` has 4 elements, and we give it to the function `add_zero_2`.", "Listalla `a` on 4 alkiota, ja se annetaan funktiolle `add_zero_2`.")],
        ["call", 3400, t("Here, `numbers` is only **another name** for the list `a`. Nothing is copied.", "Tässä `numbers` on vain **toinen nimi** listalle `a`. Mitään ei kopioida.")],
        ["add", 2800, t("The function adds the zero, and it goes into the list `a` itself.", "Funktio lisää nollan, ja se menee suoraan listaan `a`.")],
        ["end", 3000, t("The function ends, and the zero is still in the list `a`. The call took O(1) time, no matter how long the list is.", "Funktio päättyy, ja nolla jää listaan `a`. Kutsuun kului aikaa O(1), oli lista kuinka pitkä tahansa.")],
      ],
      const: [
        ["start", 2600, "The list `a` has 4 elements, and we give it to the function `add_zero_3`."],
        ["call", 3600, "Here, `numbers` is another name for `a` again, and nothing is copied. But with `const`, the function can only **read** the list."],
        ["add", 3600, "The line that adds the zero would change the list, so the compiler **refuses to build** the program. This way, we can be sure that `a` stays as it is."],
      ],
    };
    const film = (view) => FILMS[view].map(([what, ms, cap]) => ({ view, what, ms, cap, paper: view === "value" && what === "add" }));

    function draw({ view, what, cap }, instant) {
      const L = [], open = what === "call" || what === "add", own = view === "value", added = what === "add" || what === "end", from = [102, Y[1]], phone = fig.clientWidth < 560;
      const list = (k, y, c) => L.push({ k, t: "area", x: X(0) - 37, y: y - 33, w: PLACES * 66 + 8, h: 66, r: 15, c: `${c} is-line` });
      const cell = (k, v, j, y, c, more) => L.push({ k, t: "cell", x: X(j), y, w: 54, h: 50, r: 10, s: v, f: 18, c, g: 0.04, z: 0.25, ...more });
      L.push({ k: "memory", t: "text", x: X(0) - 33, y: 48, s: t("memory", "muisti"), a: "start", f: 13 });
      for (const y of Y) range(PLACES, (j) => L.push({ k: `p${y}-${j}`, t: "area", x: X(j) - 27, y: y - 25, w: 54, h: 50, r: 10 }));
      if (!(own && open)) L.push({ k: "free", t: "text", x: X(5) + 42, y: Y[1], s: t("free memory", "vapaata muistia"), a: "start", f: 12.5 });
      // The list a and its name.
      list("fa", Y[0], "is-c5");
      L.push({ k: "a", t: "cell", x: 102, y: Y[0], w: 48, h: 34, r: 17, s: "a", f: 15, c: "is-mono is-c5", g: 0 }, { k: "to-a", t: "line", x: 130, y: Y[0], x2: X(0) - 42, y2: Y[0], c: "is-c5", head: 9 });
      A.forEach((v, j) => cell(`a${j}`, v, j, Y[0], ""));
      if (view === "ref" && added) cell("zero", 0, n, Y[0], "is-ok", { start: from, hop: -44, time: 0.9, g: what === "add" ? 0.3 : 0.05, z: 0.6 });
      // The function: a box with the name of its parameter.
      L.push({ k: "call", t: "text", x: 24, y: 172, s: CALL[view], a: "start", f: 14, c: "is-code" });
      if (open) {
        L.push({ k: "box", t: "area", x: 10, y: 152, w: 184, h: 116, r: 15, c: "is-c1" });
        L.push({ k: "numbers", t: "cell", x: 102, y: Y[1], w: 104, h: 34, r: 17, s: "numbers", f: 15, c: "is-mono is-c1", g: 0 });
        const tip = own ? { x2: X(0) - 42, y2: Y[1] } : { x2: X(0), y2: Y[0] + 39, q: [X(0), Y[1]] };
        L.push({ k: `to-${own ? "own" : "same"}`, t: "line", x: 158, y: Y[1], ...tip, c: "is-c1", head: 9, start: [158, Y[1]] });
        if (view === "const") L.push({ k: "const", t: "text", x: 231, y: Y[1] + 21, s: "const", c: "is-code is-c1", f: 13 });
        if (view === "const" && what === "add") {
          cell("zero", 0, n, 163, "is-bad", { start: from, hop: -30, time: 0.9, g: 0.2, z: 0.6 });
          L.push({ k: "no", t: "text", x: X(n) + (phone ? -38 : 38), y: 163, s: "the compiler refuses", a: phone ? "end" : "start", c: "is-bad", f: 13, delay: 0.7 });
        }
      }
      // The copy: each element comes from the list a. At the end, the copy falls away.
      if (own && what !== "start") {
        const y = Y[1] + (open ? 0 : 30), o = open ? 1 : 0;
        if (open) list("fn", Y[1], "is-c1");
        A.forEach((v, j) => cell(`c${j}`, v, j, y, "is-c1", { o, start: [X(j), Y[0]], ...(what === "call" ? { delay: 0.35 + 0.24 * j, time: 0.6, ease: "io", g: 0.2, z: 0.6 } : {}) }));
        if (added) cell("czero", 0, n, y, "is-ok", { o, start: from, hop: open ? 62 : 0, time: open ? 0.9 : 0.4, g: open ? 0.3 : 0, z: 0.6 });
      }
      const copied = own && what !== "start" ? n : 0, right = phone ? 596 : 806;
      L.push({ k: "copied", t: "text", x: right, y: 13, s: copied, a: "end", f: 24, c: `is-num${copied ? " is-done" : what === "start" ? "" : " is-ok"}`, ...(own && what === "call" ? { from: 0, time: 1.3 } : {}) }, { k: "copiedt", t: "text", x: right - 24, y: 13, s: t("elements copied", "kopioituja alkioita"), a: "end", f: 13 });
      board.draw(L, instant);
      board.follow(312, instant);
      program.show(view);
      program.set(what === "call" || what === "add" ? what : [], { off: view === "const" && what === "add" ? ["add"] : [] });
      const inPython = view === "const" && document.documentElement.dataset.code === "python";
      ui.setCaption(inPython && what === "start" ? "Python has no `const`, so this version only exists in C++. The list `a` has 4 elements, and we give it to the function." : cap);
    }

    const player = new V.Player(fig, { frames: film("value"), interval: 2600, apply(f, i, instant) { this.interval = f.ms; draw(f, instant); } });
    tools(ui).toggle(t("The function gets", "Funktio saa"), [["value", t("a copy", "kopion")], ["ref", t("a reference", "viittauksen")], ["const", "a const reference"]].filter(([view]) => VIEWS.includes(view)), "value", (view) => {
      player.touched = true;
      player.setFrames(film(view));
      if (reduced.matches) player.go(2, true); else player.play();
    });
    if (reduced.matches) player.go(2, true);
    document.addEventListener("tira:code", () => draw(player.frames[player.i], true));
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- linked-list
     Above, the memory; below, the list. Both are drawn from the same twelve numbers: each address in the memory is one
     arrow in the list. So a new node needs four new addresses at most, and each of them grows or turns one arrow. */
  V.register("linked-list", (fig) => {
    const ui = V.frame(fig, { title: t("What has to change when a node is added?", "Mikä muuttuu, kun listaan lisätään alkio?") });
    const board = new Board(ui, 860, 392, { min: 620 }), show = facts(ui.stage), MY = 128, LY = 262, R = 27;
    const X = (address) => { const i = address - 100; return 104 + 60 * i + 12 * Math.floor(i / 3); };
    const START = [1, 0, 106, 3, 106, 0, 2, 100, 103, null, null, null], NEW = 109, ORDER = [100, 106, 103];      // the memory of the text, and the nodes in the order of the list
    const KIND = { 100: "is-c0", 106: "is-c1", 103: "is-c6", 109: "is-c2" }, NAMES = [t("value", "sisältö"), t("previous", "edellinen"), t("next", "seuraava")];
    const at = (mem, address) => mem[address - 100], bases = (mem) => [...ORDER, NEW].filter((p) => at(mem, p) !== null), first = (mem) => bases(mem).find((p) => at(mem, p + 1) === 0);
    let gap = 0, player = null, places = null;      // the text also begins with the new node at the beginning of the list

    // Puts a node with the value 4 between the nodes a and c. One of them can be missing (address 0).
    function film(g) {
      const mem = [...START], F = [], a = ORDER[g - 1] || 0, c = ORDER[g] || 0, va = a && at(mem, a), vc = c && at(mem, c), written = [];
      const step = (cap, ms, more) => F.push({ mem: [...mem], g, written: [...written], cap, ms, end: mem, ...more });
      const write = (address, value, cap) => { mem[address - 100] = value; written.push(address); step(cap, 2700, { now: address }); };
      step(t("The nodes 1, 2 and 3 are not in order in the memory. But each of them has the address of the next node and of the previous one.", "Alkiot 1, 2 ja 3 eivät ole muistissa järjestyksessä, mutta jokaisessa on viittaus seuraavaan ja edelliseen alkioon."), 4200);
      write(NEW, 4, t("The new node can go to any free place, for example to address 109.", "Uusi alkio voidaan tallentaa mihin tahansa vapaaseen kohtaan, esimerkiksi kohtaan 109."));
      write(NEW + 1, a, a ? t(`The node before the 4 is the ${va}, so its previous address is ${a}.`, `Uuden alkion edellinen alkio on ${va}, joten viittaus edelliseen on ${a}.`) : t("There's no node before the 4, so its previous address is 0.", "Uuden alkion edellä ei ole alkiota, joten viittaus edelliseen on 0."));
      write(NEW + 2, c, c ? t(`The node after the 4 is the ${vc}, so its next address is ${c}.`, `Uuden alkion seuraava alkio on ${vc}, joten viittaus seuraavaan on ${c}.`) : t("There's no node after the 4, so its next address is 0.", "Uuden alkion jälkeen ei ole alkiota, joten viittaus seuraavaan on 0."));
      if (a) write(a + 2, NEW, c ? t(`The next node of the ${va} is now at address ${NEW}, and no longer at ${c}.`, `Alkion ${va} seuraava alkio on nyt kohdassa ${NEW} eikä enää kohdassa ${c}.`) : t(`The ${va} was the last node. Now it has a next node, at address ${NEW}.`, `Alkio ${va} oli viimeinen. Nyt sen seuraava alkio on kohdassa ${NEW}.`));
      if (c) write(c + 1, NEW, a ? t(`The previous node of the ${vc} is now at address ${NEW}, and no longer at ${a}.`, `Alkion ${vc} edellinen alkio on nyt kohdassa ${NEW} eikä enää kohdassa ${a}.`) : t(`The ${vc} was the first node. Now it has a previous node, at address ${NEW}.`, `Alkio ${vc} oli ensimmäinen. Nyt sen edellinen alkio on kohdassa ${NEW}.`));
      step(t(`The new node is a part of the list now, and **nothing had to move**. Only ${a && c ? "two addresses" : "one address"} in the old nodes changed, so this takes O(1)\u00a0time.`, `Uusi alkio on nyt osa listaa, **eikä mitään tarvinnut siirtää**. Vanhoissa alkioissa muuttui vain ${a && c ? "kaksi viittausta" : "yksi viittaus"}, joten aikaa kuluu O(1).`), 3000);
      return F;
    }

    // Goes from the first node to index 2.
    function search({ end: mem, g }) {
      const F = [], walk = [first(mem)];
      const step = (cap, ms) => F.push({ mem, g, written: [], walk: [...walk], cap, ms, end: mem });
      step(t("Where is the element at index 2? We can only begin at the first node.", "Missä on indeksissä 2 oleva alkio? Voimme aloittaa vain listan ensimmäisestä alkiosta."), 2600);
      for (let i = 1; i <= 2; i++) {
        walk.push(at(mem, walk[i - 1] + 2));
        step(i < 2 ? t(`Its next address is ${walk[i]}, so we go there. This is index 1.`, `Sen seuraava alkio on kohdassa ${walk[i]}, joten siirrymme sinne. Tämä on indeksi 1.`)
          : t(`We had to follow **2 addresses** to get to index 2. In a normal list, we could simply calculate the address ${nb("100 + 2")}.`, `Indeksiin 2 päästiin seuraamalla **kahta viittausta**. Tavallisessa listassa kohta voitaisiin laskea suoraan: ${nb("100 + 2")}.`), i < 2 ? 2600 : 3000);
      }
      return F;
    }

    const spot = (p, g) => (p === NEW ? [160 + 180 * g, LY + 82] : [250 + 180 * ORDER.indexOf(p), LY]);
    // An arrow from one node to another. The arrows of the two directions run side by side.
    function link(k, p, q, g, c) {
      const [x, y] = spot(p, g), [u, v] = spot(q, g), d = Math.hypot(u - x, v - y), dx = (u - x) / d, dy = (v - y) / d, ox = 7 * dy, oy = -7 * dx, s = [x + dx * (R + 2) + ox, y + dy * (R + 2) + oy];
      return { k, t: "line", x: s[0], y: s[1], x2: u - dx * (R + 5) + ox, y2: v - dy * (R + 5) + oy, head: 9, c, start: s };
    }

    function draw(f, instant) {
      const { mem, g, written, now, walk = [] } = f, L = [], here = walk[walk.length - 1], used = (p) => walk.includes(p) && p !== here;
      const look = (address) => (address === now ? "is-cur" : written.includes(address) ? "is-c2" : "");
      // The memory: three places for each node.
      L.push({ k: "mt", t: "text", x: 62, y: MY, s: t("memory", "muisti"), a: "end", f: 13 }, { k: "lt", t: "text", x: 62, y: LY, s: t("list", "lista"), a: "end", f: 13 });
      for (const p of bases(mem)) {      // the way to the next node
        const q = at(mem, p + 2), y = MY - 45;
        if (q) L.push({ k: `arc${p}`, t: "line", x: X(p + 2), y, x2: X(q), y2: y, q: [(X(p + 2) + X(q)) / 2, y - 28 - 0.17 * Math.abs(X(q) - X(p + 2))], head: 8, c: used(p) ? "is-cur" : look(p + 2) || "is-thin", start: [X(p + 2), y], ...(p + 2 === now || used(p) ? { delay: 0.35, time: 0.8 } : {}) });
      }
      range(12, (i) => {
        const address = 100 + i, field = i % 3, v = mem[i], base = address - field, c = look(address) || (v === null ? "" : KIND[base]), fresh = address === now;
        L.push({ k: `a${i}`, t: "text", x: X(address), y: MY - 33, s: address, c: "is-tick" });
        L.push({ k: `s${i}`, t: "area", x: X(address) - 26, y: MY - 21, w: 52, h: 42, r: 9 });
        if (v !== null) {
          L.push({ k: `m${i}`, t: "cell", x: X(address), y: MY, w: 52, h: 42, r: 9, c: field ? c : `${base === here ? "is-cur" : KIND[base]} is-f`, s: field ? "" : v, f: 17, g: fresh || address === here ? 0.3 : 0, z: fresh || address === here ? 0.7 : 0.2, ...(field ? {} : { start: [X(address), MY - 60] }) });
          // An address is copied from the place where it is written above the memory.
          if (field) L.push({ k: `v${i}-${v}`, t: "text", x: X(address), y: MY, s: v, f: 15, c: "is-num is-strong", start: v ? [X(v), MY - 33] : [X(address), MY - 30], hop: v ? 24 : 0, time: 0.7 });
        }
        if (at(mem, base) !== null) L.push({ k: `n${i}`, t: "text", x: X(address), y: MY + 33, s: NAMES[field], f: 11 });
      });
      // The list: its nodes and their arrows.
      for (const p of bases(mem)) {
        const next = at(mem, p + 2), prev = at(mem, p + 1), more = (address) => (address === now ? { time: 0.8, delay: 0.35 } : {});
        if (next) L.push({ ...link(`next${p}`, p, next, g, used(p) ? "is-cur is-bold" : `${look(p + 2) || "is-c7"}${p + 2 === now ? " is-bold" : ""}`), ...more(p + 2) });
        if (prev) L.push({ ...link(`prev${p}`, p, prev, g, `${look(p + 1) || "is-c7"}${p + 1 === now ? " is-bold" : ""}`), ...more(p + 1) });
      }
      const pair = g === 1 ? 430 : 250;      // the names of the arrows stand where no arrow turns
      L.push({ k: "nn", t: "text", x: pair + 90, y: LY - 20, s: NAMES[2], f: 11.5 }, { k: "np", t: "text", x: pair + 90, y: LY + 21, s: NAMES[1], f: 11.5 });
      const [hx, hy] = spot(first(mem), g);
      L.push({ k: "st", t: "text", x: hx - 92, y: hy, s: t("start", "alku"), f: 13 }, { k: "sl", t: "line", x: hx - 70, y: hy, x2: hx - R - 5, y2: hy, head: 9, c: "is-c7" });
      for (const p of bases(mem)) {
        const [x, y] = spot(p, g), i = walk.indexOf(p);
        L.push({ k: `node${p}`, t: "dot", x, y, r: R, s: at(mem, p), f: 18, c: p === here ? "is-cur is-f" : `${KIND[p]} is-f`, g: p === here || p === now ? 0.3 : 0.04, z: 0.5, ...(p === NEW ? { start: [X(NEW), MY], hop: 0, time: 0.9 } : {}) });
        if (i >= 0) L.push({ k: `i${p}`, t: "text", x, y: p === NEW ? y + R + 13 : y - R - 12, s: t(`index ${i}`, `indeksi ${i}`), c: p === here ? "is-cur" : "", f: 12.5 });
      }
      // The places where the new node can go.
      range(4, (j) => L.push({ k: `gap${j}`, t: "area", x: 160 + 180 * j - 48, y: LY - 30, w: 96, h: 60, r: 14, c: "is-soft is-pick", o: 0.01, say: places ? places[j][1] : "" }));
      board.draw(L, instant);
      // On a phone, only a part can be seen: the new arrow, or the place in the memory if there is no arrow.
      board.follow(here ? spot(here, g)[0] : !now ? 160 + 180 * g : now === NEW || at(mem, now) === 0 ? X(now) : spot(now - ((now - 100) % 3), g)[0], instant);
      show(walk.length ? [[t("addresses followed", "seurattuja viittauksia"), walk.length - 1]] : [[t("elements moved", "siirrettyjä alkioita"), 0], [t("addresses written", "kirjoitettuja viittauksia"), written.filter((q) => q !== NEW).length]]);
      ui.setCaption(f.cap);
    }

    const T = tools(ui);
    places = [["0", t("at the beginning", "alkuun")], ["1", t("between 1 and 2", "1:n ja 2:n väliin")], ["2", t("between 2 and 3", "2:n ja 3:n väliin")], ["3", t("at the end", "loppuun")]];
    player = story(fig, film(gap), draw);
    const insert = (g) => { gap = g; player.touched = true; player.setFrames(film(g)); if (reduced.matches) player.go(player.frames.length - 1, true); else player.play(); };
    const choice = T.toggle(t("Insert 4", "Lisää 4"), places, String(gap), (key) => insert(+key));
    T.button(t("Find index 2", "Etsi indeksi 2"), () => player.add(search(player.frames[player.i])));
    board.pick((key) => { choice.set(key.slice(3)); insert(+key.slice(3)); });
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------------- gap-buffer
     Above, the text as we see it; below, the places in the memory, with the gap at the cursor. The functions are the
     ones of the chapter. A character keeps its number, so it flies when it moves. Each key adds one step to the film. */
  V.register("gap-buffer", (fig) => {
    const ui = V.frame(fig, { title: t("Where should the free places be?", "Missä vapaiden paikkojen pitäisi olla?") });
    const phone = fig.clientWidth < 560, PER = phone ? 12 : 24, BLOCK = 24 / PER, W = phone ? 430 : 860, X0 = phone ? 23 : 46, Y0 = phone ? 134 : 114, LINE = phone ? 28 : 48;      // a phone gets rows of 12 places
    const rowY = (r) => Y0 + 58 * r + (r >= BLOCK ? 30 : 0), TY = rowY(2 * BLOCK - 1) + 58, board = new Board(ui, W, TY + 58, { min: phone ? 0 : 620 }), show = facts(ui.stage);
    const X = (j) => X0 + 32 * ((j % PER) + 0.5), Y = (j) => rowY(Math.floor(j / PER)), E = (i) => [X0 + 12 + 13.6 * (i % LINE), 40 + 27 * Math.floor(i / LINE)];
    const TEXT = t("hello world", "hei maailma"), WORDS = [t("wonderful ", "loistava "), t("new ", "uusi ")];
    let ids = 0, player = null, field = null, word = null, typing = false;

    // One change of the text: a list of keys, for example ["left"] or ["type", "a"]. `last` has the number of characters that move, here and in a simple list.
    function press(s, keys) {
      const places = [...s.places], last = [0, 0], moved = [], F = [];
      let { left, right } = s, fresh = -1, gone = null;
      const jump = (from, to) => { if (from !== to) { places[to] = places[from]; places[from] = null; moved.push(places[to].id); last[0]++; } };      // without a gap, only the cursor moves
      const step = (more) => F.push({ places: [...places], left, right, before: s.left, last: [...last], gap: s.gap + last[0], list: s.list + last[1], moved: [...moved], fresh, gone, ...more });
      for (const [key, c] of keys) {
        const after = places.length - right;
        if (key === "left" && left > 0) { left--; right--; jump(left, right); }
        if (key === "right" && after > 0) { jump(right, left); left++; right++; }
        if (key === "back" && left > 0) { left--; gone = { ...places[left], j: left }; places[left] = null; last[1] = after; }
        if (key === "delete" && after > 0) { gone = { ...places[right], j: right }; places[right] = null; right++; last[1] = after - 1; }
        if (key === "type") {
          last[1] = after;
          if (left === right) {      // the gap is full: a new one, as large as the text
            const n = places.length;
            places.splice(left, 0, ...Array(n).fill(null));
            right += n;
            moved.push(...places.slice(right).map((q) => q.id));
            last[0] += after;
            step({ grown: n, after, ms: 2600 });
          }
          places[left] = { id: ids++, c };
          fresh = places[left].id;
          left++;
        }
      }
      step({ after: places.length - right });
      F.forEach((f) => { f.end = F[F.length - 1]; });
      return F;
    }
    const text = (f) => f.places.filter(Boolean), string = (f) => text(f).map((q) => q.c).join("");
    const some = (n) => (n === 1 ? t("the character after the cursor", "kursorin jälkeinen merkki") : t(`the ${n} characters after the cursor`, `kursorin jälkeiset ${n} merkkiä`));

    // Says what a change by the reader has done.
    function says(keys, f) {
      const kind = keys[0][0], n = f.after, k = f.last[0], same = keys.every(([key]) => key === kind);
      if (!same || (keys.length > 1 && kind !== "left" && kind !== "right")) return t(`For this change, the gap buffer moved ${plural(k, "character")}, and a simple list would have moved ${f.last[1]}.`, `Tässä muutoksessa siirrettiin ${plural(k, "merkki", "merkkiä")}. Tavallisessa listassa niitä olisi pitänyt siirtää ${f.last[1]}.`);
      if (kind === "type" && n) return t(`The new character goes to the first free place, and **no other one has to move**. In a simple list, ${some(n)} would have to move.`, `Uusi merkki menee ensimmäiseen vapaaseen paikkaan, **eikä muita merkkejä tarvitse siirtää**. Tavallisessa listassa pitäisi siirtää ${some(n)}.`);
      if (kind === "type") return t("The new character goes to the first free place. The cursor is at the end of the text, so a simple list wouldn't have to move anything either.", "Uusi merkki menee ensimmäiseen vapaaseen paikkaan. Kursori on tekstin lopussa, joten tavallisessakaan listassa ei tarvitsisi siirtää mitään.");
      if (f.gone && n) return t(`The gap gets one place larger, and nothing has to move. In a simple list, ${some(n)} would have to move back.`, `Aukko kasvaa yhdellä paikalla, eikä mitään tarvitse siirtää. Tavallisessa listassa pitäisi siirtää taaksepäin ${some(n)}.`);
      if (f.gone) return t("The gap gets one place larger, and nothing has to move.", "Aukko kasvaa yhdellä paikalla, eikä mitään tarvitse siirtää.");
      if (k === 1) return t("The cursor moves by one place, and **one character jumps over the gap**.", "Kursori siirtyy yhden paikan, ja **yksi merkki hyppää aukon yli**.");
      if (k) return t(`The cursor moves by ${k} places, so **${k} characters jump over the gap**.`, `Kursori siirtyy ${k} paikkaa, joten **${k} merkkiä hyppää aukon yli**.`);
      if (f.left !== f.before) return t("The cursor moves. There's no free place left at the moment, so no character has to jump.", "Kursori siirtyy. Vapaita paikkoja ei juuri nyt ole, joten yhdenkään merkin ei tarvitse hypätä.");
      return kind === "right" ? t("The cursor is already at the end of the text.", "Kursori on jo tekstin lopussa.") : t("The cursor is already at the beginning of the text.", "Kursori on jo tekstin alussa.");
    }
    function change(s, keys) {
      const F = press(s, keys), f = F[F.length - 1], n = f.after;
      f.cap = says(keys, f);
      if (F.length === 1) return F;
      F[0].cap = n ? t(`The gap is full. So ${some(n)} move${n === 1 ? "s" : ""} on by ${F[0].grown} places, and this makes a **new gap**.`, `Aukko on täynnä. Siksi ${some(n)} siirretään ${F[0].grown} paikkaa eteenpäin, ja väliin syntyy **uusi aukko**.`)
        : t(`The gap is full, so the list gets ${F[0].grown} more places at the cursor.`, `Aukko on täynnä, joten kursorin kohdalle lisätään ${F[0].grown} uutta paikkaa.`);
      if (keys.length === 1) f.cap = t(`The new character goes to the first of the new places. There are ${f.right - f.left} free places left now, so for the next characters nothing has to move.`, `Uusi merkki menee ensimmäiseen uuteen paikkaan. Vapaita paikkoja on nyt ${f.right - f.left}, joten seuraavia merkkejä varten ei tarvitse siirtää mitään.`);
      return F;
    }

    const first = () => ({ places: range(24, (j) => (j < TEXT.length ? { id: ids++, c: TEXT[j] } : null)), left: TEXT.length, right: 24, last: [0, 0], gap: 0, list: 0, moved: [], fresh: -1, gone: null, ms: 3600 });
    function opening() {      // the cursor goes back, and then somebody writes a word
      const F = [{ ...first(), cap: t(`The text needs ${TEXT.length} places, and the list has 24. The free ones form a **gap**, and this gap is always at the cursor.`, `Teksti vie ${TEXT.length} paikkaa, ja listassa niitä on 24. Vapaat paikat muodostavat **aukon**, joka on aina kursorin kohdalla.`) }], back = TEXT.length - TEXT.indexOf(" ") - 1;
      const add = (key, cap, ms) => F.push(...press(F[F.length - 1], [key]).map((f) => ({ ...f, cap, ms })));
      range(back, (i) => add(["left"], t("The cursor goes back to the beginning of the last word. At each step, **one character jumps over the gap**.", "Kursori siirtyy viimeisen sanan alkuun. Joka askeleella **yksi merkki hyppää aukon yli**."), i ? 620 : 1300));
      [...WORDS[0]].forEach((c, i) => add(["type", c], t("Now we write a word. Each character goes to the first free place, and **no other one has to move**.", "Nyt kirjoitetaan sana. Jokainen merkki menee ensimmäiseen vapaaseen paikkaan, **eikä muita merkkejä tarvitse siirtää**."), i ? 420 : 1500));
      const f = F[F.length - 1];
      f.ms = 1200;
      F.push({ ...f, fresh: -1, moved: [], cap: t(`So far, only ${f.gap} characters have moved. In a simple list, it would have been **${f.list}**. You can go on with the text yourself.`, `Tähän mennessä on siirretty vain ${f.gap} merkkiä. Tavallisessa listassa siirtoja olisi ollut **${f.list}**. Voit jatkaa tekstiä itse.`) });
      return F;
    }

    function draw(f, instant) {
      const { places, left, right } = f, L = [], n = places.length, rows = n / PER, edge = (j) => (j < n ? [X(j) - 16, Y(j)] : [X(n - 1) + 16, Y(n - 1)]);
      // The text as we see it.
      L.push({ k: "tt", t: "text", x: X0, y: 10, s: t("text", "teksti"), a: "start", f: 12.5 }, { k: "tb", t: "area", x: X0 - 6, y: 23, w: 32 * PER + 12, h: phone ? 62 : 34, r: 10, c: "is-soft" });
      text(f).forEach((q, i) => { const [x, y] = E(i); if (q.c !== " ") L.push({ k: `e${q.id}`, t: "text", x: x + 6.8, y, s: q.c, f: 18, c: `is-code${q.id === f.fresh ? " is-ok" : " is-strong"}` }); });
      const [cx, cy] = E(left);
      L.push({ k: "ec", t: "area", x: cx - 1, y: cy - 12, w: 2.4, h: 24, r: 1.2, c: "is-cur bd-solid" });
      // The places: the ones of the list have a frame, and the gap is blue.
      L.push({ k: "mt", t: "text", x: X0, y: Y0 - 34, s: t("memory", "muisti"), a: "start", f: 12.5 }, { k: "frame", t: "area", x: X0 - 6, y: Y0 - 25, w: 32 * PER + 12, h: rowY(rows - 1) - Y0 + 64, r: 13, c: "is-line" });
      if (n === 24) L.push({ k: "free", t: "text", x: W / 2, y: rowY(BLOCK) - 33, s: t("free memory", "vapaata muistia"), f: 12 });
      range(2 * BLOCK, (r) => {
        const a = Math.max(left, r * PER), b = Math.min(right, (r + 1) * PER);
        L.push({ k: `gap${r}`, t: "area", x: a < b ? X(a) - 16 : X(Math.min(a, 47)) - 16, y: rowY(r) - 20, w: a < b ? 32 * (b - a) : 1, h: 40, r: 7, c: "is-cur", o: a < b ? 1 : 0 });
      });
      range(48, (j) => { L.push({ k: `p${j}`, t: "area", x: X(j) - 14, y: Y(j) - 18, w: 28, h: 36, r: 6, o: j < n ? 1 : 0.55 }); if (j < n) L.push({ k: `i${j}`, t: "text", x: X(j), y: Y(j) + 29, s: j, c: "is-tick" }); });
      places.forEach((q, j) => q && L.push({ k: `c${q.id}`, t: "cell", x: X(j), y: Y(j), w: 28, h: 36, r: 6, s: q.c === " " ? "\u2423" : q.c, f: 16, c: `is-mono${q.id === f.fresh ? " is-ok" : f.moved.includes(q.id) ? " is-done" : ""}`, g: q.id === f.fresh || f.moved.includes(q.id) ? 0.2 : 0, z: q.id === f.fresh || f.moved.includes(q.id) ? 0.6 : 0.2,
        start: [cx - 6.8, cy], hop: f.moved.includes(q.id) && !f.grown ? 34 : 0, delay: f.grown ? 0.05 * (j - right) : 0, ...(f.grown ? { time: 0.6, ease: "io" } : {}) }));
      if (f.gone) L.push({ k: `c${f.gone.id}`, t: "cell", x: X(f.gone.j), y: Y(f.gone.j) - 34, w: 28, h: 36, r: 6, s: f.gone.c === " " ? "\u2423" : f.gone.c, f: 16, c: "is-mono is-bad", o: 0, g: 0 });
      const [mx, my] = edge(left);
      L.push({ k: "mc", t: "line", x: mx, y: my - 25, x2: mx, y2: my + 23, c: "is-cur is-bold" });
      // How many characters had to move, for the last key and in total, here and in a simple list.
      const C = phone ? [198, 264, 278] : [240, 322, 344], unit = Math.min(6, (W - X0 - C[2]) / Math.max(f.list, f.gap, 1));
      L.push({ k: "th", t: "text", x: X0, y: TY, s: t("characters moved", "siirrettyjä merkkejä"), a: "start", f: 12.5 }, { k: "t1", t: "text", x: C[0], y: TY, s: t("last key", "viimeksi"), a: "end", f: 12 }, { k: "t2", t: "text", x: C[1], y: TY, s: t("in total", "yhteensä"), a: "end", f: 12 });
      [[t("gap buffer", "aukollinen lista"), f.last[0], f.gap, "is-c2"], [t("simple list", "tavallinen lista"), f.last[1], f.list, "is-c0"]].forEach(([name, now, all, c], i) => {
        const y = TY + 21 + 22 * i;
        L.push({ k: `rn${i}`, t: "text", x: X0, y, s: name, a: "start", f: 14, c }, { k: `ra${i}`, t: "text", x: C[0], y, s: now, a: "end", f: 15, c: "is-num" }, { k: `rb${i}`, t: "text", x: C[1], y, s: all, a: "end", f: 15, c: `is-num ${c}` });
        L.push({ k: `rc${i}`, t: "area", x: C[2], y: y - 6, w: Math.max(2, all * unit), h: 12, r: 5, c: `${c} bd-solid`, o: 0.9 });
      });
      board.draw(L, instant);
      if (!phone) board.follow(mx, instant);
      show([["left", left], ["right", right], [t("places", "paikkoja"), n]]);
      ui.setCaption(f.cap);
      const value = string(f.end || f);
      if (field && !typing && field.input.value !== value) {      // the change came from a button or from the film
        field.set(value);
        if (document.activeElement === field.input) field.input.setSelectionRange((f.end || f).left, (f.end || f).left);
      }
      if (word) word.disabled = text(f.end || f).length + WORDS[1].length > 48;
    }

    player = story(fig, opening(), draw, 420);
    // The text after the present step. A film that is still running counts as finished, so no word stays half written.
    const now = () => { const f = player.frames[player.playing ? player.frames.length - 1 : player.i]; return f.end || f; };
    const act = (keys) => player.add(change(now(), keys));
    const T = tools(ui);
    word = T.button(t("Write a word", "Kirjoita sana"), () => {      // each character is one key
      const F = [];
      for (const c of WORDS[1]) F.push(...change(F.length ? F[F.length - 1] : now(), [["type", c]]));
      player.add(F);
    }, "is-primary");
    const name = (b, text) => { b.setAttribute("aria-label", text); b.title = text; };
    name(T.button("←", () => act([["left"]])), t("move the cursor to the left", "siirrä kursoria vasemmalle"));
    name(T.button("→", () => act([["right"]])), t("move the cursor to the right", "siirrä kursoria oikealle"));
    name(T.button("⌫", () => act([["back"]])), t("delete the character before the cursor", "poista kursorin edellä oleva merkki"));
    T.button(t("Start again", "Alusta"), () => { player.touched = true; player.setFrames(opening()); if (reduced.matches) player.go(player.frames.length - 1, true); else player.play(); });

    // The text field. The new text and the place of its cursor say which keys were pressed.
    field = T.text(t("Text", "Teksti"), { value: TEXT, max: 48, width: phone ? 15 : 20 }, () => sync());
    function sync() {
      const { value, selectionStart: q, selectionEnd } = field.input, s = now(), old = string(s), keys = [];
      if (q !== selectionEnd || (value === old && q === s.left)) return;
      let from = q, to = q;      // the old text between `from` and `to` is replaced
      if (value !== old) {
        to = old.length - (value.length - q);
        for (from = 0; from < Math.min(q, to) && old[from] === value[from];) from++;
      }
      const mid = Math.min(to, Math.max(from, s.left));      // the cursor goes to the nearest place, and the gap grows from there
      range(Math.abs(mid - s.left), () => keys.push([mid < s.left ? "left" : "right"]));
      range(mid - from, () => keys.push(["back"]));
      range(to - mid, () => keys.push(["delete"]));
      if (value !== old) for (const c of value.slice(from, q)) keys.push(["type", c]);
      typing = true;
      act(keys);
      typing = false;
    }
    field.input.addEventListener("focus", () => { player.touched = true; player.pause(); });
    for (const type of ["keyup", "pointerup"]) field.input.addEventListener(type, () => setTimeout(sync));      // the cursor may have moved
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------------- max-diff
     Three algorithms for the largest difference between two numbers in a list:
     (1) all n^2 pairs in an n x n grid, (2) sort and subtract first from last,
     (3) one linear scan tracking running min and max. */
  V.register("max-diff", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 840, H = phone ? 448 : 352;
    const FIRST = [3, 2, 6, 5, 8, 5], rand = rng(1337);
    let alg = "pairs", nums = FIRST.slice(), player = null;
    const TITLE = {
      pairs: t("Algorithm 1: trying every pair", "Algoritmi 1: kaikki parit"),
      sort: t("Algorithm 2: sorting first", "Algoritmi 2: ensin järjestäminen"),
      scan: t("Algorithm 3: scanning once for min and max", "Algoritmi 3: yksi läpikäynti"),
    };
    const ui = V.frame(fig, {
      title: TITLE.pairs, split: true,
      tabs: [["pairs", t("All pairs", "Kaikki parit")], ["sort", t("Sort first", "Järjestä")], ["scan", t("Min & max", "Pienin ja suurin")]],
      tab: alg,
      onTab(k) { alg = k; ui.head.querySelector(".viz-title").textContent = TITLE[k]; program.show(k); replay(player, make()); },
    });
    const board = new Board(ui, W, H, { min: phone ? 340 : 620 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: {
        pairs: `
int result = 0;  §init
for (int x : numbers) {  §outer
    for (int y : numbers) {  §inner
        result = std::max(result, std::abs(x - y));  §check
    }
}
return result;  §ret`,
        sort: `
std::ranges::sort(numbers);  §sort
return numbers.back() - numbers.front();  §sub`,
        scan: `
return std::ranges::max(numbers)  §scan
     - std::ranges::min(numbers);  §sub`,
      },
      python: {
        pairs: `
result = 0  §init
for x in numbers:  §outer
    for y in numbers:  §inner
        result = max(result, abs(x - y))  §check
return result  §ret`,
        sort: `
numbers = sorted(numbers)  §sort
return numbers[-1] - numbers[0]  §sub`,
        scan: `
return max(numbers) - min(numbers)  §scan,sub`,
      },
    });

    function make() {
      const a = nums, n = a.length, F = [];
      const mn = Math.min(...a), mx = Math.max(...a), ans = mx - mn;
      if (alg === "pairs") {
        let best = 0, bestPair = [0, 0], steps = 0;
        F.push({ p: "init", a, best: 0, bestPair: null, steps: 0, done: new Map(), code: ["init"], hold: 2.2, cap: t("Algorithm 1 checks every pair `(x, y)` in the list and keeps the largest `|x − y|`.", "Algoritmi 1 käy läpi kaikki lukuparit `(x, y)` ja pitää suurimman erotuksen `|x − y|`.") });
        const done = new Map();
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            const d = Math.abs(a[i] - a[j]);
            steps++;
            const improved = d > best;
            if (improved) { best = d; bestPair = [i, j]; }
            done.set(`${i},${j}`, d);
            // Show early steps individually, then step row-by-row when n > 6
            if (n <= 6 || i < 2 || improved || j === n - 1) {
              F.push({
                p: "pair", a, i, j, d, best, bestPair: [...bestPair], steps, improved,
                done: new Map(done), code: ["outer", "inner", "check"],
                hold: improved ? 1.35 : steps < 8 ? 0.55 : 0.22,
                cap: improved ? t(`New largest difference: ` + nb(`|${a[i]} − ${a[j]}| = **${d}**`) + `.`, `Uusi suurin erotus: ` + nb(`|${a[i]} − ${a[j]}| = **${d}**`) + `.`)
                  : t(`Comparing ` + nb(`${a[i]} and ${a[j]}`) + ` gives ${d}. Every cell of the ${n} × ${n} grid is checked.`, `Vertailu ` + nb(`${a[i]} ja ${a[j]}`) + ` antaa ${d}. Koko ${n} × ${n} -taulukko käydään läpi.`),
              });
            }
          }
        }
        F.push({ p: "end", a, best, bestPair, steps, done, code: ["ret"], paper: true, hold: 4.5, cap: t(`After **${steps} pair checks** (${n}²), the largest difference is **${ans}** (between ${mn} and ${mx}).`, `**${steps} paritarkistuksen** (${n}²) jälkeen suurin erotus on **${ans}** (${mn} ja ${mx}).`) });
      } else if (alg === "sort") {
        const idx = a.map((v, k) => ({ v, id: k })), sorted = [...idx].sort((p, q) => p.v - q.v || p.id - q.id);
        const est = Math.round(n * Math.log2(n) * 1.4);
        F.push({ p: "unsorted", items: idx, steps: 0, code: ["sort"], hold: 2.6, cap: t("Algorithm 2 starts by sorting a copy of the list so the extremes move to both ends.", "Algoritmi 2 järjestää ensin listan kopion, jolloin ääriarvot siirtyvät päihin.") });
        F.push({ p: "sorted", items: sorted, steps: est, code: ["sort"], hold: 2.8, cap: t(`Now the smallest number (**${sorted[0].v}**) is at the front and the largest (**${sorted[n - 1].v}**) is at the back.`, `Nyt pienin luku (**${sorted[0].v}**) on alussa ja suurin (**${sorted[n - 1].v}**) lopussa.`) });
        F.push({ p: "sub", items: sorted, steps: est + 1, ans, code: ["sub"], paper: true, hold: 4.5, cap: t(`One subtraction at the two ends gives ` + nb(`${mx} − ${mn} = **${ans}**`) + ` in O(n log n) time.`, `Yksi vähennyslasku päissä antaa ` + nb(`${mx} − ${mn} = **${ans}**`) + ` ajassa O(n log n).`) });
      } else {
        let curMin = 0, curMax = 0;
        F.push({ p: "start", a, at: -1, curMin: 0, curMax: 0, steps: 0, code: ["scan"], hold: 2.0, cap: t("Algorithm 3 doesn't sort at all — it scans the list once, keeping track of the smallest and largest numbers seen so far.", "Algoritmi 3 ei järjestä listaa lainkaan, vaan etsii pienimmän ja suurimman yhden läpikäynnin aikana.") });
        for (let i = 0; i < n; i++) {
          let note = "";
          if (i === 0) { curMin = curMax = 0; note = t(`Start with both \`min\` and \`max\` at ${a[0]}.`, `Alussa sekä \`min\` että \`max\` ovat ${a[0]}.`); }
          else if (a[i] < a[curMin]) { curMin = i; note = t(`${a[i]} is smaller than before, so \`min\` becomes **${a[i]}**.`, `${a[i]} on aiempaa pienempi, joten \`min\` on nyt **${a[i]}**.`); }
          else if (a[i] > a[curMax]) { curMax = i; note = t(`${a[i]} is larger than before, so \`max\` becomes **${a[i]}**.`, `${a[i]} on aiempaa suurempi, joten \`max\` on nyt **${a[i]}**.`); }
          else note = t(`${a[i]} lies between ${a[curMin]} and ${a[curMax]}, so neither extreme changes.`, `${a[i]} on lukujen ${a[curMin]} ja ${a[curMax]} välissä, joten ääriarvot pysyvät ennallaan.`);
          F.push({ p: "step", a, at: i, curMin, curMax, steps: i + 1, code: ["scan"], hold: 1.15, cap: note });
        }
        F.push({ p: "done", a, at: n - 1, curMin, curMax, steps: n, ans, code: ["sub"], paper: true, hold: 4.5, cap: t(`After just **${n} steps** (O(n) time), ` + nb(`${mx} − ${mn} = **${ans}**`) + `.`, `Vain **${n} askeleen** jälkeen (O(n)), ` + nb(`${mx} − ${mn} = **${ans}**`) + `.`) });
      }
      return F;
    }

    function draw(f, instant) {
      const L = [], a = nums, n = a.length, maxV = Math.max(9, ...a), mn = Math.min(...a), mx = Math.max(...a);
      if (alg === "pairs") {
        // Left: bar chart of numbers; Right (or bottom on phone): n x n pair matrix
        const bx = phone ? 28 : 28, bw = phone ? 374 : 368, base = phone ? 156 : 272, unit = (phone ? 112 : 194) / maxV, pitch = bw / n, colW = Math.min(44, pitch - 8);
        const X = (k) => bx + (k + 0.5) * pitch;
        L.push({ k: "ax", t: "line", x: bx - 6, y: base + 1, x2: bx + bw + 6, y2: base + 1, c: "is-axis" });
        a.forEach((v, k) => {
          const isI = f.i === k, isJ = f.j === k, win = f.p === "end" && f.bestPair && (k === f.bestPair[0] || k === f.bestPair[1]);
          const h = Math.max(12, v * unit);
          const c = win ? "is-ok is-f" : isI && isJ ? "is-cur is-f" : isI ? "is-cur is-f" : isJ ? "is-c0 is-f" : "";
          L.push({ k: `b${k}`, t: "cell", x: X(k), y: base - h / 2, w: colW, h, r: 7, s: String(v), f: phone ? 13 : 16, c, g: isI || isJ || win ? 0.25 : 0.02, z: isI || isJ || win ? 0.7 : 0.35 });
          L.push({ k: `bi${k}`, t: "text", x: X(k), y: base + 15, s: String(k), f: 12, c: "is-code" });
        });
        if (f.p === "pair") {
          L.push(...pointer("x", X(f.i), base + 30, "is-cur"));
          if (f.j !== f.i) L.push(...pointer("y", X(f.j), base + 30, "is-c0"));
        }
        // n x n pair matrix
        const gx = phone ? 92 : 464, gy = phone ? 214 : 46, gSize = phone ? 204 : 264, cell = gSize / n;
        L.push({ k: "gt", t: "text", x: gx + gSize / 2, y: gy - 18, s: t(`all ${n} × ${n} pairs |x − y|`, `kaikki ${n} × ${n} paria |x − y|`), f: 13, c: "is-strong" });
        for (let r = 0; r < n; r++) {
          L.push({ k: `mr${r}`, t: "text", x: gx - 12, y: gy + (r + 0.5) * cell, a: "end", s: String(a[r]), f: 12, c: r === f.i ? "is-cur is-num" : "is-code" });
          L.push({ k: `mc${r}`, t: "text", x: gx + (r + 0.5) * cell, y: gy + gSize + 13, s: String(a[r]), f: 12, c: r === f.j ? "is-c0 is-num" : "is-code" });
          for (let c = 0; c < n; c++) {
            const key = `${r},${c}`, seen = f.done.has(key), val = seen ? f.done.get(key) : "";
            const now = f.p === "pair" && r === f.i && c === f.j, bestCell = seen && f.best > 0 && val === f.best && (f.p === "end" || (f.bestPair && r === f.bestPair[0] && c === f.bestPair[1]));
            L.push({
              k: `m${r}-${c}`, t: "cell", x: gx + (c + 0.5) * cell, y: gy + (r + 0.5) * cell, w: cell - 3.5, h: cell - 3.5, r: 6,
              s: seen ? String(val) : "", f: cell > 34 ? 14 : 11,
              c: now ? "is-cur is-f" : bestCell ? "is-ok is-f" : seen ? "is-c7" : "is-slot",
              g: now || bestCell ? 0.25 : 0, z: now || bestCell ? 0.6 : 0.2,
            });
          }
        }
        show([[t("pair checks", "paritarkistuksia"), `${f.steps} / ${n * n}`, f.p === "end" ? "is-bad" : ""], [t("largest so far", "suurin tähän asti"), f.best, f.p === "end" ? "is-ok" : ""]]);
      } else if (alg === "sort") {
        const bx = phone ? 30 : 96, bw = phone ? 370 : 648, base = phone ? 304 : 266, unit = (phone ? 210 : 196) / maxV, pitch = bw / n, colW = Math.min(62, pitch - 12);
        const X = (k) => bx + (k + 0.5) * pitch;
        L.push({ k: "ax", t: "line", x: bx - 10, y: base + 1, x2: bx + bw + 10, y2: base + 1, c: "is-axis" });
        f.items.forEach((it, pos) => {
          const h = Math.max(16, it.v * unit), end = f.p !== "unsorted" && (pos === 0 || pos === n - 1);
          const c = !end ? "" : pos === 0 ? "is-cur is-f" : "is-c0 is-f";
          L.push({ k: `s${it.id}`, t: "cell", x: X(pos), y: base - h / 2, w: colW, h, r: 8, s: String(it.v), f: phone ? 15 : 19, c, g: end ? 0.28 : 0.03, z: end ? 0.8 : 0.35, hop: 22, time: 0.72, ease: "io" });
          L.push({ k: `si${pos}`, t: "text", x: X(pos), y: base + 16, s: String(pos), f: 12.5, c: "is-code" });
        });
        if (f.p === "sub") {
          const y0 = base - f.items[0].v * unit, y1 = base - f.items[n - 1].v * unit;
          L.push({ k: "d1", t: "line", x: X(0), y: y0, x2: X(n - 1), y2: y0, c: "is-cur is-dash" });
          L.push({ k: "d2", t: "line", x: X(n - 1) + colW / 2 + 16, y: y0, x2: X(n - 1) + colW / 2 + 16, y2: y1, c: "is-ok is-wide is-flow", g: 0.3, start: [X(n - 1) + colW / 2 + 16, y0], time: 0.55 });
          L.push({ k: "dval", t: "cell", x: X(n - 1) + colW / 2 + 16, y: (y0 + y1) / 2, w: 46, h: 30, r: 10, s: String(f.ans), f: 17, c: "is-ok is-f", g: 0.3, z: 1 });
        }
        show([[t("sort work", "järjestäminen"), `~${f.steps}`], [t("result", "tulos"), f.ans ?? "–", f.ans != null ? "is-ok" : ""]]);
      } else {
        const bx = phone ? 30 : 96, bw = phone ? 370 : 620, base = phone ? 304 : 266, unit = (phone ? 200 : 192) / maxV, pitch = bw / n, colW = Math.min(62, pitch - 12);
        const X = (k) => bx + (k + 0.5) * pitch;
        L.push({ k: "ax", t: "line", x: bx - 10, y: base + 1, x2: bx + bw + 10, y2: base + 1, c: "is-axis" });
        a.forEach((v, k) => {
          const seen = k <= f.at, isMin = seen && k === f.curMin, isMax = seen && k === f.curMax, now = f.p === "step" && k === f.at;
          const h = Math.max(16, v * unit);
          const c = isMin && isMax ? "is-cur is-f" : isMin ? "is-cur is-f" : isMax ? "is-c0 is-f" : now ? "is-done" : seen ? "is-c7" : "";
          L.push({ k: `n${k}`, t: "cell", x: X(k), y: base - h / 2, w: colW, h, r: 8, s: String(v), f: phone ? 15 : 19, c, o: seen || f.at < 0 ? 1 : 0.45, g: isMin || isMax || now ? 0.25 : 0, z: isMin || isMax ? 0.8 : 0.35 });
          L.push({ k: `ni${k}`, t: "text", x: X(k), y: base + 16, s: String(k), f: 12.5, c: now ? "is-cur is-num" : "is-code" });
        });
        if (f.at >= 0) {
          const yMin = base - a[f.curMin] * unit, yMax = base - a[f.curMax] * unit, rx = bx + bw + (phone ? -6 : 26);
          L.push({ k: "lmin", t: "line", x: bx - 6, y: yMin, x2: rx, y2: yMin, c: "is-cur is-dash", o: 0.8 });
          L.push({ k: "lmax", t: "line", x: bx - 6, y: yMax, x2: rx, y2: yMax, c: "is-c0 is-dash", o: 0.8 });
          L.push({ k: "gap", t: "line", x: rx, y: yMin, x2: rx, y2: yMax, c: "is-ok is-wide is-flow", g: 0.3 });
          L.push({ k: "gapv", t: "cell", x: rx, y: (yMin + yMax) / 2, w: 42, h: 28, r: 9, s: String(a[f.curMax] - a[f.curMin]), f: 16, c: "is-ok is-f", g: 0.28, z: 1 });
          if (f.p === "step") L.push(...pointer("x", X(f.at), base + 32, "is-done"));
        }
        show([[t("steps", "askelia"), `${f.steps} / ${n}`, f.p === "done" ? "is-ok" : ""], ["min", f.at >= 0 ? a[f.curMin] : "–", "is-cur"], ["max", f.at >= 0 ? a[f.curMax] : "–"], [t("difference", "erotus"), f.at >= 0 ? a[f.curMax] - a[f.curMin] : "–", f.p === "done" ? "is-ok" : ""]]);
      }
      board.draw(L, instant);
      program.set(...(f.code || []));
      ui.setCaption(f.cap);
    }

    player = film(fig, make(), 1000, draw);
    const T = tools(ui);
    T.button(t("Other numbers", "Toiset luvut"), () => { nums = range(nums.length, () => 1 + Math.floor(rand() * 9)); replay(player, make()); });
    T.button(t("Example list", "Esimerkkilista"), () => { nums = FIRST.slice(); replay(player, make()); });
    player.playWhenVisible();
  });
})();
