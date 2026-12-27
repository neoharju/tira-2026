/* Figures for chapter 10 (dynamic programming): the table of the coins, a load for the lift, increasing subsequences, a
   search with a memory, seams in a picture, and the differences between two texts. Each of them runs the algorithm of
   the chapter. `coins-dp` is also on the Finnish page of this chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Lines, Points, Program, inPython, t, tools, facts, crown, film, swap, replay, plural, comma, nb, range, rng, ramp, workerStage } = V.kit;
  const SEAM_WORKER = new URL("seam-worker.js?v=ff6a261082", document.currentScript.src).href;

  const list = (xs, word) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`);
  const and = (xs) => list(xs, t("and", "ja")), or = (xs) => list(xs, t("or", "tai"));
  // The mouse shows a part when it moves there. A mouse that rests, or that only crosses the stage during the film, changes nothing.
  const pointed = (board, player, fn) => board.hover((key, moved = true) => { if (moved && (!player.playing || !player.i)) fn(key); });

  /* --------------------------------------------------------------------------- coins-dp
     The boxes have the fewest coins for each sum. The last coin leads back to a smaller sum, so an arc for each kind of
     coin goes back from the present sum. The arcs of the chosen coins stay, and at the end we follow them back to 0. The
     coins have the colours of the figure `coins` in chapter 9. The Finnish page also counts the ways. */
  V.register("coins-dp", (fig) => {
    const FI = V.lang === "fi", phone = fig.clientWidth < 560, SETS = [[1, 4, 5], [1, 2, 5], [1, 5, 6, 17]], MOST = [30, 30, 42];
    const TITLE = { fewest: t("The fewest coins for every sum", "Montako kolikkoa kukin summa tarvitsee?"), ways: "Monellako tavalla summan voi muodostaa?" };
    let view = "fewest", set = 0, x = 13, player = null, F = [], sums = null, kinds = null;
    const ui = V.frame(fig, { title: TITLE.fewest, split: true, ...(FI ? { tabs: [["fewest", "Pienin määrä"], ["ways", "Tapojen määrä"]], tab: view, onTab: (key) => {
      view = key;
      ui.head.querySelector(".viz-title").textContent = TITLE[key];
      kinds.set(String(set = key === "ways" ? 1 : 0));
      limit(13);
      replay(player, make());
    } } : {}) });
    const H = phone ? 284 : 322, board = new Board(ui, phone ? 430 : 840, H, { min: phone ? 330 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { fill: `
for (int sum = 1; sum <= x; sum++) {  §next
    fewest[sum] = sum;  §next
    for (int coin : coins) {  §try
        if (coin <= sum) {  §try
            fewest[sum] = std::min(fewest[sum], fewest[sum - coin] + 1);  §take
        }
    }
}`, back: `
std::vector<int> result;
int sum = x;
while (sum > 0) {  §way
    result.push_back(last[sum]);  §way
    sum -= last[sum];  §way
}
return result;  §end` },
      python: FI ? { fill: `
result[0] = 0  §zero
for s in range(1, x + 1):  §next
    result[s] = s  §next
    for c in coins:  §try
        if s - c >= 0:  §try
            result[s] = min(result[s], result[s - c] + 1)  §take`, ways: `
result[0] = 1  §zero
for s in range(1, x + 1):  §next
    result[s] = 0  §next
    for coin in coins:  §try
        if s - coin >= 0:  §try
            result[s] += result[s - coin]  §take` } : { fill: `
for sum in range(1, x + 1):  §next
    fewest[sum] = sum  §next
    for coin in coins:  §try
        if coin <= sum:  §try
            fewest[sum] = min(fewest[sum], fewest[sum - coin] + 1)  §take`, back: `
result = []
sum = x
while sum > 0:  §way
    result.append(last[sum])  §way
    sum -= last[sum]  §way
return result  §end` },
    });

    // The functions `find_coins` and `count_orders` of the chapter, and the number of calls of the function without a table.
    function table(coins) {
      const fewest = [0], last = [0], ways = [1], calls = [1];
      for (let sum = 1; sum <= x; sum++) {
        fewest[sum] = sum; last[sum] = 1; ways[sum] = 0; calls[sum] = 1;
        for (const coin of coins) {
          if (coin > sum) continue;
          if (fewest[sum - coin] + 1 < fewest[sum]) { fewest[sum] = fewest[sum - coin] + 1; last[sum] = coin; }
          ways[sum] += ways[sum - coin];
          calls[sum] += calls[sum - coin];
        }
      }
      return { fewest, last, ways, calls };
    }
    const way = (T, sum) => { const out = []; for (; sum > 0; sum -= T.last[sum]) out.push([sum, T.last[sum]]); return out; };
    const coinsOf = (n) => plural(n, t("coin", "kolikko"), t("coins", "kolikkoa"));

    function make() {
      const coins = SETS[set], T = table(coins), V0 = view === "ways" ? T.ways : T.fewest, out = [], step = (more) => out.push({ T, coins, upto: x, hold: 3.4, ...more });
      const fits = (s) => coins.filter((c) => c <= s), nums = (s) => fits(s).map((c) => V0[s - c]), first = coins.filter((c) => c <= x);
      step(ending(T, x, true));
      step({ upto: 0, code: ["zero"], cap: view === "ways" ? "Taulukko täytetään vasemmalta oikealle. Summan 0 voi muodostaa **yhdellä tavalla**, kun ei valita mitään kolikkoa." : t("The table is filled from left to right. The sum 0 doesn't need any coins.", "Taulukko täytetään vasemmalta oikealle. Summaan 0 ei tarvita yhtään kolikkoa.") });
      let quick = 0;
      for (let s = 1; s <= x; s++) {
        const list = fits(s), slow = first.includes(s) || s === x, N = nums(s), best = Math.min(...N);
        const result = view === "ways" ? `${list.length > 1 ? "Kun nämä tulokset lasketaan yhteen, summalle" : "Siis summalle"} ${s} saadaan **${comma(V0[s])} ${V0[s] === 1 ? "tapa" : "tapaa"}**.` : t(`${list.length > 1 ? `The smallest of these numbers is ${best}, which` : "This"} means that the sum ${s} needs ${nb(`${best} + 1 =`)}\u00a0**${best + 1}** ${best ? "coins" : "coin"}.`, `${list.length > 1 ? `Pienin luku on ${best}, joten` : "Siis"} summaan ${s} tarvitaan ${nb(`${best} + 1 =`)}\u00a0**${best + 1}** ${best ? "kolikkoa" : "kolikko"}.`);
        if (!slow) {
          const small = first.filter((c) => c > s && c !== 1), rest = coins.filter((c) => c > s);
          quick++;
          step({ upto: s, s, p: "take", code: ["try", "take"], hold: s < coins[1] ? 1.3 : quick < 6 ? 1 : x > 20 ? 0.4 : 0.6,
            cap: list.length < 2 ? t(`The ${rest.length > 1 ? "coins" : "coin"} ${and(rest)} ${rest.length > 1 ? "are" : "is"} still too large, so the last coin can only be a 1.`, `${rest.length > 1 ? "Kolikot" : "Kolikko"} ${and(rest)} ${rest.length > 1 ? "ovat" : "on"} vielä liian ${rest.length > 1 ? "suuria" : "suuri"}, joten viimeinen kolikko on taas 1.`)
              : view === "ways" ? "Samalla tavalla jokaisen summan tulos on **pienempien tulosten summa**." : t(`In the same way, every sum gets the **smallest of its ${list.length === 2 ? "two" : list.length === 3 ? "three" : "four"} numbers, plus 1**.`, `Samalla tavalla jokaisen summan tulos on **pienin ${list.length === 2 ? "kahdesta" : list.length === 3 ? "kolmesta" : "neljästä"} luvusta, johon lisätään 1**.`) });
          continue;
        }
        step({ upto: s - 1, s, p: "ask", code: ["next", "try"], cap: list.length < 2 ? t(`To get the sum ${s}, the last coin must be a 1. Before that, the sum was ${s - 1}.`, `Summan ${s} viimeinen kolikko voi olla vain 1. Sitä ennen summa oli ${s - 1}.`)
          : t(`To get the sum ${s}, the last coin can be ${or(list.map((c) => `a ${c}`))}. Before that, the sum was ${or(list.map((c) => s - c))}.`, `Summan ${s} viimeinen kolikko voi olla ${or(list)}. Sitä ennen summa oli ${or(list.map((c) => s - c))}.`) });
        step({ upto: s, s, p: "take", code: ["take"], cap: result, hold: s === x ? 3.6 : 2.8 });
      }
      if (view !== "ways") {
        const W = way(T, x);
        W.forEach(([sum, coin], i) => step({ way: W.slice(0, i + 1), y: x, fresh: i, code: ["way"], hold: i ? 1.4 : 2.4, cap: t(`To see which coins these are, we go back from ${x} along the arcs until we're at the sum 0. Every arc is one of the coins.`, `Kolikot löytyvät, kun summasta ${x} palataan kaaria pitkin summaan 0. Jokainen kaari on yksi kolikoista.`) }));
      }
      step(ending(T, x));
      return F = out;
    }
    // The finished table, with the way back from the sum y.
    function ending(T, y, opening) {
      const W = way(T, y), coins = W.map((q) => q[1]), n = T.fewest[y];
      if (view === "ways") return { y: x, s: x, p: "take", still: true, code: ["take"], hold: opening ? 4.6 : 3.4, paper: opening, cap: opening ? "Jokaisessa laatikossa on tieto siitä, **monellako tavalla** summan voi muodostaa kolikoista." : `Summan ${x} voi muodostaa **${comma(T.ways[x])} eri tavalla**, kun eri järjestykset lasketaan erikseen.` };
      return { way: W, y, code: ["end"], hold: opening ? 4.6 : 3.4, paper: opening, cap: opening ? t(`Every box contains the **fewest coins** for its sum. The arc above it goes back by the last coin.`, "Jokaisessa laatikossa on summan **pienin kolikoiden määrä**, ja kaari sen yläpuolella näyttää viimeisen kolikon.")
        : !n ? t("The sum 0 doesn't need any coins.", "Summaan 0 ei tarvita yhtään kolikkoa.")
          : n > 8 ? t(`The sum ${y} needs **${coinsOf(n)}**. You can click on any other box to see the coins of its sum.`, `Summaan ${y} tarvitaan **${coinsOf(n)}**. Kun klikkaat toista laatikkoa, näet sen summan kolikot.`)
            : t(`The sum ${y} needs ${n > 1 ? `**${coinsOf(n)}**: ${and(coins)}` : "only **1 coin**"}. You can click on any other box to see the coins of its sum.`, `Summaan ${y} ${n > 1 ? `tarvitaan **${coinsOf(n)}**: ${and(coins)}` : "riittää **1 kolikko**"}. Kun klikkaat toista laatikkoa, näet sen summan kolikot.`) };
    }

    const METAL = { 3: ["is-c0", "is-c7", "is-c3"], 4: ["is-c0", "is-c1", "is-c7", "is-c3"] };
    const [ROW, BH, LAB, BAR, TALL, HIGH] = phone ? [164, 30, 193, 242, 40, 106] : [194, 44, 232, 284, 46, 118];
    function draw(f, instant) {
      const { T, coins, upto, s, p, y, fresh, still } = f, L = [], ways = view === "ways", val = ways ? T.ways : T.fewest, metal = (c) => METAL[coins.length][coins.indexOf(c)];
      // The pitch of the boxes. On a phone, a long row is wider than the screen.
      const left = phone ? 76 : 108, right = phone ? 412 : 806, pitch = Math.max(phone ? 16.5 : 0, Math.min(phone ? 44 : 64, (right - left) / x)), x0 = Math.max(left, (left + right - pitch * x) / 2), X = (v) => x0 + pitch * v, wide = X(x) + (phone ? 18 : 34);
      if (phone) { const w = Math.max(430, wide); board.size(w, H); board.svg.style.minWidth = `${Math.round((w * Math.max(330, board.wrap.clientWidth)) / 430)}px`; board.svg.style.maxWidth = `${Math.round(w * 1.35)}px`; }
      const bw = Math.min(phone ? 34 : 48, pitch - (pitch > 24 ? 5 : 2)), digits = Math.max(...val.map((v) => String(v).length)), size = Math.min(phone ? 17 : 21, Math.max(10.5, (0.92 * bw) / (0.6 * Math.max(1.4, digits))));
      // An arc for each coin. They leave the box side by side, and a larger coin has a higher arc.
      const top = (c) => (HIGH - 32) * (coins.indexOf(c) / (coins.length - 1)) + 32, foot = ROW - BH / 2 - 4, side = (c) => 0.62 * bw * (coins.indexOf(c) / (coins.length - 1) - 0.5);
      const arc = (a, c) => ({ x: X(a) + side(c), y: foot, x2: X(a - c), y2: foot, q: [X(a - c / 2) + side(c) / 2, foot - 2 * top(c)] }), crest = (a, c) => [X(a - c / 2) + side(c) / 2, foot - top(c)];
      const W = f.way || [], on = new Set(W.flatMap(([a, c]) => [a, a - c])), R = Math.min(phone ? 11 : 15, 0.4 * pitch + (phone ? 4 : 6)), purse = (c) => [x0 + (phone ? 25 : 32) * coins.indexOf(c), phone ? 17 : 20];

      for (const [k, v, yy] of [["coins", "coins", purse(1)[1]], ["row", FI ? "result" : "fewest", ROW], ["sum", FI ? "s" : "sum", LAB]]) L.push({ k: `name-${k}`, t: "text", x: x0 - (phone ? 24 : 34), y: yy, a: "end", s: v, f: phone ? 12 : 14.5, c: "is-code" });
      for (const c of coins) L.push({ k: `kind${c}`, t: "dot", x: purse(c)[0], y: purse(c)[1], r: phone ? 10.5 : 13, s: String(c), f: phone ? 12 : 14, c: `${metal(c)} is-f`, g: 0, z: 0.4, o: s && c > s ? 0.35 : 1 });

      // The chosen arcs of the smaller sums. Together they are a tree with the root 0.
      if (!ways) range(upto, (i) => { const a = i + 1; if (a !== s && !W.some((q) => q[0] === a)) L.push({ k: `t${a}`, t: "line", ...arc(a, T.last[a]), c: metal(T.last[a]), o: W.length && !f.paper && fresh == null ? 0.3 : 0.42, g: 0 }); });
      // The arcs of the present sum, one for each kind of coin. They move along the row together.
      const now = s ? coins.filter((c) => c <= s).map((c) => { const sure = p === "take" && !ways && T.last[s] === c; return { c, sure, pale: p === "take" && !ways && !sure }; }) : [];
      for (const { c, sure, pale } of now) L.push({ k: `a${c}`, t: "line", ...arc(s, c), c: `${metal(c)} ${pale ? "" : "is-bold"}`, head: pale ? 0 : phone ? 8 : 10, o: pale ? 0.3 : 1, g: sure ? 0.25 : 0.05, start: [X(s) + side(c), foot] });
      for (const { c, sure, pale } of now) { const [cx, cy] = crest(s, c); L.push({ k: `r${c}`, t: "dot", x: cx, y: cy, r: R, s: String(c), f: Math.max(10.5, 1.05 * R), c: `${metal(c)} is-f`, o: pale ? 0.4 : 1, g: sure ? 0.25 : 0, z: 1, start: purse(c) }); }
      // The way back, and the coins that it finds.
      const track = X(y == null ? x : y) - X(0);
      if (W.length) L.push({ k: "is", t: "text", x: x0 - (phone ? 24 : 34), y: BAR, a: "end", s: `${y} =`, f: phone ? 14 : 16, c: "is-num is-strong is-ok" });
      // During the film, the calculation of the present sum stands in the bar.
      const nums = now.map((q) => comma(val[s - q.c])), big = phone ? 14.5 : 18;
      const sum = !s ? "" : `${ways ? nums.join(" + ") : nums.length > 1 ? `min(${nums.join(", ")}) + 1` : `${nums[0]} + 1`}${p === "take" ? ` = ${comma(val[s])}` : ""}`, half = 0.3 * big * sum.length + 16;
      L.push({ k: "bar", t: "area", x: X(0) - 4, y: BAR - TALL / 2 - 4, w: Math.max(8, s ? 2 * half : 0, (W.length ? track : X(x) - X(0)) + 8), h: TALL + 8, r: 12 });
      W.forEach(([a, c], i) => {
        const now = fresh === i, u = c * pitch, r = Math.min(TALL / 2 - 5, u / 2 - 2.4), cx = X(a - c / 2);
        L.push({ k: `t${a}`, t: "line", ...arc(a, c), c: `${metal(c)} is-bold`, head: phone ? 8 : 10, g: now ? 0.25 : 0.05 });
        L.push({ k: `d${a}`, t: "line", x: X(a), y: LAB + 11, x2: X(a), y2: BAR - TALL / 2 - 4, c: "is-ok is-thin", o: 0.7, g: 0 });
        L.push({ k: `p${a}`, t: "cell", x: cx, y: BAR, w: u - 2.4, h: TALL, r: Math.min(10, u / 3), c: metal(c), g: 0, z: 0.2, ...(now ? { delay: 0.25, start: [cx, BAR - 12] } : {}) });
        L.push({ k: `c${a}`, t: "dot", x: cx, y: BAR, r, s: r > 6.4 ? String(c) : "", f: Math.min(19, Math.max(10.5, 1.1 * r)), c: `${metal(c)} is-f`, g: now ? 0.25 : 0, z: 0.9, start: crest(a, c), ...(now ? { time: 0.6, ease: "io" } : {}) });
      });
      if (s && (!ways || nums.length > 1)) {
        const cx = Math.max(X(0) - 4 + half, Math.min(X(x) - half, X(s)));
        L.push({ k: `calc${s}`, t: "text", x: cx, y: BAR, s: nb(sum), f: big, c: "is-num is-strong", start: [cx, BAR - 8] });
      }
      if (W.length) L.push({ k: "d0", t: "line", x: X(0), y: LAB + 11, x2: X(0), y2: BAR - TALL / 2 - 4, c: "is-ok is-thin", o: on.has(0) ? 0.7 : 0, g: 0 });

      // The sums below the boxes. If the boxes are narrow, only some of them have room.
      const shown = [];
      for (const i of [s, y, ...W.map(([a, c]) => a - c).reverse(), ...range(Math.floor(x / 5) + 1, (j) => 5 * j), ...range(x + 1)]) if (i != null && !shown.includes(i) && (pitch >= 20 || (shown.every((j) => Math.abs(i - j) * pitch > (phone ? 21 : 23)) && (i % 5 === 0 || i === s || i === y || on.has(i))))) shown.push(i);
      range(x + 1, (i) => {
        const known = i <= upto, here = i === s, back = s && s - i > 0 && coins.includes(s - i), chosen = back && p === "take" && !ways && T.last[s] === s - i, green = on.has(i) || (ways && i === y);
        const cls = here && !still ? "is-cur is-thick" : chosen || green ? "is-ok" : back ? (p === "ask" || ways ? "is-cur" : "is-done") : known ? "is-done" : "is-slot";
        L.push({ k: `b${i}`, t: "cell", x: X(i), y: ROW - (here ? 4 : 0), w: bw, h: BH, r: Math.min(10, bw / 3), c: `is-pick ${cls}`, g: here ? 0.25 : chosen ? 0.08 : 0, z: here ? 1 : 0.4, say: known ? `${t("sum", "summa")} ${i}: ${ways ? val[i] : coinsOf(val[i])}` : `${t("sum", "summa")} ${i}` });
        L.push({ k: `l${i}`, t: "text", x: X(i), y: LAB, s: shown.includes(i) ? String(i) : "", f: phone ? 12 : 13, c: here && !still ? "is-num is-strong is-cur" : green ? "is-num is-strong is-ok" : "is-num" });
        if (!known) return;
        const c = ways ? 0 : T.last[i], fly = here && p === "take" && !still;
        L.push({ k: `v${i}`, t: "text", x: X(i), y: ROW - (here ? 4 : 0), s: comma(val[i]), f: size, c: `is-num is-strong ${here && !still ? "is-cur" : chosen || green ? "is-ok" : ""}`, ...(fly && !ways ? { start: [X(i - c), ROW], hop: 0.8 * top(c), from: val[i - c], time: 0.55, delay: 0.12, ease: "io" } : fly ? { from: 0, time: 0.5 } : {}) });
      });
      board.draw(L, instant);
      if (phone && pitch < 17) board.follow(X(s || (fresh != null ? W[fresh][0] : y || 0)), instant);
      program.show(ways ? "ways" : W.length && !FI && !f.paper ? "back" : "fill");
      program.set(...(f.paper ? [] : f.code));
      const at = s || (y == null ? upto : y);
      show(ways ? [["summa", at], ["tapoja", at <= upto ? comma(T.ways[at]) : "–", still ? "is-ok" : ""]]
        : [[t("sum", "summa"), at], [phone ? t("coins", "kolikoita") : t("fewest coins", "kolikoita vähintään"), at <= upto ? T.fewest[at] : "–", y != null ? "is-ok" : ""], [t("steps", "askelia"), comma(coins.length * at)], [phone ? t("calls", "kutsuja") : t("calls without a table", "kutsuja ilman taulukkoa"), comma(T.calls[at])]]);
      ui.setCaption(f.cap);
    }

    player = film(fig, make(), 1000, draw);
    board.pick((key) => { if (view === "ways") return; const last = F[F.length - 1]; F[F.length - 1] = { ...last, way: null, ...ending(last.T, +key.slice(1)) }; swap(player, F); });
    const X = tools(ui);
    kinds = X.toggle(t("Coins", "Kolikot"), SETS.map((q, i) => [String(i), q.join(" ")]), "0", (k) => { set = +k; limit(x); swap(player, make()); });
    sums = X.slider(t("Sum", "Summa"), { min: 1, max: MOST[0], value: x }, (v) => { x = v; swap(player, make()); });
    function limit(v) { sums.input.max = view === "ways" ? 13 : MOST[set]; x = Math.min(v, +sums.input.max); sums.set(x); }
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------------- load
     A row of 121 lights, one for each sum. A thing moves a copy of the row to the right by its weight. In the second view,
     the loop goes over the row with a bar that is as long as the weight. If it goes in the wrong direction, it finds a
     light that it has turned on itself. In the third view, the row is packed into two words. */
  V.register("load", (fig) => {
    const LIMIT = 120, FIRST = [60, 55, 70, 30], MORE = [27, 44, 38, 33], LIGHT = ["is-c0", "is-c1", "is-c6", "is-c5", "is-c3", "is-c2", "is-c7", "is-c0"];
    const TITLE = { row: t("The possible loads", "Mitkä kuormat ovat mahdollisia?"), loop: t("The direction of the loop", "Miksi silmukka alkaa rajasta?"), bits: t("The whole row in one step", "Miten rivi siirtyy yhdellä kertaa?") };
    let view = "row", wrong = false, weights = FIRST.slice(), player = null, bare = null;
    const ui = V.frame(fig, { title: TITLE.row, split: true, tabs: [["row", t("The row", "Rivi")], ["loop", t("The loop", "Silmukka")], ["bits", t("The bits", "Bitit")]], tab: view, onTab: (key) => { view = key; if (key !== "loop") way.set(String(wrong = false)); see(); replay(player, make()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, board = new Board(ui, W, 270, { min: phone ? 340 : 620 }), show = facts(ui.stage);
    const loop = (cpp, python) => ({ cpp: `
for (int weight : weights) {  §round
    for (${cpp}) {  §loop
        if (possible[sum - weight]) {  §look
            possible[sum] = true;  §set
        }
    }
}`, python: `
for weight in weights:  §round
    for sum in ${python}:  §loop
        if possible[sum - weight]:  §look
            possible[sum] = True  §set` });
    const down = loop("int sum = limit; sum >= weight; sum--", "range(limit, weight - 1, -1)"), up = loop("int sum = weight; sum <= limit; sum++", "range(weight, limit + 1)");
    const program = new Program(ui, {
      cpp: { down: down.cpp, up: up.cpp, bits: `
std::bitset<121> possible = 1;  §one
for (int weight : weights) {  §round
    possible |= possible << weight;  §shift
}` },
      python: { down: down.python, up: up.python, bits: `
possible = 1  §one
for weight in weights:  §round
    possible |= possible << weight  §shift` },
    });

    // The loops of the chapter. `by` says for each sum which thing has turned on its light. -1 is the light at 0.
    function run(up) {
      const by = Array(LIMIT + 1).fill(null), rounds = [];
      by[0] = -1;
      weights.forEach((weight, i) => {
        const before = by.slice(), hits = [], look = (sum) => { if (by[sum - weight] != null) { hits.push(sum); if (by[sum] == null) by[sum] = i; } };
        if (up) for (let sum = weight; sum <= LIMIT; sum++) look(sum); else for (let sum = LIMIT; sum >= weight; sum--) look(sum);
        rounds.push({ i, weight, before, after: by.slice(), hits, fresh: hits.filter((sum) => before[sum] == null) });
      });
      let best = LIMIT;
      while (by[best] == null) best -= 1;
      const load = [];
      for (let sum = best; sum > 0; sum -= weights[by[sum]]) load.push(by[sum]);
      return { by, rounds, best, load };
    }

    // A step without its own caption keeps the one before it.
    const told = new Set();
    const make = (opening = true) => { told.clear(); let cap = ""; return steps(opening).map((f) => ({ ...f, cap: (cap = f.cap || cap) })); };
    function steps(opening) {
      const F = [], right = run(false), R = wrong ? run(true) : right, { best, load } = R, step = (more) => F.push({ hold: 3.4, ...more }), kg = load.map((i) => weights[i]);
      const bad = (sum) => right.by[sum] == null, twice = load.some((i, j) => load.indexOf(i) !== j), empty = right.by.map((_, sum) => (sum ? null : -1));
      const end = { by: R.by, bad, best, load, twice, code: [] };
      if (opening) step({ ...end, paper: true, hold: 4.6, cap: view === "loop" ? t("The table is a row of lights, with one light for each sum from 0 to 120. For every thing, the loop goes over the row once.", "Taulukko on rivi valoja, yksi jokaiselle summalle väliltä 0–120. Silmukka kulkee rivin läpi kerran jokaista esinettä kohden.")
        : view === "bits" ? (inPython() ? t("Python can store the whole row as the bits of **one large integer**.", "Python voi tallentaa koko rivin **yhden suuren kokonaisluvun** bitteinä.") : t("A `std::bitset` stores the row in two words with **64 bits** each.", "Rakenteessa `std::bitset` rivi on pakattu kahteen sanaan, joissa kummassakin on **64 bittiä**."))
          : t(`Every light is the sum of some of the things. The lift can carry ${LIMIT}, and the heaviest possible load is **${best}**.`, `Jokainen valo on summa, joka saadaan joistakin esineistä. Hissi kantaa ${LIMIT}, ja raskain mahdollinen kuorma on **${best}**.`) });
      step({ by: empty, code: [view === "bits" ? "one" : "round"], hold: 3, cap: t("As long as we haven't taken anything, only the sum **0** is possible.", "Aluksi mitään ei ole valittu, joten vain summa **0** on mahdollinen.") });
      R.rounds.forEach((r, n) => (view === "loop" ? sweep : slide)(r, n, right, step));
      const sum = kg.slice().reverse().join(" + ");
      step({ ...end, hold: 5, cap: twice ? t(`The last light is now at **${best}**, but this load needs ${twiceName(load)} twice. If every thing can only be taken once, the heaviest load is ${right.best}.`, `Suurin valo on nyt kohdassa **${best}**, mutta siinä sama esine on mukana kahdesti: ${sum}. Todellisuudessa raskain kuorma on ${right.best}.`)
        : wrong && best === right.best ? t(`Here the largest sum is right, but only by chance. The red lights are sums that use a thing twice.`, `Tässä suurin summa on sattumalta oikein. Punaiset valot ovat summia, joissa sama esine on mukana kahdesti.`)
          : t(`The last light is at **${best}**, so the heaviest load is ${load.length > 1 ? sum : "a single thing"}. You can drag the things above to change their weights.`, `Viimeinen valo on kohdassa **${best}**, joten raskain kuorma on ${sum}. Voit muuttaa esineiden painoja vetämällä niitä.`) });
      return F;
    }
    const twiceName = (load) => { const i = load.find((q, j) => load.indexOf(q) !== j); return t(`the thing with the weight ${weights[i]}`, String(weights[i])); };

    // One round as a movement of the whole row: the copy goes up, moves to the right, and comes down again.
    function slide({ i, weight, before, after, fresh }, n, _, step) {
      const from = before.flatMap((b, sum) => (b == null ? [] : [sum])), over = from.map((sum) => sum + weight).filter((sum) => sum > LIMIT), bits = view === "bits", quick = n > 3 ? 0.45 : n > 1 ? 0.75 : 1, code = bits ? ["shift"] : ["loop", "look", "set"];
      const some = from.length > 4 ? t("all sums so far", "kaikki aiemmat summat") : and(from);
      const cap = bits
        ? (n === 0 ? t(`The operator \`<<\` moves all of the bits by ${weight} places. Since larger sums are on the right in this picture, the bits move to the right.`, `Operaattori \`<<\` siirtää kaikkia bittejä ${weight} paikkaa. Tässä kuvassa suuret summat ovat oikealla, joten bitit siirtyvät oikealle.`)
          : n === 1 ? t(`The computer moves ${inPython() ? "many bits" : "a whole word"} in a single step, so **all ${LIMIT + 1} sums** are done after a few steps.`, `Tietokone siirtää ${inPython() ? "monta bittiä" : "kokonaisen sanan"} yhdellä kertaa, joten **kaikki ${LIMIT + 1} summaa** käsitellään muutamalla askeleella.`)
            : inPython() ? t("Some of the bits are now behind the limit. The integer has room for them as well, but we only look at the sums up to 120.", "Osa biteistä on nyt rajan takana. Kokonaisluvussa on tilaa niillekin, mutta katsomme vain summia lukuun 120 asti.")
              : t("Bits that go beyond the end are lost, since the row has only 121 places.", "Lopun yli menevät bitit katoavat, koska rivillä on vain 121 paikkaa."))
        : n === 0 ? t(`Taking the thing with the weight ${weight} makes a sum larger by ${weight}. A copy of the row therefore moves to the right by **${weight}**.`, `Jos otamme esineen, jonka paino on ${weight}, summa kasvaa ${weight}:llä. Siksi rivin kopio siirtyy **${weight}** askelta oikealle.`)
          : over.length && !told.has("over") && told.add("over") ? t(`${over.length === 1 ? `The sum ${over[0]} is` : `The sums ${over.length > 4 ? `above ${LIMIT}` : and(over)} are`} too heavy for the lift, so ${over.length === 1 ? "this light is" : "these lights are"} lost behind the limit.`, `${over.length === 1 ? `Summa ${over[0]} on` : `Summat ${over.length > 4 ? `yli ${LIMIT}` : and(over)} ovat`} hissille liikaa, joten ${over.length === 1 ? "tämä valo katoaa" : "nämä valot katoavat"} rajan taakse.`)
            : n === 1 ? t(`The next thing weighs ${weight}. With it, ${from.length > 4 ? some : from.length > 1 ? `the sums ${some}` : `the sum ${some}`} ${from.length > 1 ? "become" : "becomes"} ${and(from.map((q) => q + weight))}.`, `Seuraava esine painaa ${weight}. Kopiossa on ${some}, ja tämän esineen kanssa niistä tulee ${and(from.map((q) => q + weight))}.`)
              : t(`The next thing moves the copy to the right by ${weight}.`, `Esine, jonka paino on ${weight}, siirtää kopiota ${weight} askelta oikealle.`);
      step({ by: before, i, copy: from, p: "lift", code, hold: 0.7 * quick, cap });
      step({ by: before, i, copy: from, p: "shift", code, hold: (n < 3 ? 3.6 : 1.4) * (n > 3 ? 0.6 : 1), cap });
      step({ by: after, i, copy: from, p: "sink", fresh, code, hold: (n ? 1.8 : 3.4) * quick, cap: n === 0 ? t("The lights of the copy join the row. The old lights stay on, since we can also leave the thing out.", "Kopion valot lisätään riviin. Vanhat valot jäävät palamaan, koska esineen voi myös jättää pois.") : null });
    }
    // One round of the loop. At first the bar stops at each light that it finds, and later it goes over the whole row at once.
    function sweep({ i, weight, before, after, hits, fresh }, n, right, step) {
      const a = wrong ? weight : LIMIT, z = wrong ? LIMIT : weight, by = before.slice(), code = ["loop", "look"], bad = (sum) => right.by[sum] == null;
      if (n > 1) {
        step({ by: before, i, bar: a, code, hold: 0.8, cap: n === 2 ? t("For the other things, the loop goes over the row in the same way.", "Silmukka käy rivin läpi samalla tavalla muiden esineiden kohdalla.") : null });
        step({ by: after, i, bar: z, was: a, bad, fresh, code: ["loop", "look", "set"], hold: 2.2, cap: null });
        return;
      }
      step({ by: before, i, bar: a, bad, code, hold: n ? 3 : 4.4, cap: n ? (wrong ? t(`The next thing has the weight ${weight}, so the loop starts at the sum ${a}.`, `Seuraavan esineen paino on ${weight}, joten silmukka alkaa summasta ${a}.`) : t(`The next thing has the weight ${weight}. The loop starts at the sum ${a} again.`, `Seuraavan esineen paino on ${weight}, ja silmukka alkaa taas summasta ${a}.`)) : wrong ? t(`This time, the loop goes from left to right, starting at the sum ${a}.`, `Nyt silmukka kulkee vasemmalta oikealle, joten se alkaa summasta ${a}.`)
        : t("The bar is as long as the thing is heavy: its right end is at `sum`, and its left end is at `sum - weight`.", "Palkki on yhtä pitkä kuin esineen paino. Sen oikea pää on kohdassa `sum` ja vasen pää kohdassa `sum - weight`.") });
      let at = a;
      for (const sum of hits) {
        const own = by[sum - weight] === i, twice = own && bad(sum);
        if (by[sum] == null) by[sum] = i;
        step({ by: by.slice(), i, bar: sum, was: at, bad, fresh: [sum], twice, code: ["look", "set"], hold: twice ? 4.4 : n ? 2.4 : 3.2,
          cap: twice ? t(`The light at ${sum - weight} was turned on by the same thing. With ${sum - weight} + ${weight} = **${sum}**, this thing is now used **twice**.`, `Silmukka on itse sytyttänyt valon kohtaan ${sum - weight}. Nyt se löytää tämän valon, ja summassa ${sum - weight} + ${weight} = **${sum}** esine on mukana **kahdesti**.`)
            : t(`The light at ${sum - weight} is on, so ${sum - weight} + ${weight} = **${sum}** is possible as well.`, `Kohdassa ${sum - weight} on valo, joten myös ${sum - weight} + ${weight} = **${sum}** on mahdollinen.`) });
        at = sum;
      }
      if (at !== z || !wrong) step({ by: after, i, bar: z, was: at, bad, code, hold: n ? 2.4 : 3.6, cap: wrong ? null : t("The left end is always at a place that the loop hasn't reached yet in this round. This makes sure that every thing is used **only once**.", "Vasen pää on aina kohdassa, jossa silmukka ei ole vielä käynyt tällä kierroksella. Siksi jokaista esinettä käytetään **vain kerran**.") });
    }

    const [X0, U, THING, LANE, COPY, ROW, LH, LAB, NAME] = phone ? [22, 3.16, 26, 92, 152, 208, 36, 239, 0] : [106, 5.5, 26, 88, 146, 206, 40, 241, 86], X = (sum) => X0 + U * sum, WALL = X(LIMIT) + (phone ? 11 : 15);
    // The things above. Their width is their weight on a smaller scale.
    const scale = () => Math.min(phone ? 1.3 : 2, (X(LIMIT) - X0 - 34 - 6 * (weights.length - 1)) / weights.reduce((a, b) => a + b, 0));
    const slots = () => { const k = scale(); let x = X0 - 3; return weights.map((w) => { const q = { x: x + (w * k) / 2, w: w * k }; x += w * k + 6; return q; }); };
    const rest = new Lines(board, [["var(--border-strong)", phone ? 1.2 : 1.8]]);
    rest.set({ ends: range(LIMIT + 1).flatMap((sum) => [X(sum), ROW - LH / 2 + 6, X(sum), ROW + LH / 2 - 6]), kind: range(LIMIT + 1, () => 0) }, { instant: true });
    function draw(f, instant) {
      const { by, i, copy = [], p, fresh = [], bar, was, best, load, twice, bad = () => false } = f, L = [], S = slots(), weight = weights[i], many = by.filter((b) => b != null).length > 40;
      const light = (sum) => (by[sum] < 0 ? "is-c7" : bad(sum) ? "is-bad" : LIGHT[by[sum]]), wide = phone ? 2.6 : 4.6;
      if (!phone) for (const [k, y, text] of [["things", THING, t("things", "esineet")], ["row", ROW, "possible"]]) L.push({ k: `name-${k}`, t: "text", x: NAME, y, a: "end", s: text, f: 14.5, c: k === "row" ? "is-code" : "is-strong" });
      // The limit of the lift, and the words of the bitset.
      if (view === "bits") {
        const words = inPython() ? [[0, 120, t("one integer", "yksi kokonaisluku")]] : [[0, 63, t("first word", "ensimmäinen sana")], [64, 127, t("second word", "toinen sana")]];
        words.forEach(([a, b, text], j) => { const right = Math.min(X(b) + U / 2, X(LIMIT) + 7 * U); L.push({ k: `w${words.length}-${j}`, t: "area", x: X(a) - U / 2 - 1, y: ROW - LH / 2 - 6, w: right - X(a) + U / 2 + (words.length > 1 ? 0 : 3), h: LH + 12, r: 8, c: "is-line is-cur" }, { k: `wn${words.length}-${j}`, t: "text", x: X(a), y: LAB + 26, a: "start", s: text, f: phone ? 12.5 : 14, c: "is-cur" }); });
      }
      L.push({ k: "wall", t: "line", x: WALL, y: phone ? 66 : 62, x2: WALL, y2: ROW + LH / 2 + 4, c: "is-bad is-bold", o: view === "bits" ? 0.35 : 0.9, g: 0 });
      L.push({ k: "wn", t: "text", x: WALL + (phone ? 4 : 0), y: phone ? 56 : 50, a: phone ? "end" : "middle", s: `${t("limit", "raja")} ${LIMIT}`, f: phone ? 12.5 : 14, c: "is-bad is-strong" });

      // The things. The present one comes down as a bar with its length in the scale of the row.
      weights.forEach((w, j) => {
        const on = j === i || (load && load.includes(j)), past = i != null ? j < i : !!load;
        L.push({ k: `t${j}`, t: "cell", x: S[j].x, y: THING, w: S[j].w, h: 34, r: 9, s: String(w), f: phone ? 14 : 17, c: `is-grab ${LIGHT[j]} ${on ? "is-f" : ""}`, o: past && !on ? 0.5 : 1, g: j === i ? 0.2 : 0, z: on ? 0.9 : 0.4, say: t(`thing with the weight ${w}`, `esine, jonka paino on ${w}`) });
      });
      const lane = (k, a, j, more) => L.push({ k, t: "cell", x: X(a + weights[j] / 2), y: LANE, w: U * weights[j] - 2, h: phone ? 28 : 32, r: 8, s: String(weights[j]), f: phone ? 14 : 17, c: `${LIGHT[j]} is-f`, z: 0.8, g: 0.1, start: [S[j].x, THING, S[j].w, 34], ...more });
      if (copy.length && p !== "sink") lane("bar", 0, i);
      if (bar != null) {
        const time = was == null ? {} : { time: Math.min(1.3, 0.25 + Math.abs(bar - was) / 60), ease: "io" }, a = X(bar - weight), b = X(bar), found = by[bar - weight] != null, c = twice ? "is-bad" : fresh.length === 1 ? "is-ok" : "is-cur", f2 = phone ? 12 : 14, [left, over] = [`sum - weight = ${bar - weight}`, `sum = ${bar}`];
        lane("bar", bar - weight, i, { ...time, ...(twice ? { c: "is-bad is-f" } : {}) });
        for (const [k, x, on] of [["l", a, found], ["r", b, found]]) L.push({ k: `e${k}`, t: "line", x, y: LANE + 18, x2: x, y2: ROW - LH / 2 - 3, c: `${on ? c : "is-cur"} is-dash`, head: 7, g: 0, ...time });
        // The names of both ends. `sum - weight` stands where it has room.
        const wl = 0.6 * f2 * left.length + 8, inside = b - a > wl + 8, before = a - X0 > wl - 8;
        L.push({ k: "nl", t: "text", x: inside ? a + 8 : before ? a - 8 : b + 8, y: LANE + 36, a: inside || !before ? "start" : "end", s: left, f: f2, c: `is-code ${found ? c : "is-cur"}`, ...time });
        L.push({ k: "nr", t: "text", x: b - 8, y: LANE + 60, a: "end", s: over, f: f2, c: `is-code ${found ? c : "is-cur"}`, ...time });
      }
      if (load) { let a = 0; load.slice().reverse().forEach((j, n, all) => { const again = twice && all.indexOf(j) !== n; lane(`load${n}`, a, j, again ? { c: "is-bad is-f", s: t(`${weights[j]} again`, `${weights[j]} uudestaan`) } : {}); a += weights[j]; }); }

      // The lights of the row, and the copy.
      by.forEach((b, sum) => {
        if (b == null) return;
        const now = fresh.includes(sum), late = now && was != null && fresh.length > 1 ? (1.1 * Math.abs(sum - was)) / Math.max(1, Math.abs(bar - was)) : now && bar != null ? 0.35 : 0, top = best === sum;
        L.push({ k: `s${sum}`, t: "cell", x: X(sum), y: ROW, w: top ? wide + 1.4 : wide, h: LH, r: wide / 2, c: `${light(sum)} is-f`, g: top || now ? 0.3 : many ? 0 : 0.1, z: 0.5, ...(now ? (p === "sink" ? { start: [X(sum), COPY], time: 0.45, ease: "in" } : { delay: instant ? 0 : late, start: [X(sum), ROW, wide, 4] }) : {}) });
      });
      if (copy.length && p !== "sink") { const a = X(p === "shift" ? weight : 0) - U, b = Math.min(W - 1, X(p === "shift" ? LIMIT + weight : LIMIT) + U); L.push({ k: "copy", t: "area", x: a, y: COPY - (phone ? 16 : 19), w: b - a, h: phone ? 32 : 38, r: 7, c: `${LIGHT[i]} is-soft`, start: [X(0) - U, ROW - LH / 2, X(LIMIT) - X(0) + 2 * U, LH], ...(p === "shift" ? { time: 0.9, ease: "io" } : {}) }); }
      const roomy = view === "bits" && inPython();   // the integer of Python also has the sums behind the limit
      if (p !== "sink") copy.forEach((sum) => { const to = p === "lift" ? sum : sum + weight, lost = to > LIMIT && !roomy; L.push({ k: `c${sum}`, t: "cell", x: Math.min(X(to), W - 4), y: COPY, w: wide, h: phone ? 26 : 30, r: wide / 2, c: `${lost ? "is-bad" : LIGHT[i]} is-f`, g: many ? 0 : 0.15, z: 1.2, start: [X(sum), ROW, wide, LH], ...(p === "shift" ? { time: 0.9, ease: "io" } : {}) }); });
      else copy.forEach((sum) => { const to = sum + weight; if (to > LIMIT) L.push({ k: `c${sum}`, t: "cell", x: Math.min(X(to), W - 4), y: roomy ? ROW : ROW + 60, w: wide, h: 30, r: wide / 2, c: `${roomy ? LIGHT[i] : "is-bad"} is-f`, o: 0, g: 0, time: 0.7, ease: "in" }); });
      if (copy.length && p === "shift" && !phone) L.push({ k: "plus", t: "text", x: NAME, y: COPY, a: "end", s: `+ ${weight}`, f: 17, c: `is-num is-strong ${LIGHT[i]}` });

      // The sums below the row, as far as they have room. The best one and the new ones come first.
      const shown = [], gap = phone ? 25 : 27;
      for (const sum of [best, ...(fresh.length < 6 ? fresh : []), 0, LIMIT, ...(p === "shift" ? [] : fresh), ...by.flatMap((b, sum) => (b == null ? [] : [sum])).reverse()]) if (sum != null && shown.every((q) => q === sum || Math.abs(q - sum) * U >= gap) && !shown.includes(sum)) shown.push(sum);
      for (const sum of shown) L.push({ k: `n${sum}`, t: "text", x: X(sum), y: LAB, s: String(sum), f: phone ? 12 : 13, c: `is-num ${by[sum] == null ? "" : `is-strong ${sum === best ? (twice ? "is-bad" : "is-ok") : bad(sum) ? "is-bad" : ""}`}` });
      if (best != null) L.push(...crown("best", X(best), ROW - LH / 2 - (phone ? 13 : 15), phone ? 17 : 22, twice ? "is-bad" : "is-c3"));
      board.draw(L, instant);
      program.show(view === "bits" ? "bits" : wrong ? "up" : "down");
      program.set(...f.code);
      const sums = by.filter((b) => b != null).length;
      show(view === "bits" ? [[t("steps with the loop", "askelia silmukalla"), weights.reduce((a, w) => a + LIMIT - w + 1, 0)], [t("moves of the row", "rivin siirtoja"), weights.length, "is-ok"]]
        : [[t("things", "esineitä"), weights.length], [t("possible sums", "mahdollisia summia"), sums], [t("heaviest load", "raskain kuorma"), best == null ? "–" : best, twice ? "is-bad" : best == null ? "" : "is-ok"]]);
      ui.setCaption(f.cap);
    }

    const X2 = tools(ui);
    player = film(fig, make(), 1000, draw);
    const way = X2.toggle(t("The loop goes", "Silmukka kulkee"), [["false", t("from the right", "oikealta")], ["true", t("from the left", "vasemmalta")]], "false", (key) => { wrong = key === "true"; replay(player, make(false)); });
    const more = X2.button(t("Another thing", "Uusi esine"), () => { weights.push(MORE[weights.length - FIRST.length]); see(); swap(player, make()); });
    bare = X2.button(t("The first four things", "Ensimmäiset neljä esinettä"), () => { weights = FIRST.slice(); see(); swap(player, make()); });
    function see() {
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      board.size(W, view === "bits" ? 288 : phone ? 262 : 266);
      way.el.hidden = view !== "loop"; more.disabled = weights.length >= FIRST.length + MORE.length; bare.disabled = String(weights) === String(FIRST);
    }
    let held = null;
    board.drag((key, x, y, phase) => {
      const j = +key.slice(1);
      if (phase === "start") { held = { x, w: weights[j], k: scale() }; return; }
      const w = Math.max(25, Math.min(LIMIT, Math.round(held.w + (x - held.x) / held.k)));
      if (w === weights[j]) return;
      weights[j] = w;
      see();
      swap(player, make());
    });
    see();
    inPython(() => { if (view === "bits") swap(player, make(), player.i); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ subsequence
     Each number is a point, and its colour is the length of the longest subsequence that ends with it. In the first view,
     all smaller numbers before a number lie in the region to the left of it and below it. In the second view, the list
     `ends` is a staircase, and a new number flies over all lower steps to the first one that isn't lower. The third view
     does the same with many random numbers. */
  V.register("subsequence", (fig) => {
    const FIRST = [4, 1, 5, 6, 3, 4, 3, 8], SIZES = [50, 100, 200, 500, 1000, 2000];
    const TITLE = { loops: t("The longest subsequence for each number", "Mitkä luvut voivat olla tämän edellä?"), search: t("The smallest end for each length", "Mihin uusi luku tulee?"), many: t("Two loops and a binary search", "Kuinka paljon nopeampi binäärihaku on?") };
    let view = "loops", numbers = FIRST.slice(), size = 2, seed = 2, player = null, big = null;
    const ui = V.frame(fig, { title: TITLE.loops, split: true, tabs: [["loops", t("Two loops", "Kaksi silmukkaa")], ["search", t("Binary search", "Binäärihaku")], ["many", t("Many numbers", "Paljon lukuja")]], tab: view, onTab: (key) => { view = key; see(); replay(player, make()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 840, board = new Board(ui, W, 306, { min: phone ? 340 : 620 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { loops: `
for (int i = 0; i < n; i++) {  §next
    for (int j = 0; j < i; j++) {  §look
        if (numbers[j] < numbers[i]) {  §look
            length[i] = std::max(length[i], length[j] + 1);  §take
        }
    }
    longest = std::max(longest, length[i]);  §end
}`, search: `
std::vector<int> ends;
for (int number : numbers) {  §next
    auto place = std::ranges::lower_bound(ends, number);  §look
    if (place == ends.end()) {  §push
        ends.push_back(number);  §push
    } else {  §put
        *place = number;  §put
    }
}` },
      python: { loops: `
for i in range(n):  §next
    for j in range(i):  §look
        if numbers[j] < numbers[i]:  §look
            length[i] = max(length[i], length[j] + 1)  §take
    longest = max(longest, length[i])  §end`, search: `
ends = []
for number in numbers:  §next
    place = bisect.bisect_left(ends, number)  §look
    if place == len(ends):  §push
        ends.append(number)  §push
    else:  §put
        ends[place] = number  §put` },
    });

    /* The function with the binary search. For each step it stores the list `ends` as positions, the elements that the
       search has looked at, and the number before the new one. */
    function search(list) {
      const ends = [], steps = [], prev = [];
      let count = 0;
      list.forEach((x, i) => {
        const looked = [];
        let place = 0, n = ends.length;
        while (n > 0) { const half = n >> 1, mid = place + half; looked.push(mid); if (list[ends[mid]] < x) { place = mid + 1; n -= half + 1; } else n = half; }
        count += looked.length;
        prev.push(place ? ends[place - 1] : -1);
        const old = place < ends.length ? ends[place] : null;
        ends[place] = i;
        steps.push({ i, place, old, looked, count, ends: list.length > 60 && i % 5 && i !== list.length - 1 ? null : ends.slice() });
      });
      const length = [], chain = [];
      prev.forEach((p, i) => length.push(p < 0 ? 1 : length[p] + 1));
      for (let i = ends[ends.length - 1]; i >= 0; i = prev[i]) chain.unshift(i);
      return { steps, prev, length, chain, count, longest: ends.length };
    }

    function make(opening = true) {
      if (view === "many") return crowd();
      const n = numbers.length, R = search(numbers), F = [], step = (more) => F.push({ R, hold: 3.4, ...more }), N = numbers, told = new Set();
      const once = (key, cap) => (told.has(key) ? null : (told.add(key), cap)), list = (q) => nb(`[${q.map((i) => N[i]).join(", ")}]`);
      const result = view === "loops" ? t(`The longest increasing subsequence is **${list(R.chain)}**, which makes the result ${R.longest}.`, `Pisin nouseva alijono on **${list(R.chain)}**, joten tulos on ${R.longest}.`)
        : t(`At the end, the list \`ends\` has ${plural(R.longest, "element")}. This is the **length** of the longest increasing subsequence.`, `Listalla \`ends\` on ${plural(R.longest, "alkio", "alkiota")}, joten pisimmän nousevan alijonon pituus on **${R.longest}**.`);
      const last = { done: n, chain: R.chain, ends: R.steps[n - 1].ends, code: ["end"], count: view === "loops" ? (n * (n - 1)) / 2 : R.count };
      if (opening) step({ ...last, paper: true, hold: 4.6, code: [], cap: view === "loops" ? t("The colour of a number shows the length of the longest subsequence that ends with it. The line leads back to the number before.", "Luvun väri kertoo, kuinka pitkä on pisin siihen päättyvä alijono, ja viiva johtaa edelliseen lukuun.") : t("On the right is the list `ends`. For every length, it contains the smallest number that such a subsequence can end with.", "Oikealla on lista `ends`. Siinä on jokaiselle pituudelle pienin luku, johon sen pituinen alijono voi päättyä.") });
      step({ done: 0, ends: [], code: [], count: 0, cap: view === "loops" ? t("For each number, we look for the longest subsequence that **ends with it**.", "Etsimme jokaiselle luvulle pisimmän alijonon, joka **päättyy siihen**.") : t("The numbers come one after the other, from left to right. The list `ends` is still empty.", "Lista `ends` on vielä tyhjä. Luvut tulevat yksi kerrallaan vasemmalta oikealle.") });
      N.forEach((x, i) => {
        const p = R.prev[i], len = R.length[i];
        if (view === "loops") {
          const cand = range(i).filter((j) => N[j] < x), slow = i < 4 || i === n - 1, count = (i * (i + 1)) / 2;
          const ask = !cand.length ? once(i ? "none" : "first", i ? t(`No number before the ${x} is smaller, so its length is **1**.`, `Mikään aiempi luku ei ole pienempi kuin ${x}, joten pituus on **1**.`) : t(`There's no number before the ${x}, so its length is **1**.`, `Luvun ${x} edellä ei ole lukuja, joten pituus on **1**.`))
            : once("some", t(`The numbers that can come before the ${x} are the ones to its left and **below it**: ${cand.length > 1 ? and(cand.map((j) => N[j])) : `only the ${N[cand[0]]}`}.`, `Luvun ${x} edellä voivat olla luvut, jotka ovat siitä vasemmalla ja **sen alapuolella**. Tässä ${cand.length > 1 ? `ne ovat ${and(cand.map((j) => N[j]))}` : `se on vain ${N[cand[0]]}`}.`))
              || t(`Among the smaller numbers before the ${x}, we choose one with the **largest length**.`, `Valitsemme lukua ${x} edeltävistä pienemmistä luvuista sellaisen, jolla on **suurin pituus**.`);
          if (cand.length && slow) step({ done: i, i, cand, p: "ask", ends: [], code: ["next", "look"], count, hold: 3.6, cap: ask });
          step({ done: i + 1, i, cand, prev: p, ends: [], code: cand.length ? ["take"] : ["next"], count, hold: slow ? 3 : 1.5, cap: cand.length && slow ? t(`Their largest length is ${len - 1}, which gives the ${x} the length ${nb(`${len - 1} + 1 =`)}\u00a0**${len}**.`, `Niistä suurin pituus on ${len - 1}, joten luku ${x} saa pituuden ${nb(`${len - 1} + 1 =`)}\u00a0**${len}**.`) : cand.length ? null : ask });
        } else {
          const { place, old, looked, ends, count } = R.steps[i], size = i ? R.steps[i - 1].ends.length : 0, before = i ? R.steps[i - 1].ends : [], end = old == null, same = !end && N[old] === x;
          // `ends` can have an element that is further to the left than the one before it. Then it isn't a subsequence itself.
          const mixed = ends.findIndex((q, k) => k && q < ends[k - 1]), is = mixed > 0 && once("mixed", t(`Now \`ends\` is ${list(ends)}. This isn't a subsequence itself, since the ${N[ends[mixed]]} comes before the ${N[ends[mixed - 1]]}. Each element is merely the **end** of one.`, `Nyt \`ends\` on ${list(ends)}. Se ei itse ole alijono, koska ${N[ends[mixed]]} on listalla ennen lukua ${N[ends[mixed - 1]]}. Jokaiseen näistä luvuista kuitenkin **päättyy** jokin alijono.`));
          const go = !size ? t(`The ${x} is the first number, which also makes it the first element of \`ends\`.`, `${x} on ensimmäinen luku, joten siitä tulee listan \`ends\` ensimmäinen alkio.`)
            : end ? once("end", t(`The ${x} is larger than all of the elements, so it goes to the **end**. This gives us a longer subsequence than before.`, `Kaikki alkiot ovat pienempiä kuin ${x}, joten luku ${x} menee **loppuun**. Olemme löytäneet entistä pidemmän alijonon.`)) || t(`The ${x} is larger than all of the elements again, so it goes to the end as well.`, `Kaikki alkiot ovat taas pienempiä kuin ${x}, joten luku ${x} menee loppuun.`)
              : same ? t(`The first element that isn't smaller is also a ${x}, so the list doesn't change.`, `Ensimmäinen alkio, joka ei ole pienempi, on myös ${x}, joten lista pysyy samana.`)
                : once("put", t(`The first element that isn't smaller than ${x} is the ${N[old]}. The ${x} **takes its place**, since a smaller end is easier to continue.`, `Ensimmäinen alkio, joka ei ole pienempi kuin ${x}, on ${N[old]}, ja ${x} **tulee sen tilalle**. Alijonoa on helpompi jatkaa, kun sen loppu on pienempi.`))
                  || t(`The ${x} takes the place of the ${N[old]}. It can continue the subsequence that ends with the ${N[ends[place - 1]]}.`.replace(/ It can.*undefined\.$/, ""), `Luku ${x} tulee luvun ${N[old]} tilalle.`);
          step({ done: i, i, p: "ask", place, looked, ends: before, code: ["next", "look"], count, hold: size ? 1.6 : 1, cap: go });
          step({ done: i + 1, i, place, old, prev: p, ends, code: [end ? "push" : "put"], count, hold: i < 5 ? 2.8 : 2, cap: is ? null : go });
          if (is) step({ done: i + 1, i, place, prev: p, ends, code: ["put"], count, hold: 5, mixed: [ends[mixed], ends[mixed - 1]], cap: is });
        }
      });
      step({ ...last, hold: 4.6, cap: `${result} ${t("You can drag the numbers up and down.", "Voit vetää lukuja ylös ja alas.")}` });
      let cap = "";
      return F.map((f) => ({ ...f, cap: (cap = f.cap || cap) }));
    }

    const RAMP = range(33, (k) => ramp(k / 32)), cloud = new Points(board, phone ? [16, 22, 190, 216] : [44, 22, 400, 216], { palette: [...RAMP, "var(--vz-c7)"], size: phone ? 4.4 : 5.6 });
    const lines = new Lines(board, [["var(--vz-ok)", phone ? 2 : 2.6], ["var(--border-strong)", 1]]);
    const BASE = 248, UP = 22.5, Yv = (v) => BASE - 17 - UP * v, tone = (len, most) => (len - 1) / (Math.max(4, most) - 1);
    // The places of the points and of the steps, for each view.
    const spot = () => { const n = numbers.length; if (view === "loops") { const a = phone ? 66 : 118, d = (phone ? 396 : 792) - a; return { X: (i) => a + (d * i) / (n - 1), R: phone ? 14.5 : 16 }; } const a = phone ? 20 : 60, d = (phone ? 206 : 424) - a; return { X: (i) => a + (d * i) / (n - 1), R: phone ? 12 : 16 }; };
    const stair = (n, most) => { const [a, b] = phone ? [240, 422] : [508, 806], room = b - a, w = Math.min(phone ? 40 : 66, room / Math.max(most, 1)); return { x: (k) => a + w * (k + 0.5), w, a, b }; };
    function draw(f, instant) { (view === "many" ? drawMany : drawFew)(f, instant); ui.setCaption(f.cap); program.show(view === "loops" ? "loops" : "search"); program.set(...(f.code || [])); }
    function drawFew(f, instant) {
      const { R, done, i, cand = [], p, place, looked = [], old, prev, ends, chain, mixed = [] } = f, L = [], n = numbers.length, N = numbers, { X, R: r } = spot(), loops = view === "loops", on = new Set(chain || []), len = R.length, fs = phone ? 14 : 17, LAB = BASE + 33;
      if (cloud.n) { cloud.clear(); lines.set({ ends: [], kind: [] }, { instant: true }); }
      // Everything to the left of the number and below it.
      if (loops && i != null) { const a = X(0) - 26, b = (X(Math.max(0, i - 1)) + X(i)) / 2; if (i) L.push({ k: "zone", t: "area", x: a, y: Yv(N[i]) + 5, w: b - a, h: BASE + 6 - Yv(N[i]) - 5, r: 10, c: "is-cur", o: p === "ask" ? 1 : 0.6, start: [b, Yv(N[i]) + 5, 1, BASE + 1 - Yv(N[i])] }); }
      L.push({ k: "base", t: "line", x: X(0) - 26, y: BASE + 6, x2: X(n - 1) + 26, y2: BASE + 6, c: "is-axis" });
      // A line from each number to the one before it.
      range(done, (j) => {
        const q = R.prev[j];
        if (q < 0) return;
        const [x, y, x2, y2] = [X(j), Yv(N[j]), X(q), Yv(N[q])], d = Math.hypot(x2 - x, y2 - y), ux = (x2 - x) / d, uy = (y2 - y) / d, way = on.has(j), now = j === i;
        L.push({ k: `l${j}`, t: "line", x: x + ux * r, y: y + uy * r, x2: x2 - ux * (r + 1), y2: y2 - uy * (r + 1), c: way ? "is-ok is-bold is-flow" : now ? "is-cur is-bold" : "is-c7", o: way || now ? 1 : 0.55, g: way || now ? 0.2 : 0, start: [x + ux * r, y + uy * r] });
      });
      if (!loops && p === "ask") { const S = stair(n, Math.max(R.longest, 4)), x = X(i) + r + 4, y = Yv(N[i]); L.push({ k: "ray", t: "line", x, y, x2: S.x(place) - (place < ends.length ? Math.min(r, S.w / 2 - 2) + 4 : 0), y2: y, c: "is-cur is-dash", head: 9, g: 0, start: [x, y], time: 0.7, ease: "io" }); }
      if (!phone) L.push({ k: "name0", t: "text", x: loops ? X(0) - 38 : (X(0) + X(n - 1)) / 2, y: loops ? 118 : LAB, a: loops ? "end" : "middle", s: "numbers", f: 14.5, c: "is-code" });
      range(n, (j) => {
        const known = j < done, now = j === i, in2 = cand.includes(j), v = known && !now ? tone(len[j], R.longest) : null;
        L.push({ k: `n${j}`, t: "dot", x: X(j), y: Yv(N[j]), r: now ? r + 1.5 : r, s: String(N[j]), f: fs, ...(v == null ? { c: `is-grab ${now ? "is-cur is-f" : ""}` } : { v, c: "is-grab" }), o: p === "ask" && loops && known && !in2 ? 0.35 : 1, g: now || on.has(j) ? 0.25 : 0, z: now ? 1 : 0.5, say: t(`${N[j]} at position ${j}`, `${N[j]} kohdassa ${j}`) });
      });
      if (loops) {
        // The list `length`. A length has the same colour as its number.
        L.push({ k: "name", t: "text", x: X(0) - (phone ? 26 : 38), y: LAB, a: "end", s: "length", f: phone ? 11.5 : 14.5, c: "is-code" });
        range(n, (j) => {
          const known = j < done, now = j === i, in2 = cand.includes(j), best = now && known;
          L.push({ k: `c${j}`, t: "cell", x: X(j), y: LAB, w: phone ? 34 : 46, h: 32, r: 8, s: known ? String(len[j]) : "", f: phone ? 16 : 18, ...(known ? { v: tone(len[j], R.longest) } : { c: now ? "is-cur" : "is-slot" }), o: i != null && known && !in2 && !now && p === "ask" ? 0.35 : 1, g: best || (prev === j && now) ? 0.2 : 0, z: 0.5 });
          if (in2 && known) L.push({ k: `u${j}`, t: "line", x: X(j), y: Yv(N[j]) + r + 2, x2: X(j), y2: LAB - 19, c: `${prev === j ? "is-ok" : "is-cur"} is-dash`, o: p === "ask" || prev === j ? 0.9 : 0.25, g: 0 });
        });
      } else {
        // The staircase. Each step carries its number, and a new number flies over all steps that are lower.
        const most = Math.max(R.longest, 4), S = stair(n, most), tops = ends.length;
        L.push({ k: "base2", t: "line", x: S.a - 4, y: BASE + 6, x2: S.x(most - 1) + S.w / 2 + 4, y2: BASE + 6, c: "is-axis" });
        L.push({ k: "name2", t: "text", x: S.a - (phone ? 8 : 16), y: LAB, a: "end", s: "ends", f: phone ? 12.5 : 14.5, c: "is-code" });
        range(most, (k) => L.push({ k: `k${k}`, t: "cell", x: S.x(k), y: LAB, w: S.w - (phone ? 4 : 6), h: 32, r: 8, s: k < tops ? String(N[ends[k]]) : "", f: phone ? 16 : 18, ...(k < tops ? { v: tone(k + 1, R.longest) } : { c: "is-slot" }), g: k === place && !p ? 0.2 : 0, z: 0.4 }));
        ends.forEach((j, k) => {
          const top = Yv(N[j]) + r + 1, seen = p === "ask" && looked.includes(k), fresh = k === place && !p && i === j && !mixed.length;
          L.push({ k: `s${k}`, t: "area", x: S.x(k) - S.w / 2 + 2.5, y: top, w: S.w - 5, h: BASE + 5 - top, r: 4, tone: ramp(tone(k + 1, R.longest)), c: "bd-solid", o: seen ? 0.6 : 0.32, start: [S.x(k) - S.w / 2 + 2.5, BASE + 4, S.w - 5, 1] });
          L.push({ k: `b${j}`, t: "dot", x: S.x(k), y: Yv(N[j]), r: Math.min(r, S.w / 2 - 2), s: String(N[j]), f: fs, v: tone(k + 1, R.longest), g: fresh ? 0.25 : 0, z: 0.8, start: [X(j), Yv(N[j])], ...(fresh ? { time: 0.7, ease: "io" } : {}) });
          if (seen) L.push({ k: `q${k}`, t: "text", x: S.x(k), y: Yv(N[j]) - r - 11, s: N[j] < N[i] ? "<" : "≥", f: phone ? 14 : 17, c: "is-num is-strong is-cur", delay: instant ? 0 : 0.3 * looked.indexOf(k) });
          if (mixed.includes(j)) L.push({ k: `m${j}`, t: "dot", x: X(j), y: Yv(N[j]), r: r + 5, c: "is-ring is-c3", g: 0 });
        });
        if (old != null && !mixed.length) L.push({ k: `b${old}`, t: "dot", x: S.x(place), y: BASE + 14, r: Math.min(r, S.w / 2 - 2), s: String(N[old]), f: fs, c: "", o: 0, g: 0, time: 0.5, ease: "in" });
      }
      board.draw(L, instant);
      show([[t("longest", "pisin"), loops ? Math.max(0, ...len.slice(0, done)) : ends.length, chain ? "is-ok" : ""], [t("comparisons", "vertailuja"), comma(f.count)]]);
    }

    // Many random numbers. The film goes over them in 40 steps, and the comparisons of the binary search are counted.
    function crowd() {
      const n = SIZES[size], next = rng(100 * seed + size), list = range(n, () => next()), R = search(list), F = [], two = (n * (n - 1)) / 2;
      big = { n, list, R, key: `${n}-${seed}` };
      const end = { n, m: n, ends: R.steps[n - 1].ends, chain: R.chain, count: R.count };
      F.push({ ...end, paper: true, hold: 4.4, code: [], cap: t(`These are ${comma(n)} random numbers. The colour of a point shows the length of the longest subsequence that ends there.`, `Tässä on ${comma(n)} satunnaista lukua. Pisteen väri kertoo, kuinka pitkä on pisin siihen päättyvä alijono.`) });
      const say = t("Every new number replaces a step or adds a new one. The staircase always rises to the right, which is what the binary search needs.", "Jokainen uusi luku korvaa yhden askelman tai lisää uuden. Portaikko nousee aina oikealle, joten binäärihaku toimii.");
      for (let k = 0; k <= 40; k++) { let m = Math.round((n * k) / 40); while (m && m < n && !R.steps[m - 1].ends) m--; F.push({ n, m, ends: m ? R.steps[m - 1].ends : [], count: m ? R.steps[m - 1].count : 0, code: k ? ["look", "push", "put"] : [], hold: k ? 0.2 : 1.6, cap: say }); }
      F.push({ ...end, hold: 5, code: [], cap: t(`The longest increasing subsequence has ${R.longest} numbers. To find its length, the binary search needs only ${comma(R.count)} comparisons, compared to **${comma(two)}** for the two loops.`, `Pisimmässä nousevassa alijonossa on ${R.longest} lukua. Kaksi silmukkaa tarvitsisi **${comma(two)} vertailua**, mutta binäärihaku vain ${comma(R.count)}.`) });
      return F;
    }
    let drawn = "";
    function drawMany(f, instant) {
      const { n, m, ends, chain, count } = f, { list, R, key } = big, L = [], [bx, by, bw, bh] = cloud.box, S = stair(n, R.longest), shade = (len) => Math.round((32 * (len - 1)) / Math.max(1, R.longest - 1)), y = (v) => by + bh * (1 - v), LAB = BASE + 33;
      if (drawn !== key || !cloud.n) {
        drawn = key;
        const c = R.length.map(shade), big2 = n > 600 ? 0.62 : n > 250 ? 0.8 : 1;
        cloud.set({ x: list.map((_, i) => (i + 0.5) / n), y: list.map((v) => 1 - v), c, size: c.map(() => big2), at: list.map((_, i) => (i + 0.5) / n), was: { c: c.map(() => 33), size: c.map(() => 0.42 * big2) } }, { instant: true });
      }
      board.clock(m / n, instant ? 0 : 0.2);
      L.push({ k: "base", t: "line", x: bx - 6, y: BASE + 6, x2: bx + bw + 6, y2: BASE + 6, c: "is-axis" }, { k: "base2", t: "line", x: S.a - 4, y: BASE + 6, x2: S.x(R.longest - 1) + S.w / 2 + 4, y2: BASE + 6, c: "is-axis" });
      if (!chain && m) L.push({ k: "scan", t: "line", x: bx + (bw * m) / n, y: by - 6, x2: bx + (bw * m) / n, y2: BASE + 4, c: "is-cur is-bold", g: 0.2, time: 0.2, ease: "lin" });
      ends.forEach((j, k) => { const top = y(list[j]); L.push({ k: `s${k}`, t: "cell", x: S.x(k), y: (top + BASE + 5) / 2, w: Math.max(1.6, S.w - (S.w > 7 ? 2.4 : 1)), h: Math.max(2, BASE + 5 - top), r: Math.min(3, S.w / 4), v: tone(k + 1, R.longest), g: 0, z: 0.3, start: [S.x(k), BASE + 4, S.w, 1] }); });
      const way = chain || [];
      lines.set({ ends: way.slice(1).flatMap((j, k) => [bx + (bw * (way[k] + 0.5)) / n, y(list[way[k]]), bx + (bw * (j + 0.5)) / n, y(list[j])]), kind: way.slice(1).map(() => 0) }, { instant });
      L.push({ k: "t1", t: "text", x: bx + bw / 2, y: LAB - 4, s: phone ? t(`${comma(n)} numbers`, `${comma(n)} lukua`) : t(`${comma(n)} random numbers`, `${comma(n)} satunnaista lukua`), f: phone ? 13 : 14.5 }, { k: "t2", t: "text", x: (S.a + S.b) / 2, y: LAB - 4, s: "ends", f: phone ? 13 : 14.5, c: "is-code" });
      board.draw(L, instant);
      show([[t("longest", "pisin"), ends.length, chain ? "is-ok" : ""], [phone ? t("loops", "silmukat") : t("comparisons with two loops", "vertailuja kahdella silmukalla"), comma((m * (m - 1)) / 2)], [phone ? t("search", "haku") : t("with the binary search", "binäärihaulla"), comma(count), "is-ok"]]);
    }

    player = film(fig, make(), 1000, draw);
    const X = tools(ui);
    X.button(t("Other numbers", "Toiset luvut"), () => { if (view === "many") seed++; else { const old = String(numbers); do numbers = range(8, () => 1 + Math.floor(9 * Math.random())); while (String(numbers) === old || search(numbers).longest < 3); } swap(player, make()); });
    const back = X.button(t("The first numbers", "Ensimmäiset luvut"), () => { numbers = FIRST.slice(); swap(player, make()); });
    const slide = X.slider(t("Numbers", "Lukuja"), { min: 0, max: SIZES.length - 1, value: size, format: (k) => comma(SIZES[k]) }, (k) => { size = k; swap(player, make()); });
    function see() { ui.head.querySelector(".viz-title").textContent = TITLE[view]; slide.el.hidden = view !== "many"; back.hidden = view === "many"; }
    board.drag((key, x, y) => {
      const j = +key.slice(1), v = Math.max(1, Math.min(9, Math.round((BASE - 17 - y) / UP)));
      if (key[0] !== "n" || v === numbers[j]) return;
      numbers[j] = v;
      swap(player, make());
    });
    see();
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ memoization
     The calls of `count_sequences` as a tree that grows to the right. Its horizontal axis is `missing`, so calls with the
     same parameters are always in the same column, and they have the same colour. With a memory, they slide together, and
     the tree becomes a grid with `depth` as the vertical axis. Then the search runs in the grid. */
  V.register("memoization", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 840, H = 336, FOLD = 1.7;
    const ui = V.frame(fig, { title: t("The calls with and without a memory", "Mikä muuttuu, kun funktio muistaa tuloksensa?"), split: true });
    const board = new Board(ui, W, H, { min: phone ? 340 : 620 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { plain: `
int opened = count_sequences(missing - 1, depth + 1);  §open
int closed = count_sequences(missing - 1, depth - 1);  §close
return opened + closed;  §store`, memory: `
if (memory[missing][depth] == -1) {  §new
    long long opened = count_sequences(missing - 1, depth + 1, memory);  §open
    long long closed = count_sequences(missing - 1, depth - 1, memory);  §close
    memory[missing][depth] = opened + closed;  §store
}
return memory[missing][depth];  §back` },
      python: { plain: `
opened = count_sequences(missing - 1, depth + 1)  §open
closed = count_sequences(missing - 1, depth - 1)  §close
return opened + closed  §store`, memory: `
if (missing, depth) not in memory:  §new
    opened = search(missing - 1, depth + 1, memory)  §open
    closed = search(missing - 1, depth - 1, memory)  §close
    memory[missing, depth] = opened + closed  §store
return memory[missing, depth]  §back` },
    });
    let n = 6, C = null, own = null, player = null, memory = null, foldAt = 1;
    const id = (missing, depth) => `${missing},${depth}`, name = (missing, depth) => nb(`${inPython() ? "search" : "count_sequences"}(${missing}, ${String(depth).replace("-", "\u2212")})`);

    // All calls without a memory (only for a small n), the calls with a memory, and the number of calls for each pair.
    function run() {
      const nodes = [], results = new Map(), many = new Map(), events = [], order = [];
      const total = (m, d) => { if (d < 0 || d > m || !m) return 1; const k = id(m, d); if (!many.has(k)) many.set(k, 1 + total(m - 1, d + 1) + total(m - 1, d - 1)); return many.get(k); };
      const all = total(n, 0);
      if (n <= 10) (function call(missing, depth, up, why) {
        const i = nodes.push({ missing, depth, up, why, zero: depth < 0 || depth > missing }) - 1;
        if (!nodes[i].zero && missing) { nodes[i].kids = [call(missing - 1, depth + 1, i, "open"), call(missing - 1, depth - 1, i, "close")]; }
        return i;
      })(n, 0, -1, "");
      let calls = 0;
      const path = [];
      const value = (function call(missing, depth, why) {
        const k = id(missing, depth);
        calls++;
        const say = (kind, x) => { events.push({ kind, k, why, calls, value: x, path: [...path, k] }); return x; };
        if (depth < 0 || depth > missing) return say("zero", 0);
        if (!missing) { results.set(k, 1); return say("base", 1); }
        if (results.has(k)) return say("hit", results.get(k));
        say("new");
        path.push(k);
        const x = call(missing - 1, depth + 1, "open") + call(missing - 1, depth - 1, "close");
        path.pop();
        results.set(k, x);
        order.push(k);
        events.push({ kind: "done", k, why, calls, value: x, path: [...path, k] });
        return x;
      })(n, 0, "");
      const pairs = [...new Set(events.map((e) => e.k))].map((k) => { const [missing, depth] = k.split(",").map(Number); return { k, missing, depth, zero: depth < 0 || depth > missing }; });
      const often = new Map();
      nodes.forEach((q) => often.set(id(q.missing, q.depth), (often.get(id(q.missing, q.depth)) || 0) + 1));
      C = { nodes, all, events, pairs, results, often, calls, value };
    }

    function make() {
      run();
      const F = [], step = (more) => F.push({ hold: 1, ...more }), known = new Map(), told = new Set(), once = (key, cap) => (told.has(key) ? null : (told.add(key), cap));
      const tree = C.nodes.length > 0, top = tree && [...C.often].filter(([k]) => !C.pairs.find((q) => q.k === k).zero).sort((a, b) => b[1] - a[1])[0], few = n <= 6;
      if (tree) {
        step({ tree: true, code: ["open", "close"], hold: 4.4, cap: t(`Without a memory, there are **${C.all} calls** for ${n} characters. Calls with the same parameters are in the same column and have the same colour.`, `Ilman muistia ${n} merkillä tehdään **${C.all} kutsua**. Kutsut, joilla on samat parametrit, ovat samassa sarakkeessa ja samanvärisiä.`) });
        if (top[1] > 1) step({ tree: true, mark: top[0], code: ["open", "close"], hold: 4, cap: t(`With \`missing\` = ${top[0].split(",")[0]} and \`depth\` = ${top[0].split(",")[1]}, for example, the function is called **${top[1]} times**. It does the same work every time.`, `Esimerkiksi parametreilla \`missing\` = ${top[0].split(",")[0]} ja \`depth\` = ${top[0].split(",")[1]} funktiota kutsutaan **${top[1]} kertaa**, ja se tekee joka kerta saman työn.`) });
        step({ fold: true, code: ["new"], hold: 4.6, cap: t("With a memory, every result is calculated only once. This turns all of the calls with the same parameters into **one point**.", "Muistin avulla funktio laskee jokaisen tuloksen vain kerran. Kaikista samojen parametrien kutsuista tulee siis **yksi piste**.") });
      }
      foldAt = Math.max(0, F.length - 1);
      const blank = inPython() ? t("The memory is still empty. The program starts with the first call and goes on as before.", "Muisti on vielä tyhjä. Ohjelma alkaa ensimmäisestä kutsusta ja jatkaa kuten ennenkin.") : t("At first, every place in the memory is \u22121, since we don't know any results yet.", "Aluksi muistin jokaisessa kohdassa on \u22121, koska mitään tulosta ei vielä tiedetä.");
      step({ grid: true, known: new Map(), calls: 0, code: ["new"], hold: 3.2, cap: blank });
      // One step for each call that isn't 0 at once, and one for each new result. For a large n, a step has many of them.
      const E = C.events, whole = few ? E.length : 44, zeros = [];
      if (few) {
        for (const e of E) {
          if (e.kind === "zero") { zeros.push(e.k); continue; }
          if (e.kind === "base" || e.kind === "done") known.set(e.k, e.value);
          const [m, d] = e.k.split(",").map(Number), kids = [known.get(id(m - 1, d + 1)) || 0, known.get(id(m - 1, d - 1)) || 0];
          const cap = e.kind === "new" ? once("new", t("The search goes from call to call. There are no results for these parameters yet, so the function has to calculate them.", "Haku etenee kutsusta kutsuun. Näille parametreille ei vielä ole tulosta, joten funktion täytyy laskea se."))
            : e.kind === "base" ? once("base", t("No characters are missing here, so the result is **1**.", "Tässä yhtään merkkiä ei puutu, joten tulos on **1**."))
              : e.kind === "done" ? once("done", t(`The result ${kids[0]} + ${kids[1]} = **${e.value}** now goes into the memory.`, `Nyt tulos ${kids[0]} + ${kids[1]} = **${e.value}** tallennetaan muistiin.`))
                : once("hit", t(`The program calls \`${name(m, d)}\` again. This time, the result **${e.value}** comes from the memory, and the function goes no further.`, `Kutsulle \`${name(m, d)}\` on jo tulos, joten **${e.value}** saadaan muistista. Funktio ei jatka tästä eteenpäin.`)) || t("Whenever the search comes back to a finished point, it finds the result in the memory.", "Aina kun haku palaa valmiiseen pisteeseen, tulos löytyy muistista.");
          step({ grid: true, known: new Map(known), now: e, zeros: zeros.splice(0), calls: e.calls, code: e.kind === "new" ? ["new", e.why || "open"] : e.kind === "hit" ? ["back"] : e.kind === "done" ? ["store"] : ["open"], hold: e.kind === "hit" ? (told.has("hit") ? 2.2 : (told.add("hit"), 3.8)) : cap ? 3.2 : 0.75, cap });
        }
      } else {
        const each = Math.ceil(E.length / whole), hits = new Set();
        E.forEach((e, i) => {
          if (e.kind === "base" || e.kind === "done") known.set(e.k, e.value);
          if (e.kind === "hit") hits.add(e.k);
          if ((i + 1) % each && i !== E.length - 1) return;
          step({ grid: true, known: new Map(known), now: e, zeros: [], calls: e.calls, code: ["new", "open", "close", "store", "back"], hold: 0.32, cap: t("Every result is calculated only once. When the search comes back to a finished point, it finds the result in the memory.", "Jokainen piste saa tuloksensa kerran. Kun haku tulee uudestaan valmiiseen pisteeseen, se palaa heti takaisin.") });
        });
      }
      step({ grid: true, known: C.results, end: true, calls: C.calls, code: ["back"], hold: 5, cap: t(`With the memory, **${comma(C.calls)} calls** are enough for ${n} characters, rather than ${comma(C.all)}. The result is ${comma(C.value)}.`, `Muistin kanssa ${n} merkille riittää **${comma(C.calls)} kutsua**, kun ilman muistia niitä on ${comma(C.all)}. Tulos on ${comma(C.value)}.`) });
      let cap = "";
      return F.map((f) => ({ ...f, cap: (cap = f.cap || cap) }));
    }

    const KIND = ["is-c5", "is-c1", "is-c6", "is-c0", "is-c3", "is-c2"], kind = (depth) => KIND[Math.max(0, depth) % KIND.length];
    function draw(f, instant) {
      const L = [], { nodes, pairs, often } = C, x0 = phone ? 44 : 78, x1 = phone ? 412 : 800, P = (x1 - x0) / n, X = (missing) => x0 + (n - missing) * P, small = n > 10;
      const U = Math.min(58, 264 / (n / 2 + (small ? 0.6 : 2))), Yd = (depth) => (small ? 286 : 296 - 0.86 * U) - U * depth, Y0 = Yd(0), R = Math.min(phone ? 15 : 17, 0.36 * P, 0.42 * U), AX = H - 11;
      const mark = own || f.mark || (f.now && f.now.k), value = f.known || new Map();
      // The axes: `missing` for the tree and the grid, and `depth` only for the grid.
      const every = P < 17 ? 5 : P < 30 ? 2 : 1;
      range(n + 1, (m) => { if (m % every === 0) L.push({ k: `x${m}`, t: "text", x: X(m), y: AX, s: String(m), f: 12.5, c: "is-num" }); });
      L.push({ k: "nx", t: "text", x: X(n) - (phone ? 10 : 18), y: AX - (phone ? 17 : 0), a: phone ? "start" : "end", s: "missing", f: phone ? 11.5 : 13.5, c: "is-code" });
      if (f.fold || f.grid) {
        for (let d = 0; d <= n / 2; d += U < 18 ? 5 : 1) L.push({ k: `y${d}`, t: "text", x: X(n) - (phone ? 24 : 38), y: Yd(d), s: String(d), f: 12.5, c: "is-num" });
        L.push({ k: "ny", t: "text", x: X(n) - (phone ? 34 : 60), y: 15, a: "start", s: "depth", f: phone ? 11.5 : 13.5, c: "is-code" });
      }
      const edge = (x, y, r, x2, y2, r2) => { const d = Math.hypot(x2 - x, y2 - y), ux = (x2 - x) / d, uy = (y2 - y) / d; return { x: x + ux * r, y: y + uy * r, x2: x2 - ux * r2, y2: y2 - uy * r2 }; };

      if (nodes.length && !f.grid) {
        /* The tree. Each leaf has its own row, and a node is in the middle of its two calls. In the step `fold`, all nodes
           move to the places of their parameters. */
        const Y = [], leaves = nodes.filter((q) => !q.kids).length, pitch = 282 / Math.max(1, leaves - 1);
        let row = 0;
        (function place(i) { const q = nodes[i]; if (!q.kids) { Y[i] = 18 + pitch * row++; return; } q.kids.forEach(place); Y[i] = (Y[q.kids[0]] + Y[q.kids[1]]) / 2; })(0);
        const r = (q) => (q.zero ? Math.max(1, Math.min(5, 0.26 * pitch)) : f.fold ? R : Math.max(2, Math.min(R - 1, (q.missing ? 0.93 : 0.6) * pitch))), at = (i) => [X(nodes[i].missing), f.fold ? Yd(nodes[i].depth) : Y[i]], move = f.fold && !instant ? { time: FOLD, ease: "io" } : {}, seen = new Set();
        nodes.forEach((q, i) => {
          if (q.up < 0) return;
          const [x, y] = at(q.up), [x2, y2] = at(i), on = !mark || mark === id(q.missing, q.depth);
          L.push({ k: `e${i}`, t: "line", ...edge(x, y, r(nodes[q.up]), x2, y2, r(q)), c: "is-c7", o: (q.zero ? 0.35 : 0.65) * (on ? 1 : 0.4), g: 0, ...move });
        });
        nodes.map((q, i) => i).reverse().forEach((i) => {
          const q = nodes[i], k = id(q.missing, q.depth), [x, y] = at(i), on = !mark || mark === k, big = r(q) > (phone ? 11 : 9);
          L.push({ k: `n${i}`, t: "dot", x, y, r: r(q), s: big && !q.zero ? `${q.missing},${q.depth}` : "", f: r(q) < 11 ? 10.5 : 12.5, c: `is-pick ${q.zero ? "is-c7" : `${kind(q.depth)} is-f`}`, o: on ? (q.zero ? 0.55 : 1) : 0.22, g: mark && on ? 0.25 : 0, z: q.zero ? 0.2 : 0.6, say: `missing ${q.missing}, depth ${q.depth}`, ...move });
          if (f.fold && !q.zero && !seen.has(k)) { seen.add(k); if (often.get(k) > 1 && R > 9) L.push({ k: `m${k}`, t: "text", x: x + (phone ? 0 : 0), y: y - R - 11, s: `${often.get(k)} ×`, f: phone ? 12.5 : 14, c: `is-strong ${kind(q.depth)}`, delay: instant ? 0 : FOLD - 0.2 }); }
        });
      } else {
        // The grid. A point gets its result once.
        const now = f.now, path = now ? now.path : [], onPath = (a, b) => path.some((k, i) => k === a && path[i + 1] === b), most = Math.log(1 + C.value), first = (k) => (nodes.length ? `n${nodes.findIndex((q) => id(q.missing, q.depth) === k)}` : `g${k}`), P2 = new Map(pairs.map((q) => [q.k, q])), zr = small ? 0 : Math.min(5, 0.3 * R), rad = (q) => (q.zero ? zr : R);
        const mine = own && P2.get(own), kidsOf = (q) => (q.zero || !q.missing ? [] : [id(q.missing - 1, q.depth + 1), id(q.missing - 1, q.depth - 1)]);
        for (const q of pairs) for (const k of kidsOf(q)) {
          const b = P2.get(k);
          if (!b || (b.zero && small)) continue;
          const way = onPath(q.k, k), hit = way && now.kind === "hit" && k === now.k, asked = mine && mine.k === q.k;
          L.push({ k: `e${q.k}-${k}`, t: "line", ...edge(X(q.missing), Yd(q.depth), rad(q), X(b.missing), Yd(b.depth), rad(b)), c: way ? `${hit ? "is-ok" : "is-cur"} is-bold` : asked ? "is-cur is-bold" : "is-c7", o: way || asked ? 1 : b.zero ? 0.3 : 0.5, g: way ? 0.15 : 0, ...(way || asked ? { head: small ? 0 : 9 } : {}) });
        }
        for (const q of pairs) {
          if (q.zero && small) continue;
          const has = value.has(q.k), here = now && now.k === q.k, hit = here && now.kind === "hit", v = value.get(q.k), zero = f.zeros && f.zeros.includes(q.k), whole = has ? comma(v) : q.missing && !inPython() ? "\u22121" : "", size = Math.min(phone ? 14 : 18, (1.7 * R) / (0.6 * Math.max(1.6, whole.length))), text = R > 12.5 && size > 10 ? whole : "";
          const cls = q.zero ? "is-c7" : hit || (f.end && q.missing === n) ? "is-ok is-f" : has ? "" : here ? "is-cur is-f" : now && path.includes(q.k) ? "is-cur" : "";
          const tone = has && !hit && !(f.end && q.missing === n) && !q.zero ? { v: small ? 0.04 + 0.96 * (Math.log(1 + v) / most) : 0 } : {};
          L.push({ k: small ? `g${q.k}` : first(q.k), t: "dot", x: X(q.missing), y: Yd(q.depth), r: q.zero ? zr : R, s: q.zero ? "" : text, f: size, c: `is-pick ${has && !cls && !small ? `${kind(q.depth)} is-f` : cls}`, ...(small ? tone : {}), o: q.zero ? 0.55 : has || here || (now && path.includes(q.k)) || !small ? 1 : 0.5, g: here || (own === q.k) ? 0.3 : 0, z: here ? 1 : 0.5, say: `missing ${q.missing}, depth ${q.depth}${has ? `: ${comma(v)}` : ""}` });
          if (zero) L.push({ k: `z${q.k}`, t: "text", x: X(q.missing) + 13, y: Yd(q.depth), s: "0", f: 14, c: "is-num is-strong" });
          if (own === q.k && !q.zero) L.push({ k: "ring", t: "dot", x: X(q.missing), y: Yd(q.depth), r: R + 4, c: "is-ring is-cur", g: 0 });
        }
        // The result from the memory goes back to the call that needs it.
        if (now && now.kind === "hit" && path.length > 1 && !small) { const a = P2.get(path[path.length - 2]), b = P2.get(now.k), x = X(a.missing) + 0.5 * P, y = (Yd(a.depth) + Yd(b.depth)) / 2; L.push({ k: `back${now.calls}`, t: "dot", x, y, r: 11, s: comma(now.value), f: 13, c: "is-ok is-f", g: 0.2, z: 1.4, start: [X(b.missing), Yd(b.depth)], time: 0.6, ease: "io", delay: instant ? 0 : 0.35 }); }
        L.push({ k: "ring2", t: "dot", x: now ? X(P2.get(now.k).missing) : X(n), y: now ? Yd(P2.get(now.k).depth) : Yd(0), r: R + (small ? 3 : 5), c: `is-ring ${now && now.kind === "hit" ? "is-ok" : "is-cur"}`, o: now ? 1 : 0, g: now ? 0.2 : 0 });
      }
      board.draw(L, instant);
      program.show(f.tree ? "plain" : "memory");
      program.set(...f.code);
      show([[phone ? t("calls without a memory", "kutsuja ilman muistia") : t("calls without a memory", "kutsuja ilman muistia"), comma(C.all)], [t("with a memory", "muistin kanssa"), f.grid ? comma(f.calls) : "–", f.end ? "is-ok" : ""]]);
      if (memory) memory.set(String(!f.tree));
      ui.setCaption(own ? about(own, f) : f.cap);
    }
    // The caption for a point that the reader has chosen.
    function about(k, f) {
      const [m, d] = k.split(",").map(Number), times = C.often.get(k), zero = d < 0 || d > m, call = `\`${name(m, d)}\``;
      if (zero) return t(`The call ${call} returns 0 right away, since ${d < 0 ? "the depth is negative" : "there are too few characters to close all of the parentheses"}.`, `Kutsu ${call} palauttaa heti arvon 0, koska ${d < 0 ? "syvyys on negatiivinen" : "merkkejä on liian vähän kaikkien sulkujen sulkemiseen"}.`);
      if (!f.grid) return t(`The function is called **${times === 1 ? "once" : `${times} times`}** with \`missing\` = ${m} and \`depth\` = ${d}.`, `Parametreilla \`missing\` = ${m} ja \`depth\` = ${d} funktiota kutsutaan **${times === 1 ? "kerran" : `${times} kertaa`}**.`);
      const v = C.results.get(k), a = C.results.get(id(m - 1, d + 1)) || 0, b = C.results.get(id(m - 1, d - 1)) || 0;
      if (!f.known.has(k)) return t(`There's no result for ${call} yet.`, `Kutsulle ${call} ei vielä ole tulosta.`);
      return m ? t(`The result of ${call} is ${comma(a)} + ${comma(b)} = **${comma(v)}**. The two numbers come from the points on its right.`, `Kutsun ${call} tulos on ${comma(a)} + ${comma(b)} = **${comma(v)}**. Se saadaan kahdesta oikealla olevasta pisteestä.`) : t("No characters are missing here, so the result is **1**.", "Tässä yhtään merkkiä ei puutu, joten tulos on **1**.");
    }

    player = film(fig, make(), 1000, (f, instant) => { own = null; draw(f, instant); });
    const keyOf = (key) => (key[0] === "n" ? id(C.nodes[+key.slice(1)].missing, C.nodes[+key.slice(1)].depth) : key.slice(1));
    const choose = (key) => { const k = keyOf(key); if (k === own) return; player.touched = true; player.pause(); own = k; draw(player.frames[player.i], false); };
    pointed(board, player, choose);
    board.pick(choose);
    const X = tools(ui);
    memory = X.toggle("", [["false", t("without a memory", "ilman muistia")], ["true", t("with a memory", "muistin kanssa")]], "false", (key) => { if (key === "false") { player.touched = true; player.pause(); player.go(0, false); } else { player.touched = true; player.go(foldAt, false); player.play(); } });
    X.slider(t("Characters", "Merkkejä"), { min: 2, max: 30, step: 2, value: n }, (v) => { n = v; const F = make(); memory.el.hidden = n > 10; swap(player, F, n > 10 ? F.length - 1 : 0); });
    inPython(() => { const { i } = player; swap(player, make(), i); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ seam
     A picture becomes narrower, one seam after the other. The module paints the picture itself (a lake in the evening), and
     then it finds the order of the seams. Both happen in small pieces, so the page never waits. After that, each pixel knows
     in which step it's removed, and the picture can be drawn at any width at once. */

  // Paints W x H pixels into `pix`. In `who`, it marks the trees on the island (1), the house (2) and the moon (3).
  function* paint(W, H, pix, who) {
    const mix = (a, b, q) => a + (b - a) * q, clamp = (x) => Math.max(0, Math.min(1, x)), step = (a, b, x) => { const q = clamp((x - a) / (b - a)); return q * q * (3 - 2 * q); };
    // Random numbers that only depend on the place, and soft noise made of them.
    const hash = (x, y) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
    const cloudy = (x, y, n) => { let sum = 0, a = 1, all = 0; for (let k = 0; k < n; k++) { sum += a * noise(x, y); all += a; a /= 2; x = 2 * x + 17.3; y = 2 * y + 31.7; } return sum / all; };
    const back = new Float32Array(3 * W * H), front = new Float32Array(4 * W * H), WATER = 232, SHORE = 249, MX = 236, MY = 82, MR = 25;

    // The sky, the moon and the stars.
    const SKY = [[0, [0.015, 0.045, 0.15]], [0.3, [0.02, 0.13, 0.33]], [0.55, [0.04, 0.32, 0.52]], [0.76, [0.16, 0.58, 0.70]], [0.92, [0.52, 0.84, 0.85]], [1, [0.80, 0.95, 0.90]]], MIST = [0.48, 0.78, 0.82];
    for (let y = 0; y < WATER; y++) {
      const q = y / (WATER - 18);
      let n = 1;
      while (n < SKY.length - 1 && SKY[n][0] < q) n++;
      const base = [0, 1, 2].map((c) => mix(SKY[n - 1][1][c], SKY[n][1][c], step(SKY[n - 1][0], SKY[n][0], q)));
      for (let x = 0; x < W; x++) {
        const i = 3 * (y * W + x), d = Math.hypot(x - MX, y - MY), cloud = y > 70 ? 0.42 * step(0.5, 0.82, cloudy(x / 120 + 3, y / 13, 4)) * step(70, 130, y) : 0, halo = 0.34 * Math.exp(-Math.max(0, d - MR) / 26) + 0.12 * Math.exp(-d / 90), disc = step(MR + 0.8, MR - 0.8, d), sea = disc ? 0.94 + 0.3 * (cloudy(x / 12 + 5, y / 12, 3) - 0.5) : 0;
        for (let c = 0; c < 3; c++) back[i + c] = mix(mix(base[c], [0.72, 0.93, 0.96][c], cloud) + halo * [0.72, 0.92, 1][c], [1, 0.98, 0.93][c] * sea, disc);
        if (disc > 0.5) who[y * W + x] = 3;
      }
      yield;
    }
    for (let k = 0; k < 70; k++) {
      const sx = hash(k, 7) * W, sy = 6 + 128 * hash(k, 8) ** 1.4, big = hash(k, 9) ** 3, r = 0.55 + 0.5 * big, light = (0.35 + 0.65 * big) * step(140, 40, sy);
      if (Math.hypot(sx - MX, sy - MY) < 60) continue;
      for (let y = Math.max(0, Math.floor(sy) - 3); y <= sy + 3; y++) for (let x = Math.max(0, Math.floor(sx) - 3); x <= Math.min(W - 1, sx + 3); x++) { const q = light * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * r * r)); for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] += q * [0.9, 0.92, 1][c]; }
    }

    // Four rows of hills with mist between them. The nearer a row is, the darker it is, and the last two have trees.
    for (const [n, level, high, wide, teeth, colour, haze] of [[0, 172, 40, 150, 0, [0.16, 0.48, 0.62], 0.75], [1, 190, 32, 105, 0, [0.10, 0.34, 0.49], 0.62], [2, 206, 24, 80, 1.6, [0.05, 0.21, 0.34], 0.5], [3, 224, 14, 60, 5, [0.03, 0.10, 0.19], 0.24]]) {
      for (let x = 0; x < W; x++) {
        const ridge = level - high * (cloudy(x / wide + 11 * n, 3.7 * n, 3) - 0.42), top = ridge - (teeth && teeth * (Math.abs(((x * (0.19 + 0.05 * noise(x / 23, n)) + noise(x / 7, n)) % 1) - 0.5) * 2 + noise(x / 3, 40 + n) - 0.9));
        for (let y = Math.max(0, Math.floor(top) - 1); y < WATER; y++) {
          const i = 3 * (y * W + x), cover = clamp(y + 0.5 - top), fog = clamp(haze * step(0, 34 - 5 * n, y - ridge) * (0.65 + 0.7 * cloudy(x / 70 + n, y / 9, 3)));
          for (let c = 0; c < 3; c++) back[i + c] = mix(back[i + c], mix(colour[c], MIST[c], fog), cover);
        }
        if (x % 8 === 0) yield;
      }
    }

    // The island and the headland with the house are on a layer of their own, because the water shows them a second time.
    const put = (x, y, colour, a, id = 0) => {
      if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
      const i = 4 * (y * W + x), b = front[i + 3] * (1 - a), all = a + b;
      for (let c = 0; c < 3; c++) front[i + c] = (colour[c] * a + front[i + c] * b) / all;
      front[i + 3] = all;
      if (id && a > 0.05) who[y * W + x] = id;
    };
    const shape = (P, colour, id = 0) => {
      const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        let hit = 0;
        for (let q = 0; q < 16; q++) { const px = x + ((q % 4) + 0.5) / 4, py = y + ((q >> 2) + 0.5) / 4; let inside = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) if (P[a][1] > py !== P[b][1] > py && px < ((P[b][0] - P[a][0]) * (py - P[a][1])) / (P[b][1] - P[a][1]) + P[a][0]) inside = !inside; hit += inside; }
        if (hit) put(x, y, typeof colour === "function" ? colour(x + 0.5, y + 0.5) : colour, hit / 16, id);
      }
    };
    const box = (x, y, w, h, colour, id) => shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], colour, id);
    const land = (x0, x1, high, seed) => {
      for (let x = x0; x < Math.min(W, x1); x++) {
        const top = SHORE - high * Math.sin((Math.PI * (x - x0)) / (x1 - x0)) ** 0.6 * (0.8 + 0.4 * noise(x / 17, seed)) - 1.6 * noise(x / 2, seed + 4);
        for (let y = Math.floor(top); y < SHORE; y++) { const dark = step(0, 9, y - top), g = 0.6 + 0.8 * cloudy(x / 5, y / 3, 2); put(x, y, [mix(0.10, 0.03, dark) * g, mix(0.23, 0.08, dark) * g, mix(0.20, 0.11, dark) * g], clamp(y + 1 - top)); }
      }
    };
    // A spruce: each row of branches becomes wider, and the next one begins closer to the trunk again.
    const spruce = (x0, y1, high, id, seed) => {
      const wide = 0.235 * high, rows = Math.round(high / 8.5);
      for (let y = Math.floor(y1 - high); y < y1; y++) {
        const q = (y + 0.5 - (y1 - high)) / high;
        for (let x = Math.floor(x0 - wide - 4); x <= x0 + wide + 4; x++) {
          const side = x + 0.5 < x0 ? 0 : 1, d = Math.abs(x + 0.5 - x0), k = q * rows + 0.35 * side + 0.5 * noise(y / 9, seed + side), row = Math.floor(k), reach = q < 0.95 ? wide * q ** 0.82 * (0.5 + 0.5 * (k - row)) * (0.82 + 0.36 * hash(row, seed + 5 * side)) + 1.6 * (noise(x / 1.7, y / 1.3 + seed) - 0.5) : 1.4, a = clamp(reach - d + 0.5);
          if (a <= 0) continue;
          const light = (side ? 0.55 : 1) * (0.62 * step(0.85, 0.1, k - row) + 0.5 * step(0.55, 0, 1 - d / (reach + 1))) * (0.15 + 1.25 * hash(x + 91 * row, (y + (x & 1)) >> 1) ** 2);
          put(x, y, [0.03 + 0.2 * light, 0.068 + 0.27 * light, 0.085 + 0.2 * light], a, id);
        }
      }
    };
    land(44, 168, 13, 1);
    for (const [x, y, high, seed] of [[76, 243, 62, 11], [132, 242, 76, 23], [103, 241, 128, 5]]) { spruce(x, y, high, 1, seed); yield; }
    land(396, 660, 17, 2);
    for (const [x, y, high, seed] of [[584, 236, 104, 31], [612, 238, 78, 37], [560, 236, 66, 41], [424, 240, 54, 47]]) { spruce(x, y, high, 0, seed); yield; }

    // The house: the chimney, the long side, the front, the roof with its boards, and the windows.
    const hx = 452, hy = 237, F = 40, L = 62, T = 33, G = 27, warm = [1, 0.84, 0.36], frame = [0.88, 0.93, 0.95], part = (v) => v - Math.floor(v);
    const planks = (a, b) => (x, y) => { const q = part((x - hx) / 4), k = (q < 0.26 ? 0.5 : 1.12 - 0.34 * q) * (0.93 + 0.14 * hash(Math.floor(x), Math.floor(y / 3))); return a.map((v, c) => mix(v, b[c], (x - hx) / (F + L)) * k); };
    box(hx + 70, hy - T - G - 11, 9, G - 1, (x, y) => [0.26, 0.32, 0.38].map((v) => v * (part(y / 3) < 0.3 ? 0.7 : 1)), 2);
    box(hx + F, hy - T, L, T, planks([0.62, 0.10, 0.13], [0.46, 0.06, 0.11]), 2);
    shape([[hx, hy], [hx, hy - T], [hx + F / 2, hy - T - G], [hx + F, hy - T], [hx + F, hy]], planks([0.86, 0.17, 0.17], [0.72, 0.13, 0.15]), 2);
    yield;
    shape([[hx + F / 2 - 2, hy - T - G - 4], [hx + F / 2 + L, hy - T - G - 4], [hx + F + L + 5, hy - T + 4], [hx + F + 3, hy - T + 4]], (x, y) => { const row = Math.floor((hy - y) / 4), k = (0.72 + 0.62 * hash(Math.floor(x / 3.5 + (row % 2) / 2), row)) * (1.05 - 0.4 * part((hy - y) / 4)); return [0.12 * k, 0.19 * k, 0.29 * k]; }, 2);
    shape([[hx + F / 2 - 1, hy - T - G - 5], [hx + F / 2 + 2.5, hy - T - G - 3], [hx - 3.5, hy - T + 5], [hx - 6, hy - T + 2]], [0.24, 0.32, 0.42], 2);
    shape([[hx + F / 2 - 1.5, hy - T - G - 3], [hx + F / 2 + 2, hy - T - G - 5], [hx + F + 5, hy - T + 3], [hx + F + 2, hy - T + 6]], [0.18, 0.25, 0.34], 2);
    for (const x of [hx, hx + F - 1.5, hx + F + L - 2]) box(x, hy - T + (x === hx ? 0 : 2), 2, T - (x === hx ? 0 : 2), frame, 2);
    const windows = [[hx + 12, hy - 26, 15, 14], [hx + F + 9, hy - 26, 14, 14], [hx + F + 37, hy - 26, 14, 14], [hx + F / 2 - 4, hy - T - 11, 8, 8]];
    for (const [x, y, w, h] of windows) {
      box(x - 1.6, y - 1.6, w + 3.2, h + 3.2, frame, 2);
      box(x, y, w, h, (a, b) => { const k = 0.88 + 0.2 * (1 - (b - y) / h) - (Math.abs(a - x - w / 2) < 0.8 || Math.abs(b - y - h * 0.45) < 0.7 ? 0.5 : 0); return [1.1 * warm[0] * k, 1.05 * warm[1] * k, 1.05 * warm[2] * k]; }, 2);
    }
    yield;

    // The water is a mirror with small waves: first for the hills and the sky, then for the layer in front of them.
    const wave = (x, y, d) => [(noise(x / 34 + 40, y / 1.7) - 0.5) * (1.6 + 0.09 * d), (noise(x / 48, y / 2.1 + 70) - 0.5) * (2.2 + 0.2 * d)];
    const at = (from, n, x, y, c, end) => { x = Math.max(0, Math.min(W - 1.01, x)); y = Math.max(0, Math.min(end - 1.01, y)); const i = Math.floor(x), j = Math.floor(y), k = n * (j * W + i) + c; return mix(mix(from[k], from[k + n], x - i), mix(from[k + n * W], from[k + n * W + n], x - i), y - j); };
    for (let y = WATER; y < H; y++) {
      const d = y - WATER, deep = mix(0.8, 0.52, step(0, 128, d));
      for (let x = 0; x < W; x++) {
        const [ax, ay] = wave(x, y, d), moon = 0.85 * Math.exp(-(((x - MX) / (7 + 0.24 * d)) ** 2)) * step(0.5, 0.72, noise(x / 10 + 3, y / 1.25)) * step(2, 16, d), line = 0.07 * step(0.62, 0.86, cloudy(x / 60, y / 1.6 + 5, 2)) + 0.18 * Math.exp(-d / 2.2);
        for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] = at(back, 3, x + ax, WATER - 1 - 1.12 * d + ay, c, WATER) * deep + [0.008, 0.02, 0.055][c] + moon * [0.92, 0.97, 0.94][c] + line * [0.7, 0.9, 0.95][c];
      }
      yield;
    }
    const thick = front.map((v, i) => (i % 4 === 3 ? v : v * front[i - (i % 4) + 3]));  // each colour times its share
    yield;
    for (let y = SHORE; y < H; y++) {
      const d = y - SHORE, row = (2 * SHORE - 1 - y) * W;
      for (let x = 0; x < W; x++) {
        const [ax, ay] = wave(x, y, d), sx = x + 1.3 * ax, sy = SHORE - 1 - d + 0.8 * ay, all = at(thick, 4, sx, sy, 3, SHORE), a = all * mix(0.86, 0.5, step(0, 110, d)) * step(-1, 2, d);
        if (a > 0) for (let c = 0; c < 3; c++) back[3 * (y * W + x) + c] = mix(back[3 * (y * W + x) + c], (0.72 * at(thick, 4, sx, sy, c, SHORE)) / all + [0.01, 0.018, 0.045][c], a);
        let id = 0;  // the mirror image belongs to its object
        for (let q = -4; q < 5 && row >= 0; q++) id = id || who[row + Math.max(0, Math.min(W - 1, x + q))] % 3;
        who[y * W + x] = id;
      }
      yield;
    }

    // All layers together, with the smoke and the light of the windows.
    for (let y = 0; y < H; y++) {
      const up = hy - T - G - 12 - y, sx = hx + 74 + 0.42 * Math.max(0, up) + 9 * (noise(y / 19, 3) - 0.5) * step(0, 40, up);
      for (let x = 0; x < W; x++) {
        const i = y * W + x, a = y < SHORE ? front[4 * i + 3] : 0, dark = 1 - 0.32 * (((x / W - 0.5) * 1.7) ** 2 + ((y / H - 0.5) * 1.5) ** 2) ** 1.5;
        let smoke = 0, glow = 0;
        if (up > 0 && up < 96 && Math.abs(x - sx) < 60) smoke = 0.36 * Math.exp(-(((x - sx) / (3 + 0.16 * up)) ** 2)) * step(96, 20, up) * (0.55 + 0.7 * noise(x / 8, y / 9));
        if (x > hx - 60 && x < hx + F + L + 60 && y > hy - 110) for (const [wx, wy, w, h] of windows) { const dx = Math.max(0, Math.abs(x - wx - w / 2) - w / 2), dy = Math.max(0, Math.abs(y - wy - h / 2) - h / 2), low = Math.max(0, Math.abs(y - 2 * SHORE + wy + h / 2) - h / 2 - 5); glow += y < SHORE ? (dx + dy > 0 ? 0.3 * Math.exp(-Math.hypot(dx, dy) / 7) : 0) : 0.13 * Math.exp(-dx / 6 - low / 12); }
        for (let c = 0; c < 3; c++) pix[4 * i + c] = 255 * clamp((mix(mix(back[3 * i + c], [0.66, 0.86, 0.90][c], smoke), front[4 * i + c], a) + glow * warm[c]) * dark) + hash(x, y + 999 * c) - 0.5;
        pix[4 * i + 3] = 255;
      }
      yield;
    }
  }

  // How different two colours are, and how different the neighbours of the pixel x, y are from each other.
  const apart = (a, b) => Math.abs((a & 255) - (b & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs(((a >> 16) & 255) - ((b >> 16) & 255));
  const around = (colour, W, w, H, x, y) => { const i = y * W + x; return apart(colour[x ? i - 1 : i], colour[x < w - 1 ? i + 1 : i]) + apart(colour[y ? i - W : i], colour[y < H - 1 ? i + W : i]); };
  // For each pixel, the smallest sum of a path from there to the bottom row. The table has an endless number at both sides.
  function sums(cost, W, w, H, sum) {
    for (let y = H - 1; y >= 0; y--) {
      const i = y * W, j = y * (W + 2) + 1, below = j + W + 2;
      let l = 1e9, m = y < H - 1 ? sum[below] : 0;
      for (let x = 0; x < w; x++) { const r = y < H - 1 ? sum[below + x + 1] : 0; sum[j + x] = cost[i + x] + (l < m ? (l < r ? l : r) : m < r ? m : r); l = m; m = r; }
      sum[j - 1] = sum[j + w] = 1e9;
    }
  }
  // Removes one seam after the other. order.when tells for each pixel in which step it goes, and order.sum has the sums.
  function* carve(W, H, most, colours, extra, order) {
    const colour = colours.slice(), from = colours.map((_, i) => i), cost = new Int32Array(W * H), sum = new Int32Array((W + 2) * H), seam = new Int32Array(H);
    let w = W;
    const rate = (x, y) => { cost[y * W + x] = around(colour, W, w, H, x, y) + extra[from[y * W + x]]; };
    for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) rate(x, y); if (y % 8 === 0) yield; }
    for (; order.ready < most; order.ready++) {
      sums(cost, W, w, H, sum);
      let x = 0;
      for (let q = 1; q < w; q++) if (sum[q + 1] < sum[x + 1]) x = q;
      order.sum.push(sum[x + 1]);
      for (let y = 0; y < H; y++) {
        const i = y * W, j = y * (W + 2) + 1;
        if (y) { let next = x; if (sum[j + x - 1] < sum[j + next]) next = x - 1; if (sum[j + x + 1] < sum[j + next]) next = x + 1; x = next; }
        seam[y] = x;
        order.when[from[i + x]] = order.ready;
        for (const q of [colour, from, cost]) q.copyWithin(i + x, i + x + 1, i + w);
      }
      w--;
      for (let y = 0; y < H; y++) for (let q = Math.max(0, seam[y] - 2); q <= Math.min(w - 1, seam[y] + 2); q++) rate(q, y);
      yield;
    }
  }

  V.register("seam", (fig) => {
    const W = 640, H = 360, NEXT = 8, LAST = 448, MOST = LAST + NEXT, END = 256, view = { key: "picture" }, still = () => V.reduced.matches;
    const TABS = [["picture", t("Picture", "Kuva")], ["importance", t("Importance", "Tärkeys")], ["sums", t("Sums", "Summat")]];
    const ui = V.frame(fig, { title: t("A picture that gets narrower", "Mitä pikseleitä kukaan ei jäisi kaipaamaan?"), tabs: TABS, tab: "picture", onTab: (key) => { view.key = key; gone = 0; if (key === "picture") { terrain3D = false; terrainBtn.setAttribute("aria-pressed", "false"); } terrainBtn.hidden = key === "picture" || !useGPU(); first.set("0"); order = plain; replay(player, make()); if (!useGPU() && !still()) left.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 420, easing: "ease-out" }); } });
    const el = (tag, cls, ...inner) => V.h(tag, { class: cls }, ...inner), canvas = () => { const c = el("canvas", ""); c.width = W; c.height = H; c.setAttribute("aria-hidden", "true"); return c; };
    const left = canvas(), right = canvas(), grip = el("span", "pic-grip"), names = [el("div", "pic-name"), el("div", "pic-name")], pics = [el("div", "pic", el("div", "pic-frame", left), names[0], grip), el("div", "pic", el("div", "pic-frame", right), names[1])], row = el("div", "pic-row", ...pics);
    const picBox = el("div", "pic-box", row);
    const gpuHost = el("div", "seam-gpu-host"), gpuGrip = el("span", "seam-gpu-grip"), gpuCapL = el("span", "seam-gpu-cap"), gpuCapR = el("span", "seam-gpu-cap"), gpuCaps = el("div", "seam-gpu-caps", gpuCapL, gpuCapR);
    gpuHost.append(gpuGrip);
    ui.stage.append(gpuHost, gpuCaps, picBox);
    const show = facts(ui.stage), L = left.getContext("2d"), R = right.getContext("2d");

    // Off-main-thread WebGL 2 worker state
    let terrain3D = false, forPaper = false;
    const wInfo = { ready: [0, 0, 0], sum0: [0, 0, 0], sumEnd: [0, 0, 0], need: [0, 0, 0], k: 0, w: W, sum: null };
    const gpu = workerStage(fig, gpuHost, SEAM_WORKER, {
      id: "seam", plain: true,
      label: t("Seam carving preview. Drag the vertical handle to resize, or orbit the 3D energy terrain.", "Saumojen poisto. Muuta leveyttä kahvasta tai pyöritä 3D-tärkeysmaastoa."),
      onMessage(m) {
        if (m.type === "ready") {
          wInfo.ready[m.id] = m.ready; wInfo.sum0[m.id] = m.sum0; wInfo.sumEnd[m.id] = m.sumEnd; wInfo.need[m.id] = m.need;
          tell();
        } else if (m.type === "metrics") {
          wInfo.k = m.k; wInfo.w = m.w; wInfo.sum = m.sum;
          updateGpuLabels(m.k, m.w, m.sum);
        }
      },
      onFail() { gpuHost.hidden = true; gpuCaps.hidden = true; picBox.hidden = false; terrainBtn.hidden = true; if (player) draw(player.frames[player.i], true); },
    });
    const useGPU = () => !!(gpu && gpu.alive && !forPaper);
    if (gpu) {
      gpu.own.classList.add("is-worker-fill");
      picBox.hidden = true;
      let orb = null;
      gpu.hit.addEventListener("pointerdown", (e) => { if (e.button || !terrain3D) return; try { gpu.hit.setPointerCapture(e.pointerId); } catch {} orb = { x: e.clientX, y: e.clientY }; gpu.hit.classList.add("is-held"); });
      gpu.hit.addEventListener("pointermove", (e) => { if (!orb) return; const dx = e.clientX - orb.x, dy = e.clientY - orb.y; orb = { x: e.clientX, y: e.clientY }; gpu.tell({ type: "turn", by: [-dx / 220, dy / 220] }); });
      for (const ev of ["pointerup", "pointercancel"]) gpu.hit.addEventListener(ev, () => { orb = null; gpu.hit.classList.remove("is-held"); });
      gpu.hit.addEventListener("dblclick", () => { if (terrain3D) gpu.tell({ type: "home" }); });
      gpu.hit.addEventListener("keydown", (e) => {
        if (!terrain3D) return;
        const d = { ArrowLeft: [0.16, 0], ArrowRight: [-0.16, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!d && e.key !== "Escape") return;
        e.preventDefault(); e.stopPropagation();
        gpu.tell(d ? { type: "turn", by: d } : { type: "home" });
      });
    } else {
      gpuHost.hidden = true; gpuCaps.hidden = true;
    }
    function updateGpuLabels(k, w, sum) {
      const map = view.key !== "picture", count = plural(k, t("seam", "sauma"), t("seams", "saumaa"));
      const phone = fig.clientWidth < 560, part = w / W;
      gpuGrip.hidden = terrain3D || phone;
      if (!gpuGrip.hidden) {
        const rect = gpuHost.getBoundingClientRect(), gw = rect.width || 760, gh = rect.height || 340;
        const padX = 0.025, padY = 0.06, gap = 0.028, maxPanelH = 1 - 2 * padY;
        const fullW = Math.min(0.68, (maxPanelH * (gh / Math.max(1, gw))) * (16 / 9));
        const pw = fullW * part, totalW = 2 * pw + gap;
        const x0 = totalW < 1 - 2 * padX ? (1 - totalW) * 0.5 : padX;
        gpuGrip.style.left = `${((x0 + pw) * 100).toFixed(2)}%`;
      }
      gpuCapL.textContent = terrain3D ? (view.key === "sums" ? t("the smallest sums as valleys (can be turned)", "3D-summalaaksot (pyöritä vetämällä)") : t("the importance as mountains (can be turned)", "3D-tärkeysmaasto (pyöritä vetämällä)"))
        : map ? (view.key === "sums" ? t("the smallest sums", "pienimmät summat") : t("the importance of each pixel", "pikselien tärkeys"))
        : k ? t(`${count} removed`, `${count} poistettu`) : t("the whole picture", "koko kuva");
      gpuCapR.textContent = terrain3D ? "" : map ? t("the picture", "kuva") : t("squeezed", "puristettu");
      gpuCapR.hidden = terrain3D;
      if (slider) slider.set(Math.round((100 * w) / W));
      show([[t("width", "leveys"), String(w)], [t("sum of the next seam", "seuraavan sauman summa"), sum == null ? "–" : gone && sum < 0 ? t("below 0", "alle 0") : comma(sum)]]);
    }

    // CPU fallback (only used if WebGL 2 worker is unavailable or when printing)
    const pix = new Uint8ClampedArray(4 * W * H), all = new Int32Array(pix.buffer), who = new Uint8Array(W * H), orders = [0, 1, 2].map(() => ({ when: new Uint16Array(W * H).fill(MOST), sum: [], ready: 0, begun: false })), plain = orders[0];
    let order = plain, gone = 0, player = null, first = null, slider = null, terrainBtn = null, painted = false, copied = false, said = "", seen = "", job = null, running = false;
    const tell = () => ui.setCaption(typeof said === "function" ? said() : said);
    const begin = () => {
      if (useGPU() || order.begun) return;
      order.begun = true;
      const mine = order, id = gone, before = job;
      job = (function* () { if (before) yield* before; if (!painted) { yield* paint(W, H, pix, who); painted = true; } yield* carve(W, H, MOST, all, Int32Array.from(who, (q) => (id && q === id ? -4000 : 0)), mine); })();
    };
    const work = (end) => { while (job && performance.now() < end) if (job.next().done) { job = null; tell(); } };

    // What is on the screen now (CPU fallback).
    const now = { k: 0, glow: 0, reach: 1, sweep: 1 }, ways = new Map(), fine = { seams: 1 };
    const to = (name, goal, time, soft = true) => { if (time && !still()) ways.set(name, { from: now[name], goal, begin: performance.now(), time: 1000 * time, soft }); else { ways.delete(name); now[name] = goal; } };
    const tick = () => {
      const time = performance.now();
      work(time + 7);
      for (const [name, w] of ways) { const q = Math.min(1, (time - w.begin) / w.time); now[name] = w.from + (w.goal - w.from) * (w.soft ? q * q * (3 - 2 * q) : q); if (q === 1) ways.delete(name); }
      render();
      if (job || ways.size) requestAnimationFrame(tick); else running = false;
    };
    const wake = () => { if (!useGPU() && !running) { running = true; requestAnimationFrame(tick); } };

    const lut = Int32Array.from({ length: 256 }, (_, i) => { const S = [[0, [18, 27, 46]], [0.13, [21, 44, 84]], [0.29, [27, 84, 156]], [0.43, [24, 142, 186]], [0.56, [34, 184, 140]], [0.7, [146, 206, 66]], [0.84, [252, 208, 70]], [1, [255, 252, 224]]]; let n = 1; while (S[n][0] < i / 255) n++; const q = (i / 255 - S[n - 1][0]) / (S[n][0] - S[n - 1][0]), [r, g, b] = S[n - 1][1].map((v, c) => Math.round(v + (S[n][1][c] - v) * q)); return (255 << 24) | (b << 16) | (g << 8) | r; });
    const imgs = [new ImageData(W, H), new ImageData(W, H)], px = imgs.map((i) => new Int32Array(i.data.buffer)), source = new Int32Array(W * H), next = new Int16Array(NEXT * H), cost = new Int32Array(W * H), sum = new Int32Array((W + 2) * H);
    function light(data, w) {
      for (let y = 0; y < H * Math.min(1, now.reach); y++) {
        const head = now.reach < 1 ? Math.exp(-(H * now.reach - y) / 26) : 0;
        for (let s = 0; s < fine.seams; s++) {
          const x0 = next[NEXT * y + s], power = now.glow * (1 - s / (fine.seams + 1));
          if (x0 < 0) continue;
          for (let d = -5; d <= 5; d++) {
            const x = x0 + d, i = 4 * (y * W + x), q = Math.min(1, power * (d ? 0.42 * Math.exp(-Math.abs(d) / 1.5) * (1 + 1.6 * head) : 0.92));
            if (x < 0 || x >= w) continue;
            for (let c = 0; c < 3; c++) data[i + c] += (d ? [90, 205, 255] : [225, 250, 255])[c] * q * (d ? 1 - data[i + c] / 330 : 1) - (d ? 0 : data[i + c] * q);
          }
        }
      }
    }
    function render() {
      const state = [now.k, now.glow, now.reach, now.sweep, fine.seams, view.key, gone, Math.min(order.ready, Math.round(now.k) + NEXT)].join();
      if (state === seen) return;
      if (!painted) { if (!seen) labels(0); seen = "empty"; return; }
      seen = state;
      const k = Math.min(Math.round(now.k), order.ready), w = W - k, { when } = order, last = Math.min(k + NEXT, order.ready), map = view.key !== "picture", pic = map ? 1 : 0, cur = px[pic];
      next.fill(-1);
      for (let y = 0; y < H; y++) for (let i = y * W, o = i, end = i + W; i < end; i++) { const s = when[i]; if (s < k) continue; if (s < last) next[NEXT * y + s - k] = o - y * W; cur[o] = all[i]; source[o++] = i; }
      if (map) {
        for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) cost[y * W + x] = around(cur, W, w, H, x, y) + (gone && who[source[y * W + x]] === gone ? -4000 : 0);
        const done = view.key === "sums" ? Math.round(H * (1 - now.sweep)) : H;
        if (done < H) sums(cost, W, w, H, sum);
        for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) px[0][y * W + x] = lut[Math.max(0, Math.min(255, Math.round(255 * (y < done ? Math.max(0, cost[y * W + x] / 700) ** 0.55 : Math.max(0, sum[y * (W + 2) + 1 + x] / 7200) ** 0.9))))];
        if (done > 0 && done < H) for (let q = -1; q < 2; q++) for (let x = 0; x < w; x++) { const i = 4 * ((done + q) * W + x); if (i >= 0 && i < 4 * W * H) for (let c = 0; c < 3; c++) imgs[0].data[i + c] += (q ? 90 : 220) * [0.7, 0.95, 1][c]; }
      }
      if (now.glow > 0.01) for (let n = 0; n <= pic; n++) light(imgs[n].data, w);
      L.putImageData(imgs[0], 0, 0, 0, 0, w, H);
      if (map) R.putImageData(imgs[1], 0, 0, 0, 0, w, H); else if (!copied) R.putImageData(new ImageData(pix, W, H), 0, 0);
      copied = !map;
      labels(k);
    }
    function labels(k) {
      const w = W - k, map = view.key !== "picture", count = plural(k, t("seam", "sauma"), t("seams", "saumaa"));
      right.parentNode.classList.toggle("is-squeezed", !map);
      row.style.setProperty("--part", w / W);
      row.style.setProperty("--cut", Math.min(1, Math.max(0, (row.scrollWidth - row.clientWidth) / 60)));
      names[0].textContent = map ? (view.key === "sums" ? t("the smallest sums", "pienimmät summat") : t("the importance of each pixel", "pikselien tärkeys")) : k ? t(`${count} removed`, `${count} poistettu`) : t("the whole picture", "koko kuva");
      names[1].textContent = map ? t("the picture", "kuva") : t("squeezed", "puristettu");
      if (slider) slider.set(Math.round((100 * w) / W));
      show([[t("width", "leveys"), String(w)], [t("sum of the next seam", "seuraavan sauman summa"), order.sum[k] == null ? "–" : gone && order.sum[k] < 0 ? t("below 0", "alle 0") : comma(order.sum[k])]]);
    }

    const readyOf = (id) => (useGPU() ? wInfo.ready[id] : orders[id].ready);
    const sum0Of = () => (useGPU() ? wInfo.sum0[0] : plain.sum[0] || 0);
    const sumEndOf = () => (useGPU() ? wInfo.sumEnd[0] : plain.sum[END] || 0);

    function make() {
      const F = [], step = (f) => F.push(f), v = view.key, what = gone === 1 ? t("the trees on the island", "saaren puut") : t("the house", "talo"), whose = gone === 1 ? "saaren puiden" : "talon", them = gone === 1 ? "them" : "it";
      const some = () => (readyOf(gone) < MOST ? t("many seams", "monta saumaa") : t(`${END} seams`, `${END} saumaa`));
      const both = () => fig.clientWidth < 560 ? t(`At the top, **${some()}** are gone, although the house, the trees and the moon have kept their shape. Below, everything is too thin.`, `Ylhäällä on poistettu **${some()}**, mutta talo, puut ja kuu ovat säilyttäneet muotonsa. Alhaalla kaikki on liian kapeaa.`) : t(`On the left, **${some()}** are gone, although the house, the trees and the moon have kept their shape. On the right, the picture was squeezed to the same width, so everything is too thin.`, `Vasemmasta kuvasta on poistettu **${some()}**, mutta talo, puut ja kuu ovat säilyttäneet muotonsa. Oikea kuva on puristettu yhtä kapeaksi, ja kaikki siinä on liian ohutta.`);
      const during = t(`The seams go through ${what} until nothing is left of ${them}.`, `Saumat kulkevat ${whose} läpi, kunnes ${gone === 1 ? "niistä" : "siitä"} ei ole mitään jäljellä.`);
      const after = () => { if (readyOf(gone) < MOST) return during; const need = useGPU() ? wInfo.need[gone] : who.reduce((most, q, i) => (q === gone && order.when[i] < MOST ? Math.max(most, order.when[i] + 1) : most), 0); return t(`After ${need} seams, ${what} ${gone === 1 ? "were" : "was"} gone. Most of the other ${Math.max(0, END - need)} seams went through empty places, as before.`, `${need} sauman jälkeen ${what} ${gone === 1 ? "olivat" : "oli"} poissa. Loput ${Math.max(0, END - need)} saumaa kulkivat enimmäkseen tyhjien kohtien läpi, kuten ennenkin.`); };
      const fast = (cap) => { for (let k = 16; k <= END; k += 16) step({ k, time: 0.62, seams: NEXT, glow: 1, hold: 0.62, even: true, cap }); };
      if (gone) {
        step({ k: 0, time: 0.7, seams: 1, glow: 1, reach: 1.8, hold: 5, cap: t(`The pixels of ${what} are hardly important any more, so the first seam goes right through ${them}.`, `Nyt ${whose} pikseleillä on hyvin pieni tärkeys. Siksi ensimmäinen sauma kulkee suoraan ${gone === 1 ? "niiden" : "sen"} läpi.`) });
        fast(during);
        step({ k: END, glow: 0, hold: 5, cap: after });
      } else if (v === "picture") {
        step({ k: END, glow: 0, hold: 5.4, paper: true, cap: both });
        step({ k: 0, time: 1.3, glow: 0, hold: 3, cap: t(`At first, the picture is ${nb(`${W} pixels`)} wide, with a lot of water and sky between the trees and the house.`, `Aluksi kuva on ${nb(`${W} pikseliä`)} leveä. Puiden ja talon välissä on paljon vettä ja taivasta.`) });
        step({ k: 0, seams: 1, glow: 1, reach: 2, hold: 5.2, cap: t("This is the seam with the smallest sum. It has one pixel in every row and avoids the trees, since the colours change a lot there.", "Tämä on sauma, jonka summa on pienin. Siinä on yksi pikseli joka rivillä, ja se väistää puut, koska niissä värit vaihtelevat paljon.") });
        step({ k: 1, time: 0.4, seams: 1, glow: 1, hold: 3.4, cap: t("Without this seam, the picture is one pixel narrower. The program can now look for the next one.", "Ilman tätä saumaa kuva on yhden pikselin kapeampi. Sitten ohjelma etsii seuraavan.") });
        fast(t("In this way, one seam after the other is removed. The bright lines are the next ones.", "Näin poistetaan sauma toisensa jälkeen. Kirkkaat viivat ovat seuraavat saumat."));
        step({ k: END, glow: 0, hold: 5.4, cap: both });
      } else {
        const imp = v === "importance";
        step({ k: 0, time: 0.7, seams: 1, glow: 1, hold: 6, paper: true, cap: imp ? t("A pixel is important if the colours around it are very different. The edges are therefore bright, and the seam goes through dark places.", "Pikseli on tärkeä, jos värit sen ympärillä ovat hyvin erilaisia. Siksi reunat ovat kirkkaita, ja sauma kulkee tummien kohtien läpi.") : t("Here the colour of a pixel shows the smallest sum of a path from there to the bottom. Above the house and the moonlight, this sum is larger than next to them.", "Tässä pikselin väri kertoo, mikä on pienin summa siitä alareunaan kulkevalla polulla. Summa on suurempi talon ja kuun valon yläpuolella kuin niiden vieressä.") });
        if (!imp) {
          step({ k: 0, seams: 1, glow: 0, sweep: 3.4, hold: 4.6, cap: t("These sums are calculated row by row, from the bottom to the top.", "Ohjelma laskee nämä summat rivi kerrallaan alhaalta ylös.") });
          step({ k: 0, seams: 1, glow: 1, reach: 2, hold: 4.4, cap: () => t(`The smallest sum in the top row is **${comma(sum0Of())}**. This is where the best seam begins.`, `Ylimmän rivin pienin summa on **${comma(sum0Of())}**, ja siitä paras sauma alkaa.`) });
        }
        fast(imp ? t("After every seam, some pixels have new neighbours, and their importance is calculated again.", "Jokaisen sauman jälkeen joillakin pikseleillä on uudet naapurit, joten niiden tärkeys lasketaan uudelleen.") : t("After every seam, the sums are calculated again for the narrower picture.", "Jokaisen sauman jälkeen ohjelma laskee summat uudelleen kapeammalle kuvalle."));
        step({ k: END, seams: 1, glow: 1, hold: 5.4, cap: () => t(`${imp ? "Most of the dark places are gone, so a seam costs more than before" : "With fewer empty places, the sums are larger than before"}.${sumEndOf() ? ` The next seam has the sum ${comma(sumEndOf())}, compared to ${comma(sum0Of())} for the first one.` : ""}`, `${imp ? "Suurin osa tummista kohdista on nyt poissa, joten sauma maksaa enemmän" : "Tyhjiä kohtia on nyt vähemmän, joten summat ovat suurempia"}. Seuraavan sauman summa on ${comma(sumEndOf())}, ja ensimmäisen oli ${comma(sum0Of())}.`) });
      }
      return F;
    }
    const modeNum = () => (view.key === "picture" ? 0 : view.key === "importance" ? 1 : 2);
    const draw = (f, instant) => {
      said = f.cap;
      tell();
      if (useGPU()) {
        gpu.tell({
          type: "state", mode: modeNum(), gone, terrain3D, seams: f.seams || 1,
          k: f.k, time: instant ? 0 : f.time || 0.5, even: !!f.even,
          reach: f.reach || null, resetReach: !f.reach,
          sweep: f.sweep || null, resetSweep: !f.sweep,
          glow: f.glow, glowTime: instant || f.reach ? 0 : 0.4, instant: !!instant,
        });
        updateGpuLabels(f.k, W - f.k, wInfo.sum);
        return;
      }
      begin();
      fine.seams = f.seams || 1;
      to("k", f.k, instant ? 0 : f.time || 0.5, !f.even);
      now.reach = f.reach && !instant && !still() ? 0 : 1;
      if (now.reach < 1) to("reach", 1, f.reach);
      now.sweep = f.sweep && !instant && !still() ? 0 : 1;
      if (now.sweep < 1) to("sweep", 1, f.sweep);
      to("glow", f.glow, instant || f.reach ? 0 : 0.4);
      render();
      wake();
    };
    player = film(fig, make(), 1000, draw);

    let calm = 0;
    const narrow = (k, time) => {
      k = Math.max(0, Math.min(LAST, Math.round(k)));
      player.touched = true;
      player.pause();
      if (useGPU()) {
        gpu.tell({ type: "state", mode: modeNum(), gone, terrain3D, seams: NEXT, k, time, even: false, resetReach: true, resetSweep: true, glow: 1, glowTime: 0.12 });
        clearTimeout(calm);
        calm = setTimeout(() => { if (useGPU()) gpu.tell({ type: "state", seams: 1, glow: view.key === "picture" ? 0 : 1, glowTime: 0.6 }); }, 700);
      } else {
        begin();
        fine.seams = NEXT; now.reach = now.sweep = 1; ways.delete("reach"); ways.delete("sweep");
        to("k", k, time); to("glow", 1, 0.12);
        clearTimeout(calm);
        calm = setTimeout(() => { fine.seams = 1; to("glow", view.key === "picture" ? 0 : 1, 0.6); wake(); }, 700);
        wake();
      }
      const w = W - k, wide = nb(t(`${w} pixels`, `${w} pikseliä`));
      said = !k ? (view.key === "picture" ? t("Nothing has been removed yet, so both pictures are the same.", "Mitään ei ole vielä poistettu, joten kuvat ovat samat.") : t("Nothing has been removed yet.", "Mitään ei ole vielä poistettu.")) : w > 260 ? t(`After **${k} seams**, the picture is ${wide} wide. The seams go through the places where the colours change the least.`, `**${k} sauman** jälkeen kuva on ${wide} leveä. Saumat kulkevat kohdista, joissa värit muuttuvat vähiten.`) : t(`There are only ${wide} left. With hardly any empty places, the seams now have to go through the house and the trees as well.`, `Nyt leveyttä on enää ${wide}. Tyhjiä kohtia ei juuri ole, joten saumat kulkevat myös talon ja puiden läpi.`);
      tell();
    };
    const X = tools(ui);
    slider = X.slider(t("Width", "Leveys"), { min: 30, max: 100, step: 1, value: 100, format: (v) => `${v} %` }, (v) => narrow(W * (1 - v / 100), 0.16));
    first = X.toggle(t("Remove first", "Poista ensin"), [["0", t("nothing", "ei mitään")], ["1", t("left trees", "vasemmat puut")], ["2", t("house", "talo")]], "0", (key) => { gone = +key; order = orders[gone]; now.k = 0; begin(); if (gone) replay(player, make()); else swap(player, make(), 0); });
    terrainBtn = X.button(t("3D terrain", "3D-maasto"), (b) => {
      terrain3D = !terrain3D;
      b.setAttribute("aria-pressed", String(terrain3D));
      gpu.hit.classList.toggle("is-orbit", terrain3D);
      gpu.tell({ type: "state", terrain3D, mode: modeNum() });
      updateGpuLabels(wInfo.k, wInfo.w, wInfo.sum);
    });
    terrainBtn.setAttribute("aria-pressed", "false");
    terrainBtn.hidden = true;
    let held = null;
    grip.addEventListener("pointerdown", (e) => { held = { x: e.clientX, k: Math.round(now.k), scale: W / left.getBoundingClientRect().width }; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
    grip.addEventListener("pointermove", (e) => { if (held) narrow(held.k - (e.clientX - held.x) * held.scale, 0); });
    for (const name of ["pointerup", "pointercancel"]) grip.addEventListener(name, () => { held = null; });
    let gpuHeld = null;
    gpuGrip.addEventListener("pointerdown", (e) => {
      const rect = gpuHost.getBoundingClientRect(), maxPanelH = 0.88, fullW = Math.min(0.68, (maxPanelH * (rect.height / Math.max(1, rect.width))) * (16 / 9));
      gpuHeld = { x: e.clientX, k: wInfo.k, scale: W / Math.max(120, rect.width * fullW) };
      gpuGrip.setPointerCapture(e.pointerId); e.preventDefault();
    });
    gpuGrip.addEventListener("pointermove", (e) => { if (gpuHeld) narrow(gpuHeld.k - (e.clientX - gpuHeld.x) * gpuHeld.scale, 0); });
    for (const name of ["pointerup", "pointercancel"]) gpuGrip.addEventListener(name, () => { gpuHeld = null; });
    V.onPaper(() => { forPaper = true; gpuHost.hidden = true; gpuCaps.hidden = true; picBox.hidden = false; begin(); work(Infinity); ways.clear(); now.k = wInfo.k; render(); }, true);
    addEventListener("afterprint", () => { forPaper = false; if (gpu && gpu.alive) { gpuHost.hidden = false; gpuCaps.hidden = false; picBox.hidden = true; } });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ diff
     A way from the upper left corner of the grid to the lower right corner is a list of changes: a step down removes a line,
     a step to the right adds one, and a diagonal step keeps a line. The first two views show the table of the chapter for the
     recipe and for two words. The last one compares it with the greedy algorithm of Myers, which git uses. */
  V.register("diff", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, same = (a, b) => a.s === b.s, TITLE = { lines: t("The changes between two texts", "Mitkä rivit ovat muuttuneet?"), words: t("The changes between two words", "Miten sanasta tulee toinen sana?"), git: t("The part of the table that git needs", "Kuinka suuren osan taulukosta git käy läpi?") };
    const TEXT = t("Boil|the water./Add|the pasta./Wait for|9 minutes./Add|some salt./Enjoy!/Wait for|8 minutes.", "Keitä|vesi./Lisää|pasta./Odota|9 minuuttia./Lisää|suola./Nauti!/Odota|8 minuuttia.").split("/").map((q) => q.split("|"));
    const lines = (numbers) => numbers.map((n) => ({ id: n, s: TEXT[n].join(" "), parts: TEXT[n] })), letters = (word) => [...word].map((c, i) => ({ id: i, s: c, parts: [c] })), FIRST = () => [lines([0, 1, 2, 3, 4]), lines([0, 3, 1, 5, 4])];
    let view = "lines", recipe = FIRST(), words = ["algorithm", "logarithm"], amount = 8, T = null, G = null, player = null, tool = {};
    const ui = V.frame(fig, { title: TITLE.lines, split: true, tabs: [["lines", t("A recipe", "Resepti")], ["words", t("Two words", "Kaksi sanaa")], ["git", t("The method of git", "Gitin menetelmä")]], tab: view, onTab: (key) => { view = key; open(); swap(player, make(), 0); player.play(); } });
    const board = new Board(ui, W, phone ? 492 : 348, { min: phone ? 340 : 640 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { fill: `
if (i == n || j == m) {  §edge
    changes[i][j] = (n - i) + (m - j);  §edge
} else if (a[i] == b[j]) {  §same
    changes[i][j] = changes[i + 1][j + 1];  §same
} else {  §other
    changes[i][j] = 1 + std::min(changes[i + 1][j], changes[i][j + 1]);  §other
}`, way: `
if (i < n && j < m && a[i] == b[j]) {  §keep
    i += 1;  §keep
    j += 1;  §keep
} else if (j == m || (i < n && changes[i + 1][j] <= changes[i][j + 1])) {  §remove
    i += 1;  §remove
} else {  §add
    j += 1;  §add
}` },
      python: { fill: `
if i == n or j == m:  §edge
    changes[i][j] = (n - i) + (m - j)  §edge
elif a[i] == b[j]:  §same
    changes[i][j] = changes[i + 1][j + 1]  §same
else:  §other
    changes[i][j] = 1 + min(changes[i + 1][j], changes[i][j + 1])  §other`, way: `
if i < n and j < m and a[i] == b[j]:  §keep
    i += 1  §keep
    j += 1  §keep
elif j == m or (i < n and changes[i + 1][j] <= changes[i][j + 1]):  §remove
    i += 1  §remove
else:  §add
    j += 1  §add` },
    });

    // The table and the way of the program in the chapter.
    function table(a, b, equal) {
      const n = a.length, m = b.length, changes = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)), way = [];
      for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) changes[i][j] = i === n || j === m ? n - i + (m - j) : equal(a[i], b[j]) ? changes[i + 1][j + 1] : 1 + Math.min(changes[i + 1][j], changes[i][j + 1]);
      let i = 0, j = 0;
      while (i < n || j < m) {
        const kind = i < n && j < m && equal(a[i], b[j]) ? "keep" : j === m || (i < n && changes[i + 1][j] <= changes[i][j + 1]) ? "remove" : "add";
        way.push({ kind, i, j });
        if (kind !== "add") i++;
        if (kind !== "remove") j++;
      }
      return { a, b, n, m, changes, way };
    }
    /* The algorithm of Myers. reach[k] is the furthest line of `a` that it can come to on the diagonal i - j = k. With each
       new change, it goes one step from the neighbouring diagonals, and then as far as the lines are the same. */
    function greedy(a, b) {
      const n = a.length, m = b.length, reach = new Map([[1, 0]]), seen = [], from = new Map(), key = (i, j) => i * (m + 1) + j;
      for (let d = 0; ; d++) for (let k = -d; k <= d; k += 2) {
        const right = k === -d || (k !== d && reach.get(k - 1) < reach.get(k + 1));
        let i = right ? reach.get(k + 1) : reach.get(k - 1) + 1, j = i - k, last = right ? [i, j - 1] : [i - 1, j];
        const see = () => { if (i <= n && j >= 0 && j <= m && !from.has(key(i, j))) { from.set(key(i, j), last); seen.push([i, j, d]); } last = [i, j]; };
        see();
        while (i < n && j < m && a[i] === b[j]) { i++; j++; see(); }
        reach.set(k, i);
        if (i >= n && j >= m) { const way = [[n, m]]; while (way[0][0] || way[0][1]) way.unshift(from.get(key(...way[0]))); return { d, seen, way }; }
      }
    }

    function make() {
      const F = [], told = new Set(), once = (key, cap) => (told.has(key) ? null : (told.add(key), cap)), step = (f) => F.push({ hold: 1, code: [], ...f });
      if (view === "git") return crowd();
      const [a, b] = view === "lines" ? recipe : words.map(letters), one = view === "lines" ? t("line", "rivi") : t("letter", "kirjain"), many = view === "lines" ? t("lines", "rivit") : t("letters", "kirjaimet");
      T = table(a, b, same);
      const { n, m, changes, way } = T, few = view === "lines", total = changes[0][0], what = plural(total, t("change", "muutos"), t("changes", "muutosta"));
      const result = t(`**${what}** ${total === 1 ? "is" : "are"} enough. A step down removes a ${one}, a step to the right adds one, and a diagonal step keeps it.`, `**${what}** riittää. Askel alaspäin poistaa ${few ? "rivin" : "kirjaimen"}, askel oikealle lisää ja vino askel säilyttää.`);
      step({ show: 0, at: way.length, hold: 5, paper: true, cap: result });
      if (n && m) step({ show: n + 1, at: -1, free: true, code: ["same"], hold: 4.4, cap: t(`Where the two ${many} are the same, there's a diagonal step. It keeps the ${one} and costs nothing.`, `Missä ${many} ovat samat, on vino askel. Se säilyttää ${few ? "rivin" : "kirjaimen"} eikä maksa mitään.`) });
      step({ show: n, at: -1, code: ["edge"], hold: 4.2, cap: t(`Every number tells us how many changes are needed from there to the end. In the last row, the old ${few ? "text" : "word"} is finished, so the rest of the new one must be added.`, `Luku kertoo, montako muutosta siitä tarvitaan loppuun. Viimeisellä rivillä vanha ${few ? "teksti" : "sana"} on lopussa, joten loput uudesta täytyy lisätä.`) });
      // The row n - 1 place by place, and the other rows at once.
      for (let i = n - 1; i >= 0; i--) {
        if (i < n - 1 || !few) { step({ show: i, at: -1, code: ["edge", "same", "other"], hold: few ? 1.2 : 0.75, cap: once("rows", t("The other rows are filled in the same way, from the bottom to the top.", "Samalla tavalla ohjelma täyttää muut rivit alhaalta ylös.")) }); continue; }
        for (let j = m; j >= 0; j--) {
          const kind = j === m ? "edge" : same(a[i], b[j]) ? "same" : "other", down = changes[i + 1][j], right = changes[i][j + 1];
          const cap = kind === "same" ? once("same", t(`Here the ${many} are the same, so the ${changes[i][j]} comes from the diagonal neighbour.`, `Tässä ${many} ovat samat, joten ${changes[i][j]} tulee vinosta naapurista.`)) : kind === "other" ? once("other", t(`These ${many} are different. With ${down} below and ${right} on the right, we need ${Math.min(down, right)} + 1 = ${plural(changes[i][j], "change", "changes")}.`, `Nämä ${many} ovat erilaiset. Alla ja oikealla ovat luvut ${down} ja ${right}, joten tarvitaan ${Math.min(down, right)} + 1 = ${plural(changes[i][j], "muutos", "muutosta")}.`)) || once("more", t("The other places in this row are filled in the same way.", "Ohjelma tekee saman tämän rivin muille paikoille.")) : once("side", t(`Here the new ${few ? "text" : "word"} is finished, so the rest of the old one must be removed.`, `Tässä uusi ${few ? "teksti" : "sana"} on lopussa, joten loput vanhasta täytyy poistaa.`));
          step({ show: i, col: j, at: -1, now: { i, j, kind }, code: [kind], hold: cap ? 3.4 : 0.8, cap });
        }
      }
      way.forEach(({ kind, i, j }, q) => {
        const down = i < n ? changes[i + 1][j] : null, right = j < m ? changes[i][j + 1] : null;
        const cap = q === 0 ? t(`To find the changes, the program now goes from the upper left corner to the lower right one.`, "Nyt ohjelma kulkee vasemmasta yläkulmasta oikeaan alakulmaan ja kirjoittaa muutokset.")
          : kind === "keep" ? once("keep", t(`The ${many} are the same, so the ${one} is kept.`, `${few ? "Rivit" : "Kirjaimet"} ovat samat, joten ohjelma säilyttää ${few ? "rivin" : "kirjaimen"}.`))
            : kind === "remove" ? once("remove", right == null ? t(`There's nothing left to add, so the ${one} is removed.`, `Lisättävää ei enää ole, joten ${one} poistetaan.`) : down === right ? t(`The numbers below and on the right are both ${down}. In this case, the program goes down and removes the ${one}.`, `Alla ja oikealla on sama luku ${down}. Silloin ohjelma siirtyy alaspäin ja poistaa ${few ? "rivin" : "kirjaimen"}.`) : t(`The number below is smaller than the one on the right, so the program goes down and removes the ${one}.`, `Alla on pienempi luku, ${down} eikä ${right}. Siksi ohjelma siirtyy alaspäin ja poistaa ${few ? "rivin" : "kirjaimen"}.`))
              : once("add", down == null ? t(`The old ${few ? "text" : "word"} is finished, so the ${one} is added.`, `Vanha ${few ? "teksti" : "sana"} on lopussa, joten ${one} lisätään.`) : t(`Now the number on the right is smaller than the one below, so the program goes to the right and adds the ${one}.`, `Nyt oikealla on pienempi luku, ${right} eikä ${down}. Siksi ohjelma siirtyy oikealle ja lisää ${few ? "rivin" : "kirjaimen"}.`));
        step({ show: 0, at: q + 1, code: [kind], hold: cap ? 3.2 : few ? 1.4 : 0.8, cap });
      });
      step({ show: 0, at: way.length, end: true, code: [], hold: 5, cap: few ? t(`${result} You can drag the lines to other places.`, `${result} Voit vetää rivejä toisiin paikkoihin.`) : result });
      let cap = "";
      return F.map((f) => ({ ...f, cap: (cap = f.cap || cap) }));
    }

    const KIND = { keep: "is-cur", remove: "is-bad", add: "is-ok" };
    // The places of the grid, of the lines and of the result.
    function place() {
      const { n, m } = T, few = view === "lines";
      if (few) return phone ? { ox: 84, oy: 52, px: 66, py: 44, r: 13.5, rx: 40, ry: 306, rh: 25, rw: 350, big: 12 } : { ox: 164, oy: 62, px: 83, py: 52, r: 15, rx: 616, ry: 62, rh: 31, rw: 236, big: 13 };
      const px = Math.min(phone ? 40 : 52, (phone ? 370 : 440) / Math.max(1, m)), py = Math.min(phone ? 32 : 40, (phone ? 236 : 262) / Math.max(1, n));
      return { ox: phone ? 48 : 112, oy: phone ? 44 : 52, px, py, r: Math.min(phone ? 13 : 14.5, 0.4 * Math.min(px, py)), rx: phone ? 16 : 606, ry: phone ? 318 : 92, tw: phone ? 33 : 27, cols: phone ? 12 : 9, big: phone ? 15 : 17 };
    }
    const spot = {};
    function draw(f, instant) { if (view === "git") drawGit(f, instant); else drawTable(f, instant); ui.setCaption(f.cap); if (view !== "git") { program.show(f.at >= 0 ? "way" : "fill"); program.set(...f.code); } }
    function drawTable(f, instant) {
      const { a, b, n, m, changes, way } = T, { ox, oy, px, py, r, rx, ry, rh, rw, tw, cols, big } = place(), L = [], few = view === "lines", X = (j) => ox + px * j, Y = (i) => oy + py * i, { now } = f;
      Object.assign(spot, { ox, oy, px, py });
      if (few !== board.few) { board.few = few; board.size(W, phone ? (few ? 492 : 410) : 348); }
      const known = (i, j) => i > f.show || (i === f.show && (f.col == null || j >= f.col)), fresh = (i, j) => i === f.show && f.col == null && f.at < 0 && !f.free, done = way.slice(0, Math.max(0, f.at)), on = new Map(done.map((q) => [`${q.i},${q.j}`, q.kind])), size = r > 12.5 ? 14.5 : r > 9.5 ? 12.5 : 11;
      const edge = (i, j, i2, j2) => { const [x, y, x2, y2] = [X(j), Y(i), X(j2), Y(i2)], d = Math.hypot(x2 - x, y2 - y), q = (r + 1.5) / d; return { x: x + (x2 - x) * q, y: y + (y2 - y) * q, x2: x2 - (x2 - x) * q, y2: y2 - (y2 - y) * q }; };
      if (n && m) L.push({ k: "grid", t: "path", d: range(n + 1, (i) => `M${X(0)} ${Y(i)}H${X(m)}`).join("") + range(m + 1, (j) => `M${X(j)} ${Y(0)}V${Y(n)}`).join(""), c: "is-line is-c7", o: 0.5, g: 0 });
      // The two texts, and the names that they have in the program.
      if (!phone || few) for (const [k, x, y] of [[t("a (old)", "a (vanha)"), ox - (few ? (phone ? 18 : 62) : 50), few ? oy - (phone ? 8 : 14) : Y(0.5)], [t("b (new)", "b (uusi)"), ox - (few ? 8 : 12), few ? (phone ? 16 : 24) : 22]]) L.push({ k: `name-${k[0]}`, t: "text", x, y, a: "end", s: k, f: phone ? 11.5 : 13, c: "is-code" });
      const word = (k, x, y, w, h, q, side, nr) => {
        L.push({ k: `${k}c`, t: "cell", x, y, w, h, r: 7, c: `${few ? "is-grab" : ""} is-slot`, s: few ? "" : q.s, f: big, g: 0, z: 0.2, say: few ? `${q.s} ${side ? t(`Line ${nr + 1} of the old text`, `Vanhan tekstin rivi ${nr + 1}`) : t(`Line ${nr + 1} of the new text`, `Uuden tekstin rivi ${nr + 1}`)}` : q.s });
        if (few) q.parts.forEach((part, i) => L.push({ k: `${k}t${i}`, t: "text", x: side && !phone ? x + w / 2 - 9 : x, y: side && !phone ? y : y + (i - (q.parts.length - 1) / 2) * 14.5, a: side && !phone ? "end" : "middle", s: side && !phone ? (i ? "" : q.s) : part, f: side && !phone ? 13 : phone ? 11 : 12.5, c: "is-strong" }));
      };
      a.forEach((q, i) => word(few ? `a${q.id}` : `a${i}`, few ? (phone ? ox - 50 : ox - 90) : ox - 30, Y(i + 0.5), few ? (phone ? 64 : 138) : 27, few ? py - 10 : Math.min(27, py - 3), q, true, i));
      b.forEach((q, j) => word(few ? `b${q.id}` : `b${j}`, X(j + 0.5), few ? oy - 37 : oy - 30, few ? px - (phone ? 3 : 7) : Math.min(27, px - 3), few ? 38 : 27, q, false, j));
      // The free steps, and the steps of the way.
      a.forEach((p, i) => b.forEach((q, j) => { if (same(p, q) && !(on.get(`${i},${j}`) === "keep")) { const used = now && now.kind === "same" && now.i === i && now.j === j; L.push({ k: `d${i}-${j}`, t: "line", ...edge(i, j, i + 1, j + 1), c: used ? "is-cur is-bold" : "is-c1 is-bold", g: f.free || used ? 0.25 : 0.05, o: f.at >= 0 ? 0.5 : 1, ...(f.free && !instant ? { start: [X(j), Y(i)], delay: 0.12 * (i + j), time: 0.5 } : {}) }); } }));
      if (now && now.kind === "other") for (const [i, j] of [[now.i + 1, now.j], [now.i, now.j + 1]]) { const best = changes[i][j] + 1 === changes[now.i][now.j]; L.push({ k: `q${i}-${j}`, t: "line", ...edge(now.i, now.j, i, j), c: `is-cur${best ? " is-bold" : ""}`, o: best ? 1 : 0.6, g: best ? 0.2 : 0 }); }
      done.forEach(({ kind, i, j }, q) => { const last = q === done.length - 1 && !f.end && f.at < way.length, e = edge(i, j, i + (kind !== "add"), j + (kind !== "remove")); L.push({ k: `w${q}`, t: "line", ...e, c: `${KIND[kind]} is-bold`, head: r > 11 ? 9 : 7, g: last ? 0.3 : 0.15, start: [e.x, e.y], time: 0.4 }); });
      // The numbers.
      range(n + 1, (i) => range(m + 1, (j) => {
        const has = known(i, j), here = now && now.i === i && now.j === j, kind = on.get(`${i},${j}`) || (done.length && f.at === way.length && i === n && j === m ? "keep" : ""), answer = !i && !j && f.at >= 0, new2 = fresh(i, j);
        L.push({ k: `p${i}-${j}`, t: "dot", x: X(j), y: Y(i), r: has ? r : 3.5, s: has ? String(changes[i][j]) : "", f: size, c: answer ? "is-c3 is-f" : here ? "is-cur is-f" : has ? (kind ? KIND[kind] : "") : "is-c7", o: has && f.at >= 0 && !kind && !answer ? 0.6 : 1, g: here ? 0.3 : 0, z: here ? 1 : 0.5, ...(new2 && !instant ? { delay: 0.06 * (m - j) } : {}) });
      }));
      if (now && now.kind !== "edge") { const [i, j] = now.kind === "same" ? [now.i + 1, now.j + 1] : changes[now.i + 1][now.j] <= changes[now.i][now.j + 1] ? [now.i + 1, now.j] : [now.i, now.j + 1]; L.push({ k: `fly${now.i}-${now.j}`, t: "dot", x: X(now.j), y: Y(now.i), r: r - 3, c: "is-cur is-f", o: 0, g: 0.3, z: 1.4, start: [X(j), Y(i)], time: 0.5, ease: "io" }); }
      // The result, as the program writes it.
      done.forEach(({ kind, i, j }, q) => {
        const item = kind === "add" ? b[j] : a[i], sign = kind === "keep" ? "" : kind === "add" ? "+" : "\u2212", tone = kind === "keep" ? "" : KIND[kind], start = kind === "add" ? [X(j + 0.5), oy - 34] : [ox - (few ? 80 : 30), Y(i + 0.5)], fly = { start, time: 0.6, ease: "io" };
        if (few) {
          const y = ry + rh * (q + 0.5);
          L.push({ k: `r${q}`, t: "area", x: rx, y: y - rh / 2 + 2, w: rw, h: rh - 4, r: 6, c: kind === "keep" ? "is-c7 is-soft" : `${tone} is-soft`, o: kind === "keep" ? 0.35 : 1, g: 0, start: [start[0], start[1], 20, rh - 4], time: 0.6, ease: "io" });
          if (sign) L.push({ k: `rs${q}`, t: "text", x: rx + 15, y, s: sign, f: 16, c: `is-num is-strong ${tone}`, ...fly });
          L.push({ k: `rt${q}`, t: "text", x: rx + 30, y, a: "start", s: item.s, f: phone ? 13 : 14, c: `is-code ${tone}`, start: [start[0] - 30, start[1]], time: 0.6, ease: "io" });
        } else {
          const x = rx + tw * ((q % cols) + 0.5), y = ry + 50 * (Math.floor(q / cols) + 0.5);
          L.push({ k: `r${q}`, t: "cell", x, y, w: tw - 3, h: 30, r: 6, s: item.s, f: big, c: kind === "keep" ? "is-slot" : `${tone} is-f`, g: 0, ...fly });
          if (sign) L.push({ k: `rs${q}`, t: "text", x, y: y - 24, s: sign, f: 15, c: `is-num is-strong ${tone}`, ...fly });
        }
      });
      board.draw(L, instant);
      const count = done.filter((q) => q.kind !== "keep").length;
      show([[t("places in the table", "paikkoja taulukossa"), `${n + 1} · ${m + 1} = ${(n + 1) * (m + 1)}`], [t("changes", "muutoksia"), f.at < 0 ? "–" : f.at < way.length ? String(count) : String(changes[0][0]), f.at >= way.length ? "is-ok" : ""]]);
    }

    /* The view with two longer texts. Both methods look at one place after the other with the same speed, so the clock of the
       board goes from 0 to 1/2 until the method of git is ready, and then to 1 until the whole table is full. */
    const S = phone ? 192 : 288, BOX = phone ? [[14, 34], [224, 34]] : [[84, 34], [488, 34]], RAMP = [...range(25, (k) => ramp(k / 24)), "var(--vz-c7)"];
    const clouds = BOX.map(([x, y]) => new Points(board, [x, y, S, S], { palette: RAMP, size: phone ? 2.9 : 4.2, under: true, ground: true })), best = new Lines(board, [["var(--fg)", phone ? 1.4 : 1.8]]);
    const open = () => {
      ui.head.querySelector(".viz-title").textContent = TITLE[view];
      for (const [key, list] of Object.entries(tool)) for (const q of list) (q.el || q).hidden = key !== view;
      ui.side.style.display = view === "git" ? "none" : "";
      if (view === "git") { board.few = null; board.size(W, phone ? 262 : 352); G = null; } else if (clouds[0].n) { clouds.forEach((c) => c.clear()); best.set({ ends: [], kind: [] }); best.on = null; }
    };
    function crowd() {
      // 60 lines, and each sixth one is empty. The same random changes come again for each number of changes.
      const next = rng(7), a = range(60, (i) => (i % 6 === 5 ? -1 : i)), b = a.slice(), F = [];
      for (let q = 0; q < amount; q++) { let at = Math.floor(next() * b.length); while (q % 2 && b[at] >= 1000) at = Math.floor(next() * b.length); if (q % 2) b.splice(at, 1); else b.splice(at, 0, 1000 + q); }
      const t1 = table(a, b, (x, y) => x === y), g = greedy(a, b), n = a.length, m = b.length, full = (n + 1) * (m + 1), upTo = range(g.d + 1, (d) => g.seen.filter((q) => q[2] <= d).length), part = g.seen.length, moment = (q) => (q < part ? (0.5 * (q + 1)) / part : 0.5 + (0.5 * (q + 1 - part)) / (full - part));
      G = { a, b, n, m, t1, g, full, part, upTo, moment, key: `${amount}-${Math.random()}` };
      const step = (f) => F.push({ code: [], ...f }), final = t(`${g.d ? `The texts differ in ${plural(g.d, "line", "lines")}` : "The texts are the same"}. The simple method calculates all **${comma(full)}** places of the table, whereas the method of git needs only **${comma(part)}** of them.`, `${g.d ? `Tekstit eroavat ${g.d} rivin verran` : "Tekstit ovat samat"}. Yksinkertainen menetelmä laskee taulukon kaikki **${comma(full)}** paikkaa, ja gitin menetelmälle riittää niistä **${comma(part)}**.`);
      step({ clock: 1, way: true, hold: 5, paper: true, cap: final });
      step({ clock: 0, hold: 0.5, cap: t("The method of git starts with 0 changes, following the diagonal for as long as the lines are the same.", "Gitin menetelmä aloittaa nollasta muutoksesta. Se seuraa vinoriviä niin kauan kuin rivit ovat samat.") });
      upTo.forEach((q, d) => step({ clock: moment(q - 1), time: d ? 0.55 : 1.6, hold: d === 0 ? 4 : d === 1 ? 3.4 : 0.8, cap: !d ? F[1].cap : d === 1 ? t("Next, it looks at all of the places that it can reach with 1 change, and follows the diagonals again.", "Sitten se tutkii kaikki paikat, joihin pääsee 1 muutoksella, ja seuraa taas vinorivejä.") : t("It goes on with one more change each time, until it reaches the lower right corner.", "Näin se jatkaa aina yhdellä muutoksella lisää, kunnes se pääsee oikeaan alakulmaan.") }));
      step({ clock: 0.5, way: true, hold: 4.2, cap: t(`After ${comma(part)} places, the method of git is finished. By then, the simple method has only filled the last ${part > m + 1 ? plural(Math.ceil(part / (m + 1)), "row", "rows") : "row"} of its table.`, `Gitin menetelmä on valmis ${comma(part)} paikan jälkeen. Samassa ajassa yksinkertainen menetelmä on täyttänyt taulukostaan vasta ${plural(Math.ceil(part / (m + 1)), "rivin", "riviä")}.`) });
      step({ clock: 1, time: 3.4, way: true, hold: 7.4, cap: final });
      return F;
    }
    function drawGit(f, instant) {
      const { a, b, n, m, t1, g, full, part, moment, key } = G, L = [], [ax, ay] = BOX[0], [bx, by] = BOX[1], shade = (v) => Math.min(24, Math.round(1.6 * v));
      const fresh = board.key !== key || !clouds[0].n;
      if (fresh) {
        board.key = key;
        const x = [], y = [], c = [], at = [], at2 = new Array(full).fill(2), c2 = new Array(full).fill(25), size = [], grey = new Array(full).fill(25), tiny = new Array(full).fill(0.42);
        for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { x.push(j / m); y.push(i / n); c.push(shade(t1.changes[i][j])); at.push(moment((n - i) * (m + 1) + m - j)); size.push(1); }
        g.seen.forEach(([i, j, d], q) => { at2[i * (m + 1) + j] = moment(q); c2[i * (m + 1) + j] = shade(d); });
        clouds[0].set({ x, y, c, size, at, was: { c: grey, size: tiny } }, { instant: true });
        clouds[1].set({ x, y, c: c2, size: c2.map((q) => (q === 25 ? 0.42 : 1.25)), at: at2, was: { c: grey, size: tiny } }, { instant: true });
        board.clock(0, 0);
      }
      board.clock(f.clock, instant ? 0 : fresh ? 0.8 : f.time || 0.4);
      const now = f.clock >= 1 ? full : f.clock >= 0.5 ? part : Math.round(2 * f.clock * part);
      [[ax, ay, t("the simple method", "yksinkertainen menetelmä"), now, ""], [bx, by, t("the method of git", "gitin menetelmä"), Math.min(now, part), f.way ? "is-ok" : ""]].forEach(([x, y, s, count, tone], q) => {
        L.push({ k: `box${q}`, t: "area", x: x - 7, y: y - 7, w: S + 14, h: S + 14, r: 8, c: "is-line is-c7", o: 0.5, g: 0 });
        L.push({ k: `h${q}`, t: "text", x: x + S / 2, y: 13, s, f: phone ? 13 : 14.5, c: "is-strong" });
        L.push({ k: `n${q}`, t: "text", x: x + S / 2, y: y + S + 21, s: plural(count, t("place", "paikka"), t("places", "paikkaa")), f: phone ? 13 : 14.5, c: `is-num is-strong ${tone}` });
      });
// The best way, as soon as a method has found it.
      const state = `${key} ${f.way ? f.clock : 0}`;
      if (best.on !== state) {
        best.on = state;
        const ends = [];
        if (f.way) [[[0, 0], ...t1.way.map((w) => [w.i + (w.kind !== "add"), w.j + (w.kind !== "remove")])], g.way].forEach((way, q) => way.forEach(([i, j], k) => { if (k && (q || f.clock === 1)) { const [i0, j0] = way[k - 1]; ends.push(BOX[q][0] + (j0 / m) * S, BOX[q][1] + (i0 / n) * S, BOX[q][0] + (j / m) * S, BOX[q][1] + (i / n) * S); } }));
        best.set({ ends, kind: new Array(ends.length / 4).fill(0) });
      }
      board.draw(L, instant);
      show([...(phone ? [] : [[t("lines", "rivejä"), `${n} + ${m}`]]), [t("changes", "muutoksia"), String(g.d)], [t("part of the table", "osuus taulukosta"), `${((100 * part) / full).toFixed(1).replace(".", t(".", ","))} %`, f.way ? "is-ok" : ""]]);
    }

    player = film(fig, make(), 1000, draw);
    // The reader drags a line of the recipe to another place in its text.
    board.drag((key, x, y, phase) => {
      const side = key[0] === "a" ? 0 : 1, list = recipe[side], id = parseInt(key.slice(1), 10), old = list.findIndex((q) => q.id === id), slot = Math.max(0, Math.min(list.length - 1, Math.floor(side ? (x - spot.ox) / spot.px : (y - spot.oy) / spot.py)));
      player.touched = true;
      player.pause();
      if (phase !== "move" || slot === old || old < 0) return;
      list.splice(slot, 0, ...list.splice(old, 1));
      swap(player, make());
    });
    const U = tools(ui), typed = (i) => (v) => { words[i] = v; swap(player, make()); }, clean = (v) => v.replace(/\s/g, "").slice(0, 10);
    tool = {
      lines: [U.button(t("Original order", "Alkuperäinen järjestys"), () => { recipe = FIRST(); swap(player, make()); })],
      words: [U.text(t("Old word", "Vanha sana"), { value: words[0], max: 10, width: 11, clean }, typed(0)), U.text(t("New word", "Uusi sana"), { value: words[1], max: 10, width: 11, clean }, typed(1))],
      git: [U.slider(t("Changes", "Muutoksia"), { min: 0, max: 40, step: 2, value: amount }, (v) => { amount = v; swap(player, make()); })],
    };
    open();
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ bitmask-dp
     Subset DP (`count_rows`): subproblems are pairs (used bitmask, last number).
     Shows the bit switches, valid/invalid transitions |last - x| != 1, and the live 2^n x n DP table. */
  V.register("bitmask-dp", (fig) => {
    const phone = fig.clientWidth < 560, W = phone ? 430 : 840, H = phone ? 470 : 386;
    const N = 4, MASKS = 1 << N;
    let player = null, inspectMask = -1;
    const ui = V.frame(fig, { title: t("A table with a row for each group", "Miten bittimaski tallentaa joukon?"), split: true });
    const board = new Board(ui, W, H, { min: phone ? 340 : 620 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
for (int x = 0; x < n; x++) count[1 << x][x] = 1;  §base
for (int used = 1; used < (1 << n); used++) {
    for (int last = 0; last < n; last++) {
        for (int x = 0; x < n; x++) {
            bool is_used = (used >> x) & 1;  §test
            if (!is_used && std::abs(last - x) != 1) {  §test
                count[used | (1 << x)][x] += count[used][last];  §add
            }
        }
    }
}`,
      python: `
for x in range(n): count[1 << x][x] = 1  §base
for used in range(1, 1 << n):
    for last in range(n):
        for x in range(n):
            is_used = (used >> x) & 1  §test
            if not is_used and abs(last - x) != 1:  §test
                count[used | (1 << x)][x] += count[used][last]  §add`,
    });
    const bits = (m) => m.toString(2).padStart(N, "0");
    const setStr = (m) => `{${range(N).filter((x) => (m >> x) & 1).join(", ")}}`, rowsOf = (f, m) => f.cnt[m].reduce((a, b) => a + b, 0);

    function make() {
      const cnt = range(MASKS, () => Array(N).fill(0)), F = [], told = new Set(), once = (key, cap) => (told.has(key) ? null : (told.add(key), cap));
      const others = t("In the same way, every group passes its rows on to the groups that have one number more.", "Samalla tavalla jokainen joukko antaa rivinsä niille joukoille, joissa on yksi luku enemmän.");
      for (let x = 0; x < N; x++) cnt[1 << x][x] = 1;
      const clone = () => cnt.map((r) => r.slice());
      F.push({ p: "base", cnt: clone(), used: 0, last: -1, x: -1, nextMask: -1, code: ["base"], hold: 3.0, cap: t("A row can begin with any of the four numbers. Every group with a single number therefore has **1** row.", "Kullekin yksittäiselle luvulle `x ∈ {0, 1, 2, 3}` on **1** tapa aloittaa rivi: `count[1 << x][x] = 1`.") });
      for (let used = 1; used < MASKS - 1; used++) {
        for (let last = 0; last < N; last++) {
          if (!cnt[used][last]) continue;
          for (let x = 0; x < N; x++) {
            if ((used >> x) & 1) continue;
            const ok = Math.abs(last - x) !== 1, nextMask = used | (1 << x);
            if (ok) {
              cnt[nextMask][x] += cnt[used][last];
              F.push({
                p: "step", cnt: clone(), used, last, x, nextMask, ok: true, ways: cnt[used][last],
                code: ["test", "add"], hold: F.length < 7 ? 2.1 : 0.72,
                cap: once("yes", t(`After the ${last}, the ${x} is allowed. Every row of the group ${setStr(used)} that ends with ${last} therefore gives us a row of the group ${setStr(nextMask)} that ends with ${x}.`, `Luvun ${last} jälkeen saa tulla ${x}. Jokaisesta joukon ${setStr(used)} rivistä, jonka viimeinen luku on ${last}, saadaan siis joukon ${setStr(nextMask)} rivi, jonka viimeinen luku on ${x}.`)) || others,
              });
            } else if (F.length < 5) {
              F.push({
                p: "step", cnt: clone(), used, last, x, nextMask, ok: false, ways: 0,
                code: ["test"], hold: 1.8,
                cap: once("no", t(`The numbers ${last} and ${x} can't be neighbours, since they differ by 1.`, `Luvut ${last} ja ${x} eivät voi olla vierekkäin, koska niiden ero on 1.`)) || others,
              });
            }
          }
        }
      }
      const total = cnt[MASKS - 1].reduce((a, b) => a + b, 0);
      F.push({
        p: "end", cnt: clone(), used: MASKS - 1, last: -1, x: -1, nextMask: -1, code: [], paper: true, hold: 5,
        cap: t(`The mask \`1111\` stands for the group of all numbers. It has **${total}** rows: **[1, 3, 0, 2]** and **[2, 0, 3, 1]**. You can click on any other mask to see its group.`, `Maski \`1111\` tarkoittaa kaikkien lukujen joukkoa. Sillä on **${total}** riviä: **[1, 3, 0, 2]** ja **[2, 0, 3, 1]**. Muut joukot näkyvät, kun klikkaat niiden maskeja.`),
      });
      return F;
    }

    function draw(f, instant) {
      const L = [], mShow = inspectMask >= 0 ? inspectMask : (f.used || 1);
      // Left panel: bitmask switches + transition visualizer
      const lx = phone ? 30 : 32, lw = phone ? 370 : 284;
      L.push({ k: "mt", t: "text", x: lx + lw / 2, y: 24, s: t(`Subset mask: ${bits(mShow)} = ${setStr(mShow)}`, `Maski: ${bits(mShow)} = ${setStr(mShow)}`), f: 14, c: "is-strong" });
      for (let b = N - 1; b >= 0; b--) {
        const col = N - 1 - b, bx = lx + 34 + col * ((lw - 68) / (N - 1)), on = !!((mShow >> b) & 1), isLast = f.last === b && inspectMask < 0, isNext = f.x === b && inspectMask < 0;
        const c = isNext ? (f.ok ? "is-ok is-f" : "is-bad is-f") : isLast ? "is-cur is-f" : on ? "is-c5 is-f" : "is-slot";
        L.push({ k: `bit${b}`, t: "cell", x: bx, y: 74, w: 50, h: 48, r: 10, s: on ? "1" : "0", f: 20, sub: `x=${b}`, c: `is-mono ${c}`, g: isLast || isNext ? 0.28 : on ? 0.08 : 0, z: on || isNext ? 0.7 : 0.2 });
      }
      // Show valid / forbidden next step arrows below bits
      if (f.p === "step" && inspectMask < 0) {
        const xOf = (b) => lx + 34 + (N - 1 - b) * ((lw - 68) / (N - 1));
        const ax = xOf(f.last), bx = xOf(f.x);
        L.push({ k: "arc", t: "line", x: ax, y: 112, x2: bx, y2: 112, q: [(ax + bx) / 2, 162], head: 9, c: `${f.ok ? "is-ok" : "is-bad is-dash"} is-bold is-flow`, g: 0.28, time: 0.4 });
        L.push({ k: "albl", t: "text", x: (ax + bx) / 2, y: 162, s: f.ok ? `|${f.last} − ${f.x}| = ${Math.abs(f.last - f.x)} ✓` : `|${f.last} − ${f.x}| = 1 ✗`, f: 13.5, c: f.ok ? "is-ok is-strong" : "is-bad is-strong" });
      } else if (f.p === "end" && inspectMask < 0) {
        L.push({ k: "sol0", t: "cell", x: lx + lw / 2, y: 146, w: lw - 36, h: 34, r: 9, s: "[1, 3, 0, 2]  (ends in 2)", f: 14, c: "is-mono is-ok" });
        L.push({ k: "sol1", t: "cell", x: lx + lw / 2, y: 192, w: lw - 36, h: 34, r: 9, s: "[2, 0, 3, 1]  (ends in 1)", f: 14, c: "is-mono is-ok" });
      }
      // Complexity note card on desktop
      if (!phone) {
        L.push({ k: "cbox", t: "area", x: lx + 8, y: 244, w: lw - 16, h: 98, r: 12, c: "is-soft" });
        L.push({ k: "ct1", t: "text", x: lx + lw / 2, y: 270, s: t("the numbers from 1 to 12", "luvut 1–12"), f: 13, c: "is-strong" });
        L.push({ k: "ct2", t: "text", x: lx + lw / 2, y: 296, s: t("200 million calls → 590,000 steps", "200 miljoonaa kutsua → 590 000 askelta"), f: 12.5, c: "is-code is-ok" });
        L.push({ k: "ct3", t: "text", x: lx + lw / 2, y: 318, s: t("2¹² groups with 12 last numbers", "2¹² joukkoa, 12 viimeistä lukua"), f: 12.5, c: "is-code" });
      }

      // Right panel: compact 2^4 = 16 rows x 4 cols DP table (split into 2 columns of 8 rows so cells stay large & readable!)
      const tx0 = phone ? 44 : 396, ty0 = phone ? 226 : 50, cw = phone ? 36 : 44, ch = phone ? 24 : 36, colGap = phone ? 214 : 230;
      for (let half = 0; half < 2; half++) {
        const ox = tx0 + half * colGap;
        for (let last = 0; last < N; last++) {
          L.push({ k: `th${half}-${last}`, t: "text", x: ox + (last + 0.5) * cw, y: ty0 - 15, s: String(last), f: 12, c: "is-code" });
        }
        for (let r = 0; r < 8; r++) {
          const m = half * 8 + r + 1;
          if (m >= MASKS) continue;
          const y = ty0 + (r + 0.5) * ch, isSrc = inspectMask < 0 && f.used === m, isDst = inspectMask < 0 && f.nextMask === m, isEndRow = m === MASKS - 1 && f.p === "end";
          L.push({ k: `ml${m}`, t: "text", x: ox - 8, y, a: "end", s: bits(m), f: phone ? 10.5 : 12, c: `is-pick is-code ${isSrc ? "is-cur" : isDst || isEndRow ? "is-ok" : m === inspectMask ? "is-c0" : ""}`, say: t(`mask ${bits(m)}`, `maski ${bits(m)}`) });
          for (let last = 0; last < N; last++) {
            const val = f.cnt[m][last], inSet = !!((m >> last) & 1);
            const srcCell = isSrc && last === f.last, dstCell = isDst && last === f.x && f.ok;
            const c = dstCell ? "is-ok is-f" : srcCell ? "is-cur is-f" : isEndRow && val > 0 ? "is-ok is-f" : val > 0 ? "is-c5" : inSet ? "is-slot" : "is-ghost";
            L.push({
              k: `dp${m}-${last}`, t: "cell", x: ox + (last + 0.5) * cw, y, w: cw - 4, h: ch - 4, r: 6,
              s: val > 0 ? String(val) : (inSet ? "0" : ""), f: phone ? 11.5 : 13.5,
              c: `is-pick is-mono ${c}`, o: inSet ? 1 : 0.2, g: srcCell || dstCell || (isEndRow && val > 0) ? 0.25 : 0, z: dstCell || srcCell ? 0.7 : val > 0 ? 0.4 : 0.1,
              say: `count[${bits(m)}][${last}] = ${val}`,
            });
          }
        }
      }

      board.draw(L, instant);
      program.set(...(f.code || []));
      const total = f.cnt[MASKS - 1].reduce((a, b) => a + b, 0);
      show([[t("mask", "maski"), `${bits(mShow)} ${setStr(mShow)}`], [t("states", "tiloja"), `${MASKS - 1} × ${N}`], [t("total rows", "rivejä yhteensä"), total, f.p === "end" ? "is-ok" : ""]]);
      ui.setCaption(inspectMask >= 0 ? t(`The mask \`${bits(inspectMask)}\` stands for the group ${setStr(inspectMask)}. So far, we've found ${plural(rowsOf(f, inspectMask), "row")} of it.`, `Maski \`${bits(inspectMask)}\` tarkoittaa joukkoa ${setStr(inspectMask)}. Sille on tähän mennessä löytynyt ${plural(rowsOf(f, inspectMask), "rivi", "riviä")}.`) : f.cap);
    }

    player = film(fig, make(), 1000, (f, instant) => { inspectMask = -1; draw(f, instant); });
    board.pick((key) => {
      const m = /^(?:ml|dp)(\d+)/.exec(key);
      if (!m) return;
      inspectMask = +m[1];
      player.touched = true; player.pause();
      draw(player.frames[player.i], false);
    });
    player.playWhenVisible();
  });
})();
