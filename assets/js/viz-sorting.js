/* Figures of chapter 5: events in order, insertion sort, merge sort, quicksort,
   the limit for sorts that compare, binary search, and introsort. Each figure
   runs the algorithm of the chapter, so all counts come from the real loops. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { reduced } = V;
  const { Board, Program, t, tools, facts, film, swap, replay, chart, curve, pointer, comma, fixed, plural, nb, ramp, range, rng, shuffle } = V.kit;

  const listed = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} ${t("and", "ja")} ${list[list.length - 1]}`);


  /* ------------------------------------------------------------------------ restaurant
     The visits are bars over the hours, and a line goes from event to event. Below, the bars of the guests who are there
     now lie on each other. The height of this pile is the number of guests. */
  V.register("restaurant", (fig) => {
    const ui = V.frame(fig, { title: t("Counting the guests event by event", "Montako asiakasta on ravintolassa yhtä aikaa?"), split: true });
    const board = new Board(ui, 840, 336, { min: 600 });
    const program = new Program(ui, {
      cpp: `
std::ranges::sort(events);  §sort
for (auto [time, type] : events) {  §for
    if (type == 1) {
        guests += 1;  §in
    } else {
        guests -= 1;  §out
    }
    result = std::max(result, guests);  §max
}`,
      python: V.lang === "fi" ? `
events.sort()  §sort
for event in events:  §for
    if event[1] == 1:
        counter += 1  §in
    if event[1] == 2:
        counter -= 1  §out
    result = max(result, counter)  §max` : `
events.sort()  §sort
for time, type in events:  §for
    if type == 1:
        guests += 1  §in
    else:
        guests -= 1  §out
    result = max(result, guests)  §max`,
    });
    const HOUR = 66, X0 = 104, X = (h) => X0 + HOUR * h, rowY = (g) => 20 + 26 * g, CHIPS = 160, BASE = 304, UNIT = 22, Y = (n) => BASE - UNIT * n;
    const KIND = ["is-c1", "is-c3", "is-c6", "is-c2", "is-c0"], GLIDE = 0.5, DROP = 0.34, COUNTER = t("guests", "counter");
    const name = (g) => t(`guest ${g + 1}`, `asiakas #${g + 1}`), names = (list) => t(`${list.length > 1 ? "guests" : "guest"} ${listed(list.map((g) => g + 1))}`, `${list.length > 1 ? "asiakkaat" : "asiakas"} ${listed(list.map((g) => `#${g + 1}`))}`);
    const big = (text) => text[0].toUpperCase() + text.slice(1), clock = (h) => t(h ? `${h} o'clock` : "the start", `kello ${h}`);
    let visits = [[6, 8], [3, 7], [6, 9], [1, 5], [2, 8]], run = null, player = null, again = 0;

    /* The loop of the chapter. It also writes down what the drawing needs: how high the bar of each guest lies in the pile
       (`parts`), and the number of guests after each event (`steps`). */
    function simulate() {
      const events = [];
      visits.forEach(([time], g) => events.push({ time, type: 1, g }));
      visits.forEach(([, time], g) => events.push({ time, type: 2, g }));
      events.sort((a, b) => a.time - b.time || a.type - b.type);
      const here = [], parts = [], steps = [];
      let guests = 0, result = 0, best = null;
      events.forEach(({ time, type, g }, k) => {
        const before = guests;
        if (type === 1) { guests += 1; here.push(g); } else { guests -= 1; here.splice(here.indexOf(g), 1); }
        const more = guests > result, to = k + 1 < events.length ? events[k + 1].time : time;
        result = Math.max(result, guests);
        if (more) best = { from: time, to, who: [...here].sort(), k };
        here.forEach((q, level) => {
          const old = parts.find((p) => p.g === q && p.level === level);
          if (old) old.to = to; else if (to > time) parts.push({ g: q, level, from: time, to });
        });
        steps.push({ time, type, g, before, guests, result, more });
      });
      return { events: steps, parts, best, result };
    }

    function frames() {
      run = simulate();
      const { events, best, result } = run, F = [], seen = {};
      F.push({ what: "start", hold: 5, cap: t("Each bar is the visit of one guest. The number of guests can only change at the **ends of these bars**, when somebody arrives or leaves.", "Jokainen palkki on yhden asiakkaan vierailu. Asiakkaiden määrä muuttuu vain **palkkien päissä**, kun joku saapuu tai lähtee.") });
      F.push({ what: "list", hold: 5, cap: t("The list `events` therefore contains just these ten moments, sorted by time. An arrival adds 1, whereas a departure takes 1 away.", "Siksi listassa `events` on vain nämä kymmenen tapahtumaa aikajärjestyksessä. Saapuminen kasvattaa laskuria yhdellä, ja lähtö pienentää sitä yhdellä.") });
      let cap = t("Every arrival adds a bar to the pile at the bottom. Its height is the number of guests who are there at this moment.", "Viiva siirtyy tapahtumasta toiseen."), at = null;
      events.forEach((e, k) => {
        const ties = events.filter((q) => q.time === e.time), clash = ties.some((q) => q.type === 1) && ties.some((q) => q.type === 2);
        let hold = 1.3, own = null;
        if (k === 0) { own = t(`Every arrival adds a bar to the pile at the bottom. Its height is the number of guests who are there at this moment.`, `${big(clock(e.time))} ${name(e.g)} saapuu, joten muuttujan \`counter\` arvoksi tulee 1.`); hold = 3.4; }
        else if (clash && !seen.clash && e.type === 1) { own = t(`At ${clock(e.time)}, one guest arrives and another one leaves. Since the arrival comes first in the list, both of them are counted for a moment.`, `${big(clock(e.time))} joku saapuu ja joku toinen lähtee. Saapuminen on listassa ensin, joten hetken aikaa molemmat lasketaan mukaan.`); hold = 6; seen.clash = true; }
        else if (e.type === 2 && !seen.leave) { own = t(`When a guest leaves, the pile gets lower again. Meanwhile, \`result\` keeps the largest height so far.`, `${big(clock(e.time))} ${name(e.g)} lähtee, joten \`counter\` pienenee yhdellä. Suurin määrä tähän mennessä oli ${e.result}, ja se säilyy muuttujassa \`result\`.`); hold = 5; seen.leave = true; }
        else if (k === best.k && seen.leave) { own = t(`Now there are ${e.guests} guests, more than ever before. This is the new value of \`result\`.`, `Nyt asiakkaita on ${e.guests}. Määrä on suurin tähän mennessä, joten muuttujan \`result\` arvoksi tulee ${e.guests}.`); hold = 4; }
        if (own) { if (e.time !== at) F.push({ what: "glide", done: k, at: e.time, hold: 1.1, cap }); cap = own; }
        else if (!seen.leave) cap = t("Every arrival adds a bar to the pile at the bottom. Its height is the number of guests who are there at this moment.", "Jokainen saapuminen lisää alla olevaan pinoon yhden palkin. Pinon korkeus on paikalla olevien asiakkaiden määrä.");
        else if (k > best.k) cap = t(`From here on, there are never more than ${plural(result, "guest")} at once, so \`result\` doesn't change any more.`, `Tämän jälkeen asiakkaita ei ole koskaan enempää kuin ${result}, joten \`result\` ei enää muutu.`);
        else cap = t("Nothing changes between two events, so we can jump directly from one to the next.", "Kahden tapahtuman välillä mikään ei muutu, joten voimme siirtyä suoraan tapahtumasta seuraavaan.");
        if (!own && e.time !== at) F.push({ what: "glide", done: k, at: e.time, hold: 1.1, cap });
        F.push({ what: "event", done: k + 1, at: e.time, hold, cap });
        at = e.time;
      });
      const { from, to, who } = best;
      F.push({ what: "end", done: events.length, cap: result === 1 ? t("The answer is **1**. No two guests were ever there at the same time.", "Vastaus on **1**. Ketkään kaksi asiakasta eivät olleet ravintolassa yhtä aikaa.")
        : t(`The answer is **${result}**. ${big(names(who))} are all there ${from === to ? `at ${clock(from)}` : `between ${from} and ${to} o'clock`}.`, `Vastaus on **${result}**. ${big(names(who))} ovat ravintolassa yhtä aikaa ${from === to ? clock(from) : `aikavälillä ${from}–${to}`}.`) });
      return F;
    }

    function draw(f, instant) {
      const { events, parts, best } = run, L = [], phone = fig.clientWidth < 560, done = f.done || 0, last = done ? events[done - 1] : null, end = f.what === "end";
      const going = f.at != null, T = going ? f.at : end ? 10 : 0, guests = last ? last.guests : 0, result = last ? last.result : 0;
      const slide = f.what === "glide" ? { time: GLIDE, ease: "io" } : {}, now = f.what === "event" ? last : null, late = now ? { delay: DROP - 0.06, time: 0.3, ease: "out" } : {}, before = now && done > 1 ? events[done - 2].result : now ? 0 : result;
      const wait = (g) => (end && !best.who.includes(g) ? 0.3 : 1);
      range(11, (h) => L.push({ k: `g${h}`, t: "line", x: X(h), y: 6, x2: X(h), y2: BASE, c: "is-hair is-grid" }));
      if (end) L.push({ k: "band", t: "area", x: Math.min(X(best.from), (X(best.from) + X(best.to)) / 2 - 6), y: 4, w: Math.max(12, X(best.to) - X(best.from)), h: BASE - 4, r: 8, c: "is-ok is-soft" });
      // The visits. A bar fills up while the line goes over it.
      visits.forEach(([a, d], g) => {
        const y = rowY(g), c = KIND[g], full = Math.max(0, Math.min(d, T) - a), here = going && a <= T && d >= T && (!now || now.g !== g || now.type === 1);
        if (!phone) L.push({ k: `n${g}`, t: "text", x: 84, y, s: name(g), a: "end", f: 12.5, c: here || (end && wait(g) === 1) ? "is-strong" : "", o: wait(g) === 1 ? 1 : 0.6 });
        L.push({ k: `b${g}`, t: "cell", x: (X(a) + X(d)) / 2, y, w: X(d) - X(a), h: 18, r: 9, c, g: 0, z: 0.1, o: wait(g) });
        if (full) L.push({ k: `f${g}`, t: "cell", x: X(a) + (HOUR * full) / 2, y, w: HOUR * full, h: 18, r: 9, c: `${c} is-f`, g: here ? 0.12 : 0, z: here ? 0.45 : 0.15, start: [X(a), y, 0, 18], o: wait(g), ...slide });
        for (const [k, h] of [["a", a], ["d", d]]) L.push({ k: `${k}${g}`, t: "dot", x: X(h), y, r: 6.5, c: `${c} is-f`, g: now && now.g === g && now.time === h ? 0.3 : 0, z: 0.5, o: wait(g) });
        if (phone) L.push({ k: `n${g}`, t: "text", x: X(a) + 12, y, s: t(`guest ${g + 1}`, `#${g + 1}`), a: "start", f: 12, c: full > 0.9 ? "is-on-fill" : "is-strong", o: wait(g) });
      });
      if (going) L.push({ k: "sweep", t: "line", x: X(T), y: 4, x2: X(T), y2: BASE + 8, c: "is-cur", ...slide });
      // `result` is the highest place that the counter has reached.
      if (f.what !== "start") L.push({ k: "res", t: "line", x: X(0) - 2, y: Y(result), x2: X(10), y2: Y(result), c: "is-ok is-dash", ...late }, { k: "rest", t: "text", x: 74, y: Y(result), s: "result", a: "end", f: 12.5, c: "is-code is-ok", ...late }, { k: "resn", t: "text", x: 90, y: Y(result), s: result, a: "end", f: 14, c: "is-num is-ok", ...late, ...(before !== result ? { from: before } : {}) }, phone && { k: "restp", t: "text", x: X(10), y: Y(result) - 10, s: "result", a: "end", f: 13, c: "is-code is-ok", ...late });
      // The events, at their places in time. Each of them falls down to the counter.
      if (f.what !== "start") events.forEach((e, k) => {
        const ties = events.filter((q) => q.time === e.time), n = ties.length, w = Math.min(30, 64 / n - 2), x = X(e.time) + (ties.indexOf(e) - (n - 1) / 2) * (w + 2), s = n > 3 ? (e.type === 1 ? "+" : "−") : e.type === 1 ? "+1" : "−1";
        L.push({ k: `c${k}`, t: "cell", x, y: CHIPS, w, h: 20, r: Math.min(10, w / 2), s, f: 12, c: `${KIND[e.g]}${e === now ? " is-f" : ""}`, g: e === now ? 0.3 : 0, z: e === now ? 0.6 : 0.2, o: k < done && !end && e !== now ? 0.3 : 1, start: [X(e.time), rowY(e.g)], delay: f.what === "list" ? 0.05 * k : 0 });
        if (e === now) L.push({ k: `m${k}`, t: "dot", x: X(e.time), y: Y(e.guests), r: 8, c: `${KIND[e.g]} is-f`, g: 0.3, z: 0.6, start: [x, CHIPS + 4], time: DROP, ease: "in" });
      });
      // The pile: the present guests lie on each other in the order in which they came.
      L.push({ k: "base", t: "line", x: X(0), y: BASE, x2: X(10), y2: BASE, c: "is-axis" });
      for (const { g, level, from, to } of parts) {
        const w = HOUR * (Math.min(to, T) - from) - 2;
        if (w > 0) L.push({ k: `p${g}-${level}`, t: "cell", x: X(from) + 1 + w / 2, y: Y(level + 0.5), w, h: UNIT - 3, r: 5, c: `${KIND[g]} is-f`, g: 0, z: 0.2, start: [X(from) + 1, Y(level + 0.5), 0, UNIT - 3], o: wait(g), ...slide });
      }
      // The number of guests as a line with steps.
      events.slice(0, done).forEach((e, k) => {
        const next = k + 1 < events.length ? events[k + 1].time : e.time, to = Math.min(next, T), top = end && k === best.k;
        L.push({ k: `u${k}`, t: "line", x: X(e.time), y: Y(e.before), x2: X(e.time), y2: Y(e.guests), c: "is-cur is-bold", start: [X(e.time), Y(e.before)], ...(e === now ? late : {}) });
        if (to > e.time) L.push({ k: `h${k}`, t: "line", x: X(e.time), y: Y(e.guests), x2: X(to), y2: Y(e.guests), c: `${top ? "is-ok" : "is-cur"} is-bold`, start: [X(e.time), Y(e.guests)], ...slide });
      });
      range(6, (n) => { if (n !== result || f.what === "start") L.push({ k: `l${n}`, t: "text", x: 90, y: Y(n), s: n, a: "end", f: 11, c: "is-tick" }); });
      range(11, (h) => { if (!going || h !== T) L.push({ k: `t${h}`, t: "text", x: X(h), y: BASE + 21, s: h, f: 11.5, c: "is-tick" }); });
      if (going) {
        L.push({ k: "pill", t: "cell", x: X(T), y: BASE + 22, w: 26, h: 18, r: 9, s: T, f: 12, c: "is-cur is-f", g: 0, z: 0.4, ...slide });
        L.push({ k: "now", t: "dot", x: X(T), y: Y(guests), r: 12, s: guests, f: 14, c: "is-cur is-f", g: 0.3, z: 0.9, ...slide, ...late, ...(now ? { from: now.before } : {}) }, { k: "nowt", t: "text", x: X(T) + 17, y: Y(guests) - 13, s: COUNTER, a: "start", f: 12.5, c: "is-code is-cur", ...slide, ...late });
      }
      if (end) L.push({ k: "now", t: "dot", x: (X(best.from) + X(best.to)) / 2, y: Y(best.who.length), r: 14, s: best.who.length, f: 16, c: "is-ok is-f", g: 0.3, z: 0.9 });
      // The ends of the bars can be moved. They lie on everything else.
      visits.forEach(([a, d], g) => [["A", a, t("arrives", "saapuu")], ["D", d, t("leaves", "lähtee")]].forEach(([k, h, does]) => L.push({ k: `${k}${g}`, t: "area", x: X(h) - 15, y: rowY(g) - 13, w: 30, h: 26, c: "is-soft is-grab", o: 0.01, say: t(`${name(g)} ${does} at ${h}`, `${name(g)} ${does} kello ${h}`) })));
      board.draw(L, instant);
      board.follow(going ? X(T) : end ? (X(best.from) + X(best.to)) / 2 : 0, instant);
      program.set(...({ list: ["sort"], glide: ["for"], event: now ? [now.type === 1 ? "in" : "out", "max"] : [] }[f.what] || []));
      ui.setCaption(f.cap);
    }

    player = film(fig, frames(), 560, draw);
    // A visit has a length of at least one hour. The answer changes at once, and then the line goes over the new bars.
    board.drag((key, x, y, phase) => {
      const g = +key.slice(1), first = key[0] === "A", h = Math.round((x - X0) / HOUR), [a, d] = visits[g], next = first ? [Math.max(0, Math.min(d - 1, h)), d] : [a, Math.max(a + 1, Math.min(10, h))];
      clearTimeout(again);
      if (phase === "start") player.pause();
      if (phase === "start" || next[0] !== a || next[1] !== d) {
        visits = visits.map((v, i) => (i === g ? next : v));
        swap(player, frames());
      }
      if (phase === "end" && !reduced.matches) again = setTimeout(() => { if (!player.playing && player.i === player.frames.length - 1) player.play(); }, 1800);
    });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------- insertion-sort
     Each pair in the wrong order has an arc. A swap of two neighbours takes exactly one arc away, and a token flies from it
     into the bar at the top. So the green part (swaps) and the red part (inversions) always have the same total length. */
  V.register("insertion-sort", (fig) => {
    const ui = V.frame(fig, { title: t("Swaps and inversions in insertion sort", "Montako vaihtoa lisäysjärjestäminen tekee?"), split: true });
    const W = 840, board = new Board(ui, W, 349, { min: 600 });
    const program = new Program(ui, {
      cpp: `
int n = items.size();
for (int i = 1; i < n; i++) {  §for
    int j = i;  §for
    while (j > 0 && items[j - 1] > items[j]) {  §while
        std::swap(items[j - 1], items[j]);  §swap
        j -= 1;  §swap
    }
}`,
      python: V.lang === "fi" ? `
for i in range(1, len(items)):  §for
    for j in range(i - 1, -1, -1):  §for
        if items[j] > items[j + 1]:  §while
            swap(items, j, j + 1)  §swap
        else:
            break  §stop` : `
n = len(items)
for i in range(1, n):  §for
    j = i  §for
    while j > 0 and items[j - 1] > items[j]:  §while
        items[j - 1], items[j] = items[j], items[j - 1]  §swap
        j -= 1  §swap`,
    });
    const TOP = 150, BASE = 290, BAR = [132, 648], LISTS = { text: [5, 2, 4, 2, 6, 1], almost: [1, 2, 4, 3, 5, 6, 7, 9, 10, 8, 11, 12], opposite: [8, 7, 6, 5, 4, 3, 2, 1] };
    let list = LISTS.text, which = "text", seed = 5, player = null, kind = null, held = null;
    const most = () => (list.length > 8 ? 12 : 8), larger = (items, i) => range(i, (p) => p).filter((p) => items[p].v > items[i].v);

    // The loop of the chapter. A long film shows the first three numbers swap by swap, and then one number in each step.
    function frames() {
      const items = list.map((v, id) => ({ v, id })), n = items.length, all = range(n).reduce((sum, i) => sum + larger(items, i).length, 0), F = [], seen = {}, short = n - 1 + all <= 22;
      let swaps = 0, still = false;       // still: the number before this one stayed where it was
      const snap = (more) => F.push({ items: [...items], swaps, all, ...more });
      const sign = (j) => (j === 0 ? "" : items[j - 1].v > items[j].v ? ">" : items[j - 1].v === items[j].v ? "=" : "<");
      snap({ sorted: 0, hold: 6, cap: all ? t(`Each red arc connects two numbers in the wrong order, which is known as an **inversion**. This list has ${all} of them.`, `Punainen kaari yhdistää kaksi lukua, jotka ovat väärässä järjestyksessä. Tällainen pari on **inversio**, ja tässä listassa niitä on ${all}.`) : t("This list is already in order, so there are no arcs to be seen.", "Kaaria ei ole, koska lista on valmiiksi järjestyksessä.") });
      for (let i = 1; i < n; i++) {
        const x = items[i], moves = larger(items, i).length, a = items[i - 1].v;
        let j = i, cap = moves ? t(`The ${x.v} moves to the left until it meets a number that isn't larger.`, `Luku ${x.v} siirtyy vasemmalle, kunnes sen vasen naapuri ei ole enää suurempi.`)
          : still ? t("Again, the left neighbour isn't larger, so nothing has to change.", "Vasen naapuri ei ole tässäkään suurempi, joten mitään ei tarvitse muuttaa.")
            : t(`The left neighbour of the ${x.v} isn't larger, so the ${x.v} can stay where it is.`, `Luvun ${x.v} vasen naapuri ei ole suurempi, joten luku pysyy paikallaan.`);
        if (!short && i > 3) {
          const from = larger(items, i);
          items.splice(i, 1); items.splice(i - moves, 0, x); swaps += moves;
          cap = t("From here on, we move each number to its place in a single step. This still takes one swap for every larger number on its left.", "Tästä eteenpäin jokainen luku siirtyy paikalleen yhdellä askeleella. Vaihtoja tarvitaan silti yksi jokaista vasemmalla olevaa suurempaa lukua kohti.");
          snap({ line: "swap", i, j: i - moves, lift: x.id, sorted: i + 1, sign: sign(i - moves), gone: from.map((p) => [p, i]), hold: i === 4 ? 5 : 1.4, cap });
          continue;
        }
        still = !moves;
        const first = i === 1 ? t(`A single number is always in order. We therefore begin with the second one, ${x.v}, and compare it with its left neighbour. `, `Yksi luku on aina järjestyksessä. Otamme seuraavan luvun ${x.v} ja vertaamme sitä vasempaan naapuriin. `) + (moves ? t(`The ${a} is larger, so the two are swapped.`, `Luku ${a} on suurempi, joten luvut vaihtavat paikkaa.`) : t(`The ${a} isn't larger, so nothing has to change.`, `Luku ${a} ei ole suurempi, joten mitään ei tarvitse muuttaa.`)) : cap;
        const twin = (more) => { if (sign(j) !== "=" || seen.twin) return more; seen.twin = true; return { ...more, line: "stop", hold: 5, cap: t(`The left neighbour is also a ${x.v}, and therefore not larger. Equal numbers **never swap places**.`, `Vasen naapuri on myös ${x.v}, joten se ei ole suurempi. Yhtä suuret luvut **eivät koskaan vaihda paikkaa**.`) }; };
        snap(twin({ line: moves ? "take" : "stay", i, j, lift: x.id, sorted: moves ? i : i + 1, sign: sign(j), hold: i === 1 ? 6 : short && n < 8 ? 2.4 : 1.4, cap: first }));
        while (j > 0 && items[j - 1].v > items[j].v) {
          [items[j - 1], items[j]] = [items[j], items[j - 1]];
          j -= 1; swaps += 1;
          const ready = j === 0 || items[j - 1].v <= items[j].v, one = !seen.swap;
          seen.swap = true;
          snap(twin({ line: "swap", i, j, lift: x.id, sorted: ready ? i + 1 : i, sign: sign(j), gone: [[j, j + 1]], hold: one ? 6 : ready ? 1.8 : 1.2, cap: one ? t("This swap has removed exactly **one arc**. For all of the other pairs, nothing has changed.", "Luvut vaihtoivat paikkaa, ja samalla katosi tasan **yksi kaari**. Kaikkien muiden parien järjestys on ennallaan.") : cap }));
        }
      }
      const every = (n * (n - 1)) / 2;
      snap({ sorted: n, end: true, cap: !all ? t("Comparing every number with its left neighbour was enough. There was **nothing to swap**.", "Jokaista lukua verrattiin kerran vasempaan naapuriin, eikä **yhtään vaihtoa** tarvittu.")
        : all === every ? t(`Here every pair is an inversion. This makes ${nb(`${n} · ${n - 1} / 2`)} = **${every} swaps**, and no other list with ${n} numbers needs more.`, `Käänteisessä järjestyksessä jokainen pari on inversio. Pareja on ${nb(`${n} · ${n - 1} / 2 = ${every}`)}, joten vaihtoja tarvitaan **${every}**. Mikään muu ${n} luvun lista ei vaadi enempää.`)
          : which === "almost" ? t(`Only ${all} pairs were in the wrong order, so **${all} swaps** were enough. For a list like this, insertion sort is very fast.`, `Vain ${all} paria oli väärässä järjestyksessä, joten **${all} vaihtoa** riitti. Lisäysjärjestäminen on tällaiselle listalle hyvin nopea.`)
            : t(`Every swap has removed one inversion, and now there are none left. This took exactly **${plural(all, "swap")}**.`, `Kaaria ei ole enää, joten lista on järjestyksessä. Inversioita oli ${all}, ja vaihtoja tarvittiin yhtä monta eli **${all}**.`) });
      return F;
    }

    function draw(f, instant) {
      const { items, swaps, all, i, j, lift } = f, n = items.length, P = Math.min(100, 720 / n), w = P * 0.68, X = (p) => W / 2 + (p - (n - 1) / 2) * P, L = [], cap = most();
      const tall = (v) => 27 + ((v - 1) / (cap - 1)) * 93, arch = (d) => 18 + (n > 2 ? (74 * (d - 1)) / (n - 2) : 0), size = n > 8 ? 13.5 : 17;
      // The bar with one token for each inversion of the list.
      const pitch = (BAR[1] - BAR[0]) / Math.max(1, all), gap = Math.min(4, pitch / 4), token = (m) => BAR[0] + (m + 0.5) * pitch;
      L.push({ k: "st", t: "text", x: 24, y: 21, s: t("swaps", "vaihtoja"), a: "start", f: 13 }, { k: "sn", t: "text", x: 118, y: 21, s: swaps, a: "end", f: 24, c: "is-num is-ok" });
      L.push({ k: "it", t: "text", x: 780, y: 21, s: t("inversions left", "inversioita jäljellä"), a: "end", f: 13 }, { k: "in", t: "text", x: 822, y: 21, s: all - swaps, a: "end", f: 24, c: `is-num ${all - swaps ? "is-bad" : ""}` });
      range(Math.max(1, all), (m) => L.push({ k: `h${m}`, t: "area", x: token(m) - (pitch - gap) / 2, y: 14, w: pitch - gap, h: 14, r: 5, o: 0.7 }));
      range(all, (m) => { if (m >= swaps) L.push({ k: `r${m}`, t: "cell", x: token(m), y: 21, w: pitch - gap, h: 14, r: 5, c: "is-bad", g: 0, z: 0.12 }); });
      // The part that is in order.
      if (f.sorted) L.push({ k: "part", t: "area", x: X(0) - P / 2 + 1, y: TOP + 10, w: f.sorted * P - 2, h: BASE + 26 - TOP - 10, r: 12, c: "is-done is-soft" });
      // The arcs, between the places above the numbers.
      for (let q = 1; q < n; q++) for (const p of larger(items, q)) {
        const now = f.sign === ">" && q === j && p === j - 1;
        L.push({ k: `a${items[p].id}-${items[q].id}`, t: "line", x: X(p), y: TOP, x2: X(q), y2: TOP, q: [(X(p) + X(q)) / 2, TOP - 2 * arch(q - p)], c: `is-bad${now ? " is-bold" : ""}`, o: now ? 1 : lift == null ? 0.7 : 0.45 });
      }
      items.forEach(({ v, id }, p) => {
        const up = id === lift, u = (v - 1) / (cap - 1), h = tall(v), y = BASE - h / 2 - (up ? 9 : 0);
        L.push({ k: `l${id}`, t: "line", x: X(p), y: TOP, x2: X(p), y2: BASE - h - 3, c: "is-hair is-grid" }, { k: `o${id}`, t: "dot", x: X(p), y: TOP, r: 3.5, v: u, g: 0, z: 0.1 });
        L.push({ k: `e${id}`, t: "cell", x: X(p), y, w, h, r: 8, v: u, s: v, f: size, c: "is-grab", g: up ? 0.3 : 0, z: up ? 0.9 : 0.2, hop: up ? 24 : 0, say: t(`the number ${v}`, `luku ${v}`) });
      });
      // One token for each swap. It comes from the arc that has disappeared.
      range(swaps, (m) => {
        const [p, q] = (f.gone && f.gone[f.gone.length - swaps + m]) || [];
        L.push({ k: `s${m}`, t: "cell", x: token(m), y: 21, w: pitch - gap, h: 14, r: 5, c: "is-ok is-f", g: p != null ? 0.3 : 0, z: p != null ? 0.8 : 0.25, ...(p != null ? { start: [(X(p) + X(q)) / 2, TOP - arch(q - p), 12, 12], delay: 0.05 * (f.gone.length - swaps + m) } : {}) });
      });
      // The present comparison, and the two indexes.
      if (f.sign) L.push({ k: `c${f.sign}${j}-${i}`, t: "text", x: X(j - 0.5), y: BASE - 15, s: f.sign, f: n > 8 ? 17 : 22, c: `is-num ${f.sign === ">" ? "is-bad" : "is-ok"}`, delay: f.gone ? 0.3 : 0 });
      range(n, (p) => L.push({ k: `x${p}`, t: "text", x: X(p), y: BASE + 14, s: p, f: 11.5, c: "is-tick" }));
      if (i != null) {
        const jp = V.lang === "fi" ? Math.max(0, j - 1) : j, near = jp === i ? 9 : 0;
        for (const [name, x, c] of [["i", X(i) + near, ""], ["j", X(jp) - near, " is-cur"]]) L.push({ k: `p${name}`, t: "text", x, y: BASE + 49, s: name, f: 14.5, c: `is-code${c}` }, { k: `p${name}a`, t: "line", x, y: BASE + 40, x2: x, y2: BASE + 27, head: 7, c: c.trim() });
      }
      board.draw(L, instant);
      board.follow(i == null ? (f.end ? W / 2 : X(0)) : X(j), instant);
      program.set(...({ take: ["for", "while"], stay: ["for", "while", "stop"], swap: ["swap"], stop: ["while", "stop"] }[f.line] || []));
      ui.setCaption(f.cap);
    }

    player = film(fig, frames(), 620, draw);
    kind = tools(ui).toggle(t("List", "Lista"), [["text", t("Six numbers", "Kuusi lukua")], ["almost", t("Almost sorted", "Melkein järjestyksessä")], ["opposite", t("Opposite order", "Käänteinen järjestys")], ["random", t("Random", "Satunnainen")]], "text", (key) => {
      which = key;
      list = LISTS[key] || shuffle(range(12, (v) => v + 1), rng(seed++));
      replay(player, frames());
    });
    // A column can be dragged up and down. The arcs change at once.
    board.drag((key, x, y, phase) => {
      const id = +key.slice(1);
      if (phase === "start") held = { y, v: list[id] };
      const v = Math.max(1, Math.min(most(), held.v + Math.round((held.y - y) / (93 / (most() - 1)))));
      if (phase !== "start" && v === list[id]) return;
      if (v !== list[id]) { which = null; kind.set(null); }
      list = list.map((q, p) => (p === id ? v : q));
      swap(player, frames(), 0);
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ merge-sort
     Four rows with 1, 2, 4 and 8 parts. The numbers fall down while the list is divided, and in each merge the smaller one
     of the two front numbers flies up. A pale copy stays where it was, so the last picture shows all rows. */
  V.register("merge-sort", (fig) => {
    const ui = V.frame(fig, { title: t("Merging two sorted halves", "Miten kahdesta järjestetystä puoliskosta tulee yksi lista?"), split: true });
    const board = new Board(ui, 840, 312, { min: 600 }), show = facts(ui.stage), N = 8;
    const program = new Program(ui, {
      cpp: `
for (int i = 0; i < n; i++) {
    if (b == right.size() || (a < left.size() && left[a] <= right[b])) {  §if
        items[i] = left[a];  §left
        a += 1;  §left
    } else {
        items[i] = right[b];  §right
        b += 1;  §right
    }
}`,
      python: V.lang === "fi" ? `
for i in range(n):
    if b == len(right) or \\  §if
       (a < len(left) and left[a] <= right[b]):  §if
        items[i] = left[a]  §left
        a += 1  §left
    else:
        items[i] = right[b]  §right
        b += 1  §right` : `
for i in range(n):
    if b == len(right) or (a < len(left) and left[a] <= right[b]):  §if
        items[i] = left[a]  §left
        a += 1  §left
    else:
        items[i] = right[b]  §right
        b += 1  §right`,
    });
    const W = 50, STEP = 56, GAP = 20, size = (r) => N >> r, X = (r, p) => 330 + (p - 3.5) * STEP + (Math.floor(p / size(r)) - ((1 << r) - 1) / 2) * GAP, Y = (r) => 36 + 80 * r;
    let list = [5, 1, 2, 9, 7, 5, 4, 2], order = "levels", seed = 1, player = null;

    function frames() {
      const at = list.map((_, id) => [0, id]), F = [], seen = {}, comps = [0, 0, 0], moves = [0, 0, 0], left = [], ready = new Set(), names = list.map((v, id) => v + "′".repeat(list.slice(0, id).filter((q) => q === v).length));
      const snap = (more) => F.push({ at: at.map((q) => [...q]), left: [...left], ready: new Set(ready), comps: [...comps], moves: [...moves], names, ...more });
      const inPart = (r, first, len) => at.map((q, id) => ({ id, r: q[0], p: q[1], v: list[id] })).filter((q) => q.r === r && q.p >= first && q.p < first + len).sort((x, y) => x.p - y.p);
      const go = (id, r, p) => { if (r < at[id][0]) left.push([...at[id], id]); at[id] = [r, p]; };
      function divide(r, first, len, cap, hold = 2.6) { inPart(r, first, len).forEach((q) => go(q.id, r + 1, q.p)); if (r === 2) range(len, (k) => ready.add(`3-${first + k}`)); snap({ cap, hold }); }
      /* The loop of the chapter: it merges the two halves of a part, which are in the row below it. Each round is one step
         of the film. With `quick`, all rounds are one step. */
      function merge(r, first, words, quick) {
        const len = size(r), L = inPart(r + 1, first, len / 2), R = inPart(r + 1, first + len / 2, len / 2), steps = [];
        let a = 0, b = 0;
        for (let i = 0; i < len; i++) {
          const both = a < L.length && b < R.length, fromLeft = b === R.length || (a < L.length && L[a].v <= R[b].v), win = fromLeft ? L[a] : R[b];
          if (both) comps[r] += 1;
          moves[r] += 1;
          const step = { row: r + 1, a: a < L.length ? L[a].p : null, b: b < R.length ? R[b].p : null, both, win: win.id, side: fromLeft ? "left" : "right", twin: both && L[a].v === R[b].v };
          go(win.id, r, first + i);
          if (fromLeft) a += 1; else b += 1;
          if (i === len - 1) ready.add(`${r}-${first}`);
          steps.push(step);
          if (!quick) snap({ steps: [step], into: `${r}-${first}`, ...words(step, i, L, R) });
        }
        return steps;
      }
      const twin = (more, q, v) => { if (!q.twin || seen.twin) return more; seen.twin = true; return { hold: 5.4, cap: t(`Here the two numbers are equal. The one on the **left** goes first, which means that equal numbers keep their order.`, `Molemmat luvut ovat ${v}. **Vasemman** osan luku otetaan ensin, joten yhtä suuret luvut pysyvät alkuperäisessä järjestyksessään.`) }; };
      const rest = (more, q) => { if (q.both || seen.rest) return more; seen.rest = true; return { hold: 4, cap: t("One of the two parts is empty now. The rest of the other one moves up **without any comparison**.", "Toinen osista on nyt tyhjä, joten toisen osan loput luvut siirtyvät ylös **ilman vertailua**.") }; };
      const words = (cap) => (q, i, L, R) => {
        if (i === 0 && !seen.merge) { seen.merge = true; return { hold: 6.4, cap: t(`Since both parts are sorted, the smallest number must be at the front of one of them. A single comparison tells us which one.`, `Molemmat osat ovat järjestyksessä, joten pienin luku on oman osansa ensimmäinen. Vertaamme lukuja ${L[0].v} ja ${R[0].v}, ja ${Math.min(L[0].v, R[0].v)} siirtyy ylös.`) }; }
        return rest(twin({ hold: 1.6, cap }, q, list[q.win]), q);
      };
      const NEXT = t("From now on, we always compare the two numbers at the front, and the smaller one moves up.", "Sitten verrataan jäljellä olevista luvuista ensimmäisiä, ja pienempi siirtyy taas ylös."), LAST = t("The last merge joins the two sorted halves.", "Viimeinen lomitus yhdistää järjestetyt puoliskot.");
      snap({ hold: 4.4, cap: t("These eight numbers aren't in order yet. **Merge sort** starts by dividing the list into two halves.", "Nämä kahdeksan lukua eivät ole järjestyksessä. **Lomitusjärjestäminen** jakaa listan ensin kahteen puoliskoon.") });
      if (order === "levels") {
        divide(0, 0, 8, t("Each half is a shorter list, which we can sort in the same way.", "Kumpikin puolisko on lyhyempi lista, joten sen voi järjestää samalla tavalla."), 3.4);
        divide(1, 0, 8, t("This means that the halves are divided as well.", "Siksi myös puoliskot jaetaan puoliskoihin."), 2.4);
        divide(2, 0, 8, t("At this point, every part consists of a single element. Such a list is always in order.", "Nyt jokaisessa osassa on vain yksi alkio, ja yhden alkion lista on aina järjestyksessä."), 4);
        snap({ steps: [0, 2, 4, 6].flatMap((first) => merge(2, first, null, true)), quick: true, hold: 5, cap: t("Now we can start merging. In each pair, we compare the two numbers, and the smaller one moves up first.", "Seuraavaksi osat lomitetaan. Jokaisessa parissa verrataan kahta lukua, ja pienempi siirtyy ylös ensin.") });
        merge(1, 0, words(NEXT));
        merge(1, 4, words(t("The other two parts are merged in the same way.", "Kaksi muuta osaa lomitetaan samalla tavalla.")));
        merge(0, 0, words(LAST));
      } else {
        const HALF = t("Every call divides its part, sorts the left half and then the right half.", "Jokainen kutsu jakaa oman osansa, järjestää vasemman puoliskon ja sitten oikean puoliskon."), PAIR = t("Once both halves of a part are in order, they are merged.", "Kun osan molemmat puoliskot ovat järjestyksessä, ne lomitetaan.");
        (function sort(r, first) {
          divide(r, first, size(r), r === 0 ? t("In the code, the left half is sorted completely before we begin with the right half.", "Koodi järjestää vasemman puoliskon kokonaan, ennen kuin se siirtyy oikeaan puoliskoon.") : r === 1 && first ? t("With the left half in order, we can turn to the right half.", "Vasen puolisko on nyt järjestyksessä, joten seuraavaksi on oikean puoliskon vuoro.") : HALF, r === 0 || (r === 1 && first) ? 4 : 2);
          if (r < 2) { sort(r + 1, first); sort(r + 1, first + size(r) / 2); }
          if (r === 2) { const steps = merge(2, first, null, true); snap({ steps, quick: true, hold: 2, cap: PAIR }); } else merge(r, first, words(r ? PAIR : LAST));
        })(0, 0);
      }
      snap({ end: true, cap: order === "levels" ? t(`On each of the ${nb("log₂ 8 = 3")} levels with merges, all 8 numbers moved up once. This is how we arrive at a running time of **${nb("O(n log n)")}**.`, `Lista on järjestyksessä. Lomituksia tehtiin ${nb("log₂ 8 = 3")} tasolla, ja jokaisella tasolla kaikki 8 lukua siirtyivät kerran ylös. Siksi aikaa kuluu **${nb("O(n log n)")}**.`)
        : t("The list is in order. We've seen exactly the same merges as level by level, only in a different order.", "Lista on järjestyksessä. Lomitukset ovat samat kuin taso kerrallaan edettäessä, ja vain niiden järjestys on toinen.") });
      return F;
    }

    function draw(f, instant) {
      const L = [], steps = f.steps || [], now = steps[steps.length - 1], busy = f.into, v = (id) => (list[id] - 1) / 8, here = new Set(f.at.map(([r, p]) => `${r}-${p}`));
      // The parts. A part is turquoise when it's in order, and blue while something is merged into it.
      range(4, (r) => range(1 << r, (k) => {
        const first = k * size(r), key = `${r}-${first}`, full = range(size(r), (q) => here.has(`${r}-${first + q}`)).some(Boolean), cls = f.end && r === 0 ? "is-ok" : key === busy ? "is-cur" : f.ready.has(key) ? "is-done" : "";
        L.push({ k: `q${key}`, t: "area", x: X(r, first) - W / 2 - 7, y: Y(r) - 27, w: size(r) * STEP - STEP + W + 14, h: 54, r: 14, c: `${cls} is-soft`, o: full || key === busy ? 1 : 0.6 });
      }));
      for (const [r, p, id] of f.left) if (!here.has(`${r}-${p}`)) L.push({ k: `t${r}-${p}`, t: "cell", x: X(r, p), y: Y(r), w: W, h: 40, r: 9, c: "is-c0", tone: ramp(v(id)), s: f.names[id], f: 17, g: 0, z: 0, o: f.end ? 0.62 : 0.45 });
      // The two numbers that are compared, and the indexes a and b.
      steps.forEach((q) => { if (q.both) L.push({ k: `l${q.row}-${f.quick ? q.a : ""}`, t: "line", x: X(q.row, q.a), y: Y(q.row) - 24, x2: X(q.row, q.b), y2: Y(q.row) - 24, q: [(X(q.row, q.a) + X(q.row, q.b)) / 2, Y(q.row) - 50], c: "is-cur is-bold" }); });
      if (now && !f.quick) for (const name of ["a", "b"]) if (now[name] != null) L.push({ k: `p${name}`, t: "text", x: X(now.row, now[name]), y: Y(now.row) + 45, s: name, f: 14, c: "is-code is-cur" }, { k: `p${name}a`, t: "line", x: X(now.row, now[name]), y: Y(now.row) + 38, x2: X(now.row, now[name]), y2: Y(now.row) + 26, head: 6, c: "is-cur" });
      const flying = steps.map((q) => q.win);
      f.at.forEach(([r, p], id) => {
        const k = flying.indexOf(id), fly = k >= 0, front = now && !f.quick && !fly && now.both && r === now.row && (p === now.a || p === now.b);
        L.push({ k: `e${id}`, t: "cell", x: X(r, p), y: Y(r), w: W, h: 40, r: 9, v: v(id), s: f.names[id], f: 17, g: fly && !f.quick ? 0.3 : front ? 0.15 : 0, z: fly ? 0.8 : front ? 0.5 : 0.22, delay: !fly ? 0 : f.quick ? 0.35 + 0.35 * (k % 2) : now.both ? 0.32 : 0.05, hop: fly ? 10 : 0 });
      });
      // On each level, all numbers move once.
      L.push({ k: "hc", t: "text", x: 712, y: 7, s: t("comparisons", "vertailuja"), f: 12.5 }, { k: "hm", t: "text", x: 800, y: 7, s: t("moves", "siirtoja"), f: 12.5 });
      range(3, (r) => L.push({ k: `nc${r}`, t: "text", x: 712, y: Y(r), s: f.comps[r], f: 19, c: f.comps[r] ? "is-num" : "is-tick" }, { k: `nm${r}`, t: "text", x: 800, y: Y(r), s: f.moves[r], f: 19, c: f.moves[r] === N ? "is-num is-done" : f.moves[r] ? "is-num" : "is-tick" }));
      board.draw(L, instant);
      board.follow(now && !f.quick ? X(now.row - 1, f.at[now.win][1]) : 330, instant);
      const sum = (q) => q.reduce((x, y) => x + y, 0);
      show([[t("comparisons in total", "vertailuja yhteensä"), sum(f.comps)], [t("moves in total", "siirtoja yhteensä"), sum(f.moves)]]);
      program.set(...(now ? (f.quick ? ["if", "left", "right"] : ["if", now.side]) : []));
      ui.setCaption(f.cap);
    }

    player = film(fig, frames(), 620, draw);
    const T = tools(ui);
    T.toggle(t("Order", "Järjestys"), [["levels", t("Level by level", "Taso kerrallaan")], ["calls", t("As in the code", "Kuten koodissa")]], "levels", (key) => { order = key; replay(player, frames()); });
    T.button(t("Other numbers", "Muut luvut"), () => {
      const random = rng(100 + seed++);
      do list = range(N, () => 1 + Math.floor(9 * random())); while (new Set(list).size !== 7);      // two of the numbers are equal
      replay(player, frames());
    });
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- quicksort
     The first partition goes round by round, and the bar below the columns shows its four zones. After this, each step is one
     level of the recursion: all of its parts are divided, and they become the next row below. */
  V.register("quicksort", (fig) => {
    const ui = V.frame(fig, { title: t("Dividing a list with a pivot", "Miten jakoalkio jakaa listan?"), split: true });
    const W = 840, board = new Board(ui, W, 302, { min: 620 }), show = fig.clientWidth < 560 ? facts(ui.stage) : null;
    const program = new Program(ui, {
      cpp: `
while (i < greater) {  §while
    if (items[i] < pivot) {  §less
        std::swap(items[i], items[less]);  §less
        less += 1;  §less
        i += 1;  §less
    } else if (items[i] > pivot) {  §greater
        greater -= 1;  §greater
        std::swap(items[i], items[greater]);  §greater
    } else {  §equal
        i += 1;  §equal
    }
}`,
      python: `
while i < greater:  §while
    if items[i] < pivot:  §less
        items[i], items[less] = items[less], items[i]  §less
        less += 1  §less
        i += 1  §less
    elif items[i] > pivot:  §greater
        greater -= 1  §greater
        items[i], items[greater] = items[greater], items[i]  §greater
    else:  §equal
        i += 1  §equal`,
    });
    const LEFT = 34, WIDE = 704, BASE = 140, BAR = 171, ROWS = 194, DEEP = 106;
    const TONE = { less: "is-c5", equal: "is-done", open: "", greater: "is-c0" }, NAME = { less: t("smaller", "pienemmät"), equal: t("equal", "samat"), open: t("not looked at yet", "ei vielä käsitelty"), greater: t("larger", "suuremmat") }, ROOM = { less: t(56, 76), equal: t(42, 50), open: t(106, 118), greater: t(48, 78) };
    let n = 16, kind = "random", rule = "random", mine = null, seed = 16, run = null, player = null;

    const make = () => {
      const few = n < 50 ? [4, 9, 14] : [30, 70, 110, 150, 190], random = rng(seed), up = range(n, (i) => i + 1);
      return { random: () => shuffle(up, random), sorted: () => up, opposite: () => up.reverse(), few: () => up.map(() => few[Math.floor(random() * few.length)]) }[kind]();
    };
    let list = make();

    // Quicksort as in the chapter. It writes down each part: its level, its pivot, and the three zones at the end.
    function sort() {
      const items = list.map((v, id) => ({ v, id })), parts = [], random = rng(seed - 1);
      const change = (i, j) => { [items[i], items[j]] = [items[j], items[i]]; };
      (function quicksort(first, last, level) {
        if (first === last) return;
        const part = { level, first, last, less: first, greater: last, count: 0, rounds: [] };
        parts.push(part);
        if (last - first > 1) {
          const free = first + Math.floor(random() * (last - first)), at = level === 0 && mine != null ? mine : rule === "first" ? first : free, pivot = items[at];
          let less = first, greater = last, i = first;
          while (i < greater) {
            const x = items[i];
            let zone = "equal";
            part.count += 1;
            if (x.v < pivot.v) { change(i, less); less += 1; i += 1; zone = "less"; }
            else {
              part.count += 1;
              if (x.v > pivot.v) { greater -= 1; change(i, greater); zone = "greater"; } else i += 1;
            }
            if (level === 0) part.rounds.push({ x, zone, less, i, greater, count: part.count, items: [...items] });
          }
          Object.assign(part, { pivot, less, greater });
        }
        part.after = items.slice(first, last);
        quicksort(first, part.less, level + 1);
        quicksort(part.greater, last, level + 1);
      })(0, n, 0);
      return { parts, levels: Math.max(...parts.map((q) => q.level)) + 1, comparisons: parts.reduce((sum, q) => sum + q.count, 0) };
    }

    function frames() {
      run = sort();
      const { parts, levels, comparisons } = run, [top] = parts, p = top.pivot.v, F = [], seen = {}, items = list.map((v, id) => ({ v, id })), long = n > 50;
      const LINE = t(" We compare every element with it, using the dashed line at its height.", " Viiva näyttää sen korkeuden, ja jokaista alkiota verrataan siihen.");
      F.push({ items: [...items], zones: { less: 0, i: 0, greater: n }, marks: true, level: 0, count: 0, hold: 6, cap: (mine != null ? t(`You chose the ${p} as the **pivot**.`, `Valitsit alkion ${p} **jakoalkioksi** (pivot).`) : rule === "first" ? t(`We take the first element as the **pivot**. Here it's the ${p}.`, `Ensimmäinen alkio on **jakoalkio** (pivot), joten tässä se on ${p}.`) : t(`The **pivot** is chosen at random. Here it's the ${p}.`, `Yksi alkio valitaan satunnaisesti **jakoalkioksi** (pivot). Tässä se on ${p}.`)) + LINE });
      const COMMON = t("In every round, the element at `i` goes to its zone, which leaves us with one element less to look at.", "Jokaisella kierroksella kohdassa `i` oleva alkio siirtyy omaan osaansa, ja vielä käsittelemätön osa lyhenee.");
      top.rounds.forEach((q, k) => {
        const own = !seen[q.zone] && { less: t(`The ${q.x.v} is smaller than the pivot. It goes to the zone on the left, which is now one element longer.`, `${q.x.v} on pienempi kuin jakoalkio, joten se siirtyy vasemmanpuoleiseen osaan. Osa on nyt yhden alkion pidempi.`),
          greater: t(`The ${q.x.v} is larger than the pivot and swaps places with the last element that we haven't looked at. Since this brings a new element to \`i\`, the index stays where it is.`, `${q.x.v} on suurempi kuin jakoalkio, joten se vaihtaa paikkaa viimeisen vielä käsittelemättömän alkion kanssa. Kohdassa \`i\` on nyt uusi alkio, joten \`i\` pysyy paikallaan.`),
          equal: t(`The ${q.x.v} is equal to the pivot. It can stay where it is, and \`i\` moves on.`, `${q.x.v} on yhtä suuri kuin jakoalkio. Se pysyy paikallaan, ja \`i\` siirtyy eteenpäin.`) }[q.zone];
        if (long && k % 14 && k < n - 1) return;
        seen[q.zone] = true;
        F.push({ items: q.items, zones: q, marks: k < n - 1, now: long ? null : q.x.id, line: q.zone, level: 0, count: q.count, hold: long ? 0.8 : own ? { less: 5, greater: 7, equal: 4.4 }[q.zone] : k < 6 ? 1.3 : 0.9, cap: (!long && own) || COMMON });
      });
      const same = top.greater - top.less, state = [...top.after];
      F.push({ items: [...state], zones: top, split: true, level: 0, count: top.count, hold: 6, cap: t(`We've looked at all of the elements. ${same > 1 ? `The ${same} turquoise ones are now in their **final places**` : "The pivot is now in its **final place**"}, with smaller elements to the left and larger ones to the right.`, `Käsittelemätöntä osaa ei enää ole. ${same > 1 ? `${same} turkoosia alkiota ovat` : "Jakoalkio on"} nyt **lopullisella paikallaan**, koska kaikki vasemmalla olevat ovat pienempiä ja kaikki oikealla olevat suurempia.`) });
      let count = top.count, steps = 0;
      const jumps = levels > 24 ? new Set([1, 2, 3, 4, 6, 9, 13, 18, 25, 35, 50, 70, 95, 125, 160, levels - 1]) : null;
      for (let level = 1; level < levels; level++) {
        for (const q of parts) if (q.level === level) { q.after.forEach((x, i) => { state[q.first + i] = x; }); count += q.count; }
        if (jumps && !jumps.has(level)) continue;
        steps += 1;
        F.push({ items: [...state], level, count, hold: steps === 1 ? 5.4 : steps === 2 ? 4 : long ? 1 : 1.4, cap: steps === 1 ? t("The two outer zones are sorted in the same way. Each of them gets a pivot of its own, and the next row shows how it's divided.", "Kaksi uloimpaa osaa järjestetään samalla tavalla. Kumpikin saa oman jakoalkionsa, ja niistä tulee seuraava rivi.") : t("Every part with more than one element is divided again. The code deals with these parts one after the other, whereas we show each level in a single step.", "Jokainen osa, jossa on enemmän kuin yksi alkio, jaetaan uudelleen. Koodi käsittelee osat yksi kerrallaan, mutta tässä näytetään jokainen taso yhdellä askeleella.") });
      }
      const ROWS_ = plural(levels, t("level", "taso"), t("levels", "tasoa")), few = new Set(list).size;
      F.push({ items: [...state], end: true, level: levels - 1, count: comparisons, cap: mine != null ? t(`Your pivot had ${top.less} smaller and ${n - top.greater} larger elements. The whole sort took **${ROWS_}**.`, `Valitsemaasi jakoalkiota pienempiä alkioita oli ${top.less} ja suurempia ${n - top.greater}. Koko järjestämiseen tarvittiin **${ROWS_}**.`)
        : kind === "few" ? t(`There are only ${few} different values here, and all elements equal to a pivot are done at once. The sort therefore takes only **${ROWS_}**.`, `Erilaisia arvoja on vain ${few}, ja kaikki jakoalkion kanssa yhtä suuret alkiot tulevat valmiiksi kerralla. Siksi tasoja on vain **${levels}**.`)
        : rule === "first" && kind === "opposite" ? t(`Here the first element is always the largest one, which leaves one side empty every time. We end up with **${ROWS_}**, as many as there are elements.`, `Tässä ensimmäinen alkio on aina suurin, joten toinen puoli jää joka kerta tyhjäksi. Tasoja on **${levels}** eli yhtä monta kuin alkioita.`)
          : rule === "first" && kind === "sorted" ? t(`In a sorted list, the first element is a bad pivot, since almost all of the others are larger. With **${ROWS_}**, there are far more comparisons than for random pivots.`, `Järjestetyssä listassa ensimmäinen alkio on huono jakoalkio, koska melkein kaikki muut ovat suurempia. Tasoja on **${levels}**, ja vertailujen määrä kasvaa paljon nopeammin kuin satunnaisilla jakoalkioilla.`)
            : rule === "first" ? t(`The list is in order after **${ROWS_}**. As long as the list is random, the first element is as good a pivot as any other.`, `Lista on järjestyksessä, ja tasoja tarvittiin **${levels}**. Satunnaisessa listassa ensimmäinen alkio on yhtä hyvä jakoalkio kuin mikä tahansa muu.`)
              : t(`The list is in order after **${ROWS_}**. A random pivot is rarely the smallest or the largest element, so the parts quickly get short.`, `Lista on järjestyksessä, ja tasoja tarvittiin **${levels}**. Satunnainen jakoalkio on harvoin pienin tai suurin, joten osat lyhenevät nopeasti.`) });
      return F;
    }

    function draw(f, instant) {
      const { parts, levels } = run, L = [], P = WIDE / n, X = (i) => LEFT + P * (i + 0.5), edge = (i) => LEFT + P * i, small = n <= 50, w = small ? P * 0.76 : P - 0.8, tall = (v) => 18 + (v / n) * 98, z = f.zones, zone = [];
      const line = (k, first, last, v) => L.push({ k: `v${k}`, t: "line", x: edge(first) - (small ? 5 : 0), y: BASE - tall(v), x2: edge(last) + (small ? 5 : 0), y2: BASE - tall(v), c: "is-done is-dash", o: f.end ? 0 : 1 });
      // The zone of each place in the list, and one line for each pivot.
      if (z) range(n, (i) => { zone[i] = i < z.less ? "less" : i < (f.split ? z.greater : z.i) ? "equal" : i < z.greater ? "open" : "greater"; });
      else for (const q of parts) if (q.level <= f.level) range(q.last - q.first, (i) => { zone[q.first + i] = f.end || (q.first + i >= q.less && q.first + i < q.greater) ? "equal" : q.first + i < q.less ? "less" : "greater"; });
      if (z) {
        line("0-0", 0, n, parts[0].pivot.v);
        L.push({ k: "pv", t: "text", x: edge(n) + 11, y: BASE - tall(parts[0].pivot.v), s: `pivot ${parts[0].pivot.v}`, a: "start", f: 13, c: "is-code is-done" });
      } else if (!f.end) for (const q of parts) if (q.level === f.level && q.pivot) line(`${q.level}-${q.first}`, q.first, q.last, q.pivot.v);
      L.push({ k: "base", t: "line", x: edge(0), y: BASE + 1, x2: edge(n), y2: BASE + 1, c: "is-axis" });
      f.items.forEach(({ v, id }, i) => {
        const now = id === f.now, h = tall(v), c = TONE[zone[i]], hot = f.marks && !f.line && id === parts[0].pivot.id;
        L.push({ k: `e${id}`, t: "cell", x: X(i), y: BASE - h / 2, w, h, r: small ? 6 : 0.8, s: small ? v : "", f: 13, c: `is-pick ${hot ? "is-done" : c || (small ? "" : "is-c7")}${c || !small ? " is-f" : ""}`, o: c || small || hot ? 1 : 0.55, g: now ? 0.3 : 0, z: now ? 0.8 : 0.18, hop: now ? 20 : 0, say: t(`the element ${v}`, `alkio ${v}`) });
      });
      if (small) range(n, (i) => L.push({ k: `x${i}`, t: "text", x: X(i), y: BASE + 12, s: i, f: 10.5, c: "is-tick" }));
      // The bar with the zones of the first partition. Each further row has the parts of one level.
      const block = (k, a, b, y, h, name, more = {}) => { if (b > a) L.push({ k: `b${k}`, t: small ? "cell" : "area", ...(small ? { x: (edge(a) + edge(b)) / 2, y } : { x: edge(a), y: y - h / 2 }), w: P * (b - a) - Math.min(3, P * 0.4), h, r: Math.min(5, h / 3), c: `${TONE[name]}${TONE[name] ? (small ? " is-f" : " bd-solid") : ""}`, g: 0, z: 0.12, ...more }); };
      const pitch = Math.min(19, DEEP / Math.max(1, levels - 1)), jump = Math.max(1, Math.ceil(levels / 56)), high = Math.max(1.6, jump * pitch - Math.min(4, pitch * 0.3));
      const zones = z || { less: parts[0].less, i: parts[0].greater, greater: parts[0].greater };
      const cuts = [["less", 0, zones.less], ["equal", zones.less, f.split || !z ? zones.greater : zones.i], ["open", f.split || !z ? zones.greater : zones.i, zones.greater], ["greater", zones.greater, n]];
      for (const [name, a, b] of cuts) {
        block(`0-${name}`, a, b, BAR, 18, name, { start: small ? [edge(name === "greater" ? b : a), BAR, 0, 18] : undefined });
        if (P * (b - a) > ROOM[name]) L.push({ k: `bn${name}`, t: "text", x: (edge(a) + edge(b)) / 2 - 1.5, y: BAR, s: NAME[name], f: 12, c: TONE[name] ? "is-on-fill" : "" });
      }
      const rows = f.level + (f.split || (!z && f.level + 1 < levels) ? 1 : 0);
      for (const q of parts) {
        if (!q.level || q.level > rows || q.level % jump) continue;
        const y = ROWS + (q.level - 0.5) * pitch - 2, id = `${q.level}-${q.first}`;
        if (q.level > f.level && !f.end) block(`${id}open`, q.first, q.last, y, high, "open");
        else if (!q.pivot) block(`${id}equal`, q.first, q.last, y, high, "equal");
        else { block(`${id}less`, q.first, q.less, y, high, "less"); block(`${id}equal`, q.less, q.greater, y, high, "equal"); block(`${id}greater`, q.greater, q.last, y, high, "greater"); }
      }
      const gap = Math.max(1, Math.ceil(13 / pitch));
      range(levels, (r) => { if (r === 0 || (r <= rows && (r + 1) % gap === 0)) L.push({ k: `r${r}`, t: "text", x: LEFT - 9, y: r ? ROWS + (r - 0.5) * pitch - 2 : BAR, s: r + 1, a: "end", f: 11, c: "is-tick" }); });
      // The three indexes of the loop.
      if (f.marks && small) for (const [name, i] of [["less", z.less], ["i", z.i], ["greater", z.greater]]) {
        const side = z.less === z.i && name !== "greater" ? (name === "i" ? 11 : -13) : 0, x = X(i) + side, last = name === "greater" && i === n;
        L.push({ k: `m${name}`, t: "text", x: last ? edge(n) + 18 : x, y: BAR + 36, s: name, f: 13, c: `is-code${name === "i" ? " is-cur" : ""}` }, { k: `m${name}a`, t: "line", x: last ? edge(n) + 9 : x, y: BAR + 27, x2: last ? edge(n) + 9 : x, y2: BAR + 13, head: 7, c: name === "i" ? "is-cur" : "" });
      }
      const numbers = [[t("comparisons", "vertailuja"), comma(f.count)], [t("levels", "tasoja"), f.level + 1]];
      if (show) show(numbers); else numbers.forEach(([name, value], q) => L.push({ k: `nt${q}`, t: "text", x: 792, y: 226 + 46 * q, s: name, f: 12.5 }, { k: `nn${q}`, t: "text", x: 792, y: 245 + 46 * q, s: value, f: 20, c: "is-num" }));
      board.draw(L, instant);
      board.follow(f.marks ? X(f.line ? z.i : f.items.findIndex((q) => q.id === parts[0].pivot.id)) : W / 2, instant);
      program.set(...(f.split ? ["while"] : f.line ? [f.line] : []));
      ui.setCaption(f.cap);
    }

    player = film(fig, frames(), 620, draw);
    const T = tools(ui), again = () => { list = make(); mine = null; replay(player, frames()); };
    T.toggle(t("Pivot", "Jakoalkio"), [["random", t("random", "satunnainen")], ["first", t("first element", "ensimmäinen")]], "random", (key) => { rule = key; mine = null; replay(player, frames()); });
    T.toggle(t("List", "Lista"), [["random", t("random", "satunnainen")], ["sorted", t("sorted", "järjestetty")], ["opposite", t("opposite order", "käänteinen")], ["few", t("few different", "vain muutama eri arvo")]], "random", (key) => { kind = key; again(); });
    T.toggle(t("Elements", "Alkioita"), [[16, "16"], [200, "200"]], 16, (size) => { n = size; again(); });
    // A click on a column makes it the pivot of the first partition.
    board.pick((key) => { mine = +key.slice(1); replay(player, frames()); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- sort-tree
     All six orders of three cards start at the top of the tree. Each comparison sends them down to two sides, until each
     order has its own leaf. The order of the present cards is bright, and the ones that it can't be are grey.
     The second view counts the comparisons of the sorts of this chapter, next to the limit log₂(n!). */
  V.register("sort-tree", (fig) => {
    const ui = V.frame(fig, { title: t("Sorting three cards with comparisons", "Montako vertailua järjestäminen vaatii?") });
    const W = 860, board = new Board(ui, W, 344, { min: 640 });
    // Insertion sort for three cards. It writes down which two cards it compares, and whether the first one is smaller.
    const questions = (order) => {
      const items = order.map((v, who) => ({ v, who })), out = [];
      for (let i = 1; i < 3; i++) {
        for (let j = i; j > 0; j--) {
          const [x, y] = [items[j - 1], items[j]];
          out.push({ who: [x.who, y.who], yes: x.v < y.v });
          if (x.v < y.v) break;
          [items[j - 1], items[j]] = [y, x];
        }
      }
      return out;
    };
    const ORDERS = [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]].map((cards) => { const asked = questions(cards); return { cards, asked, path: asked.map((q) => (q.yes ? "0" : "1")).join("") }; }).sort((a, b) => (a.path < b.path ? -1 : 1));
    const NODES = new Map(), NAMES = ["a", "b", "c"], levelY = (d) => 98 + 74 * d;
    (function place(path) {        // a node is in the middle above its two children
      const own = ORDERS.filter((q) => q.path.startsWith(path));
      const x = own.length === 1 ? 80 + 140 * ORDERS.indexOf(own[0]) : (place(`${path}0`) + place(`${path}1`)) / 2;
      NODES.set(path, { x, y: levelY(path.length), own, who: own.length > 1 ? own[0].asked[path.length].who : null });
      return x;
    })("");
    const ROOT = NODES.get("").x, cardX = (i) => ROOT + 86 * (i - 1), same = (x, y) => x.every((v, i) => v === y[i]);
    let cards = [2, 3, 1], view = "tree", n = 1000, player = null, seed = 1, held = null, shuffler = null, slider = null;

    /* ---- the tree */
    function treeFilm() {
      const now = ORDERS.find((q) => same(q.cards, cards)), F = [], left = (s) => ORDERS.filter((q) => q.path.startsWith(now.path.slice(0, s))).length;
      F.push({ s: 0, hold: 3.4, cap: t("Three cards have the numbers 1, 2 and 3 in some order. Before the first comparison, all **six orders** are still possible.", "Kolmessa kortissa on luvut 1, 2 ja 3 jossakin järjestyksessä. Ennen ensimmäistä vertailua kaikki **kuusi järjestystä** ovat mahdollisia.") });
      now.asked.forEach(({ who: [x, y], yes }, s) => {
        const [p, q] = [NAMES[x], NAMES[y]];
        F.push({ s, ask: [x, y], hold: 1.8, cap: t(`Is \`${p}\` smaller than \`${q}\`? The answer will rule out some of the orders.`, `Algoritmi vertaa kortteja \`${p}\` ja \`${q}\`.`) });
        const more = left(s + 1), gone = left(s) - more;
        F.push({ s: s + 1, hold: s ? 2.6 : 4, cap: t(`The answer is **${yes ? "yes" : "no"}**, because the ${cards[x]} is ${yes ? "smaller" : "larger"} than the ${cards[y]}. `, `${cards[x]} on ${yes ? "pienempi" : "suurempi"} kuin ${cards[y]}, joten vastaus on **${yes ? "kyllä" : "ei"}**. `) + (more > 1 ? t(`This leaves us with ${more} possible orders.`, `Mahdollisia järjestyksiä on vielä ${more}, ja ${gone} karsiutui pois.`) : t("This leaves us with a single order.", "Jäljellä on vain yksi järjestys.")) });
      });
      const k = now.asked.length;
      F.push({ s: 3, end: true, cap: k === 2 ? t("This time, **2 comparisons** were enough. But two answers can only tell four cases apart. With six orders, some of them need a third comparison.", "Tällä kertaa **2 vertailua** riitti. Kahdella vastauksella on kuitenkin vain neljä eri tulosta, ja järjestyksiä on kuusi. Siksi osa järjestyksistä vaatii kolmannen vertailun.")
        : t("This order took **3 comparisons**. Two would never be enough for all of them, since two answers can only tell four cases apart.", "Jokaisella järjestyksellä on oma lehtensä, ja tähän päästiin **3 vertailulla**. Kaksi ei riitä kaikille, koska kahdella vastauksella on vain neljä eri tulosta.") });
      return F;
    }

    function drawTree(f, instant) {
      const now = ORDERS.find((q) => same(q.cards, cards)), L = [], s = Math.min(f.s, now.path.length), path = now.path.slice(0, s), alive = ORDERS.filter((q) => q.path.startsWith(path)), hot = f.ask || [];
      L.push({ k: "ct", t: "text", x: 24, y: 22, s: t("comparisons", "vertailuja"), a: "start", f: 13 }, { k: "cn", t: "text", x: 24, y: 48, s, a: "start", f: 26, c: "is-num" });
      L.push({ k: "ot", t: "text", x: W - 24, y: 22, s: t("possible orders", "mahdollisia järjestyksiä"), a: "end", f: 13 }, { k: "on", t: "text", x: W - 24, y: 48, s: alive.length, a: "end", f: 26, c: `is-num ${alive.length === 1 ? "is-ok" : ""}` });
      for (const [key, q] of NODES) {
        if (!key) continue;
        const up = NODES.get(key.slice(0, -1)), side = q.x < up.x ? -1 : 1, on = path.startsWith(key), last = on && key === path, yes = key.endsWith("0");
        L.push({ k: `g${key}`, t: "line", x: up.x + side * 47, y: up.y, x2: q.x, y2: q.y - (q.who ? 16 : 20), q: [q.x, up.y], c: on ? (last && alive.length === 1 ? "is-ok is-bold" : "is-cur is-bold") : "", o: on ? 1 : 0.55 });
        L.push({ k: `y${key}`, t: "text", x: key.length === 1 ? (up.x + side * 47 + q.x) / 2 + side * 6 : up.x + side * (key.length === 2 ? 74 : t(64, 68)), y: up.y - 11, s: yes ? t("yes", "kyllä") : t("no", "ei"), f: 12.5, c: on ? (last && alive.length === 1 ? "is-ok" : "is-cur") : "" });
      }
      for (const [key, q] of NODES) if (q.who) {
        const asks = f.ask && key === path, on = path.startsWith(key) && (key !== path || asks || alive.length > 1);
        L.push({ k: `q${key}`, t: "cell", x: q.x, y: q.y, w: 90, h: 28, r: 14, s: `${NAMES[q.who[0]]} < ${NAMES[q.who[1]]} ?`, f: 14.5, c: `${on ? "is-cur" : ""}${asks ? " is-f" : ""}`, g: asks ? 0.3 : 0, z: asks ? 0.6 : 0.15, o: on || !s ? 1 : 0.6 });
      }
      // The six orders. All of them move, and each one ends in its own leaf.
      ORDERS.forEach((q, i) => {
        const leaf = NODES.get(q.path), here = f.s >= q.path.length, mine = here && q === now;
        L.push({ k: `f${i}`, t: "area", x: leaf.x - 50, y: leaf.y - 18, w: 100, h: 40, r: 12, c: mine ? "is-ok" : "is-soft", o: mine ? 1 : here ? 0.8 : 0.5 });
      });
      ORDERS.forEach((q, i) => {
        const at = q.path.slice(0, f.s), node = NODES.get(at), leaf = !node.who, ok = q.path.startsWith(path), size = leaf ? 27 : 15, step = leaf ? 29 : 16.4, at0 = node.own.indexOf(q);
        const x = leaf ? node.x : node.x + (at0 - (node.own.length - 1) / 2) * 54, y = leaf ? node.y + 2 : node.y + 28;
        q.cards.forEach((v, j) => L.push({ k: `o${i}-${j}`, t: "cell", x: x + (j - 1) * step, y, w: size, h: size, r: leaf ? 7 : 4, s: v, f: leaf ? 14.5 : 11, ...(ok ? { v: (v - 1) / 2 } : { c: "is-c7" }), g: ok && leaf ? 0.12 : 0, z: ok ? 0.3 : 0.05, o: ok ? 1 : 0.5, delay: 0.03 * at0 }));
        if (leaf) L.push({ k: `F${i}`, t: "area", x: x - 50, y: y - 20, w: 100, h: 40, r: 12, c: "is-soft is-pick", o: 0.01, say: t(`the order ${q.cards.join(", ")}`, `järjestys ${q.cards.join(", ")}`) });
      });
      // The cards. The two that are compared are lifted, and an arc connects them.
      if (hot.length) { const [x1, x2] = hot.map(cardX); L.push({ k: "arc", t: "line", x: x1, y: 65, x2, y2: 65, q: [(x1 + x2) / 2, 65 + 0.1 * Math.abs(x2 - x1)], c: "is-cur is-bold" }); }
      cards.forEach((v, i) => {
        const on = hot.includes(i);
        L.push({ k: `n${i}`, t: "text", x: cardX(i), y: 9, s: NAMES[i], f: 14.5, c: `is-code${on ? " is-cur" : ""}` });
        L.push({ k: `card${v}`, t: "cell", x: held && held.v === v ? held.x : cardX(i), y: on ? 39 : 42, w: 62, h: 42, r: 10, v: (v - 1) / 2, s: v, f: 21, c: "is-grab", g: on || (held && held.v === v) ? 0.3 : 0.05, z: on || (held && held.v === v) ? 0.9 : 0.4, say: t(`card ${NAMES[i]}, the number ${v}`, `kortti ${NAMES[i]}, luku ${v}`) });
      });
      board.draw(L, instant);
      board.follow(f.ask || !f.s ? ROOT : NODES.get(path).x, instant);
      ui.setCaption(f.cap);
    }

    /* ---- the count for longer lists */
    const factorial = [0];         // log₂(n!)
    for (let i = 1; i <= 1000; i++) factorial.push(factorial[i - 1] + Math.log2(i));
    const COUNT = {
      merge(a) {
        let c = 0;
        const sort = (q) => {
          if (q.length <= 1) return q;
          const half = q.length >> 1, x = sort(q.slice(0, half)), y = sort(q.slice(half)), out = [];
          let i = 0, j = 0;
          while (out.length < q.length) out.push(j === y.length || (i < x.length && (c += 1, x[i] <= y[j])) ? x[i++] : y[j++]);
          return out;
        };
        sort(a);
        return c;
      },
      quick(a) {
        const items = [...a], random = rng(a.length);
        let c = 0;
        const change = (i, j) => { const q = items[i]; items[i] = items[j]; items[j] = q; };
        (function sort(first, last) {
          if (last - first <= 1) return;
          const pivot = items[first + Math.floor(random() * (last - first))];
          let less = first, greater = last, i = first;
          while (i < greater) { c += 1; if (items[i] < pivot) change(i++, less++); else { c += 1; if (items[i] > pivot) change(i, --greater); else i += 1; } }
          sort(first, less); sort(greater, last);
        })(0, items.length);
        return c;
      },
      insertion(a) {
        const items = [...a];
        let c = 0;
        for (let i = 1; i < items.length; i++) for (let j = i; j > 0 && (c += 1, items[j - 1] > items[j]); j--) [items[j - 1], items[j]] = [items[j], items[j - 1]];
        return c;
      },
    };
    // The averages over random lists of the lengths 20, 40, … 1000. Each curve is counted when it is shown for the first time.
    // Quicksort needs more lists than the others for a smooth curve. The long lists of insertion sort are not in the picture.
    const SIZES = range(50, (i) => 20 * (i + 1)), LISTS = { merge: () => 8, quick: () => 40, insertion: (size) => (size > 300 ? 2 : 40) }, known = {};
    const counts = (key) => {
      if (!known[key]) {
        known[key] = SIZES.map((size) => {
          if (key === "limit") return factorial[size];
          if (key === "nlogn") return size * Math.log2(size);
          const random = rng(size), lists = LISTS[key](size);
          return range(lists, () => COUNT[key](shuffle(range(size), random))).reduce((x, y) => x + y) / lists;
        });
      }
      return known[key];
    };
    const SERIES = [["limit", t("the limit log₂(n!)", "raja log₂(n!)"), "is-bad"], ["merge", t("merge sort", "lomitusjärjestäminen"), "is-c1"], ["nlogn", "n log₂ n", "is-c7 is-dash"], ["quick", t("quicksort", "pikajärjestäminen"), "is-c0"], ["insertion", t("insertion sort", "lisäysjärjestäminen"), "is-c3"]];
    const PLOT = { x: 66, y: 34, w: 570, h: 262, top: 20000 };

    function chartFilm() {
      return [
        { shown: ["limit"], hold: 7, cap: t("A list with n elements has n! orders. With bad luck, a comparison rules out only half of them. A sort that compares therefore needs at least **log₂(n!)** comparisons in the worst case.", "Listalla, jossa on n alkiota, on n! järjestystä. Huonolla onnella vertailu karsii niistä vain puolet, joten pahimmassa tapauksessa jokainen vertaileva järjestäminen tarvitsee vähintään **log₂(n!)** vertailua.") },
        { shown: ["limit", "nlogn"], hold: 6, cap: t("The dashed line is n log₂ n. Since the limit grows at the same rate, no sort that only compares can work in O(n) time.", "Katkoviiva on n log₂ n. Raja kasvaa samaa vauhtia, joten mikään vain vertaileva järjestäminen ei toimi ajassa O(n).") },
        { shown: ["limit", "nlogn", "merge"], hold: 6, cap: t("Merge sort comes very close to this limit. Its curve shows the average number of comparisons for random lists.", "Lomitusjärjestäminen pääsee hyvin lähelle rajaa. Käyrä näyttää, montako vertailua se tarvitsi satunnaisille listoille keskimäärin.") },
        { shown: ["limit", "nlogn", "merge", "quick"], hold: 6, cap: t("Our quicksort compares every element that isn't smaller than the pivot **twice**, with `<` and with `>`. Since its parts aren't exact halves either, it needs about twice as many comparisons as merge sort.", "Pikajärjestäminen vertaa jakoalkioon **kahdesti** jokaista alkiota, joka ei ole sitä pienempi, ensin merkillä `<` ja sitten merkillä `>`. Osat eivät myöskään ole tarkkoja puoliskoja, joten vertailuja on noin kaksi kertaa niin paljon kuin lomitusjärjestämisessä.") },
        { shown: SERIES.map(([key]) => key), end: true },
      ];
    }
    function drawChart(f, instant) {
      const L = [], { x, y, w, h, top } = PLOT, at = SIZES.indexOf(n), axes = chart({ x, y, w, h, xs: [0, 1000], ys: [0, top], xt: [0, 200, 400, 600, 800, 1000].filter((v) => Math.abs(v - n) > 110), yt: [0, 5000, 10000, 15000, 20000], xf: comma, yf: comma, yname: t("comparisons", "vertailuja") });
      const line = (key) => {        // the places of a curve, up to the point where it leaves the picture
        const pts = [[axes.X(0), 0], ...counts(key).map((v, i) => [axes.X(SIZES[i]), v])], cut = pts.findIndex(([, v]) => v > top);
        if (cut > 0) { const [[ax, av], [bx, bv]] = [pts[cut - 1], pts[cut]]; pts.length = cut; pts.push([ax + ((bx - ax) * (top - av)) / (bv - av), top]); }
        return pts.map(([px, v]) => [px, axes.Y(v)]);
      };
      const limit = line("limit");
      L.push(...axes.shapes, { k: "under", t: "path", d: `M${limit.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join("L")}L${x + w} ${y + h}Z`, c: "is-fill is-bad" });
      L.push({ k: "undert", t: "text", x: x + w * (Math.abs(n - 790) < 120 ? 0.56 : 0.79), y: y + h - 32, s: t("out of reach", "tänne ei pääse"), f: 13, c: "is-bad" });
      SERIES.forEach(([key, name, c], i) => {
        if (!f.shown.includes(key)) return;
        const value = counts(key)[at], ty = 52 + 51 * i;
        L.push(...curve(`s${key}`, line(key), key === "nlogn" ? c : `${c} is-bold`));
        if (value <= top) L.push({ k: `d${key}`, t: "dot", x: axes.X(n), y: axes.Y(value), r: 6, c: `${c.split(" ")[0]} is-f`, g: 0.2, z: 0.5 });
        L.push({ k: `b${key}`, t: "area", x: 678, y: ty - 12, w: 4, h: 36, r: 2, c: `${c.split(" ")[0]} bd-solid` }, { k: `t${key}`, t: "text", x: 694, y: ty - 3, s: name, a: "start", f: 13 }, { k: `v${key}`, t: "text", x: 694, y: ty + 17, s: comma(Math.ceil(value)), a: "start", f: 19, c: "is-num" });
      });
      L.push({ k: "cut", t: "line", x: axes.X(n), y, x2: axes.X(n), y2: y + h, c: "is-cur", o: 0.8 }, { k: "nn", t: "cell", x: axes.X(n), y: y + h + 21, w: 88, h: 24, r: 12, s: `n = ${comma(n)}`, f: 13, c: "is-cur is-f is-grab", g: 0.1, z: 0.5, say: `n = ${n}` });
      board.draw(L, instant);
      board.follow(f.end ? W : 300, instant);
      const [limitN, mergeN, insertionN] = f.end ? ["limit", "merge", "insertion"].map((key) => counts(key)[at]) : [];
      ui.setCaption(f.cap || t(`For ${comma(n)} elements, the limit is at **${comma(Math.ceil(limitN))}** comparisons. On average, merge sort needed only ${fixed(100 * (mergeN / Math.ceil(limitN) - 1), 1)} % more than that, whereas insertion sort needed ${comma(insertionN)} in all.`, `Kun alkioita on ${comma(n)}, jokainen vertaileva järjestäminen tarvitsee pahimmassa tapauksessa vähintään **${comma(Math.ceil(limitN))}** vertailua. Lomitusjärjestäminen tarvitsi keskimäärin ${comma(mergeN)} eli vain ${fixed(100 * (mergeN / Math.ceil(limitN) - 1), 1)} % enemmän, ja lisäysjärjestäminen ${comma(insertionN)}.`));
    }

    /* ---- both */
    const frames = () => (view === "tree" ? treeFilm() : chartFilm()), last = () => swap(player, frames());
    player = film(fig, frames(), 900, (f, instant) => (view === "tree" ? drawTree : drawChart)(f, instant));
    const T = tools(ui), only = () => { shuffler.hidden = view !== "tree"; slider.input.parentNode.hidden = view === "tree"; };
    T.toggle("", [["tree", t("Three cards", "Kolme korttia")], ["chart", t("Longer lists", "Pidemmät listat")]], "tree", (key) => { view = key; held = null; only(); replay(player, frames()); });
    shuffler = T.button(t("Shuffle the cards", "Sekoita kortit"), () => { const old = cards; while (same(old, cards)) cards = shuffle([1, 2, 3], rng(seed++)); replay(player, frames()); }, "is-primary");
    const pickN = (value) => { n = 20 * Math.max(1, Math.min(50, Math.round(value / 20))); slider.set(n); if (view === "tree") return; player.touched = true; player.pause(); if (player.i < player.frames.length - 1) player.go(player.frames.length - 1); else drawChart(player.frames[player.i], false); };
    slider = T.slider(t("Length n", "Pituus n"), { min: 20, max: 1000, step: 20, value: 1000, format: comma }, pickN);
    only();
    // The cards can be dragged, and a click on a leaf puts them into this order.
    board.drag((key, x, y, phase) => {
      if (key === "nn") { pickN(((x - PLOT.x) / PLOT.w) * 1000); return; }
      const v = +key.slice(4), old = cards.indexOf(v), to = Math.max(0, Math.min(2, Math.round((x - ROOT) / 86) + 1));
      held = phase === "end" ? null : { v, x: Math.max(cardX(0) - 30, Math.min(cardX(2) + 30, x)) };
      if (to !== old) { cards = cards.filter((q) => q !== v); cards.splice(to, 0, v); }
      last();
    });
    board.pick((key) => { const q = ORDERS[+key.slice(1)]; if (q) { cards = [...q.cards]; last(); } });
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------------- binary-search
     The sorted list as rising columns, and x as a line at its height. The elements before `low` and the ones from `high` on
     have their own colours, and each step halves the open part between them. In a long list, one column stands for many
     elements, and the picture zooms into the open part until each element has its own column. */
  V.register("binary-search", (fig) => {
    const ui = V.frame(fig, { title: t("The first number that is at least x", "Missä on ensimmäinen luku, joka on vähintään x?"), split: true });
    const W = 840, board = new Board(ui, W, 286, { min: 620 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
int low = 0;  §start
int high = numbers.size();  §start
while (low < high) {  §while
    int middle = low + (high - low) / 2;  §middle
    if (numbers[middle] < x) {  §middle,less
        low = middle + 1;  §less
    } else {  §high
        high = middle;  §high
    }
}
return low;  §return`,
      python: `
low = 0  §start
high = len(numbers)  §start
while low < high:  §while
    middle = low + (high - low) // 2  §middle
    if numbers[middle] < x:  §middle,less
        low = middle + 1  §less
    else:  §high
        high = middle  §high
return low  §return`,
    });
    const LEFT = 50, WIDE = 668, BASE = 188, BAR = 219, VIEW = 32, STEPS = [0, 0, 2, 3, 4, 5, 7], LENGTHS = [5, 10, 20, 31, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000];
    let n = 31, numbers = null, x = 55, player = null, slider = null, again = 0;

    const make = () => { const random = rng(1319); let v = 1 + Math.floor(3 * random()); numbers = new Int32Array(n); for (let i = 0; i < n; i++) { numbers[i] = v; v += STEPS[Math.floor(random() * STEPS.length)]; } };
    make();

    // The search of the chapter. The view [from, to] is the part of the list that the picture shows. It never gets larger.
    function frames() {
      const F = [], long = n > 60, X = comma(x), seen = {};
      let low = 0, high = n, view = [0, n + 1], steps = 0;
      const zoom = () => {
        const size = Math.max(VIEW, 1.7 * (high - low));
        if (!long || size >= view[1] - view[0]) return;
        const from = Math.max(view[0], Math.min(view[1] - size, (low + high - size) / 2));
        view = size === VIEW ? [Math.round(from), Math.round(from) + size] : [from, from + size];
      };
      const add = (f) => F.push({ low, high, view, was: F.length ? F[F.length - 1].view : view, steps, ...f }), group = strideOf(view);
      add({ lines: ["start"], hold: 7, cap: long ? t(`This list has **${comma(n)} elements**, so each column stands for ${comma(group)} of them. We're looking for the first element that reaches the dashed line at x.`, `Listassa on **${comma(n)} alkiota**, joten yksi pylväs vastaa ${comma(group)} alkiota. Katkoviiva näyttää luvun x, ja etsimme ensimmäistä alkiota, joka yltää siihen.`)
        : t(`In a sorted list, the columns rise from left to right. We're looking for the first one that reaches the dashed line at x = ${X}.`, `Lista on järjestyksessä, joten pylväät nousevat. Katkoviiva näyttää luvun x = ${X}, ja etsimme ensimmäistä pylvästä, joka yltää siihen.`) });
      while (low < high) {
        const middle = low + ((high - low) >> 1), v = numbers[middle], less = v < x, slow = !long || steps < 2, left = high - low, V_ = comma(v), kind = less ? "less" : v === x && !long ? "same" : "high", first = !seen[kind];
        steps += 1; seen[kind] = true;
        add({ middle, lines: slow ? ["middle"] : ["middle", less ? "less" : "high"], hold: slow ? (first ? 6.5 : 3.4) : 1.6, cap: !slow ? t("The picture zooms in on the part that is left, which gets half as long with every step.", "Kuva tarkentuu jäljellä olevaan osaan, joka lyhenee joka askeleella puoleen.")
          : (left === 1 && steps > 1 ? t(`The last element is ${V_}. `, `Viimeinen alkio on ${V_}. `) : t(`The element in the middle is ${V_}. `, `Keskimmäinen alkio on ${V_}. `)) + (kind === "same" ? (first ? t("It's equal to x, but there might be another one before it, so the search goes on.", "Se on yhtä suuri kuin x, mutta sen edellä voi olla toinen samanlainen, joten hakua pitää jatkaa.") : t("It's equal to x.", "Se on yhtä suuri kuin x."))
            : less ? (first ? t("It's smaller than x, and so is everything to its left.", "Se on pienempi kuin x, joten myös kaikki sen vasemmalla puolella olevat alkiot ovat liian pieniä.") : t("It's smaller than x.", "Se on pienempi kuin x."))
              : first ? t("It's at least x, and so is everything to its right.", "Se on vähintään x, joten myös kaikki sen oikealla puolella olevat alkiot ovat vähintään x.") : t("It's at least x.", "Se on vähintään x.")) });
        if (less) low = middle + 1; else high = middle;
        zoom();
        const rest = high - low, rests = rest === 0 ? t("no element is left", "yhtään alkiota ei ole enää jäljellä") : rest === 1 ? t("one element is left", "jäljellä on yksi alkio") : t(`${comma(rest)} elements are left`, `jäljellä on ${comma(rest)} alkiota`);
        if (slow) add({ lines: [less ? "less" : "high"], hold: first ? 6 : 3.4, cap: (less ? t("We can move `low` to `middle + 1`", "Siksi `low` siirtyy kohtaan `middle + 1`") : t("We can move `high` to `middle`", "Siksi `high` siirtyy kohtaan `middle`")) + (long ? t(`. This single comparison has ruled out ${comma(left - rest)} elements.`, `. Yksi vertailu karsi ${comma(left - rest)} alkiota.`)
          : !first || kind === "same" ? t(`, and ${rests}.`, `, ja ${rests}.`) : less ? t(`. Everything before \`low\` is smaller than x, and ${rests}.`, `. Kaikki alkiot ennen kohtaa \`low\` ovat pienempiä kuin x, ja ${rests}.`) : t(`. Everything from \`high\` on is at least x, and ${rests}.`, `. Kaikki alkiot kohdasta \`high\` alkaen ovat vähintään x, ja ${rests}.`)) });
      }
      const S = plural(steps, t("step", "askel"), t("steps", "askelta"));
      add({ end: true, lines: ["return"], cap: low === n ? t(`After **${S}**, \`low\` and \`high\` have met at **${comma(n)}**, the length of the list. This means that all elements are smaller than ${X}.`, `Kun haku on tehnyt **${S}**, \`low\` ja \`high\` ovat samassa kohdassa **${comma(n)}**. Se on listan pituus, joten kaikki alkiot ovat pienempiä kuin ${X}.`)
        : long ? t(`After **${S}**, \`low\` and \`high\` have met at index **${comma(low)}**. The search has looked at only ${steps} of the ${comma(n)} elements.`, `Kun haku on tehnyt **${S}**, \`low\` ja \`high\` ovat samassa kohdassa **${comma(low)}**. Haku katsoi vain ${steps} alkiota, vaikka listassa on ${comma(n)} alkiota.`)
          : t(`After **${S}**, \`low\` and \`high\` have met at index **${low}**. There we find the first element that is at least ${X}.`, `Kun haku on tehnyt **${S}**, \`low\` ja \`high\` ovat samassa kohdassa **${low}**. Siinä on ensimmäinen alkio, joka on vähintään ${X}.`) });
      return F;
    }
    // One column for 1, 2, 4, 8 … elements, so that there are never more than 64 columns.
    function strideOf([from, to]) { return 2 ** Math.max(0, Math.ceil(Math.log2((to - from) / 64))); }

    function draw(f, instant) {
      const L = [], long = n > 60, TOP = long ? 50 : 26, { low, high, middle, end } = f, at = (view) => {
        // The scales of one view: the place of an index, and the height of a value.
        const [from, to] = view, stride = strideOf(view), min = long ? numbers[Math.floor(from)] : 0, max = numbers[Math.min(n, Math.ceil(to)) - 1];
        return { from, to, stride, X: (i) => LEFT + (WIDE * (i + 0.5 - from)) / (to - from), unit: WIDE / (to - from), tall: (v) => 22 + (BASE - TOP - 22) * Math.max(0, Math.min(1.05, (v - min) / Math.max(1, max - min))) };
      };
      const now = at(f.view), was = at(f.was), { X, stride, tall } = now, P = (WIDE * stride) / (now.to - now.from), edge = (i) => Math.max(LEFT, Math.min(LEFT + WIDE, X(i) - P / stride / 2)), small = P > 18 && stride === 1 && !long;
      // The place and the width of the column that begins with the element i. The first and the last one can be cut by the edge of the view.
      const slot = (q, i) => { const a = Math.max(i, q.from), b = Math.min(i + q.stride, q.to, n); return { x: q.X((a + b - 1) / 2), w: Math.min(44, q.unit * (b - a) * 0.82), part: (b - a) / q.stride }; };
      const lineY = BASE - tall(x);
      if (long) {        // the whole list, and the part of it that we see
        const M = (i) => LEFT + (WIDE * i) / (n + 1), parts = [["l", 0, low, "is-c5"], ["o", low, high, ""], ["h", high, n, "is-c0"]];
        for (const [k, a, b, c] of parts) if (b > a) L.push({ k: `m${k}`, t: "area", x: M(a), y: 5, w: Math.max(2, M(b) - M(a) - 1), h: 10, r: 3, c: c ? `${c} bd-solid` : "" });
        for (const [k, i, side] of [["0", now.from, LEFT], ["1", now.to, LEFT + WIDE]]) L.push({ k: `z${k}`, t: "line", x: M(i), y: 18, x2: side, y2: 42, c: "is-hair" });
        L.push({ k: "whole", t: "text", x: LEFT + WIDE + 12, y: 10, s: t("the whole list", "koko lista"), a: "start", f: 12 });
      }
      L.push({ k: "base", t: "line", x: LEFT, y: BASE + 1, x2: LEFT + WIDE, y2: BASE + 1, c: "is-axis" }, { k: "x", t: "line", x: LEFT - 6, y: lineY, x2: 727, y2: lineY, c: "is-c6 is-dash" });
      const column = (i, { x: cx, w }, o, more) => {
        const c = (Math.max(i, now.from) + Math.min(i + stride, n) - 1) / 2, zone = c < low ? "is-c5" : c >= high ? "is-c0" : "", lit = middle != null && middle >= i && middle < i + stride, found = end && low < n && low >= i && low < i + stride, h = tall(numbers[lit ? middle : i]);
        L.push({ k: `e${i}`, t: "cell", x: cx, y: BASE - h / 2, w, h, r: Math.min(6, w / 3), s: small ? numbers[i] : "", f: 11, c: `is-pick ${found ? "is-ok" : lit ? "is-cur" : zone}${found || lit || zone ? " is-f" : ""}`, g: found || lit ? 0.3 : 0, z: found || lit ? 0.8 : zone ? 0.08 : 0.25, o: o != null ? o : zone && !end && !lit ? 0.5 : 1, say: t(`the element ${numbers[i]}`, `alkio ${numbers[i]}`), ...more });
      };
      for (let i = Math.floor(now.from / stride) * stride; i < Math.min(n, now.to); i += stride) {
        const here = slot(now, i), old = i - (i % was.stride), from = slot(was, old), h = was.tall(numbers[old]);
        if (here.part > 0.25) column(i, here, null, old !== i ? { start: [from.x, BASE - h / 2, from.w, h] } : {});       // a new one was a part of a wider column
      }
      if (f.was !== f.view) for (let i = Math.floor(was.from / was.stride) * was.stride; i < Math.min(n, was.to); i += was.stride) if (i + stride <= now.from || i >= now.to) column(i, { x: i < now.from ? -40 : LEFT + WIDE + 60, w: slot(was, i).w }, 0, {});       // it leaves the picture
      if (n < 32) range(n, (i) => L.push({ k: `i${i}`, t: "text", x: X(i), y: BASE + 12, s: i, f: 10.5, c: i === middle ? "is-cur" : "is-tick" }));
      if (end && low === n) L.push({ k: "none", t: "cell", x: X(n), y: BASE - 20, w: Math.min(44, P * 0.82), h: 40, r: 5, c: "is-ok is-ghost" });
      // The three parts of the list. The answer is in the part with the question mark, or it's the first element after it.
      const y = BAR;
      for (const [k, a, b, c, text, room] of [["l", edge(0), edge(low), "is-c5", t("smaller than x", "pienempiä kuin x"), t(98, 112)], ["o", edge(low), edge(high), "", "?", 16], ["h", edge(high), edge(n), "is-c0", t("at least x", "vähintään x"), t(72, 86)]]) {
        const w = b - a - 2;
        if (w > 1) L.push({ k: `b${k}`, t: "cell", x: (a + b) / 2, y, w, h: 18, r: Math.min(5, w / 3), c: `${c}${c ? " is-f" : ""}`, g: 0, z: 0.12, start: [k === "l" ? a : b, y, 0, 18] }, w > room && { k: `n${k}`, t: "text", x: (a + b) / 2, y, s: text, f: 12, c: c ? "is-on-fill" : "is-strong" });
      }
      const mark = (k, i, s_, { c = "", dx = 0, a = "middle", tx = 0, deep = 0 } = {}) => L.push({ k: `a${k}`, t: "line", x: X(i) + dx, y: y + 27 + deep, x2: X(i) + dx, y2: y + 13, head: 7, c }, { k: `t${k}`, t: "text", x: X(i) + dx + tx, y: y + 36 + deep, s: s_, a, f: 12.5, c: `is-code ${c}` });
      if (low === high) mark("e", low, `low = high = ${comma(low)}`, { c: end ? "is-ok" : "", tx: Math.max(0, 66 - X(low)) });
      else {
        const same = middle === low ? 1 : 0;       // then the arrows stand next to each other
        const inside = fig.clientWidth < 560 && X(high) - X(low) > 250;       // on a phone, the names stay in the visible part
        mark("l", low, `low = ${comma(low)}`, inside ? { a: "start", tx: -6 } : { a: "end", tx: same ? 3 : 7, dx: -7 * same });
        mark("h", high, `high = ${comma(high)}`, inside ? { a: "end", tx: 7 } : { a: "start", tx: -6 });
        if (middle != null) mark("m", middle, `middle = ${comma(middle)}`, { c: "is-cur", dx: 4 * same, deep: 19 });
      }
      L.push({ k: "pill", t: "cell", x: 781, y: Math.min(BASE - 16, lineY), w: 108, h: 28, r: 14, s: `x = ${comma(x)}`, f: 13, c: "is-c6 is-f is-grab", g: 0.05, z: 0.6 });
      board.draw(L.filter(Boolean), instant);
      board.follow(X(middle != null ? middle : f.steps ? (low + high) / 2 : 0), instant);
      show([[t("steps", "askelia"), f.steps], [t("elements left", "alkioita jäljellä"), comma(high - low)]]);
      program.set(...f.lines);
      ui.setCaption(f.cap);
    }

    let whole = false;
    player = film(fig, frames(), 640, (f, instant) => draw(whole ? { ...f, view: [0, n + 1], was: [0, n + 1] } : f, instant));
    // A new x or a new list: first the result in the whole list, and a moment later the search.
    function change() {
      clearTimeout(again);
      whole = true; swap(player, frames()); whole = false;
      if (!reduced.matches) again = setTimeout(() => { if (!player.playing && player.i === player.frames.length - 1) player.play(); }, 1400);
    }
    const setX = (v) => {
      x = Math.max(0, Math.min(+slider.input.max, Math.round(v)));
      slider.set(x);
      change();
    };
    const T = tools(ui), top = () => numbers[n - 1] + 3;
    slider = T.slider("x", { min: 0, max: top(), value: x, format: comma }, setX);
    T.slider(t("Length n", "Pituus n"), { min: 0, max: LENGTHS.length - 1, value: 3, format: (k) => comma(LENGTHS[k]) }, (k) => {
      const share = x / numbers[n - 1];
      n = LENGTHS[k];
      make();
      slider.input.max = top();
      setX(n === 31 ? 55 : share * numbers[n - 1]);
    });
    // The line can be moved, and a click on a column takes its value for x.
    board.drag((key, px, py) => {
      const all = n > 60, min = all ? numbers[0] : 0, u = (BASE - py - 22) / (BASE - (all ? 50 : 26) - 22);
      setX(min + u * (numbers[n - 1] - min));
    });
    board.pick((key) => setX(numbers[+key.slice(1)]));
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- introsort
     Each row is one level of the recursion, and its bars are the parts of the list. An element in a bar costs about one
     comparison, so the area of a block is its work. Heapsort and insertion sort get blocks with the area of their
     comparisons too. For the bad list without a counter, the picture has to shrink until 992 rows fit into it. */
  V.register("introsort", (fig) => {
    const ui = V.frame(fig, { title: t("The levels of an introsort", "Mitä introsort tekee huonolle listalle?") });
    const N = 2000, LIMIT = 2 * Math.floor(Math.log2(N)), W = 860, board = new Board(ui, W, 350, { min: 640 }), show = facts(ui.stage);
    const LEFT = 74, SCALE = 774 / N, TOP = 28, DEEP = 315, PITCH = 15;
    let kind = "random", counter = true, run = null, player = null;

    /* The sort of GCC: `std::__introsort_loop` with its partition, the heap functions, and the insertion sort at the end
       (stl_algo.h, stl_heap.h). The result has one entry for each part, with its level, its place and its comparisons. */
    function introsort(a, less, limit) {
      const parts = [], swap = (i, j) => { const x = a[i]; a[i] = a[j]; a[j] = x; };
      let count = 0;
      const lt = (x, y) => { count += 1; return less(x, y); };
      function cut(first, last) {
        const x = first + 1, y = first + ((last - first) >> 1), z = last - 1;       // the median of these three goes to the place `first`
        swap(first, lt(a[x], a[y]) ? (lt(a[y], a[z]) ? y : lt(a[x], a[z]) ? z : x) : lt(a[x], a[z]) ? x : lt(a[y], a[z]) ? z : y);
        for (let i = first + 1, j = last; ; i++) {
          while (lt(a[i], a[first])) i += 1;
          j -= 1;
          while (lt(a[first], a[j])) j -= 1;
          if (i >= j) return i;
          swap(i, j);
        }
      }
      function sink(first, hole, size, v) {       // the hole goes down to a leaf, and then `v` goes up from there
        const top = hole;
        let child = hole;
        while (child < (size - 1) >> 1) { child = 2 * child + 2; if (lt(a[first + child], a[first + child - 1])) child -= 1; a[first + hole] = a[first + child]; hole = child; }
        if (size % 2 === 0 && child === (size - 2) >> 1) { child = 2 * child + 1; a[first + hole] = a[first + child]; hole = child; }
        for (let up = (hole - 1) >> 1; hole > top && lt(a[first + up], v); up = (hole - 1) >> 1) { a[first + hole] = a[first + up]; hole = up; }
        a[first + hole] = v;
      }
      function heapsort(first, last) {
        for (let i = (last - first - 2) >> 1; i >= 0; i--) sink(first, i, last - first, a[first + i]);
        while (last - first > 1) { last -= 1; const v = a[last]; a[last] = a[first]; sink(first, 0, last - first, v); }
      }
      (function loop(first, last, levels, level) {
        for (; last - first > 16; level++) {
          const before = count, part = { kind: levels ? "part" : "heap", level, first, last };
          parts.push(part);
          if (!levels) { heapsort(first, last); part.count = count - before; return; }
          levels -= 1;
          const middle = cut(first, last);
          part.count = count - before;
          loop(middle, last, levels, level + 1);
          last = middle;
        }
        parts.push({ kind: "small", level, first, last, count: 0 });
      })(0, a.length, limit, 0);
      const before = count;
      for (let i = 1; i < a.length; i++) {
        const v = a[i];
        let j = i;
        if (i < 16 && lt(v, a[0])) { a.copyWithin(1, 0, i); j = 0; } else while (lt(v, a[j - 1])) { a[j] = a[j - 1]; j -= 1; }
        a[j] = v;
      }
      return { parts, count, insertion: count - before };
    }

    /* A bad list for this sort (M. D. McIlroy, "A killer adversary for quicksort", 1999). At first the elements have no values.
       When the sort compares two such elements, one of them gets the next small value: the one that is probably the pivot. */
    function badList() {
      const values = new Array(N).fill(N);
      let next = 0, pivot = 0;
      introsort(range(N), (x, y) => {
        if (values[x] === N && values[y] === N) values[x === pivot ? x : y] = next++;
        if (values[x] === N) pivot = x; else if (values[y] === N) pivot = y;
        return values[x] < values[y];
      }, Infinity);
      return values;
    }
    const LIST = { random: () => shuffle(range(N), rng(4)), sorted: () => range(N), opposite: () => range(N).reverse(), bad: badList }, known = {};
    function sorted(name, limited) {
      const key = `${name}${limited}`;
      if (!known[key]) {
        const q = introsort(LIST[name](), (x, y) => x < y, limited ? LIMIT : Infinity), rows = [];
        for (const part of q.parts) (rows[part.level] = rows[part.level] || []).push(part);
        const heap = q.parts.find((part) => part.kind === "heap"), levels = 1 + Math.max(...q.parts.map((part) => (part.kind === "part" ? part.level : 0)));
        known[key] = { ...q, rows, heap, levels };
      }
      return known[key];
    }

    function frames() {
      run = sorted(kind, counter);
      const { rows, levels, heap, insertion, count } = run, F = [], bad = kind === "bad", first = rows[1].filter((q) => q.kind === "part").map((q) => q.last - q.first);
      const end = heap ? levels + heap.count / N : levels + 1, all = end + insertion / N;        // where insertion sort begins, and the height of the whole picture
      let work = 0, done = 0;
      const add = (shown, f) => {        // a level costs its comparisons when it's divided, and then the next row is there
        for (; done < (f.zero || f.small ? levels : shown - 1); done++) for (const q of rows[done]) if (q.kind === "part") work += q.count;
        F.push({ rows: shown, count: work, pitch: Math.min(PITCH, DEEP / Math.max(shown, f.end ? all : f.heap ? end : 0)), at: end, ...f });
      };
      const BEGIN = bad ? t("This list was built against this very sort: every pivot is one of the smallest elements in its part.", "Tämä lista on rakennettu juuri tätä algoritmia varten niin, että jokainen jakoalkio on osansa pienimpiä alkioita.") : t("The first bar is the whole list with its 2,000 elements.", "Ensimmäinen palkki on koko lista, jossa on 2 000 alkiota.");
      add(1, { hold: 6, cap: `${BEGIN} ${counter ? t(`Introsort begins as a quicksort, with a counter that allows **${LIMIT} levels**.`, `Introsort alkaa pikajärjestämisenä, ja sen laskuri sallii **${LIMIT} tasoa**.`) : t("This time, there's no counter.", "Tässä algoritmilla ei ole laskuria.")}` });
      add(2, { hold: 6, cap: bad ? t(`The first pivot cuts off only two elements. The next row still has ${comma(first[0])} of them, almost as many as the first one.`, `Ensimmäinen jakoalkio erottaa listasta vain kaksi alkiota. Seuraavalla rivillä on siis ${comma(first[0])} alkiota, ja se on melkein yhtä pitkä kuin ensimmäinen.`)
        : (kind === "random" ? t("The pivot divides the list into two parts, which form the next row.", "Jakoalkio jakaa listan kahteen osaan, ja ne ovat seuraava rivi.") : t("The element in the middle of this list is the median, so the first cut is in the middle as well.", "Tämän listan keskimmäinen alkio on mediaani, joten myös ensimmäinen jako osuu keskelle.")) + (counter ? t(" The counter goes down by 1.", " Laskuri pienenee yhdellä.") : "") });
      if (!bad) for (let r = 3; r <= levels; r++) add(r, { hold: r === 3 ? 3 : 1.2, cap: t("The parts get shorter from row to row. Once a part has at most 16 elements, the quicksort no longer divides it, and we only draw a small mark.", "Osat lyhenevät rivi riviltä. Osa, jossa on enintään 16 alkiota, on kuvassa vain pieni merkki, koska pikajärjestäminen ei enää jaa sitä.") });
      else for (const r of counter ? [3, 4, 5, 7, 9, 11, 13, 15, 17, 19] : [3, 5, 10, 20, 35, 60, 100, 170, 280, 450, 700]) add(r, { hold: 1.2, cap: counter ? t("It goes on like this, with every row only two elements shorter than the one above it.", "Sama jatkuu, ja jokainen rivi on vain kaksi alkiota edellistä lyhyempi.") : t("There's nothing to stop the quicksort, although every row is only two elements shorter than the one above it.", "Mikään ei pysäytä pikajärjestämistä, ja jokainen rivi on vain kaksi alkiota edellistä lyhyempi.") });
      if (heap) {
        const rest = comma(heap.last - heap.first);
        add(levels, { hold: 6, zero: true, cap: t(`After **${levels} levels**, the counter is at 0. With ${rest} elements left in a single part, something has clearly gone wrong.`, `Kun tasoja on **${levels}**, laskuri on nollassa. Yhdessä osassa on vielä ${rest} alkiota, joten jokin on mennyt pieleen.`) });
        add(levels, { hold: 6, zero: true, heap: true, count: work + heap.count, cap: t("Now **heapsort** takes over the rest. It's a little slower than a good quicksort, but it never needs more than O(n log n) time.", "Nyt loput hoitaa **kekojärjestäminen**. Se on hieman hitaampi kuin hyvin toimiva pikajärjestäminen, mutta se vie jokaisella listalla ajan O(n log n).") });
      } else if (!bad) add(levels, { hold: 6, small: true, cap: (kind === "opposite" ? t(`All of the cuts were in the middle. After **${levels} levels**, no part has more than 16 elements.`, `Kaikki jaot osuivat keskelle, joten jo **${levels} tason** jälkeen missään osassa ei ole yli 16 alkiota.`) : t(`After **${levels} levels**, no part has more than 16 elements.`, `Kun tasoja on **${levels}**, missään osassa ei ole enää yli 16 alkiota.`)) + (counter ? t(` The counter is still at ${LIMIT - levels}, so there's no need for heapsort.`, ` Laskuri on vielä luvussa ${LIMIT - levels}, joten kekojärjestämistä ei tarvita.`) : t(" For this list, the counter makes no difference.", " Tällä listalla laskurilla ei ole merkitystä.")) });
      add(levels, { end: true, zero: !!heap, heap: !!heap, small: true, count, cap: !bad ? t(`At the end, insertion sort goes over the whole list once. The area of each block shows its comparisons, **${comma(count)}** in all.`, `Lopuksi lisäysjärjestäminen käy koko listan läpi kerran. Kunkin alueen pinta-ala vastaa sen vertailuja, ja yhteensä niitä oli **${comma(count)}**.`)
        : heap ? t(`At the end, insertion sort goes over the whole list once. The area of each block shows its comparisons. There were about **${fixed(count / sorted("random", true).count, 1)} times** as many as for the random list.`, `Lopuksi lisäysjärjestäminen käy listan läpi kerran. Kunkin alueen pinta-ala vastaa sen vertailuja. Yhteensä niitä oli **${comma(count)}**, noin ${fixed(count / sorted("random", true).count, 1)} kertaa niin paljon kuin satunnaisella listalla.`)
          : t(`After **${levels} levels**, the list is in order. This took **${comma(count)} comparisons**, or about n²/4. With the counter, the green strip at the top would have been enough.`, `Lista on järjestyksessä, kun tasoja on **${levels}**. Vertailuja tarvittiin **${comma(count)}** eli noin n²/4. Laskurin kanssa työtä on vain yläreunan vihreän kaistaleen verran.`) });
      F.forEach((f, i) => { f.was = F[Math.max(0, i - 1)]; });
      return F;
    }

    function draw(f, instant) {
      const { rows, heap, insertion } = run, { pitch, was } = f, L = [], X = (i) => LEFT + SCALE * i, Y = (r, q = f) => TOP + r * q.pitch;
      const thick = (q) => (q.pitch > 6 ? q.pitch - 3 : q.pitch), stride = pitch < 2 ? 2 ** Math.ceil(Math.log2(2 / pitch)) : 1;        // many thin rows become one
      const middle = (x) => (fig.clientWidth < 560 ? 300 : x);       // on a phone, the names stand in the visible part
      const row = f.zero ? LIMIT : f.small && counter ? f.rows : f.rows - 1, small = f.small || f.rows < rows.length ? f.rows + (f.small && !heap ? 1 : 0) : f.rows;
      if (pitch > 9) range(LIMIT, (r) => L.push({ k: `l${r}`, t: "area", x: X(0), y: Y(r) + (pitch - thick(f)) / 2, w: SCALE * N, h: thick(f), r: 4, c: "is-soft" }));       // the levels that are allowed
      if (counter) L.push({ k: "limit", t: "line", x: LEFT - 6, y: Y(LIMIT) - 1.5, x2: X(N), y2: Y(LIMIT) - 1.5, c: "is-bad is-dash", o: f.heap ? 0 : 1 });
      for (let r = 0; r < Math.min(small, rows.length); r += stride) {
        const fresh = r >= was.rows && f !== was, y0 = Y(was.rows - 0.5, was);
        for (const q of rows[r]) {
          const size = q.last - q.first, w = SCALE * size, x = X((q.first + q.last) / 2), h = thick(f) + (stride - 1) * pitch, y = Y(r) + (pitch * stride) / 2;
          if (q.kind === "part") L.push({ k: `p${r}-${q.first}`, t: "cell", x, y, w: Math.max(1.5, w - (pitch > 6 ? 1.5 : 0)), h, r: Math.min(4, h / 3, w / 3), v: 0.8 * (Math.log(size / 16) / Math.log(N / 16)), s: pitch > 14 && w > 40 ? comma(size) : "", f: 10.5, g: 0, z: r === f.rows - 1 ? 0.4 : 0.12, ...(fresh ? { start: [x, y0, w, thick(was)], delay: 0.035 * Math.min(12, r - was.rows) } : {}) });
          else if (q.kind === "small" && pitch > 9) L.push({ k: `s${r}-${q.first}`, t: "area", x: x - Math.max(1.5, w - 1.5) / 2, y: y - 2, w: Math.max(1.5, w - 1.5), h: 4, r: 1, c: "is-c7 bd-solid", o: 0.75, ...(fresh ? { start: [x, y0], delay: 0.035 * Math.min(12, r - was.rows) } : {}) });
        }
      }
      if (f.heap) {
        const x = X((heap.first + heap.last) / 2), h = (heap.count / N) * pitch - 3, y = Y(LIMIT) + h / 2 + 1.5, w = SCALE * (heap.last - heap.first);
        L.push({ k: "heap", t: "cell", x, y, w, h, r: 8, c: "is-ok is-f", g: 0.2, z: 0.6, start: [x, Y(LIMIT, was), w, 2] }, { k: "heapt", t: "text", x: middle(x), y: y - 9, s: t("heapsort", "kekojärjestäminen"), f: 21, c: "is-on-fill" }, { k: "heapn", t: "text", x: middle(x), y: y + 15, s: t(`${comma(heap.last - heap.first)} elements`, `${comma(heap.last - heap.first)} alkiota`), f: 13, c: "is-on-fill" });
      }
      if (f.end) {
        const h = Math.max(4, (insertion / N) * pitch - 3), y = Y(f.at) + h / 2 + 1.5;
        L.push({ k: "ins", t: "cell", x: X(N / 2), y, w: SCALE * N, h, r: Math.min(8, h / 3), c: "is-done is-f", g: 0.1, z: 0.4, start: [X(0), y, 0, h] }, h > 18 && { k: "inst", t: "text", x: middle(X(N / 2)), y, s: t("insertion sort", "lisäysjärjestäminen"), f: Math.min(17, h * 0.62), c: "is-on-fill" });
      }
      if (f.end && kind === "bad" && !counter) {        // the same list with the counter, in the same scale
        const less = sorted("bad", true).count, h = (less / N) * pitch, x = X(0) + 26;
        L.push({ k: "strip", t: "area", x: X(0), y: TOP, w: SCALE * N, h, r: 2, c: "is-ok bd-solid" }, { k: "stripa", t: "line", x, y: TOP + 102, x2: x, y2: TOP + h + 5, head: 9, c: "is-ok" }, { k: "stript", t: "text", x: x - 6, y: TOP + 116, s: t("with the counter", "laskurin kanssa"), a: "start", f: 13, c: "is-ok" }, { k: "stripn", t: "text", x: x - 6, y: TOP + 138, s: comma(less), a: "start", f: 19, c: "is-num is-ok" });
      }
      // The counter goes down along the left side. Without it, the levels are counted there.
      const step = [1, 5, 10, 50, 100, 200].find((q) => q * pitch >= 26) || 500, ticks = counter ? [20, 15, 10, 5, 0].map((c) => [LIMIT - c, c]) : range(Math.floor(Math.max(f.rows, DEEP / pitch) / step) + 1, (i) => [i ? i * step - 1 : 0, i ? i * step : 1]);
      L.push({ k: "axis", t: "text", x: 58, y: 12, s: counter ? t("counter", "laskuri") : t("level", "taso"), a: "end", f: 12.5 });
      for (const [r, text] of ticks) if (Math.abs(r - row) * pitch > 15 && Y(r) < TOP + DEEP + 6) L.push({ k: `t${text}`, t: "text", x: 52, y: Y(r + 0.5), s: comma(text), a: "end", f: 11, c: "is-tick" });
      L.push({ k: "pill", t: "cell", x: 43, y: Math.min(339, Y(row + 0.5)), w: 36, h: 20, r: 10, s: counter ? LIMIT - row : f.rows, f: 13, c: `${f.zero ? "is-bad" : "is-cur"} is-f`, g: 0.2, z: 0.7 });
      board.draw(L.filter(Boolean), instant);
      board.follow(0, instant);
      show([[t("levels", "tasoja"), f.rows], [t("comparisons", "vertailuja"), comma(f.count)]]);
      ui.setCaption(f.cap);
    }

    player = film(fig, frames(), 680, draw);
    const T = tools(ui);
    T.toggle(t("List", "Lista"), [["random", t("random", "satunnainen")], ["sorted", t("sorted", "järjestetty")], ["opposite", t("opposite order", "käänteinen")], ["bad", t("bad", "huono")]], "random", (key) => { kind = key; replay(player, frames()); });
    T.toggle(t("Counter", "Laskuri"), [[true, t("on", "käytössä")], [false, t("off", "pois")]], true, (key) => { counter = key; replay(player, frames()); });
    if (reduced.matches) player.go(player.frames.length - 1, true);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ counting-sort
     Counts occurrences of integers 0..k into buckets with zero comparisons, then writes them back in order. */
  V.register("counting-sort", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 820, H = phone ? 390 : 370, K = 5;
    const FIRST = [3, 1, 0, 3, 5, 1, 1], rand = rng(51);
    let items = FIRST.slice(), player = null;
    const ui = V.frame(fig, { title: t("Sorting by counting", "Miten voi järjestää vertailematta?"), split: true });
    const board = new Board(ui, W, H, { min: phone ? 340 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
std::vector<int> counts(k + 1);  §init
for (int x : numbers) {  §count
    counts[x] += 1;  §count
}
int i = 0;  §write
for (int x = 0; x <= k; x++) {  §loop
    for (int j = 0; j < counts[x]; j++) {  §put
        numbers[i] = x;  §put
        i += 1;  §put
    }
}`,
      python: `
counts = [0] * (k + 1)  §init
for x in numbers:  §count
    counts[x] += 1  §count
i = 0  §write
for x in range(k + 1):  §loop
    for j in range(counts[x]):  §put
        numbers[i] = x  §put
        i += 1  §put`,
    });

    function make() {
      const a = items, n = a.length, F = [], counts = Array(K + 1).fill(0), stacks = range(K + 1, () => []), out = Array(n).fill(null);
      const snap = (p, more) => F.push({ p, a: a.slice(), counts: counts.slice(), stacks: stacks.map((s) => s.slice()), out: out.slice(), ...more });
      snap("init", { code: ["init"], hold: 2.6, cap: t("All of these numbers are integers from 0 to 5. Rather than comparing them, we give every possible value a counter of its own.", "Jokainen luku on kokonaisluku väliltä 0–5. Vertailun sijaan luomme laskurin jokaiselle mahdolliselle arvolle.") });
      a.forEach((x, idx) => {
        counts[x]++;
        stacks[x].push({ id: idx, v: x });
        snap("count", { idx, x, code: ["count"], hold: idx < 2 ? 1.5 : 0.85, cap: idx === 0 ? t(`Each number goes straight to its counter, which goes up by 1. No two numbers are ever compared with each other.`, `Luetaan ${x} listasta: kasvatetaan suoraan kohtaa \`counts[${x}]\`. Alkioita ei vertailla keskenään.`) : t(`Each number goes straight to its counter, which goes up by 1. No two numbers are ever compared with each other.`, `Alkio ${x} menee suoraan lokeroon ${x}, joten \`counts[${x}]\` on nyt ${counts[x]}.`) });
      });
      snap("mid", { code: ["write"], hold: 2.4, cap: t("Now we know how often each value occurs. We go through the counters from left to right and write every value as many times as it was counted.", "Kaikki määrät on laskettu. Nyt käydään arvot 0–5 läpi ja kirjoitetaan kukin arvo `counts[x]` kertaa.") });
      let i = 0;
      for (let x = 0; x <= K; x++) {
        if (!counts[x]) {
          snap("empty", { x, i, code: ["loop"], hold: 0.75, cap: t(`Now we know how often each value occurs. We go through the counters from left to right and write every value as many times as it was counted.`, `\`counts[${x}]\` on 0, joten arvo ${x} ohitetaan.`) });
          continue;
        }
        while (stacks[x].length) {
          const tok = stacks[x].shift();
          out[i] = tok;
          snap("put", { x, i, tok, code: ["loop", "put"], hold: i < 2 ? 1.4 : 0.8, cap: t(`Now we know how often each value occurs. We go through the counters from left to right and write every value as many times as it was counted.`, `Kirjoitetaan ${x} lokerosta ${x} paikkaan \`numbers[${i}]\`.`) });
          i++;
        }
      }
      snap("end", { i, code: [], paper: true, hold: 5, cap: t(`The list is in order after **O(n + k)** time and without a single comparison. You can click on the numbers at the top to change them.`, `Järjestetty ajassa **O(n + k)** tekemättä **ainoatakaan vertailua**. Klikkaa ylintä solua muuttaaksesi sen arvoa.`) });
      return F;
    }

    function draw(f, instant) {
      const L = [], n = f.a.length;
      const inW = phone ? 44 : 58, inGap = phone ? 8 : 14, inX0 = (W - (n * inW + (n - 1) * inGap)) / 2 + inW / 2, topY = 48;
      const bkW = phone ? 56 : 92, bkGap = phone ? 10 : 18, bkX0 = (W - ((K + 1) * bkW + K * bkGap)) / 2 + bkW / 2, bkY = 206, outY = 320;
      const inX = (j) => inX0 + j * (inW + inGap), bkX = (x) => bkX0 + x * (bkW + bkGap);

      // Section labels
      L.push({ k: "l-in", t: "text", x: phone ? 12 : inX(0) - inW / 2 - 14, y: phone ? 14 : topY, a: phone ? "start" : "end", s: "numbers", f: 13.5, c: "is-code" });
      L.push({ k: "l-cnt", t: "text", x: phone ? 12 : bkX(0) - bkW / 2 - 14, y: phone ? 102 : bkY, a: phone ? "start" : "end", s: "counts", f: 13.5, c: "is-code" });
      L.push({ k: "l-out", t: "text", x: phone ? 12 : inX(0) - inW / 2 - 14, y: phone ? 276 : outY, a: phone ? "start" : "end", s: t("sorted", "järjestetty"), f: 13.5, c: "is-strong" });

      // Input slots and tokens still waiting in input
      const placedIn = new Set();
      for (const st of f.stacks) for (const tok of st) placedIn.add(tok.id);
      for (const tok of f.out) if (tok) placedIn.add(tok.id);

      f.a.forEach((v, j) => {
        L.push({ k: `is${j}`, t: "cell", x: inX(j), y: topY, w: inW, h: 42, r: 9, s: placedIn.has(j) ? String(v) : "", f: 16, c: "is-slot is-pick", sub: String(j), say: t(`index ${j}, value ${v}, click to change`, `indeksi ${j}, arvo ${v}`) });
        if (!placedIn.has(j)) {
          L.push({ k: `tok${j}`, t: "cell", x: inX(j), y: topY, w: inW - 4, h: 38, r: 8, s: String(v), f: 18, v: v / K, c: "is-pick", g: 0.08, z: 0.5, say: t(`index ${j}, value ${v}`, `indeksi ${j}, arvo ${v}`) });
        }
      });

      // Output slots
      for (let j = 0; j < n; j++) {
        L.push({ k: `os${j}`, t: "cell", x: inX(j), y: outY, w: inW, h: 42, r: 9, c: "is-slot", sub: String(j) });
      }

      // Count buckets & stacked tokens
      for (let x = 0; x <= K; x++) {
        const hot = (f.p === "count" && f.x === x) || ((f.p === "put" || f.p === "empty") && f.x === x);
        L.push({ k: `bk${x}`, t: "cell", x: bkX(x), y: bkY, w: bkW, h: 40, r: 10, s: String(f.counts[x]), f: 19, c: `is-mono ${hot ? "is-cur is-f" : f.counts[x] ? "is-c7" : "is-slot"}`, sub: String(x), g: hot ? 0.25 : 0, z: hot ? 0.6 : 0.25 });
        f.stacks[x].forEach((tok, hIdx) => {
          const isNew = f.p === "count" && tok.id === f.idx;
          L.push({ k: `tok${tok.id}`, t: "cell", x: bkX(x), y: bkY - 34 - hIdx * 24, w: Math.min(46, bkW - 16), h: 20, r: 6, s: String(tok.v), f: 13.5, v: tok.v / K, g: isNew ? 0.28 : 0.05, z: 0.7 + hIdx * 0.08, hop: 16, time: 0.55, ease: "io" });
        });
      }

      // Tokens already written to output
      f.out.forEach((tok, j) => {
        if (!tok) return;
        const isNow = f.p === "put" && j === f.i;
        L.push({ k: `tok${tok.id}`, t: "cell", x: inX(j), y: outY, w: inW - 4, h: 38, r: 8, s: String(tok.v), f: 18, v: tok.v / K, g: isNow ? 0.3 : 0.06, z: isNow ? 0.9 : 0.45, hop: 18, time: 0.55, ease: "io" });
      });

      if (f.p === "count") L.push(...pointer("x", inX(f.idx), topY + 34, "is-cur"));
      if (f.p === "put" || f.p === "empty") L.push(...pointer("x", bkX(f.x), bkY + 34, "is-cur"));

      board.draw(L, instant);
      program.set(...(f.code || []));
      const writes = f.out.filter(Boolean).length;
      show([[t("comparisons", "vertailuja"), "0", "is-ok"], ["n", n], ["k", K], [t("written", "kirjoitettu"), `${writes} / ${n}`]]);
      ui.setCaption(f.cap);
    }

    player = film(fig, make(), 1000, draw);
    board.pick((key) => {
      const m = /^(?:is|tok)(\d+)$/.exec(key);
      if (!m) return;
      const idx = +m[1];
      items = items.map((v, j) => (j === idx ? (v + 1) % (K + 1) : v));
      swap(player, make());
    });
    const T = tools(ui);
    T.button(t("Other numbers", "Toiset luvut"), () => { items = range(7, () => Math.floor(rand() * (K + 1))); replay(player, make()); });
    T.button(t("Example list", "Esimerkkilista"), () => { items = FIRST.slice(); replay(player, make()); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ print-search
     Binary search on the answer: three printers [4, 3, 7] printing `pages` pages. */
  V.register("print-search", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 820, H = phone ? 390 : 368;
    const SPEEDS = [4, 3, 7];
    let pages = 10, ownT = null, player = null;
    const ui = V.frame(fig, { title: t("The smallest time that is enough", "Miten vastaus etsitään binäärihaulla?"), split: true });
    const board = new Board(ui, W, H, { min: phone ? 340 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
long long low = 0, high = pages * std::ranges::min(seconds);  §init
while (low < high) {
    long long middle = low + (high - low) / 2;  §mid
    long long ready = 0;
    for (int s : seconds) ready += middle / s;  §count
    if (ready < pages) low = middle + 1;  §low
    else high = middle;  §high
}
return low;  §ret`,
      python: `
low, high = 0, pages * min(seconds)  §init
while low < high:
    middle = low + (high - low) // 2  §mid
    ready = sum(middle // s for s in seconds)  §count
    if ready < pages: low = middle + 1  §low
    else: high = middle  §high
return low  §ret`,
    });
    const produced = (t0) => SPEEDS.reduce((sum, s) => sum + Math.floor(t0 / s), 0);

    function make() {
      let low = 0, high = pages * Math.min(...SPEEDS), steps = 0;
      const F = [];
      F.push({ p: "init", low, high, mid: null, ready: null, maxT: high, steps: 0, code: ["init"], hold: 2.6, cap: t(`On its own, the fastest printer would need ${high} s for all ${pages} pages. The answer can't be larger than that.`, `Nopein tulostin (3 s/sivu) tulostaisi ${pages} sivua yksin ajassa ${high} s, joten vastaus on välillä **[0, ${high}]**.`) });
      while (low < high) {
        const mid = low + Math.floor((high - low) / 2), ready = produced(mid), ok = ready >= pages;
        steps++;
        const parts = SPEEDS.map((s) => Math.floor(mid / s));
        F.push({
          p: "check", low, high, mid, ready, ok, maxT: pages * Math.min(...SPEEDS), steps,
          code: ["mid", "count", ok ? "high" : "low"], hold: 2.5,
          cap: ok
            ? t(`After ${mid} s, there are enough pages. The same is true for every longer time, so \`high\` moves here.`, `Aikana **t = ${mid} s** valmistuu ${parts.join(" + ")} = **${ready} ≥ ${pages}** sivua. Kaikki suuremmatkin ajat riittävät, joten \`high = ${mid}\`.`)
            : t(`After ${mid} s, there aren't enough pages yet. The same is true for every shorter time, so \`low\` moves to the next second.`, `Aikana **t = ${mid} s** valmistuu vain ${parts.join(" + ")} = **${ready} < ${pages}** sivua. Aika ei riitä, joten \`low = ${mid + 1}\`.`),
        });
        if (ok) high = mid; else low = mid + 1;
      }
      F.push({ p: "end", low, high, mid: low, ready: produced(low), ok: true, maxT: pages * Math.min(...SPEEDS), steps, code: ["ret"], paper: true, hold: 5, cap: t(`After only **${steps} checks**, \`low\` and \`high\` have met at **${low} seconds**. You can click on the axis to try any other time.`, `\`low\` ja \`high\` kohtaavat ajassa **${low} sekuntia** vain **${steps} tarkistuksella**. Klikkaa mitä tahansa aikaa alla testataksesi sitä.`) });
      return F;
    }

    function draw(f, instant) {
      const L = [], maxT = f.maxT, T0 = ownT != null ? ownT : f.mid;
      const x0 = phone ? 62 : 108, x1 = W - 26, span = x1 - x0, X = (v) => x0 + (span * v) / Math.max(1, maxT);
      const laneY = (i) => 56 + i * 54, axisY = 264;

      // Printer timelines
      L.push({ k: "hdr", t: "text", x: x0, y: 18, a: "start", s: t(`Printers (target: ${pages} pages)`, `Tulostimet (tavoite: ${pages} sivua)`), f: 13.5, c: "is-strong" });
      SPEEDS.forEach((s, i) => {
        const y = laneY(i), count = T0 != null ? Math.floor(T0 / s) : 0;
        L.push({ k: `pl${i}`, t: "text", x: x0 - 10, y, a: "end", s: `${s} s/p`, f: 13, c: "is-code" });
        L.push({ k: `tr${i}`, t: "area", x: x0, y: y - 16, w: span, h: 32, r: 8, c: "is-slot" });
        const maxBlocks = Math.floor(maxT / s);
        for (let b = 0; b < maxBlocks; b++) {
          const bx0 = X(b * s) + 1.5, bx1 = X((b + 1) * s) - 1.5, bw = Math.max(2, bx1 - bx0);
          const done = b < count, ok = T0 != null && produced(T0) >= pages;
          L.push({ k: `pg${i}-${b}`, t: "cell", x: (bx0 + bx1) / 2, y, w: bw, h: 26, r: Math.min(6, bw / 3), s: bw > 20 ? String(b + 1) : "", f: 12, c: done ? (ok ? "is-ok is-f" : "is-cur is-f") : "is-ghost", o: done ? 1 : 0.35, g: done ? 0.12 : 0, z: done ? 0.5 : 0.1 });
        }
        if (T0 != null) L.push({ k: `pc${i}`, t: "text", x: x1 + 4, y, a: "start", s: String(count), f: 13, c: "is-num" });
      });

      // Vertical probe line at T0
      if (T0 != null) {
        const tx = X(T0), ok = produced(T0) >= pages;
        L.push({ k: "probe", t: "line", x: tx, y: 30, x2: tx, y2: axisY + 12, c: `${ok ? "is-ok" : "is-bad"} is-bold`, g: 0.25 });
        L.push({ k: "ptag", t: "cell", x: Math.max(x0 + 36, Math.min(x1 - 36, tx)), y: 20, w: 94, h: 24, r: 9, s: `t=${T0} → ${produced(T0)}p`, f: 12.5, c: `is-mono ${ok ? "is-ok" : "is-bad"} is-f`, g: 0.25, z: 1 });
      }

      // Monotone Yes/No search strip
      L.push({ k: "al", t: "text", x: x0 - 10, y: axisY, a: "end", s: t("time t", "aika t"), f: 13, c: "is-code" });
      if (f.low > 0) L.push({ k: "nozone", t: "area", x: x0, y: axisY - 12, w: Math.max(0, X(f.low) - x0), h: 24, r: 6, c: "is-bad" });
      if (f.high < maxT) L.push({ k: "yeszone", t: "area", x: X(f.high), y: axisY - 12, w: Math.max(0, x1 - X(f.high)), h: 24, r: 6, c: "is-ok" });
      L.push({ k: "open", t: "area", x: X(f.low), y: axisY - 12, w: Math.max(6, X(f.high) - X(f.low)), h: 24, r: 6, c: "is-cur" });
      const tickStep = maxT <= 30 ? 5 : maxT <= 60 ? 10 : 20;
      for (let t0 = 0; t0 <= maxT; t0 += tickStep) {
        L.push({ k: `tk${t0}`, t: "text", x: X(t0), y: axisY + 22, s: String(t0), f: 11.5, c: "is-tick" });
      }
      // Clickable invisible strip across time axis to probe any t
      const buckets = Math.min(maxT + 1, 32);
      for (let b = 0; b < buckets; b++) {
        const tv = Math.round((b * maxT) / Math.max(1, buckets - 1)), bx = X(tv), bw = span / buckets;
        L.push({ k: `hit${tv}`, t: "area", x: bx - bw / 2, y: axisY - 18, w: bw, h: 36, r: 0, c: "is-pick is-line is-soft", say: t(`test time ${tv} seconds`, `testaa aikaa ${tv} s`) });
      }

      // low / high pointers
      L.push(...pointer("low", X(f.low), axisY + 34, "is-bad"));
      if (f.high !== f.low) L.push(...pointer("high", X(f.high), axisY + 34, "is-ok"));

      board.draw(L, instant);
      program.set(...(f.code || []));
      const rdy = T0 != null ? produced(T0) : 0;
      show([[t("interval", "väli"), `[${f.low}, ${f.high}]`], [t("tested t", "testattu t"), T0 == null ? "–" : `${T0} s`], [t("pages ready", "valmiita sivuja"), T0 == null ? "–" : `${rdy} / ${pages}`, T0 != null ? (rdy >= pages ? "is-ok" : "is-bad") : ""], [t("checks", "tarkistuksia"), f.steps]]);
      ui.setCaption(ownT != null ? t(`After **${ownT} s**, the three printers have finished ${SPEEDS.map((s) => Math.floor(ownT / s)).join(" + ")} = **${rdy} pages**, which is ${rdy >= pages ? "enough" : "not enough yet"}.`, `Aikana **t = ${ownT} s** valmistuu ${SPEEDS.map((s) => Math.floor(ownT / s)).join(" + ")} = **${rdy} sivua**.`) : f.cap);
    }

    player = film(fig, make(), 1000, (f, instant) => { ownT = null; draw(f, instant); });
    board.pick((key) => {
      if (!key.startsWith("hit")) return;
      ownT = +key.slice(3);
      player.touched = true; player.pause();
      draw(player.frames[player.i], false);
    });
    const T = tools(ui);
    T.slider(t("Pages", "Sivuja"), { min: 5, max: 35, value: pages }, (v) => { pages = v; ownT = null; replay(player, make()); });
    player.playWhenVisible();
  });
})();
