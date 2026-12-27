/* Figures of chapter 6, classes that show less than they store: a stack of
   groups, the mode of a growing list, a stack of nodes, and a cache. Each
   figure runs the methods of the chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Program, inPython, t, tools, facts, chart, curve, crown, swap, replay, story, rng, comma, plural, nb, range } = V.kit;

  /* ------------------------------------------------------------------------ super-stack
     The groups on the right are what the class stores. Each of them throws its elements through the wall, as a projector
     does, so the tower on the left is only a picture. One group is as high as one element. */
  V.register("super-stack", (fig) => {
    const ui = V.frame(fig, { title: t("A stack that stores groups", "Mitä luokka oikeasti tallentaa?"), split: true });
    const phone = fig.clientWidth < 560, FLOOR = 352, ROW = 34, ROOM = 8;
    const board = new Board(ui, phone ? 430 : 840, 384, { min: phone ? 340 : 600 });
    const [TX, TW, WALL, GX, GW] = phone ? [98, 104, 196, 322, 196] : [212, 188, 420, 640, 252];
    const KIND = { 8: "is-c0", 4: "is-c1", 5: "is-c2", 7: "is-c3", 2: "is-c6", 9: "is-c5", 3: "is-c7" }, NEXT = [2, 9, 3, 8, 4, 5, 7], BILLION = 1e9;
    const program = new Program(ui, {
      cpp: { push: `
void push_many(int count, int x) {
    if (count > 0) {
        groups_.push_back({count, x});  §push
    }
}`, pop: `
void pop() {
    groups_.back().count -= 1;  §less
    if (groups_.back().count == 0) {
        groups_.pop_back();  §gone
    }
}` },
      python: { push: `
def push_many(self, count, x):
    if count > 0:
        self._groups.append([count, x])  §push`, pop: `
def pop(self):
    self._groups[-1][0] -= 1  §less
    if self._groups[-1][0] == 0:
        self._groups.pop()  §gone` },
    });
    const long = () => (inPython() ? "1_000_000_000" : "1'000'000'000"), size = (groups) => groups.reduce((sum, g) => sum + g.count, 0);
    let id = 0, player = null, pop = null, shown = 0;      // `shown`: the number of elements in the last drawing

    /* The two methods. Each of them makes the next steps from the present groups, the last group last. */
    const pushed = (groups, count, x, cap, ms) => [{ groups: [...groups, { id: id++, count, x }], fresh: true, code: ["push", "push"], cap, ms }];
    function popped(groups, less, gone, ms) {
      const rest = groups.slice(0, -1), last = groups[groups.length - 1], now = { ...last, count: last.count - 1 };
      const steps = [{ groups: [...rest, now], out: { g: last.id, j: now.count }, code: ["pop", "less"], cap: less, ms: ms || 2400 }];
      if (!now.count) steps.push({ groups: rest, out: { g: last.id, j: 0, card: now }, code: ["pop", "gone"], cap: gone, ms: ms || 2600 });
      return steps;
    }
    function film() {
      const F = [], now = () => F[F.length - 1].groups, add = (list) => F.push(...list);
      add([{ groups: [[3, 8], [1, 4], [2, 5]].map(([count, x]) => ({ id: id++, count, x })), paper: true, ms: 3600, cap: t("The user of this stack sees six elements. Behind them, the class stores only **three groups**.", "Pinon käyttäjä näkee kuusi alkiota, mutta luokka tallentaa vain **kolme ryhmää**.") }]);
      add([{ groups: [], ms: 1700, cap: t("Let's build the stack again, starting with an empty one.", "Rakennetaan pino uudestaan. Aluksi se on tyhjä.") }]);
      add(pushed(now(), 3, 8, t("The call `push_many(3, 8)` stores a single group, although the user now sees three new elements.", "Kutsu `push_many(3, 8)` tallentaa yhden ryhmän. Käyttäjälle pinossa on kolme uutta alkiota."), 3400));
      add(pushed(now(), 1, 4, t("Since `push` uses `push_many` with the count 1, the call `push(4)` stores one group as well.", "Metodi `push` kutsuu metodia `push_many`, joten myös `push(4)` tallentaa yhden ryhmän."), 3200));
      add(pushed(now(), 2, 5, t("With `push_many(2, 5)`, we're back at six elements in three groups.", "Kutsun `push_many(2, 5)` jälkeen pinossa on kuusi alkiota kolmessa ryhmässä."), 2600));
      add(popped(now(), t("A `pop` only lowers the count of the last group. Here it goes from 2 to 1.", "Metodi `pop` pienentää viimeisen ryhmän lukumäärää. Tässä se muuttuu luvusta 2 lukuun 1."), "", 3000));
      add(popped(now(), t("After the next `pop`, the count is 0.", "Seuraavan `pop`-kutsun jälkeen lukumäärä on 0."), t("A group without any elements is no longer needed, so it's removed.", "Ryhmää, jossa ei ole alkioita, ei enää tarvita, joten se poistetaan."), 2200));
      add(pushed(now(), BILLION, 7, () => t(`With the call \`push_many(${long()}, 7)\`, we add a billion elements. This is still only **one group**.`, `Kutsu \`push_many(${long()}, 7)\` lisää miljardi alkiota, ja tämäkin on vain **yksi ryhmä**.`), 3800));
      add(popped(now(), t("Another `pop` changes a single number. Since none of the methods contains a loop, each of them takes O(1)\u00a0time.", "Seuraava `pop` muuttaa yhtä lukua. Missään metodissa ei ole silmukkaa, joten jokainen niistä vie aikaa O(1)."), "", 3600));
      return F;
    }

    function draw(f, instant) {
      const { groups, out, fresh } = f, L = [], n = size(groups), m = groups.length, before = instant ? n : shown;
      // The rows of the tower. A group with more than five elements shows three of them and a gap.
      let total = 0;
      const parts = groups.map((g, i) => { const rows = g.count <= 5 ? range(g.count) : [0, null, g.count - 2, g.count - 1], q = { g, i, rows, at: total }; total += rows.length; return q; });
      const sink = Math.max(0, total - ROOM), deep = Math.max(0, m - ROOM), Y = (r) => FLOOR - (r - sink + 0.5) * ROW, GY = (i) => FLOOR - (i - deep + 0.5) * ROW, pale = (r, d) => (!d || r >= d + 2 ? 1 : r === d + 1 ? 0.6 : r === d ? 0.25 : 0);
      const kind = (g) => KIND[g.x];
      L.push({ k: "wall", t: "area", x: WALL - 5, y: 74, w: 10, h: FLOOR - 70, r: 5, c: "is-c7", o: 0.8 });
      L.push({ k: "f0", t: "line", x: TX - TW / 2 - 16, y: FLOOR + 2, x2: TX + TW / 2 + 16, y2: FLOOR + 2, c: "is-axis", o: sink ? 0 : 1 }, { k: "f1", t: "line", x: GX - GW / 2 - 8, y: FLOOR + 2, x2: GX + GW / 2 + 8, y2: FLOOR + 2, c: "is-axis", o: deep ? 0 : 1 });
      L.push({ k: "sn", t: "text", x: TX, y: FLOOR + 20, s: "stack", c: "is-code", f: 14 }, { k: "gn", t: "text", x: GX, y: FLOOR + 20, s: inPython() ? "_groups" : "groups_", c: "is-code", f: 14 }, { k: "wn", t: "text", x: WALL, y: FLOOR + 20, s: "private", c: "is-code", f: 14 });
      L.push({ k: "h0", t: "text", x: TX, y: 20, s: t("the user sees", "käyttäjä näkee"), f: 13 }, { k: "h1", t: "text", x: GX, y: 20, s: t("the class stores", "luokka tallentaa"), f: 13 });
      L.push({ k: "n0", t: "text", x: TX, y: 45, s: plural(n, t("element", "alkio"), t("elements", "alkiota")), f: phone ? 15 : 20, c: "is-strong", ...(n !== before ? { from: before, time: 0.7, ease: "io" } : {}) });
      L.push({ k: "n1", t: "text", x: GX, y: 45, s: plural(m, t("group", "ryhmä"), t("groups", "ryhmää")), f: phone ? 15 : 20, c: "is-strong" });
      // The light of a group: from its card to its elements.
      for (const { g, i, rows, at } of parts) {
        const lo = Math.max(at, sink), hi = at + rows.length, y = GY(i), o = Math.min(pale(i, deep), pale(hi - 1, sink)), last = i === m - 1;
        if (hi <= sink || i < deep || !g.count) continue;
        const a = GX - GW / 2 - 3, b = TX + TW / 2 + 4, top = Y(hi - 1) - 15, low = Y(lo) + 15, late = last && fresh ? { delay: 0.45 } : {};
        L.push({ k: `b${g.id}-${[y, top, low].map(Math.round).join()}`, t: "path", d: `M${a} ${y - 14}L${b} ${top}L${b} ${low}L${a} ${y + 14}Z`, c: `is-fill ${kind(g)}`, o: o * 0.8, ...late });
        L.push({ k: `u${g.id}`, t: "line", x: a, y: y - 14, x2: b, y2: top, c: `is-hair ${kind(g)}`, o: o * 0.5, start: [a, y - 14], ...late }, { k: `l${g.id}`, t: "line", x: a, y: y + 14, x2: b, y2: low, c: `is-hair ${kind(g)}`, o: o * 0.5, start: [a, y + 14], ...late });
      }
      for (const { g, i, rows, at } of parts) {
        const now = i === m - 1 && (fresh || out), o = pale(i, deep);
        if (i >= deep - 1) L.push({ k: `g${g.id}`, t: "cell", x: GX, y: GY(i), w: GW, h: 28, r: 8, s: `${comma(g.count)} × ${g.x}`, f: phone ? 14.5 : 17, c: `${kind(g)} is-f is-mono`, o, g: now ? 0.3 : 0.06, z: now ? 0.9 : 0.4, ...(now && fresh ? { start: [GX, GY(i) - 70] } : {}) });
        rows.forEach((j, r) => {
          const y = Y(at + r), o = pale(at + r, sink), late = now && fresh ? { delay: 0.5 + 0.09 * r, start: [GX - GW / 2, GY(i), 40, 16] } : j != null && out && out.g === g.id && j === g.count - 2 ? { start: [TX, Y(at + 1)] } : {};
          if (at + r < sink - 1) return;
          if (j == null) { for (const d of [-1, 0, 1]) L.push({ k: `d${g.id}${d}`, t: "dot", x: TX, y: y + 9 * d, r: 2.6, c: `${kind(g)} is-f`, o, z: 0.1, ...(late.delay ? { delay: late.delay } : {}) }); return; }
          L.push({ k: `e${g.id}-${j}`, t: "cell", x: TX, y, w: TW, h: 28, r: 8, s: g.x, f: 17, c: `${kind(g)} is-mono`, o, g: 0.05, z: 0.3, ...late });
        });
      }
      // An element that has just left, and the empty group.
      if (out) {
        const g = groups.find((q) => q.id === out.g) || out.card, y = Y(total);
        if (!out.card) L.push({ k: `e${out.g}-${out.j}`, t: "cell", x: TX - 0.5 * TW, y: y - 12, w: TW, h: 28, r: 8, s: g.x, f: 17, c: `${kind(g)} is-mono`, o: 0 });
        else L.push({ k: `g${out.g}`, t: "cell", x: GX + 0.4 * GW, y: GY(m) - 12, w: GW, h: 28, r: 8, s: `0 × ${g.x}`, f: phone ? 14.5 : 17, c: `${kind(g)} is-f is-mono`, o: 0 });
      }
      board.draw(L, instant);
      shown = n;
      if (pop) pop.disabled = !m;
      if (f.code) { program.show(f.code[0]); program.set(f.code[1]); } else program.set();
      ui.setCaption(typeof f.cap === "function" ? f.cap() : f.cap);
    }

    const T = tools(ui);
    player = story(fig, film(), draw);
    const now = () => player.frames[player.i].groups;
    let k = 0;
    const x = () => NEXT[k % NEXT.length], call = (count, v = x()) => (count === 1 ? `push(${v})` : `push_many(${count === BILLION ? long() : count}, ${v})`);
    const push = (count) => {
      const v = x(), text = () => call(count, v);
      k++;
      player.add(pushed(now(), count, v, () => t(`The call \`${text()}\` adds ${count === 1 ? "one element and one group" : `${count === BILLION ? "a billion" : "five"} elements, but only **one group**`}.`, `Kutsu \`${text()}\` lisää ${count === 1 ? "yhden alkion ja yhden ryhmän" : `${count === BILLION ? "miljardi" : "viisi"} alkiota mutta vain **yhden ryhmän**`}.`), 1400));
      names();
    };
    const buttons = [1, 5, BILLION].map((count) => [count, T.button("", () => push(count), `is-call ${count === 1 ? "is-primary" : ""}`)]);
    pop = T.button("pop()", () => {
      const last = now()[now().length - 1];
      player.add(popped(now(), t(`This lowers the count of the last group from ${comma(last.count)} to ${comma(last.count - 1)}.`, `Viimeisen ryhmän lukumäärä muuttuu luvusta ${comma(last.count)} lukuun ${comma(last.count - 1)}.`), t("Now the last group is empty, so it's removed.", "Viimeisessä ryhmässä ei ole enää alkioita, joten se poistetaan."), 1200));
    }, "is-call");
    T.button(t("Start again", "Aloita alusta"), () => player.add([{ groups: [], cap: t("The stack is empty and doesn't have any groups.", "Pino on tyhjä, eikä ryhmiä ole.") }]));
    const names = () => buttons.forEach(([count, b]) => { b.textContent = call(count); });
    names();
    inPython(() => { names(); draw(player.frames[player.i], true); });
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------------------- running-mode
     Each number has a tower with a block for each time that it was added. The line is best_count_, and the crown is on
     the mode. The class of the chapter can only add. When a block of the highest tower is taken away, the figure looks at
     all the counts, as a class with `remove` would have to do it. */
  V.register("running-mode", (fig) => {
    const ui = V.frame(fig, { title: t("The mode after every new number", "Mikä luku on esiintynyt useimmin?"), split: true });
    const phone = fig.clientWidth < 560, N = 6, FLOOR = 306, TALL = 234, KEY = FLOOR + 26;
    const board = new Board(ui, phone ? 430 : 840, 378, { min: phone ? 340 : 600 }), show = facts(ui.stage);
    const [LEFT, STEP, WIDE, ANSWER] = phone ? [38, 57, 48, 393] : [92, 106, 80, 770], X = (i) => LEFT + STEP * i, KIND = ["is-c0", "is-c1", "is-c2", "is-c6", "is-c5", "is-c7"];
    const program = new Program(ui, {
      cpp: `
void add(int x) {
    counts_[x] += 1;  §count
    if (counts_[x] > best_count_) {  §if
        best_count_ = counts_[x];  §best
        mode_ = x;  §best
    }
}`,
      python: `
def add(self, x):
    self._counts[x] = self._counts.get(x, 0) + 1  §count
    if self._counts[x] > self._best_count:  §if
        self._best_count = self._counts[x]  §best
        self._mode = x  §best`,
    });
    const EMPTY = { counts: Array(N).fill(0), best: 0, mode: 0, looked: 0 }, BEST = () => (inPython() ? "`_best_count`" : "`best_count_`"), size = (s) => s.counts.reduce((a, b) => a + b, 0);
    let player = null, clicks = "add", random = rng(138);

    // The method of the chapter: the state after a new number.
    function add(s, x, more) {
      const counts = s.counts.map((c, i) => c + (i === x - 1)), count = counts[x - 1], up = count > s.best;
      const cap = !up ? (count === s.best ? t(`The ${x} has reached the line without going above it. The mode is still the ${s.mode}, which got there first.`, `Luku ${x} ylsi viivalle mutta ei sen yli. Moodi on yhä ${s.mode}, koska se ehti sinne ensin.`) : t(`The tower of the ${x} doesn't reach the line, so the mode is still the ${s.mode}.`, `Luvun ${x} lukumäärä ei ole viivan yläpuolella, joten moodi on yhä ${s.mode}.`))
        : s.mode === x ? () => t(`The ${x} was already the mode. All that changes is ${BEST()}, which is now ${count}.`, `Luku ${x} oli jo moodi, ja nyt ${BEST()} on ${count}.`) : t(`Now the tower of the ${x} is higher than the line, which makes the ${x} the **new mode**.`, `Luvun ${x} lukumäärä on nyt viivan yläpuolella, joten ${x} on **uusi moodi**.`);
      return { counts, best: up ? count : s.best, mode: up ? x : s.mode, x, up, looked: 1, code: up ? ["count", "if", "best"] : ["count", "if"], cap, ms: 1500, ...more };
    }
    // What a class with `remove` would have to do. Only the mode is a problem.
    function removed(s, x, slow) {
      const counts = s.counts.map((c, i) => c - (i === x - 1)), out = { i: x - 1, j: counts[x - 1] }, F = [];
      if (x !== s.mode) return [{ ...s, counts, x: 0, out, looked: 1, code: [], ms: 1500, cap: t(`One ${x} is removed. This wasn't the highest tower, so the mode is still the ${s.mode}.`, `Yksi luku ${x} poistetaan. Sen torni ei ollut korkein, joten moodi on yhä ${s.mode}.`) }];
      F.push({ counts, best: s.best, mode: null, lost: x, out, x: 0, looked: 1, code: [], ms: slow ? 4200 : 2600, cap: t(`One ${x} is removed. The mode might now be a different number, but nothing in the class tells us which one.`, `Yksi luku ${x} poistetaan. Nyt jokin toinen luku voi olla moodi, mutta luokka ei tiedä, mikä niistä.`) });
      let best = 0, mode = 0;
      counts.forEach((c, i) => {
        if (c > best) { best = c; mode = i + 1; }
        F.push({ counts, best, mode: null, guess: mode, scan: i, x: 0, looked: i + 1, code: [], ms: slow ? 620 : 420, cap: t("The only way to find out is to go through **all of the counts** and take the largest one.", "Sen täytyy katsoa **kaikki lukumäärät** ja etsiä niistä suurin.") });
      });
      F.push({ counts, best, mode, x: 0, looked: N, code: [], ms: 3000, cap: !best ? t("There are no numbers left.", "Lukuja ei ole enää jäljellä.") : t(`The mode is ${mode === x ? "still" : "now"} the ${mode}. To find this out, we had to look at 6 counts rather than one.`, `Moodi on ${mode === x ? "yhä" : "nyt"} ${mode}. Sen selvittämiseksi piti katsoa 6 lukumäärää eikä vain yhtä.`) });
      return F;
    }
    // Ten numbers in a row, with the same words for all of them.
    function ten(s) {
      const F = [];
      for (let i = 0; i < 10; i++) F.push(s = add(s, 1 + Math.floor(N * random()), { ms: i < 9 ? 430 : 1300, cap: () => t(`Ten more numbers follow. Each of them changes a single count, which is then compared with ${BEST()}.`, `Sitten tulee kymmenen lukua. Jokainen niistä muuttaa vain yhtä lukumäärää, ja luokka vertaa vain sitä muuttujaan ${BEST()}.`) }));
      F.push({ ...s, x: 0, code: [], ms: 2800, cap: t(`After ${size(s)} numbers, the mode is the ${s.mode}. We could have asked for it after every single one of them.`, `Kun lukuja on ${size(s)}, moodi on ${s.mode}. Vastaus oli valmiina jokaisen luvun jälkeen.`) });
      return F;
    }
    function film() {
      const F = [], now = () => F[F.length - 1];
      let s = EMPTY;
      for (const x of [2, 5, 1, 2, 4, 6, 2, 1, 4, 2, 6, 1, 3, 4, 2, 5, 4, 2, 6]) s = add(s, x);
      F.push({ ...s, x: 0, code: [], paper: true, ms: 4200, cap: t("Every time a number was added, its tower grew by one block. The crown marks the **mode**, which is the number with the highest tower.", "Jokaista lisäystä kohden on yksi palikka. Kruunu on **moodilla** eli luvulla, jolla on korkein torni.") });
      F.push({ ...EMPTY, x: 0, code: [], ms: 2000, cap: t("At the beginning, there are no numbers, and all of the counts are 0.", "Aluksi lukuja ei ole lisätty, ja kaikki lukumäärät ovat 0.") });
      F.push(add(now(), 1, { ms: 3000, cap: () => t(`The first number is a 1. Its count is now larger than ${BEST()}, so the 1 is the mode.`, `Ensimmäinen luku on 1. Sen lukumäärä on suurempi kuin ${BEST()}, joten 1 on moodi.`) }));
      F.push(add(now(), 1, { ms: 2200 }));
      F.push(add(now(), 2, { ms: 2800, cap: t("The 2 has occurred only once. This isn't above the line, so nothing else changes.", "Luvun 2 lukumäärä on vain 1. Se ei ole viivan yläpuolella, joten mikään muu ei muutu.") }));
      F.push(add(now(), 2, { ms: 3400, cap: t("Now both numbers have occurred twice. The mode is still the 1, which got there first.", "Nyt molemmat luvut ovat esiintyneet kahdesti. Moodi on yhä 1, koska se ehti sinne ensin.") }));
      F.push(add(now(), 2, { ms: 3200 }));
      F.push(...ten(now()));
      F.push(...removed(now(), now().mode, true));
      return F;
    }

    function draw(f, instant) {
      const L = [], { counts, best, mode, x, up, out, lost, guess, scan } = f, pitch = Math.min(39, TALL / Math.max(1, ...counts, best)), h = pitch - Math.min(5, pitch / 4), top = FLOOR - best * pitch - 1;
      const [A, B] = [X(0) - WIDE / 2 - (phone ? 8 : 14), X(N - 1) + WIDE / 2 + (phone ? 8 : 14)], land = x ? { delay: f.ms < 600 ? 0.18 : 0.42 } : {};
      // On a phone, the name of the line stands above it, at an end where no tower and no crown is in the way.
      const busy = (list) => list.some((q) => counts[q - 1] > best || [mode, guess, lost].includes(q)), side = !phone || !busy([6]) ? "right" : !busy([1, 2]) ? "left" : null;
      if (scan != null) L.push({ k: "scan", t: "area", x: X(scan) - WIDE / 2 - 7, y: 30, w: WIDE + 14, h: KEY + 24 - 30, r: 12, c: "is-cur", start: [X(0) - WIDE / 2 - 7, 30] });
      L.push({ k: "floor", t: "line", x: A, y: FLOOR + 1, x2: B, y2: FLOOR + 1, c: "is-axis" });
      counts.forEach((count, i) => {
        const king = mode === i + 1 || lost === i + 1, now = x === i + 1;
        range(count, (j) => {
          const fresh = now && j === count - 1;
          L.push({ k: `b${i}-${j}`, t: "cell", x: X(i), y: FLOOR - (j + 0.5) * pitch, w: WIDE, h, r: Math.min(8, h / 3), c: `${KIND[i]} ${king ? "is-f" : ""}`, g: king ? 0.06 : fresh ? 0.25 : 0, z: fresh ? 0.6 : 0.2, ...(fresh ? { start: [X(i), -30], time: f.ms < 600 ? 0.2 : 0.42, ease: "in" } : {}) });
        });
        L.push({ k: `n${i}`, t: "cell", x: X(i), y: KEY, w: WIDE - (phone ? 8 : 16), h: 38, r: 9, s: i + 1, f: 18, c: KIND[i], g: now ? 0.2 : 0 });
        L.push({ k: `hit${i}`, t: "area", x: X(i) - WIDE / 2, y: 40, w: WIDE, h: KEY + 20 - 40, r: 10, c: "is-soft is-pick", o: 0.01, say: t(`number ${i + 1}, added ${plural(count, "time")}`, `luku ${i + 1}, lisätty ${plural(count, "kerran", "kertaa")}`) });
      });
      if (out) L.push({ k: `b${out.i}-${out.j}`, t: "cell", x: X(out.i), y: FLOOR - (out.j + 0.5) * pitch - 60, w: WIDE, h, r: Math.min(8, h / 3), c: KIND[out.i], o: 0 });
      // The line is best_count_, and the crown sits on it.
      L.push({ k: "best", t: "line", x: A, y: top, x2: B, y2: top, c: "is-c3 is-dash", ...land });
      if (side) L.push({ k: `bl-${side}`, t: "text", x: !phone ? B + 8 : side === "left" ? A : 424, y: phone ? top - 13 : Math.min(top, FLOOR - 8), s: `${BEST().slice(1, -1)} = ${best}`, a: phone && side === "right" ? "end" : "start", f: 13.5, c: "is-code is-c3", ...land });
      if (mode || guess) L.push(...crown("crown", X((mode || guess) - 1), top - 21, 36, "is-c3", { ...land, o: mode ? 1 : 0.45 }));
      if (lost) L.push({ k: "ask", t: "text", x: X(lost - 1), y: top - 20, s: "?", f: 30, c: "is-c3" });
      // The answer. A new mode comes from its tower.
      L.push({ k: "slot", t: "area", x: ANSWER - WIDE / 2 + 4, y: KEY - 19, w: WIDE - 8, h: 38, r: 9 }, { k: "mn", t: "text", x: ANSWER, y: KEY + 33, s: "mode()", f: 13.5, c: "is-code" });
      if (mode) L.push({ k: `a${mode}`, t: "cell", x: ANSWER, y: KEY, w: WIDE - 8, h: 38, r: 9, s: mode, f: 20, c: `${KIND[mode - 1]} is-f`, g: up ? 0.3 : 0.1, z: 0.6, start: [X(mode - 1), KEY, WIDE - 16, 38], hop: 50, ...(x ? { delay: f.ms < 600 ? 0.18 : 0.55 } : {}) });
      else L.push({ k: "a?", t: "text", x: ANSWER, y: KEY, s: mode === 0 ? "0" : "?", f: 20, c: mode === 0 ? "" : "is-c3" });
      board.draw(L, instant);
      board.follow(x ? X(x - 1) : 0, instant);
      show([[t("numbers", "lukuja"), size(f)], [t("counts looked at", "katsottuja lukumääriä"), f.looked, f.looked > 1 ? "is-bad" : ""]]);
      program.set(...f.code);
      ui.setCaption(typeof f.cap === "function" ? f.cap() : f.cap);
    }

    const T = tools(ui);
    player = story(fig, film(), draw);
    const now = () => player.frames[player.i], known = (s) => (s.mode == null ? player.frames.slice(player.i).find((q) => q.mode != null) || EMPTY : s);
    board.pick((key) => {
      const x = +key.slice(3) + 1, s = known(now());
      if (clicks === "add") player.add([add(s, x)]);
      else player.add(s.counts[x - 1] ? removed(s, x) : [{ ...s, x: 0, out: null, up: false, code: [], cap: t(`There's no ${x} that we could remove.`, `Lukua ${x} ei ole, joten sitä ei voi poistaa.`) }]);
    });
    T.button(t("Ten random numbers", "Kymmenen satunnaista lukua"), () => player.add(ten(known(now()))), "is-primary");
    const kind = T.toggle(t("A click", "Klikkaus"), [["add", t("adds a number", "lisää luvun")], ["remove", t("removes a number", "poistaa luvun")]], clicks, (key) => { clicks = key; });
    T.button(t("Start again", "Aloita alusta"), () => { kind.set(clicks = "add"); player.add([{ ...EMPTY, x: 0, code: [], cap: t("All of the counts are 0. You can click on a number to add it.", "Kaikki lukumäärät ovat 0. Luvun voi lisätä klikkaamalla sitä.") }]); });
    inPython(() => draw(now(), true));
    player.playWhenVisible();
  });

  /* ----------------------------------------------------------------------- linked-stack
     Each node has one owner, and the arrow comes from it. In C++, `push` and `pop` hand nodes over, so the arrow to a node
     keeps its colour and only gets another beginning. In Python, two names can refer to the same node for a moment.
     The second view is the end of a stack: the calls of a loop come one after the other, but without our destructor, each
     call begins inside the one before it, so they lie on each other. */
  V.register("linked-stack", (fig) => {
    const ui = V.frame(fig, { title: t("The owner of each node", "Kuka omistaa solmut?"), split: true });
    const phone = fig.clientWidth < 560, H = 334, Y = 166, KIND = ["is-c0", "is-c1", "is-c2", "is-c3", "is-c6", "is-c5", "is-c7"];
    const [FIRST, X0, SPAN, LEAST, MOST] = phone ? [38, 92, 282, 3, 4] : [74, 178, 590, 4, 6];      // the nodes share SPAN, and there are at most MOST of them
    const board = new Board(ui, phone ? 430 : 840, H, { min: phone ? 340 : 640 }), kind = (v) => KIND[(v - 1) % KIND.length];
    const program = new Program(ui, {
      cpp: { list: `
void push(int x) {
    first_ = std::make_unique<Node>(x, std::move(first_));  §push
}

void pop() {
    first_ = std::move(first_->next);  §pop
}`, items: `
std::vector<int> items() const {
    std::vector<int> result;
    for (const Node* node = first_.get(); node != nullptr; node = node->next.get()) {  §for
        result.push_back(node->value);  §add
    }
    return result;  §end
}`, end: `
~LinkedStack() {
    while (first_ != nullptr) {
        pop();  §loop
    }
}` },
      python: { list: `
def push(self, x):
    self._first = Node(x, self._first)  §push

def pop(self):
    self._first = self._first.next  §pop`, items: `
def items(self):
    result = []
    node = self._first
    while node is not None:
        result.append(node.value)  §add
        node = node.next  §for
    return result  §end` },
    });
    const first = () => (inPython() ? "_first" : "first_"), nothing = () => (inPython() ? "None" : "nullptr");
    let player = null, id = 0, value = 5, view = "list";

    /* ---- push, pop and items. A link goes from a node (or from `first_`, which is "f") to another one. */
    const chain = (nodes) => [["f", ...nodes], [...nodes, null]].reduce((from, to) => from.map((a, i) => [a.id == null ? a : a.id, to[i] && to[i].id]));
    const still = (nodes, more) => ({ nodes, links: chain(nodes), code: ["list"], ...more });
    function pushed({ nodes }, v, slow = 1) {
      const node = { id: id++, v }, old = nodes[0] ? nodes[0].id : null, rest = chain(nodes).slice(1), py = inPython(), own = nodes.length > 0;
      return [
        { nodes, above: node, links: chain(nodes), code: ["list", "push"], ms: 2000 * slow, cap: t(`We start by creating a new node with the value ${v}.`, `Luodaan uusi solmu, jossa on arvo ${v}.`) },
        { nodes, above: node, links: [...(py ? [["f", old]] : []), [node.id, old], ...rest], code: ["list", "push"], ms: 2800 * slow, cap: py ? (own ? t("Its `next` refers to the old first node. For a moment, there are two references to this node.", "Sen `next` viittaa vanhaan ensimmäiseen solmuun, joten siihen on hetken aikaa kaksi viittausta.") : t("Its `next` is `None`, since there's no other node yet.", "Sen `next` on `None`, koska muita solmuja ei vielä ole.")) : own ? t("The new node takes over the old first node, leaving `first_` empty for a moment.", "Uusi solmu ottaa vanhan ensimmäisen solmun haltuunsa, ja `first_` on hetken aikaa tyhjä.") : t("The new node takes over what `first_` had. This is `nullptr`, since the stack was empty.", "Uusi solmu saa muuttujan `first_` arvon, joka on `nullptr`.") },
        still([node, ...nodes], { code: ["list", "push"], ms: 2800 * slow, cap: py ? t("After this, `_first` refers to the new node.", "Lopuksi `_first` viittaa uuteen solmuun.") : t("Then `first_` takes over the new node. Every node now has **exactly one owner**.", "Lopuksi `first_` ottaa uuden solmun haltuunsa. Nyt jokaisella solmulla on **täsmälleen yksi omistaja**.") }),
      ];
    }
    function popped({ nodes }, slow = 1) {
      const [old, ...rest] = nodes, py = inPython(), next = rest.length ? rest[0].id : null;
      return [
        { nodes, dead: old.id, links: [["f", next], ...(py ? [[old.id, next]] : []), ...chain(rest).slice(1)], code: ["list", "pop"], ms: 2800 * slow, cap: py ? t(`Now \`_first\` refers to ${rest.length ? "the second node" : "`None`"}, and nothing refers to the old first node any more.`, `Nyt \`_first\` viittaa ${rest.length ? "toiseen solmuun" : "arvoon `None`"}, eikä mikään enää viittaa vanhaan ensimmäiseen solmuun.`) : rest.length ? t("Now `first_` takes over the second node, leaving the old first node without an owner.", "Nyt `first_` ottaa toisen solmun haltuunsa, eikä kukaan enää omista vanhaa ensimmäistä solmua.") : t("Now `first_` gets the value `nullptr`, leaving the last node without an owner.", "Nyt muuttujan `first_` arvoksi tulee `nullptr`, eikä kukaan enää omista viimeistä solmua.") },
        still(rest, { gone: old, code: ["list", "pop"], ms: 2600 * slow, cap: py ? t("The old node therefore disappears, and its memory is free again.", "Niinpä vanha solmu häviää, ja sen muisti vapautuu.") : t("A node without an owner is **destroyed**, and its memory is given back.", "Niinpä vanha solmu **tuhotaan** ja sen muisti vapautetaan.") }),
      ];
    }
    function items({ nodes }) {
      const F = [], py = inPython();
      nodes.forEach((n, i) => F.push(still(nodes, { walk: i, code: ["items", "for", "add"], ms: i ? 1100 : 3000, cap: i ? t("From there, it goes from node to node, adding each value to the result.", "Se kulkee solmusta toiseen, ja jokainen arvo lisätään tulokseen.") : py ? t("The variable `node` starts at the first node.", "Muuttuja `node` aloittaa ensimmäisestä solmusta.") : t("The plain pointer `node` starts at the first node. It only looks at this node without owning it.", "Tavallinen osoitin `node` aloittaa ensimmäisestä solmusta. Se vain katsoo solmua eikä omista sitä.") })));
      F.push(still(nodes, { walk: nodes.length, code: ["items", "end"], ms: 2600, cap: t(`At \`${nothing()}\` the loop ends. The result is ${nb(`[${nodes.map((n) => n.v).join(", ")}]`)}, while the stack itself hasn't changed.`, `Kun vastaan tulee \`${nothing()}\`, silmukka päättyy. Tulos on ${nb(`[${nodes.map((n) => n.v).join(", ")}]`)}, eikä pino ole muuttunut.`) }));
      return F;
    }
    const words = () => (inPython() ? t("The variable `_first` refers to the first node, and each node refers to the next one.", "Muuttuja `_first` viittaa ensimmäiseen solmuun, ja jokainen solmu viittaa seuraavaan.") : t("The arrow to a node comes from its **owner**. The variable `first_` owns the first node, which owns the second one, and so on.", "Solmuun tuleva nuoli alkaa sen **omistajasta**. Muuttuja `first_` omistaa ensimmäisen solmun, ja jokainen solmu omistaa seuraavan."));
    function film() {
      const nodes = [3, 2, 1].map((v) => ({ id: id++, v })), F = [still(nodes, { paper: true, ms: 4200, cap: words() })];
      F.push(...pushed(F[0], 4), ...popped(still([{ id: id - 1, v: 4 }, ...nodes])), ...popped(still(nodes)));
      return F;
    }

    function drawList(f, instant) {
      const { nodes, links, above, dead, gone, walk } = f, L = [], py = inPython(), n = nodes.length, pitch = SPAN / Math.max(LEAST, n), [vw, nw, h, font] = phone ? [0.47 * pitch, 0.25 * pitch, 46, 19] : [0.42 * pitch, 0.27 * pitch, Math.min(66, 0.46 * pitch), Math.min(25, 0.165 * pitch)];
      const at = new Map(nodes.map((q, i) => [q.id, { x: X0 + i * pitch, y: Y, q }]));
      if (above) at.set(above.id, { x: X0 - 0.1 * pitch, y: 50, q: above });
      const node = (k, x, y, q, more = {}) => [
        { k: `v${k}`, t: "cell", x: x + vw / 2, y, w: vw, h, r: 10, s: q.v, f: font, c: `${kind(q.v)} is-f`, g: 0.06, z: 0.5, ...more },
        { k: `n${k}`, t: "cell", x: x + vw + 2 + nw / 2, y, w: nw, h, r: 10, c: kind(q.v), z: 0.5, ...more },
      ];
      L.push({ k: "first", t: "area", x: FIRST - (phone ? 28 : 36), y: Y - h / 2, w: phone ? 56 : 72, h, r: 10, c: "is-c7" }, { k: "fn", t: "text", x: FIRST, y: Y + h / 2 + 19, s: first(), f: 14.5, c: "is-code" });
      for (const [key, { x, y, q }] of at) {
        const now = walk != null && nodes[walk] && nodes[walk].id === key;
        L.push(...node(key, x, y, q, { ...(dead === key ? { o: 0.35, g: 0 } : now ? { g: 0.3 } : {}), ...(above && above.id === key ? { start: [x, y - 40] } : {}) }));
      }
      if (gone) { const [a, b] = node(gone.id, X0, Y, gone, { o: 0 }); L.push({ ...a, x: a.x - 14, y: Y + 74 }, { ...b, x: b.x + 14, y: Y + 60 }); }
      // The names of the two parts, below the first node, or next to the new one.
      const [lx, ly] = above ? [at.get(above.id).x, 50] : [X0, Y];
      if (n || above) for (const [key, x, name, a] of [["pv", phone ? lx + vw - 2 : lx + vw / 2, "value", "end"], ["pn", phone ? lx + vw + 5 : lx + vw + 2 + nw / 2, "next", "start"]]) L.push({ k: `${key}${above ? "-new" : ""}`, t: "text", x, a: phone ? a : "middle", y: above ? ly - h / 2 - 11 : ly + h / 2 + 13, s: name, f: 11.5, c: "is-code", o: 0.75 });
      // The links. In C++, the key is the node that is owned, so its arrow moves when another owner gets it.
      links.forEach(([from, to]) => {
        const a = from === "f" ? { x: FIRST, y: Y } : { x: at.get(from).x + vw + 2 + nw / 2, y: at.get(from).y }, b = to != null && at.get(to), key = py ? `r${from}` : `o${to == null ? "-" : to}`, c = b ? kind(b.q.v) : "is-c7";
        const over = dead != null && from === "f", down = a.y < Y, end = !b ? (over ? [X0 + pitch, Y - 14] : [X0 + n * pitch - 8, down ? Y - 16 : Y]) : down || over ? [b.x + vw / 2, Y - h / 2 - 5] : [b.x - 5, b.y];
        if (!b && above && !n) end.splice(0, 2, X0 + 0.55 * pitch, Y - 14);
        L.push({ k: `d${key}`, t: "dot", x: a.x, y: a.y, r: b ? 6 : 4, c: `${c} is-f`, z: 0.8 });
        L.push({ k: key, t: "line", x: a.x, y: a.y, x2: end[0], y2: end[1], ...(over ? { q: [(a.x + end[0]) / 2 - 20, Y - 150] } : {}), head: b ? 11 : 8, c: `${b ? "is-bold" : ""} ${c}`, g: 0.25, start: [a.x, a.y] });
      });
      if (links.some(([, to]) => to == null)) L.push({ k: "null", t: "text", x: !n && above ? X0 + 0.55 * pitch : X0 + n * pitch - 2, y: Y, s: nothing(), a: "start", f: phone ? 12 : 13.5, c: "is-code" });
      // The walk of `items`: an arrow that owns nothing, and the values that it has found.
      if (walk != null) {
        const x = walk < n ? X0 + walk * pitch + vw / 2 : X0 + n * pitch + 26, up = walk < n ? Y + h / 2 + 24 : Y + 16;
        L.push({ k: "wa", t: "line", x, y: Y + h / 2 + 56, x2: x, y2: up, head: 9, c: "is-cur is-dash" }, { k: "wn", t: "text", x, y: Y + h / 2 + 70, s: "node", f: 14.5, c: "is-code is-cur" });
        L.push({ k: "rn", t: "text", x: X0 - 18, y: 308, s: "result", a: "end", f: 14.5, c: "is-code" });
        nodes.slice(0, walk + 1).forEach((q, i) => L.push({ k: `res${q.id}`, t: "cell", x: X0 + 24 + 52 * i, y: 308, w: 44, h: 36, r: 8, s: q.v, f: 17, c: kind(q.v), start: [X0 + i * pitch + vw / 2, Y], time: 0.6, ease: "io" }));
      }
      board.draw(L, instant);
      board.follow(walk > 1 ? X0 + walk * pitch : 0, instant);
    }

    /* ---- the end of the stack. Both versions destroy n nodes, and `open` is the number of calls without our destructor.
       In a small test with this class (8 MB for the calls, GCC 15), the program crashed after about 50,000 calls with the
       preset `debug`, and after about 500,000 calls with `release`. The height is not true to scale above 12 calls. */
    const LIMIT = { debug: 5e4, release: 5e5 }, GROUND = 270, high = (c) => (c <= 12 ? 11.5 * c : 138 + 20 * Math.log10(c / 12));
    const [RX, RW, TX, TW, EX] = phone ? [14, 176, 306, 78, 372] : [46, 350, 600, 118, 690];
    function ending(n) {
      const F = [];
      for (let k = 0; k <= 12; k++) { const done = Math.round((n * k) / 12); F.push({ n, done, open: Math.min(done, LIMIT.release), dead: done > LIMIT.release, code: ["end", "loop"], ms: k ? 260 : 900, cap: t(`Both versions of the stack have to destroy the same ${comma(n)} nodes.`, `Pinon kaksi versiota tuhoavat samat ${comma(n)} solmua.`) }); }
      const last = F[12];
      last.ms = 3000;
      last.cap = n <= 12 ? t(`With our loop, each call ends before the next one begins. Without it, every call has to wait for the next one, leaving **${n} calls** open at once.`, `Silmukan kanssa jokainen kutsu päättyy ennen seuraavaa. Ilman sitä jokainen kutsu odottaa seuraavaa, joten **${n} kutsua** on yhtä aikaa auki.`)
        : n < LIMIT.debug ? t(`Every open call needs a little memory. For ${comma(n)} of them, there's still enough.`, `Jokainen avoin kutsu tarvitsee hieman muistia, ja sitä on vielä tarpeeksi ${comma(n)} kutsulle.`)
        : !last.dead ? t(`With the preset \`debug\`, ${comma(n)} open calls are already too many. With \`release\`, each call needs less memory, so the program still works.`, `Asetuksella \`debug\` ${comma(n)} avointa kutsua on jo liikaa. Asetuksella \`release\` jokainen kutsu tarvitsee vähemmän muistia, ja ohjelma toimii vielä.`)
        : t("There isn't enough memory for a million open calls, so the program **crashes**. With our loop, the million nodes are no problem.", "Miljoonalle avoimelle kutsulle ei ole tarpeeksi muistia, ja ohjelma **kaatuu**. Silmukan kanssa miljoona solmua ei ole ongelma.");
      return F;
    }
    function drawEnd(f, instant) {
      const { n, done, open, dead } = f, L = [], some = Math.min(n, 44), pitch = RW / some, here = Math.round((done / n) * some), tall = high(open), slices = Math.min(open, 44), each = tall / Math.max(1, slices), zone = high(LIMIT.debug);
      for (const [name, c] of Object.entries(LIMIT)) L.push({ k: `z-${name}`, t: "line", x: RX, y: GROUND - high(c), x2: EX, y2: GROUND - high(c), c: "is-bad is-dash" }, { k: `zn-${name}`, t: "text", x: EX + 8, y: GROUND - high(c), s: phone ? name : t(`limit with ${name}`, `raja: ${name}`), a: "start", f: 12, c: `is-bad${phone ? " is-code" : ""}` });
      L.push({ k: "g0", t: "line", x: RX - 6, y: GROUND + 1, x2: RX + RW + 6, y2: GROUND + 1, c: "is-axis" }, { k: "g1", t: "line", x: TX - TW / 2 - 14, y: GROUND + 1, x2: TX + TW / 2 + 14, y2: GROUND + 1, c: "is-axis" });
      range(some, (i) => {
        const on = i === here - 1;
        L.push({ k: `r${i}`, t: some > 12 ? "area" : "cell", x: RX + pitch * i + (some > 12 ? 0 : pitch / 2), y: some > 12 ? GROUND - 24 : GROUND - 12, w: pitch - (some > 12 ? 1 : 4), h: 22, r: some > 12 ? 1.5 : 5, c: i < here ? (on ? "is-cur is-f bd-solid" : some > 12 ? "is-c1 bd-solid" : "is-c1") : "", o: i < here ? 1 : 0.35, g: on ? 0.2 : 0 });
      });
      range(slices, (i) => {
        const y = GROUND - each * (i + 0.5), red = dead || GROUND - y > zone;
        L.push({ k: `t${i}`, t: "cell", x: TX, y, w: TW, h: Math.max(1.6, each - (slices > 12 ? 1 : 2.5)), r: slices > 12 ? 1 : 4, c: red ? "is-bad is-f" : "is-cur is-f", start: [TX, GROUND - tall - 30] });
      });
      if (dead) L.push({ k: "crash", t: "text", x: TX - TW / 2 - 12, y: GROUND - tall / 2, s: t("crash", "kaatuu"), a: "end", f: 17, c: "is-strong is-bad" });
      else L.push({ k: "open", t: "text", x: TX - TW / 2 - 12, y: GROUND - Math.max(24, tall) / 2, s: plural(open, t("open call", "avoin kutsu"), t("open calls", "avointa kutsua")), a: "end", f: 13.5, c: "is-strong" });
      L.push({ k: "one", t: "text", x: RX + RW / 2, y: GROUND - 46, s: plural(done ? 1 : 0, t("open call", "avoin kutsu"), t("open calls", "avointa kutsua")), f: 13.5, c: "is-strong" });
      L.push({ k: "tl", t: "text", x: RX + RW / 2, y: GROUND + 24, s: t("with our destructor", "omalla tuhoajalla"), f: 13.5 }, { k: "tr", t: "text", x: TX, y: GROUND + 24, s: t("without it", "ilman sitä"), f: 13.5 });
      board.draw(L, instant);
    }

    function draw(f, instant) {
      (f.links ? drawList : drawEnd)(f, instant);
      program.show(f.code[0]);
      program.set(...f.code.slice(1));
      ui.setCaption(f.cap);
    }
    player = story(fig, film(), draw);
    const T = tools(ui), now = () => player.frames[player.i];
    let own = false, nodes = null, count = 0;      // own: the reader has pressed a button of the list
    const act = (make) => { own = true; player.add(make(still(now().nodes))); };
    const buttons = [
      T.button(`push(${value})`, (b) => {
        const had = now().nodes;
        if (had.length === MOST) { act((s) => [still(s.nodes, { ms: 1500, cap: t("There's no more room in this figure, although a real stack could easily have a million nodes.", "Kuvassa ei ole enää tilaa. Oikeassa pinossa voisi olla miljoona solmua.") })]); return; }
        act((s) => pushed(s, value, 0.7));
        do value = (value % KIND.length) + 1; while (had.some((q) => q.v === value));      // two nodes never have the same colour
        b.textContent = `push(${value})`;
      }, "is-primary is-call"),
      T.button("pop()", () => { if (now().nodes.length) act((s) => popped(s, 0.7)); }, "is-call"),
      T.button("items()", () => act(items), "is-call"),
    ];
    const SIZES = [12, 100, 1000, 10000, 100000, 1000000];
    const views = T.toggle("", [["list", t("push and pop", "push ja pop")], ["end", t("the end of the stack", "pinon loppu")]], view, (key) => {
      if (key === view) return;
      if (key === "end") nodes = now().nodes;
      view = key;
      show();
      if (key === "end") replay(player, ending(SIZES[count])); else { own = true; swap(player, [still(nodes, { cap: words() })]); }
    });
    const slider = T.slider(t("Nodes", "Solmuja"), { min: 0, max: SIZES.length - 1, value: 0, format: (k) => comma(SIZES[k]) }, (k) => { count = k; if (view === "end") swap(player, ending(SIZES[k])); });
    function show() {
      buttons.forEach((b) => { b.hidden = view === "end"; });
      slider.el.hidden = view !== "end"; views.el.hidden = inPython();
      ui.head.querySelector(".viz-title").textContent = inPython() ? t("The nodes of a stack", "Mitä push ja pop muuttavat?") : t("The owner of each node", "Kuka omistaa solmut?");
    }
    show();
    // The steps have other words in Python, and the view of the end is only for C++.
    inPython(() => {
      const playing = player.playing, stay = own || view === "end" ? (view === "end" ? nodes : now().nodes) : null;
      if (view === "end" && !inPython()) return;
      if (view === "end") { view = "list"; views.set("list"); }
      show();
      player.setFrames(stay ? [still(stay, { cap: words() })] : film());
      if (playing && !stay) player.play();
    });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------------- lru-cache
     Above, the list of the pages in the order of their last use. Below, the map with a line from each page in the cache to
     its node. A hit moves the node to the front, and a miss throws out the last one. In Python, `OrderedDict` has the last
     page that was used at the end, so there the list is the other way round. The second view counts the hits of 100,000
     requests for each size of the cache. */
  V.register("lru-cache", (fig) => {
    const ui = V.frame(fig, { title: t("A cache with room for a few pages", "Minkä sivun välimuisti unohtaa?") });
    const phone = fig.clientWidth < 560, PAGES = 8, MID = phone ? 215 : 432, PITCH = phone ? 52 : 86, WIDE = phone ? 42 : 70, LIST = phone ? 76 : 66, MAP = phone ? 214 : 212, LOG = 300, SHOWN = phone ? 12 : 21;
    const board = new Board(ui, phone ? 430 : 840, 326, { min: phone ? 340 : 600 }), show = facts(ui.stage);
    const NAME = "abcdefgh", KX = (p) => MID + (p - 3.5) * PITCH, LX = (i) => MID + (inPython() ? -1 : 1) * (i - (limit - 1) / 2) * PITCH, HUE = [0, 0.15, 0.29, 0.41, 0.53, 0.74, 0.86, 1], tone = (p) => ({ v: HUE[p] });      // no red and no green: these are for misses and hits
    const SHARE = [0.34, 0.24, 0.14, 0.09, 0.07, 0.05, 0.04, 0.03], WAYS = {      // the next page of each kind of requests
      few: (r) => { let u = r(), p = 0; while (p < 7 && u >= SHARE[p]) u -= SHARE[p++]; return p; },
      equal: (r) => Math.floor(PAGES * r()),
      round: (r, i) => i % 5,
    };
    const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
    let limit = 4, way = "few", view = "cache", seed = 11, player = null, shares = null;

    // One request: `get`, and `put` if the page isn't there.
    function request(s, page) {
      const hit = s.list.includes(page), out = !hit && s.list.length === limit ? s.list[limit - 1] : null;
      return { list: [page, ...s.list.filter((q) => q !== page && q !== out)], page, hit, out, asked: [...s.asked, page], hits: s.hits + hit, log: [...s.log, { page, hit, n: s.asked.length }].slice(-SHOWN - 1) };
    }
    const percent = (s) => `${Math.round((100 * s.hits) / s.asked.length)}\u00a0%`, front = (page) => `**${NAME[page]}**`, py = (inPy, inCpp) => (inPython() ? inPy : inCpp);
    const words = (f) => (f.hit ? t(`The page ${front(f.page)} is in the cache, which makes this a hit. The map leads us to its node, and the node moves to the ${py("end", "front")}.`, `Sivu ${front(f.page)} on välimuistissa, joten tämä on osuma. Hajautustaulu tietää sen solmun, ja solmu siirtyy listan ${py("loppuun", "alkuun")}.`)
      : f.out == null ? t(`The page ${front(f.page)} isn't there yet. Since there's still room, it's added at the ${py("end", "front")}.`, `Sivua ${front(f.page)} ei vielä ole välimuistissa. Tilaa on vielä, joten se lisätään listan ${py("loppuun", "alkuun")}.`)
      : t(`The page ${front(f.page)} isn't there. The page ${front(f.out)} has to go, since it hasn't been used for the longest time.`, `Sivua ${front(f.page)} ei ole välimuistissa. Sivun ${front(f.out)} edellisestä käytöstä on kulunut eniten aikaa, joten se poistetaan.`));
    const opening = () => (limit === 1 ? t("There's room for only one page, so every new page throws out the old one.", "Välimuistissa on tilaa vain yhdelle sivulle, joten uusi sivu korvaa aina vanhan.")
      : t(`${py("Inside, an `OrderedDict` has a list and a map.", `There's room for ${COUNT[limit]} pages.`)} The page at the ${py("end", "front")} was used last, whereas the one at the ${py("front", "end")} hasn't been used for the longest time.`, `Välimuistissa on tilaa ${limit} sivulle. Listan ${py("lopussa", "alussa")} on viimeksi käytetty sivu, ja ${py("alussa", "lopussa")} on sivu, jonka edellisestä käytöstä on kulunut eniten aikaa.`));
    const many = () => t(`Every hit moves a node to the ${py("end", "front")}. Every miss adds a new node there and throws out the ${py("first", "last")} one.`, `Jokainen osuma siirtää solmun listan ${py("loppuun", "alkuun")}. Jokainen huti lisää sinne uuden solmun, ja ${py("ensimmäinen", "viimeinen")} poistetaan.`);
    const total = (s) => (way === "round" && !s.hits ? t(`Every page falls out just before it's needed again, so we don't get **a single hit**.`, "Jokainen sivu poistetaan juuri ennen kuin sitä taas tarvitaan, joten **yhtään osumaa** ei tule.")
      : t(`Of ${s.asked.length} requests, **${s.hits === 1 ? "one was a hit" : `${s.hits} were hits`}**. This is a share of ${percent(s)}.`, `Pyynnöistä ${s.asked.length} **osumia oli ${s.hits}** eli ${percent(s)}.`));

    function plan() {      // 32 requests of the chosen kind
      const r = rng(seed), start = { few: [0, 1, 2, 3, 0, 4, 1, 5, 0, 2], equal: [0, 1, 2, 3], round: [] }[way];
      return range(32, (i) => start[i] ?? WAYS[way](r, i));
    }
    function film(asked = plan()) {      // the film begins when four pages have been requested
      let s = { list: [], asked: [], hits: 0, log: [] };
      const F = asked.map((page) => (s = request(s, page))).slice(3), none = { page: null, out: null };
      return [{ ...F[0], ...none, paper: true, ms: 4200, cap: opening }, ...F.slice(1).map((f, i) => ({ ...f, ms: i < 4 ? 3000 : 520, cap: i < 4 ? () => words(f) : many })), { ...s, ...none, ms: 3000, cap: () => total(s) }];
    }

    function drawCache(f, instant) {
      const L = [], { list, page, hit, out, log } = f, n = f.asked.length, side = inPython() ? -1 : 1, high = phone ? 46 : 54, right = phone && page != null && page < 4;      // on a phone, the name of the map is below it, on the side without a verdict
      const name = (k, y, code, word, far) => ({ k, t: "text", x: far ? 420 : 10, y, s: inPython() ? word : code, a: far ? "end" : "start", f: 13.5, c: inPython() ? "" : "is-code" });
      L.push(name("ln", phone ? 14 : LIST, "entries_", t("list", "lista")), name(right ? "mr" : "mn", phone ? MAP + 39 : MAP, "nodes_", t("map", "taulu"), right), { k: "rn", t: "text", x: 10, y: phone ? 279 : LOG, s: t("requests", "pyynnöt"), a: "start", f: 13 });
      range(limit, (i) => L.push({ k: `s${i}`, t: "area", x: LX(i) - WIDE / 2 - 4, y: LIST - high / 2 - 4, w: WIDE + 8, h: high + 8, r: 13 }));
      L.push({ k: "t0", t: "text", x: LX(0), y: LIST - high / 2 - 17, s: t("used last", "viimeksi"), f: 12.5 });
      if (limit > 1 && list.length === limit) L.push({ k: "t1", t: "text", x: LX(limit - 1), y: LIST - high / 2 - 17, s: t("next to go", "seuraava pois"), f: 12.5 });
      if (page != null) L.push({ k: "ring", t: "area", x: KX(page) - WIDE / 2 - 5, y: MAP - 28, w: WIDE + 10, h: 56, r: 14, c: hit ? "is-ok" : "is-bad" }, { k: `verdict${n}`, t: "text", x: KX(page), y: MAP + (phone ? 39 : 41), s: hit ? t("hit", "osuma") : t("miss", "huti"), f: 13.5, c: `is-strong ${hit ? "is-ok" : "is-bad"}` });
      range(PAGES, (p) => {      // the lines are below all cells
        const i = list.indexOf(p);
        if (i >= 0) L.push({ k: `c${p}`, t: "line", x: KX(p), y: MAP - 23, x2: LX(i), y2: LIST + high / 2 + 2, c: p === page ? "is-wide" : "is-bold", ...tone(p), g: p === page ? 0.3 : 0.1, o: page == null || p === page ? 1 : 0.6, start: [KX(p), MAP - 23] });
      });
      range(PAGES, (p) => L.push({ k: `k${p}`, t: "cell", x: KX(p), y: MAP, w: WIDE - 4, h: 42, r: 10, s: NAME[p], f: 18, c: `is-pick${list.includes(p) ? "" : " is-slot"}`, ...(list.includes(p) ? tone(p) : {}), g: 0.05, z: 0.3, say: t(`page ${NAME[p]}${list.includes(p) ? ", in the cache" : ""}`, `sivu ${NAME[p]}${list.includes(p) ? ", välimuistissa" : ""}`) }));
      list.forEach((p, i) => {
        if (i) L.push({ k: `j${i}`, t: "line", x: LX(i - 1) + (side * WIDE) / 2, y: LIST, x2: LX(i) - (side * WIDE) / 2, y2: LIST, c: "is-c7 is-bold" });
        L.push({ k: `n${p}`, t: "cell", x: LX(i), y: LIST, w: WIDE, h: high, r: 11, s: NAME[p], f: 22, ...tone(p), g: p === page ? 0.3 : 0.05, z: p === page ? 1 : 0.5, start: [LX(0) - 30 * side, -50], ...(p === page && hit ? { hop: 40 } : {}) });
      });
      if (out != null) L.push({ k: `n${out}`, t: "cell", x: LX(limit - 1) + 40 * side, y: LIST + 80, w: WIDE, h: high, r: 11, s: NAME[out], f: 22, ...tone(out), o: 0 });
      const RX = (i) => (phone ? 24 : 108) + 34 * (i - Math.max(0, n - SHOWN));
      log.forEach((q) => L.push({ k: `r${q.n}`, t: "cell", x: RX(q.n), y: phone ? 304 : LOG, w: 29, h: 27, r: 6, s: NAME[q.page], f: 13.5, c: q.hit ? "is-ok is-f" : "is-bad", g: 0.07, o: q.n < n - SHOWN ? 0 : 1, start: [KX(q.page), MAP] }));
      board.draw(L, instant);
      show([[t("requests", "pyyntöjä"), n], [t("hits", "osumia"), f.hits, "is-ok"], [t("misses", "huteja"), n - f.hits, "is-bad"], [t("share of hits", "osumien osuus"), percent(f)]]);
    }

    /* ---- the hits for each size. A list of all eight pages is enough: a request is a hit for each cache that is large
       enough to reach the place of the page in this list. */
    const MANY = 100000, KINDS = { few: ["is-c1", t("favourites", "suosikit")], equal: ["is-c5", t("all equal", "tasaisesti")], round: ["is-c0", t("round and round", "ympäri ja ympäri")] };
    function measure() {
      return Object.fromEntries(Object.keys(WAYS).map((key) => {
        const r = rng(3), list = [], at = Array(PAGES).fill(0);
        for (let i = 0; i < MANY; i++) {
          const page = WAYS[key](r, i), place = list.indexOf(page);
          if (place >= 0) { at[place]++; list.splice(place, 1); }
          list.unshift(page);
        }
        let sum = 0;
        return [key, at.map((c) => (sum += c) / MANY)];
      }));
    }
    const sizes = () => { shares ||= measure(); return range(PAGES, (i) => ({ upTo: i + 1, paper: i === PAGES - 1, ms: i ? 420 : 1500 })); };
    const share = () => `${Math.round(100 * shares[way][limit - 1])}\u00a0%`, places = () => plural(limit, "place");
    const result = () => ({
      few: t(`With ${places()}, **${share()}** of the requests are hits. The first few places help the most, since most requests are for the same few pages.`, `Kun paikkoja on ${limit}, pyynnöistä **${share()}** on osumia. Ensimmäisistä paikoista on eniten hyötyä, koska useimmat pyynnöt koskevat samoja sivuja.`),
      equal: t(`With ${places()}, **${share()}** of the requests are hits. Every further place helps as much as the one before.`, `Kun paikkoja on ${limit}, pyynnöistä **${share()}** on osumia. Jokaisesta uudesta paikasta on yhtä paljon hyötyä.`),
      round: limit < 5 ? t(`With ${places()}, there are **no hits** at all: each of the five pages falls out just before it's needed again.`, `Kun paikkoja on ${limit}, osumia ei tule, koska jokainen viidestä sivusta poistetaan juuri ennen kuin sitä taas tarvitaan.`) : t(`With ${places()}, there's room for all five pages. After the first round, **every request** is a hit.`, `Kun paikkoja on ${limit}, kaikki viisi sivua mahtuvat. Ensimmäisen kierroksen jälkeen **jokainen pyyntö** on osuma.`),
    })[way];
    function drawSizes({ upTo }, instant) {
      const box = phone ? { x: 52, y: 60, w: 356, h: 210 } : { x: 110, y: 60, w: 660, h: 210 };
      const ax = chart({ ...box, xs: [1, 8], ys: [0, 1], xt: range(8, (i) => i + 1), yt: [0, 0.25, 0.5, 0.75, 1], yf: (v) => `${Math.round(100 * v)}\u00a0%`, xname: t("places in the cache", "paikkoja välimuistissa") }), L = [...ax.shapes, { k: "yn", t: "text", x: box.x - 8, y: 14, s: t("share of hits", "osumien osuus"), a: "start", f: 11.5 }];
      const done = upTo === PAGES;
      if (done) L.push({ k: "size", t: "line", x: ax.X(limit), y: box.y - 8, x2: ax.X(limit), y2: box.y + box.h, c: "is-cur is-dash" });
      for (const [key, [c]] of Object.entries(KINDS)) {
        const on = key === way, pts = shares[key].slice(0, upTo).map((v, i) => [ax.X(i + 1), ax.Y(v)]);
        L.push(...curve(`c-${key}`, pts, `${c} ${on ? "is-wide" : "is-bold"}`, { o: on ? 1 : 0.5, g: on ? 0.25 : 0 }));
        pts.forEach(([x, y], i) => L.push({ k: `p-${key}${i}`, t: "dot", x, y, r: on ? 6 : 4, c: `${c} is-f`, o: on ? 1 : 0.6, g: on ? 0.12 : 0, z: on ? 0.5 : 0.2 }));
      }
      // The names are where the curves are far from each other, and not on the line of the chosen size.
      const spot = {
        few: phone && limit === 2 ? [3.9, shares.few[3], -14, "end"] : [2.9, shares.few[2], -14, "end"],
        equal: phone && limit === 7 ? [5.1, shares.equal[4], 24, "start"] : [6.1, shares.equal[5], 24, "start"],
        round: [limit === 3 ? (phone ? 1.97 : 1.55) : limit === 2 ? (phone ? 3.03 : 2.65) : 2.6, 0, -14, "middle"],
      };
      for (const [key, [c, text]] of Object.entries(KINDS)) { const [k, v, dy, a] = spot[key]; if (upTo >= k - 1 || done) L.push({ k: `t-${key}`, t: "text", x: ax.X(k), y: ax.Y(v) + dy, s: text, a, f: 13, c: `${c}${key === way ? " is-strong" : ""}` }); }
      if (done) L.push({ k: "value", t: "cell", x: ax.X(limit), y: box.y - 20, w: 58, h: 25, r: 12, s: share(), f: 13.5, c: "is-cur is-f", g: 0.2, z: 0.6 });
      board.draw(L, instant);
      show([[t("requests for each point", "pyyntöjä jokaista pistettä kohden"), comma(MANY)]]);
    }

    function draw(f, instant) {
      if (f.upTo) { drawSizes(f, instant); ui.setCaption(f.upTo === PAGES ? result() : t("For each size of the cache, we send the same 100,000 requests and count the hits.", "Jokaisen kokoiselle välimuistille lähetetään samat 100\u00a0000 pyyntöä, ja osumat lasketaan.")); return; }
      drawCache(f, instant);
      ui.setCaption(f.cap());
    }
    player = story(fig, film(), draw);
    const T = tools(ui), now = () => player.frames[player.i], again = () => { if (view === "sizes") swap(player, sizes()); else replay(player, film()); };
    board.pick((key) => { const f = request(now(), +key.slice(1)); player.add([{ ...f, ms: 1500, cap: () => words(f) }]); });
    T.toggle(t("Requests", "Pyynnöt"), Object.entries(KINDS).map(([key, q]) => [key, q[1]]), way, (key) => { way = key; seed++; again(); });
    T.slider(t("Places", "Paikkoja"), { min: 1, max: 8, value: limit }, (v) => { limit = v; if (view === "sizes") again(); else swap(player, film(player.frames.at(-1).asked), player.i); });      // the same requests with another number of places
    T.toggle("", [["cache", t("one cache", "yksi välimuisti")], ["sizes", t("all sizes", "kaikki koot")]], view, (key) => { if (key === view) return; view = key; replay(player, key === "sizes" ? sizes() : film()); });
    inPython(() => draw(now(), true));
    player.playWhenVisible();
  });
})();
