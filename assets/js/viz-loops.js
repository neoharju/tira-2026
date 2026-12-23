/* Figures of chapter 3, one loop through a list: the best day to buy a share,
   pairs of bits, prefix sums, the sliding window, sublists with two values,
   and the sublist with the largest sum. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Points, Lines, Program, t, tools, facts, rng, shuffle, ramp, comma, plural, range } = V.kit;

  const nb = (text) => text.replace(/ /g, "\u00a0");                       // a formula stays on one line
  const num = (x) => String(x).replace("-", "\u2212");                     // a real minus sign
  const minus = (a, b) => nb(`${num(a)} \u2212 ${b < 0 ? `(${num(b)})` : b}`);

  // Shows a new film at step i. The shapes that both films have move to their new places.
  function swap(player, frames, i = frames.length - 1) {
    player.touched = true;
    player.soft = true;
    player.i = Math.min(i, frames.length - 1);
    player.setFrames(frames, true);
    player.soft = false;
  }
  // A film whose steps come from a list. The first one is drawn at once, and the others move.
  function film(fig, frames, interval, draw) {
    let player = null;
    player = new V.Player(fig, { frames, interval, apply(f, i, instant) { draw(f, instant && !(player && player.soft)); } });
    return player;
  }
  // The arrow with the name of a variable, below a cell of the list.
  const pointer = (name, x, y, c, more = {}) => [{ k: `${name}-a`, t: "line", x, y: y + 20, x2: x, y2: y, head: 8, c, ...more }, { k: `${name}-n`, t: "text", x, y: y + 31, s: name, f: 14, c: `is-code ${c}`, ...more }];

  /* ------------------------------------------------------------------------------ stock
     The prices are columns. The line is the smallest price so far, and the part of a column above it is the profit of a
     sale on this day. A copy of this part flies to the right, where it stands next to the best one. */
  V.register("stock", (fig) => {
    const ui = V.frame(fig, { title: t("What's the best day to sell?", "Milloin osake kannattaa myydä?"), split: true });
    const board = new Board(ui, 860, 354, { min: 620 }), NAME = t("min_price", "min_buy_price");
    const program = new Program(ui, {
      cpp: `
int best = 0;
int min_price = prices[0];
for (int sell_day = 0; sell_day < n; sell_day++) {
    min_price = std::min(min_price, prices[sell_day]);  §min
    best = std::max(best, prices[sell_day] - min_price);  §best
}`,
      python: `
best = 0
min_price = prices[0]
for sell_day in range(n):
    min_price = min(min_price, prices[sell_day])  §min
    best = max(best, prices[sell_day] - min_price)  §best`.replaceAll("min_price", NAME),
    });
    const U = 25, BASE = 282, W = 46, X = (d) => 160 + 70 * d, Y = (p) => BASE - U * p, TODAY = 758, BEST = 818;
    const EXAMPLE = [3, 7, 5, 1, 4, 6, 2, 3];
    let prices = EXAMPLE.slice(), player = null;

    function steps() {
      const F = [], lows = [], gains = [];                        // for each day: the smallest price so far, and the profit
      let min = prices[0], buy = 0, best = 0, pair = null, quiet = 0;
      const step = (what, day, cap, hold) => F.push({ what, day, min, buy, best, pair, lows: lows.slice(), gains: gains.slice(), cap, hold });
      step("start", -1, t(`Each column is the price of a share on one day. The loop goes through the days once, and \`${NAME}\` is the smallest price that it has seen so far.`, `Jokainen pylväs on osakkeen hinta yhtenä päivänä. Silmukka käy päivät läpi kerran, ja \`${NAME}\` on halvin tähän mennessä nähty hinta.`), 4);
      prices.forEach((p, d) => {
        const drop = p < min;
        if (drop) { min = p; buy = d; }
        lows.push(min);
        const gain = p - min, more = gain > best, slow = d < 2 || drop || more;
        quiet = slow ? 0 : quiet + 1;
        const boring = quiet > 1;                                   // the same words stay while nothing new happens
        step("min", d, d === 0 ? t(`On day 0, the smallest price so far is the first one, ${p}.`, `Päivänä 0 halvin hinta tähän mennessä on ensimmäinen hinta ${p}.`)
          : drop ? t(`On day ${d}, the price is only ${p}. This is a **new smallest price**, so the line drops.`, `Päivänä ${d} hinta on vain ${p}. Se on **uusi halvin hinta**, joten viiva laskee.`)
            : boring ? t(`The loop goes on in the same way. The profit of day ${d} isn't larger than \`best\` either.`, `Silmukka jatkaa samalla tavalla. Myöskään päivän ${d} tuotto ei ole suurempi kuin \`best\`.`)
              : t(`On day ${d}, the price is ${p}. The smallest price so far is still ${min}.`, `Päivänä ${d} hinta on ${p}. Halvin hinta tähän mennessä on yhä ${min}.`), drop && d ? 3 : d < 2 ? 2.4 : boring ? 0.8 : 1.6);
        gains.push(gain);
        if (more) { best = gain; pair = [buy, d]; }
        step("best", d, d === 0 ? t("If we buy and sell on the same day, we get nothing, so `best` stays at 0.", "Jos ostamme ja myymme samana päivänä, emme saa mitään, joten `best` pysyy arvossa 0.")
          : boring && !drop ? F[F.length - 1].cap
            : drop ? t("A sale on this day gives nothing. But the later days can now use the lower price.", "Myynti tänä päivänä ei tuota mitään. Myöhemmät päivät voivat kuitenkin käyttää uutta, halvempaa hintaa.")
              : more ? t(`If we sell on day ${d}, the profit is ${minus(p, min)} = **${gain}**. This is the part of the column above the line, and it's the largest one so far.`, `Jos myymme päivänä ${d}, tuotto on ${minus(p, min)} = **${gain}**. Se on viivan yläpuolinen osa pylväästä, ja se on suurin tähän mennessä.`)
                : t(`A sale on day ${d} gives ${minus(p, min)} = ${gain}. This isn't more than ${best}, so \`best\` stays as it is.`, `Myynti päivänä ${d} tuottaa ${minus(p, min)} = ${gain}. Se ei ole enemmän kuin ${best}, joten \`best\` ei muutu.`), more ? 3.6 : d === 0 ? 2.6 : boring ? 0.9 : drop ? 3 : 2.6);
      });
      step("end", -1, pair
        ? t(`The largest profit is **${best}**: we buy on day ${pair[0]} and sell on day ${pair[1]}. The loop looked at each day only once.`, `Suurin tuotto on **${best}**. Osake ostetaan päivänä ${pair[0]} ja myydään päivänä ${pair[1]}. Silmukka katsoi jokaista päivää vain kerran.`)
        : t("The price never goes up, so it's best not to buy at all, and the answer is **0**.", "Hinta ei nouse koskaan, joten osaketta ei kannata ostaa lainkaan, ja vastaus on **0**."));
      return F;
    }

    function draw(f, instant) {
      const L = [], { day, min, buy, best, pair, lows, gains } = f, going = day >= 0, end = f.what === "end", now = f.what === "best";
      if (going) L.push({ k: "beam", t: "area", x: X(day) - 32, y: 22, w: 64, h: BASE - 22, r: 10, c: "is-cur is-soft" });
      // The right side: the profit of today and the best one, in the same scale as the prices.
      for (const [k, x] of [["today", TODAY], ["best", BEST]]) L.push({ k: `${k}-place`, t: "area", x: x - W / 2, y: Y(8), w: W, h: 8 * U, r: 8, c: "is-soft", o: 0.8 });
      L.push({ k: "base", t: "line", x: X(0) - 35, y: BASE, x2: X(7) + 35, y2: BASE, c: "is-axis" }, { k: "base2", t: "line", x: TODAY - 32, y: BASE, x2: BEST + 32, y2: BASE, c: "is-axis" });
      L.push({ k: "tw", t: "text", x: TODAY, y: BASE + 16, s: t("today", "tänään"), f: 13, c: now ? "is-cur" : "" }, { k: "bw", t: "text", x: BEST, y: BASE + 16, s: "best", f: 13, c: "is-code is-ok" });
      L.push({ k: "day", t: "text", x: 112, y: BASE + 16, s: t("day", "päivä"), a: "end", f: 13 });
      // The prices. The loop does not know the pale ones yet.
      prices.forEach((p, d) => {
        const known = !going || d <= day, own = known && lows[d] != null, gain = own ? p - lows[d] : 0, low = own && gains[d] != null ? lows[d] : p, champion = pair && (end || now || d < day) && d === pair[1], o = known ? 1 : 0.38;
        const here = d === day, bought = (going && d === buy) || (end && pair && d === pair[0]);
        L.push({ k: `c${d}`, t: "cell", x: X(d), y: (Y(low) + BASE) / 2, w: W, h: U * low, r: 7, o, c: `is-grab ${bought ? "is-c1 is-f" : ""}`, g: bought && f.what === "min" && here ? 0.3 : 0, z: known ? 0.35 : 0.1, say: t(`day ${d}, price ${p}`, `päivä ${d}, hinta ${p}`) });
        if (gain && gains[d] != null) L.push({ k: `g${d}`, t: "cell", x: X(d), y: (Y(p) + Y(low)) / 2, w: W, h: U * gain - 2, r: 7, s: `+${gain}`, f: 15, c: `is-grab ${champion ? "is-ok is-f" : here ? "is-cur is-f" : "is-cur"}`, o: champion || here ? 1 : 0.62, g: (now && here) || (end && champion) ? 0.3 : 0, z: champion || here ? 0.6 : 0.3, start: [X(d), Y(low), W, 0], say: t(`day ${d}, price ${p}`, `päivä ${d}, hinta ${p}`) });
        L.push({ k: `p${d}`, t: "text", x: X(d), y: Y(p) - 14, s: p, f: 16, c: `is-num ${here ? "is-cur" : ""}`, o: known ? 1 : 0.55 });
        L.push({ k: `d${d}`, t: "text", x: X(d), y: BASE + 16, s: d, f: 13, c: here ? "is-cur" : "", o: known ? 1 : 0.7 });
      });
      // The smallest price so far, and the older ones as a pale line above it.
      if (lows.length) {
        const ends = lows.map((low, d) => [d, low]).filter(([d, low]) => d && low !== lows[d - 1]).map(([d]) => d);
        [0, ...ends].forEach((from, i, all) => { const to = all[i + 1]; if (to) L.push({ k: `old${from}`, t: "line", x: X(from) - 32, y: Y(lows[from]), x2: X(to) - 38, y2: Y(lows[from]), c: "is-c1 is-bold", o: 0.45 }); });
      }
      const from = lows.length ? lows.indexOf(min) : 0, last = Math.max(0, lows.length - 1);
      if (!end) L.push({ k: "guide", t: "line", x: 114, y: Y(min), x2: X(from) - 34, y2: Y(min), c: "is-c1 is-dash is-hair" }, { k: "mn", t: "text", x: 106, y: Y(min) - 9, s: NAME, a: "end", f: t(13, 12), c: "is-code is-c1" }, { k: "mv", t: "text", x: 106, y: Y(min) + 10, s: min, a: "end", f: 18, c: "is-num is-c1" });
      L.push({ k: "min", t: "line", x: X(from) - 32, y: Y(min), x2: X(end ? 7 : last) + 32, y2: Y(min), c: "is-c1 is-wide", o: f.what === "start" ? 0 : 1 });
      // Today's profit flies over, and the larger one of the two stays.
      const gain = now ? gains[day] : 0;
      if (now) L.push(gain ? { k: `t${day}`, t: "cell", x: TODAY, y: BASE - (U * gain) / 2, w: W, h: U * gain, r: 7, c: "is-cur is-f", g: 0.1, z: 0.4, start: [X(day), Y(min) - (U * gain) / 2, W, U * gain], hop: 18, time: 0.7, ease: "io", delay: 0.35 } : null, { k: `tn${day}`, t: "text", x: TODAY, y: BASE - U * gain - 14, s: gain, f: 18, c: "is-num is-cur", delay: gain ? 0.9 : 0.2 });
      const grown = now && pair && pair[1] === day;
      if (best) L.push({ k: "best", t: "cell", x: BEST, y: BASE - (U * best) / 2, w: W, h: U * best, r: 7, c: "is-ok is-f", g: end ? 0.3 : 0.08, z: 0.4, start: [BEST, BASE, W, 0], ...(grown ? { delay: 1.15, time: 0.45, ease: "io" } : {}) });
      L.push({ k: `bn${best}`, t: "text", x: BEST, y: BASE - U * best - 14, s: best, f: 18, c: "is-num is-ok", ...(grown ? { delay: 1.45 } : {}) });
      if (going) L.push(...pointer("sell_day", X(day), BASE + 28, "is-cur"));
      if (end && pair) L.push({ k: "buy", t: "text", x: X(pair[0]), y: BASE + 36, s: t("buy", "osta"), f: 14, c: "is-c1" }, { k: "sell", t: "text", x: X(pair[1]), y: BASE + 36, s: t("sell", "myy"), f: 14, c: "is-ok" });
      board.draw(L, instant);
      board.follow(going ? X(day) + 60 : end && pair ? X(pair[1]) : 0, instant);
      program.set(f.what === "min" || f.what === "best" ? f.what : []);
      ui.setCaption(f.cap);
    }
    // Other prices: the result is there at once, and the button of the player shows the whole way.
    function change(next) { prices = next; swap(player, steps()); }
    player = film(fig, steps(), 900, draw);
    const T = tools(ui), random = rng(7);
    T.button(t("Random prices", "Satunnaiset hinnat"), () => change(range(8, () => 1 + Math.floor(9 * random()))));
    T.button(t("Falling prices", "Laskevat hinnat"), () => change([9, 8, 6, 5, 4, 3, 2, 1]));
    T.button(t("Example", "Esimerkki"), () => change(EXAMPLE.slice()));
    board.drag((key, x, y) => { const d = +key.slice(1), p = Math.max(1, Math.min(9, Math.round((BASE - y) / U))); if (p !== prices[d]) change(prices.map((q, i) => (i === d ? p : q))); });
    player.playWhenVisible();
  });

  /* -------------------------------------------------------------------------- bit-pairs
     Each arc is one pair. The arcs of the present 1 are shapes of the board. The older ones are thin lines below them,
     because a string of 64 bits has about 500 pairs. */
  V.register("bit-pairs", (fig) => {
    const ui = V.frame(fig, { title: t("How many pairs end at this 1?", "Montako paria päättyy tähän ykköseen?"), split: true });
    const W = 860, TOP = 180, HIGH = 46, ROW = 312, board = new Board(ui, W, 338, { min: 620 });
    const program = new Program(ui, {
      cpp: `
for (char bit : bits) {
    if (bit == '0') {
        zeros += 1;  §zero
    } else {
        result += zeros;  §one
    }
}`,
      python: `
for bit in bits:
    if bit == "0":
        zeros += 1  §zero
    else:
        result += zeros  §one`,
    });
    const show = facts(ui.stage), web = new Lines(board, [["var(--vz-ok)", 1.4]], { light: 0.25 });
    const EXAMPLE = [0, 1, 0, 0, 1, 0, 1, 1], random = rng(64), mix = (n, r) => shuffle(range(n, (i) => i % 2), r);
    let bits = EXAMPLE, player = null, sizes = null;

    const gap = () => Math.min(92, 812 / bits.length), X = (i) => W / 2 + (i - (bits.length - 1) / 2) * gap();
    const bend = (i, j) => [(X(i) + X(j)) / 2, TOP - Math.min(336, 26 + 0.42 * Math.abs(X(i) - X(j)))];
    // All arcs as short lines. The ones of position i are there when the clock is at i + 1. The first picture shows them all.
    function weave() {
      const n = bits.length, parts = n > 32 ? 18 : 24, ends = [], from = [], to = [];
      bits.forEach((bit, i) => {
        if (bit) for (let j = 0; j < i; j++) if (!bits[j]) {
          const [qx, qy] = bend(i, j), at = (u) => [(1 - u) ** 2 * X(i) + 2 * u * (1 - u) * qx + u * u * X(j), (1 - u) ** 2 * TOP + 2 * u * (1 - u) * qy + u * u * TOP];
          for (let q = 0; q < parts; q++) { ends.push(...at(q / parts), ...at((q + 1) / parts)); from.push(i + 0.1 + (0.8 * q) / parts); to.push(i + 0.1 + (0.8 * (q + 1)) / parts); }
        }
      });
      web.kinds = n > 32 ? [["color-mix(in srgb, var(--vz-ok) 30%, transparent)", 0.8]] : n > 16 ? [["color-mix(in srgb, var(--vz-ok) 36%, transparent)", 1]] : [["color-mix(in srgb, var(--vz-ok) 46%, transparent)", 1.4]];
      web.set({ ends, from, to });
    }
    function steps() {
      const F = [], n = bits.length, fast = n > 8, terms = [];
      let zeros = 0, result = 0, seen = [0, 0];
      F.push({ at: -1, zeros, result, terms: [], hold: 3.6, cap: t("Each arc is a pair with a 0 on the left and a 1 on the right. We want to know how many there are.", "Jokainen kaari on pari, jossa vasemmalla on 0 ja oikealla 1. Haluamme tietää, montako niitä on.") });
      bits.forEach((bit, i) => {
        const first = seen[bit]++ < 2;
        let cap;
        if (!bit) { zeros++; cap = seen[0] === 1 ? t("This bit is 0. It forms a pair with each 1 that comes later. For now, it's enough to count it, so `zeros` goes up by 1.", "Tämä bitti on 0. Se muodostaa parin jokaisen myöhemmän ykkösen kanssa. Nyt riittää laskea se mukaan, joten `zeros` kasvaa yhdellä.") : t(`This is another 0, so \`zeros\` is now ${zeros}.`, `Tämäkin bitti on 0, joten \`zeros\` on nyt ${zeros}.`); } else {
          result += zeros; terms.push(zeros);
          cap = !zeros ? t("This bit is 1, but there is no 0 before it. No pair ends here.", "Tämä bitti on 1, mutta sitä ennen ei ole yhtään nollaa. Tähän ei pääty yhtään paria.")
            : seen[1] === 1 || zeros === 1 ? t(`This bit is 1, and ${zeros === 1 ? "there is one 0" : `there are ${zeros} zeros`} before it. So ${zeros === 1 ? "one pair ends" : `${zeros} pairs end`} here, and \`result\` goes up by ${zeros}.`, `Tämä bitti on 1, ja sitä ennen on ${zeros === 1 ? "yksi nolla" : `${zeros} nollaa`}. Siksi tähän päättyy ${zeros === 1 ? "yksi pari" : `${zeros} paria`}, ja \`result\` kasvaa luvulla ${zeros}.`)
              : first ? t(`There are ${zeros} zeros before this 1, so **${zeros} pairs** end here. The loop doesn't look for them again. It only adds the number \`zeros\`.`, `Ennen tätä ykköstä on ${zeros} nollaa, joten tähän päättyy **${zeros} paria**. Silmukka ei etsi niitä uudestaan. Se vain lisää luvun \`zeros\`.`)
                : t(`There are ${zeros} zeros before this 1, so ${zeros} more pairs end here.`, `Ennen tätä ykköstä on ${zeros} nollaa, joten tähän päättyy ${zeros} paria lisää.`);
        }
        if (fast) cap = t("Each 0 makes `zeros` larger by 1, and each 1 adds all of its pairs to `result` in a single step.", "Jokainen 0 kasvattaa muuttujaa `zeros` yhdellä, ja jokainen 1 lisää kaikki parinsa muuttujaan `result` yhdellä askeleella.");
        F.push({ at: i, zeros, result, terms: terms.slice(), cap, hold: fast ? 10 / n : seen[bit] === 1 ? 3 : first && bit ? 3.8 : 1.7 });
      });
      F.push({ at: n, zeros, result, terms, end: true, cap: n <= 8 && terms.length > 1
        ? t(`The ones add ${nb(terms.join(" + "))}, so there are **${plural(result, "pair")}**. The loop took ${n} steps, and it never looked at a single pair.`, `Ykköset lisäävät ${nb(terms.join(" + "))}, joten pareja on **${result}**. Silmukka suoritti ${n} askelta eikä katsonut yhtäkään paria erikseen.`)
        : t(`There are **${plural(result, "pair")}**, and the loop took ${n} steps. If the string is twice as long, there are about four times as many pairs, but only twice as many steps.`, `Pareja on **${comma(result)}**, ja silmukka suoritti ${n} askelta. Kun jonon pituus kaksinkertaistuu, pareja on noin neljä kertaa niin monta, mutta askelia vain kaksi kertaa niin monta.`) });
      return F;
    }

    function draw(f, instant) {
      const L = [], n = bits.length, { at, zeros, result, terms } = f, g = gap(), wide = g > 30 ? Math.min(54, g - 8) : g - 2.5, now = at >= 0 && at < n ? bits[at] : -1, small = n > 16;
      const all = bits.filter((b) => !b).length, step = Math.min(26, 276 / Math.max(8, all)), r = Math.min(9, step * 0.4);
      // The arcs of the present 1. At the end, a short string shows all of its arcs in full colour.
      const arcs = (i) => range(i).filter((j) => !bits[j]).reverse().map((j, q) => ({ k: `a${i}-${j}`, t: "line", x: X(i), y: TOP - 3, x2: X(j), y2: TOP - 3, q: bend(i, j), c: `is-ok ${small ? "" : "is-bold"}`, ...(small ? {} : { start: [X(i), TOP - 3], delay: f.end ? 0 : 0.05 * Math.min(q, 8) }) }));
      if (f.end && !small) bits.forEach((bit, i) => bit && L.push(...arcs(i))); else if (now === 1) L.push(...arcs(at));
      bits.forEach((bit, i) => {
        const here = i === at, past = i < at;
        L.push({ k: `b${i}`, t: "cell", x: X(i), y: TOP + HIGH / 2, w: wide, h: HIGH, r: Math.min(9, wide / 3), s: bit, f: n > 32 ? 11 : small ? 14 : 20, sub: !small || i % 8 === 0 ? i : null, c: `is-pick ${here ? "is-cur is-f" : past ? (bit ? "is-ok" : "is-c1") : ""}`, g: here ? 0.3 : 0, z: here ? 0.6 : 0.2, say: t(`position ${i}, bit ${bit}`, `kohta ${i}, bitti ${bit}`) });
      });
      if (now >= 0) L.push(...pointer("bit", X(at), TOP + HIGH + 19, "is-cur"));
      // Left: one token for each 0 so far. Right: the sum.
      L.push({ k: "zt", t: "area", x: 24, y: ROW - 21, w: 416, h: 42, r: 12, c: "is-c1 is-soft" }, { k: "zn", t: "text", x: 40, y: ROW, s: "zeros", a: "start", f: 14, c: "is-code is-c1" }, { k: "zv", t: "text", x: 118, y: ROW, s: zeros, f: 24, c: "is-num" });
      let place = 0;
      bits.forEach((bit, i) => { if (!bit && i <= at) { L.push({ k: `z${i}`, t: "dot", x: 150 + (place + 0.5) * step, y: ROW, r, c: "is-c1 is-f", g: i === at ? 0.3 : 0, z: 0.4, start: [X(i), TOP + HIGH / 2], hop: -20 }); place++; } });
      L.push({ k: "rt", t: "area", x: 456, y: ROW - 21, w: 380, h: 42, r: 12, c: "is-ok is-soft" }, { k: "rn", t: "text", x: 472, y: ROW, s: "result", a: "start", f: 14, c: "is-code is-ok" });
      const flying = now === 1 && zeros > 0, old = flying ? result - zeros : result, listed = bits.filter(Boolean).length < 8 && !small;
      L.push({ k: "rv", t: "text", x: 566, y: ROW, s: comma(result), f: 24, c: "is-num", ...(flying && n <= 8 ? { from: old, delay: 0.75, time: 0.3 } : {}) });
      // The number of zeros flies into the sum.
      if (listed) terms.forEach((q, i) => {
        const last = flying && i === terms.length - 1, x = 622 + 34 * i;
        L.push({ k: `p${i}`, t: "text", x: x - 17, y: ROW, s: i ? "+" : "=", f: 15 }, { k: `t${i}`, t: "text", x, y: ROW, s: q, f: 17, c: `is-num ${last ? "is-ok" : ""}`, ...(last ? { start: [118, ROW], hop: 34, time: 0.8, ease: "io" } : {}) });
      });
      board.draw(L, instant);
      board.clock(at < 0 ? n : at, instant ? 0 : at ? 0.3 : 0.5);
      board.follow(at >= 0 && at < n ? X(at) : f.end ? 640 : 0, instant);
      show([[t("steps of the loop", "silmukan askelia"), Math.max(0, Math.min(n, at + 1))], [t("pairs", "pareja"), comma(result)]]);
      program.set(now === 0 ? "zero" : now === 1 ? "one" : []);
      ui.setCaption(f.cap);
    }
    function change(next) { bits = next; if (sizes) sizes.set(String(bits.length)); weave(); swap(player, steps()); }
    weave();
    player = film(fig, steps(), 900, draw);
    const T = tools(ui);
    sizes = T.toggle(t("Bits", "Bittejä"), ["8", "16", "32", "64"].map((n) => [n, n]), "8", (n) => { change(n === "8" ? EXAMPLE : mix(+n, rng(22))); player.go(0, true); player.play(); });
    T.button(t("Random bits", "Satunnaiset bitit"), () => change(mix(bits.length, random)));
    board.pick((key) => { const i = +key.slice(1); change(bits.map((b, j) => (i === j ? 1 - b : b))); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ prefix-sums
     The columns stand between the elements: sums[k] is at the left edge of element k. So the two ends of a part of the
     list stand exactly above the two columns that we have to subtract. */
  V.register("prefix-sums", (fig) => {
    const ui = V.frame(fig, { title: t("How can one subtraction give the sum?", "Miten yksi vähennyslasku antaa summan?"), split: true });
    const board = new Board(ui, 860, 386, { min: 620 });
    const program = new Program(ui, {
      cpp: `
std::vector<long long> sums(n + 1);  §zero
for (int i = 0; i < n; i++) {
    sums[i + 1] = sums[i] + numbers[i];  §add
}

long long part = sums[b + 1] - sums[a];  §ask`,
      python: `
sums = [0] * (n + 1)  §zero
for i in range(n):
    sums[i + 1] = sums[i] + numbers[i]  §add

part = sums[b + 1] - sums[a]  §ask`,
    });
    const LIST = [2, 3, 5, -3, 4, 4, 6, 2], n = LIST.length, SUMS = [0];
    LIST.forEach((x) => SUMS.push(SUMS[SUMS.length - 1] + x));
    const U = 8.2, BASE = 318, W = 42, TOP = 52, X = (k) => 116 + 84 * k, Y = (v) => BASE - U * v, mid = (i) => X(i) + 42;
    let a = 2, b = 5, player = null;

    const F = [{ what: "build", k: 0, line: "zero", hold: 3, cap: t("The prefix sums stand between the elements. The first one is 0, because there are no elements on its left.", "Alkusummat ovat alkioiden väleissä. Ensimmäinen on 0, koska sen vasemmalla puolella ei ole yhtään alkiota.") }];
    LIST.forEach((x, i) => F.push({ what: "build", k: i + 1, line: "add", hold: i === 0 || x < 0 ? 3.2 : i < 3 ? 1.9 : 1.2, cap: i === 0 ? t("The next prefix sum is the one before it plus the element between them.", "Seuraava alkusumma on edellinen alkusumma, johon lisätään niiden välissä oleva alkio.")
      : x < 0 ? t(`The element ${num(x)} is negative, so the sum gets smaller, from ${SUMS[i]} to ${SUMS[i + 1]}.`, `Alkio ${num(x)} on negatiivinen, joten summa pienenee arvosta ${SUMS[i]} arvoon ${SUMS[i + 1]}.`)
        : i < 3 ? t(`The sum of the first ${i + 1} elements is ${nb(`${SUMS[i]} + ${x} = ${SUMS[i + 1]}`)}.`, `Ensimmäisten ${i + 1} alkion summa on ${nb(`${SUMS[i]} + ${x} = ${SUMS[i + 1]}`)}.`)
          : t("Each element is added only once, so all prefix sums together take O(n) time.", "Jokainen alkio lisätään vain kerran, joten kaikkien alkusummien laskeminen vie yhteensä aikaa O(n).") }));
    F.push({ what: "right", k: n, line: "ask", hold: 3.4 }, { what: "left", k: n, line: "ask", hold: 3.6 }, { what: "ask", k: n, line: "ask" });
    function words(f) {
      if (f.cap) return f.cap;
      const right = SUMS[b + 1], left = SUMS[a], part = right - left;
      if (f.what === "right") return t(`What's the sum from index ${a} to index ${b}? The column at the right end of this part is the sum of everything before it, ${right}.`, `Mikä on summa indeksistä ${a} indeksiin ${b}? Osan oikeassa reunassa oleva pylväs on kaiken sitä edeltävän summa, ${right}.`);
      if (f.what === "left") return a ? t(`This is too much, because it also has the elements before index ${a}. Their sum is the column at the left end, ${left}.`, `Tämä on liikaa, koska mukana ovat myös alkiot ennen indeksiä ${a}. Niiden summa on vasemmassa reunassa oleva pylväs, ${left}.`) : t("There's nothing before index 0, so the column at the left end is 0.", "Ennen indeksiä 0 ei ole mitään, joten vasemmassa reunassa oleva pylväs on 0.");
      return t(`We subtract it, and what's left is the sum of the part, ${minus(right, left)} = **${num(part)}**. This takes O(1) time, no matter how long the part is.`, `Kun se vähennetään, jäljelle jää osan summa, ${minus(right, left)} = **${num(part)}**. Aikaa kuluu O(1), oli osa kuinka pitkä tahansa.`);
    }

    function draw(f, instant) {
      const L = [], asks = f.what !== "build", right = SUMS[b + 1], left = SUMS[a], part = right - left, two = f.what === "left" || f.what === "ask", done = f.what === "ask", i = f.k - 1;
      L.push({ k: "ln", t: "text", x: 16, y: TOP, s: "numbers", a: "start", f: 13, c: "is-code" }, { k: "sn", t: "text", x: 16, y: BASE + 16, s: "sums", a: "start", f: 13, c: "is-code" });
      // The part of the list, with a handle at each end.
      if (asks) {
        L.push({ k: "part", t: "area", x: X(a), y: TOP - 34, w: X(b + 1) - X(a), h: 78, r: 12, c: done ? "is-ok" : "is-cur" });
        for (const [k, at, value, c] of [["l", a, left, "is-c1"], ["r", b + 1, right, "is-cur"]]) if (k === "r" || two) L.push({ k: `g${k}`, t: "line", x: X(at), y: TOP + 46, x2: X(at), y2: Y(Math.max(value, k === "r" ? left : 0)) - 28, c: `${c} is-dash` });
      }
      LIST.forEach((x, j) => { const inside = asks && j >= a && j <= b, now = !asks && j === i; L.push({ k: `n${j}`, t: "cell", x: mid(j), y: TOP, w: 58, h: 44, r: 9, s: num(x), f: 19, sub: j, c: inside ? (done ? "is-ok" : "is-cur") : now ? "is-cur is-f" : "", g: now ? 0.3 : 0, z: now ? 0.5 : 0.2, o: !asks && j > i ? 0.75 : 1 }); });
      L.push({ k: "base", t: "line", x: X(0) - 34, y: BASE, x2: X(n) + 34, y2: BASE, c: "is-axis" });
      SUMS.forEach((v, k) => {
        const here = asks ? k === b + 1 : k === f.k, other = two && k === a, known = k <= f.k;
        L.push({ k: `s${k}`, t: "text", x: X(k), y: BASE + 16, s: k, f: 12.5, c: `is-num ${asks && here ? "is-cur" : other ? "is-c1" : ""}` });
        L.push({ k: `e${k}`, t: "area", x: X(k) - W / 2, y: Y(23), w: W, h: 23 * U, r: 7, c: "is-soft", o: known ? 0 : 0.7 });
        if (!known) return;
        const x = k ? LIST[k - 1] : 0, grows = !asks && here && k > 0, low = asks && here && two ? Math.min(v, left) : grows && x > 0 ? v - x : v;
        // The column is a copy of the one before it, and the element falls on it.
        L.push({ k: `c${k}`, t: "cell", x: X(k), y: Y(low / 2), w: W, h: U * low, r: Math.min(7, U * low / 2), c: asks && here && !two ? "is-cur is-f" : other || (asks && here) ? "is-c1 is-f" : "is-c1", o: asks && !here && !other ? 0.5 : 1, g: 0, z: here || other ? 0.5 : 0.25, ...(grows ? { start: [X(k - 1), Y(SUMS[k - 1] / 2), W, U * SUMS[k - 1]] } : {}) });
        if (grows && x) L.push({ k: `x${k}`, t: "cell", x: X(k), y: x > 0 ? (Y(v) + Y(v - x)) / 2 : (Y(v) + Y(v - x)) / 2, w: W, h: U * Math.abs(x) - 2, r: 6, s: x > 0 ? `+${x}` : num(x), f: 13, c: x > 0 ? "is-cur is-f" : "is-bad", g: 0.3, z: 0.5, start: [mid(k - 1), TOP, 58, 44], delay: 0.4, time: 0.55, ease: "io" });
        if (asks && here && two && part) L.push({ k: "diff", t: "cell", x: X(k), y: (Y(right) + Y(left)) / 2, w: W, h: Math.max(4, U * Math.abs(part) - 2), r: 6, s: done && Math.abs(part) > 1 ? num(part) : null, f: Math.abs(part) > 2 ? 16 : 12, c: part < 0 ? "is-bad" : done ? "is-ok is-f" : "is-cur is-f", g: done ? 0.3 : 0, z: 0.6 });
        L.push({ k: `v${k}`, t: "text", x: X(k), y: Y(Math.max(v, (grows && x < 0) || (asks && here && two && part < 0) ? v + Math.abs(grows ? x : part) : 0)) - 14, s: v, f: 16, c: `is-num ${asks && here ? "is-cur" : other ? "is-c1" : ""}`, o: asks && !here && !other ? 0.6 : 1, ...(grows ? { delay: 0.9 } : {}) });
      });
      // The height of the left column, carried over to the right one.
      if (two) L.push({ k: "level", t: "line", x: X(a) + W / 2 + 3, y: Y(left), x2: X(b + 1) - W / 2 - 3, y2: Y(left), c: "is-c1 is-dash" });
      if (asks) {
        // sums[6] − sums[2] = 15 − 5 = 10. The numbers fly down from their columns.
        const y = 368, show = [[`sums[${b + 1}]`, 278, "is-code is-cur", 1], ["\u2212", 326, "", two], [`sums[${a}]`, 374, "is-code is-c1", two], ["=", two ? 424 : 330, "", 1], [right, two ? 460 : 366, "is-num is-cur", 1], ["\u2212", 490, "", two], [left, 520, "is-num is-c1", two], ["=", 552, "", done], [num(part), 592, "is-num is-ok", done]];
        show.forEach(([text, x, c, on], q) => { if (on) L.push({ k: `f${q}`, t: "text", x, y, s: text, f: q === 8 ? 24 : q === 4 || q === 6 ? 19 : 15, c, ...(q === 4 ? { start: [X(b + 1), Y(right) - 14] } : q === 6 ? { start: [X(a), Y(left) - 14] } : q === 8 ? { start: [X(b + 1), (Y(right) + Y(left)) / 2] } : {}) }); });
      }
      if (done) for (const [k, at, name] of [["ha", a, t("left end", "vasen reuna")], ["hb", b + 1, t("right end", "oikea reuna")]]) L.push({ k, t: "cell", x: X(at), y: TOP + 5, w: 13, h: 34, r: 6.5, c: "is-ok is-f is-grab", g: 0.15, z: 0.7, say: `${name}, ${at}` });
      board.draw(L, instant);
      board.follow(asks ? (X(a) + X(b + 1)) / 2 : X(f.k), instant);
      program.set(f.line);
      ui.setCaption(words(f));
    }
    player = film(fig, F, 900, draw);
    board.drag((key, x) => {
      const k = Math.max(0, Math.min(n, Math.round((x - X(0)) / 84))), [from, to] = key === "ha" ? [Math.min(k, b), b] : [a, Math.max(k - 1, a)];
      if (from === a && to === b) return;
      a = from; b = to;
      player.touched = true;
      player.pause();
      draw(F[F.length - 1], false);
    });
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------------- sliding-window
     The width of a block is the length of the leg, and the bar below the window shows its length next to the limit. Each
     move of `left` or `right` puts a token into its row, and a row has only n places. */
  V.register("sliding-window", (fig) => {
    const ui = V.frame(fig, { title: t("When does the left side have to move?", "Milloin vasemman reunan pitää siirtyä?"), split: true });
    const board = new Board(ui, 860, 374, { min: 620 });
    const program = new Program(ui, {
      cpp: `
for (int right = 0; right < n; right++) {
    length += legs[right];  §add
    while (length > limit) {  §while
        length -= legs[left];  §out
        left++;  §out
    }
    best = std::max(best, right - left + 1);  §best
}`,
      python: `
for right in range(n):
    length += legs[right]  §add
    while length > limit:  §while
        length -= legs[left]  §out
        left += 1  §out
    best = max(best, right - left + 1)  §best`,
    });
    const LEGS = [4, 2, 5, 1, 2, 3, 6, 2], n = LEGS.length, AT = [0], U = 30, X0 = 55, TOP = 40, HIGH = 54;
    LEGS.forEach((q) => AT.push(AT[AT.length - 1] + q));
    const X = (km) => X0 + U * km, km = (q) => nb(`${q} km`), legs = (q) => plural(q, t("leg", "osuus"), t("legs", "osuutta"));
    let limit = 11, player = null;

    function steps() {
      const F = [];
      let left = 0, length = 0, best = 0, walk = null, outs = 0, long = 0;
      const step = (what, right, lines, cap, hold) => F.push({ what, left, right, length, best, walk, outs, lines, cap, hold });
      step("start", -1, [], t(`Each block is one leg of the trail, and its width is the length in kilometres. We want to walk as many legs in a row as possible, but at most ${km(limit)}.`, `Jokainen lohko on yksi polun osuus, ja lohkon leveys kertoo osuuden pituuden. Haluamme kävellä mahdollisimman monta peräkkäistä osuutta, mutta enintään ${km(limit)}.`), 4);
      for (let right = 0; right < n; right++) {
        length += LEGS[right];
        const over = length > limit, take = () => { const more = right - left + 1 > best; if (more) { best = right - left + 1; walk = [left, right]; } return more; };
        const good = (more) => (more && right > 1 ? t(` It has ${legs(best)}, which is the best so far.`, ` Siinä on ${legs(best)}, mikä on eniten tähän mennessä.`) : "");
        if (!over) { const more = take(); step("add", right, ["add", "best"], (right === 0 ? t(`The walk begins with the first leg, and it's ${km(length)} long.`, `Kävely alkaa ensimmäisestä osuudesta, ja sen pituus on ${km(length)}.`) : t(`The right side moves on by one leg. The walk is now ${km(length)} long, and this is short enough.`, `Oikea reuna siirtyy yhden osuuden eteenpäin. Kävelyn pituus on nyt ${km(length)}, mikä ei ole liikaa.`)) + good(more), right < 2 || more ? 2.6 : 2); continue; }
        long++;
        step("over", right, ["add"], long === 1 ? t(`With the next leg, the walk is ${km(length)} long. This is **too much**, so the left side has to move.`, `Seuraavan osuuden kanssa kävelyn pituus on ${km(length)}. Se on **liikaa**, joten vasemman reunan pitää siirtyä.`) : t(`The right side moves on, and now the walk is too long again, ${km(length)}.`, `Oikea reuna siirtyy, ja kävely on taas liian pitkä, ${km(length)}.`), long === 1 ? 3.6 : 2);
        for (let q = 0; length > limit; q++) {
          length -= LEGS[left]; left++; outs++;
          const fits = length <= limit, more = fits && take();
          step(fits ? "add" : "over", right, fits ? ["while", "out", "best"] : ["while", "out"], (left > right ? t("This leg alone is longer than the limit, so the window is empty.", "Jo tämä osuus yksinään on liian pitkä, joten ikkuna on tyhjä.")
            : !fits ? t(`We leave out the first leg, but ${km(length)} is still too much.`, `Jätämme ensimmäisen osuuden pois, mutta ${km(length)} on vieläkin liikaa.`)
              : q ? t(`We leave out one more leg, and now the walk is short enough, ${km(length)}.`, `Jätämme vielä yhden osuuden pois, ja nyt kävely on tarpeeksi lyhyt, ${km(length)}.`)
                : t(`We leave out the first leg, and the walk is short enough again, ${km(length)}.`, `Jätämme ensimmäisen osuuden pois, ja kävely on taas tarpeeksi lyhyt, ${km(length)}.`)) + good(more), long === 1 ? 3 : 2);
        }
      }
      step("end", n - 1, [], best ? t(`The best walk has **${legs(best)}**. The right side moved ${n} times and the left side ${outs === 1 ? "once" : plural(outs, "time")}. They never go back, so each of them can move at most ${n} times.`, `Parhaassa kävelyssä on **${legs(best)}**. Oikea reuna siirtyi ${n} kertaa ja vasen ${plural(outs, "kerran", "kertaa")}. Kumpikaan ei koskaan palaa taaksepäin, joten molemmat siirtyvät enintään ${n} kertaa.`)
        : t("Every leg is longer than the limit, so we can't walk at all.", "Jokainen osuus on liian pitkä, joten emme voi kävellä lainkaan."));
      return F;
    }

    function draw(f, instant) {
      const L = [], { left, right, length, best, walk, outs } = f, end = f.what === "end", over = f.what === "over", going = right >= 0 && !end, empty = left > right, x1 = X(AT[left]), x2 = Math.max(x1 + 4, X(AT[Math.max(right + 1, left)]));
      // The window. It has two colours, and one of them is always invisible.
      if (going) for (const [k, c, on] of [["win", "is-cur", !over], ["win2", "is-bad", over]]) L.push({ k, t: "area", x: x1 - 5, y: TOP - 12, w: x2 - x1 + 5, h: HIGH + 38, r: 13, c, o: on ? 1 : 0 });
      LEGS.forEach((q, i) => {
        const inside = going && i >= left && i <= right, out = going && i < left, won = end && walk && i >= walk[0] && i <= walk[1];
        L.push({ k: `b${i}`, t: "cell", x: (X(AT[i]) + X(AT[i + 1])) / 2 - 2.5, y: TOP + HIGH / 2, w: U * q - 6, h: HIGH, r: 9, s: q, f: 20, sub: i, c: won ? "is-ok is-f" : inside ? (over && i === right ? "is-bad is-f" : i === right ? "is-cur is-f" : "is-cur") : "", o: out ? 0.42 : right >= 0 && i > right && !end ? 0.75 : 1, g: won || (going && i === right) ? 0.3 : 0, z: inside || won ? 0.5 : 0.2 });
      });
      if (going) L.push(...pointer("right", (X(AT[right]) + X(AT[right + 1])) / 2 - 2.5, TOP + HIGH + 32, over ? "is-bad" : "is-cur"));
      if (going && left < n) { const near = left === right; L.push(...pointer("left", (X(AT[left]) + X(AT[left + 1])) / 2 - 2.5, TOP + HIGH + 32, "is-c1").map((q) => (near && q.t === "text" ? { ...q, y: q.y + 17 } : q))); }
      // The length of the walk next to the limit. Both begin at the left side of the window.
      const y = 208, from = end && walk ? X(AT[walk[0]]) : x1, far = end && walk ? AT[walk[1] + 1] - AT[walk[0]] : length, stop = Math.min(846, from + U * limit), long = Math.min(846, from + U * far);
      L.push({ k: "track", t: "area", x: from, y: y - 15, w: stop - from, h: 30, r: 8, c: "is-soft", o: 1 }, { k: "stop", t: "line", x: stop, y: y - 23, x2: stop, y2: y + 23, c: "is-strong is-bold" }, { k: "stopn", t: "text", x: Math.min(stop, 812), y: y + 36, s: t(`limit ${limit} km`, `raja ${limit} km`), f: 13 });
      if (far) L.push({ k: "len", t: "cell", x: (from + long) / 2 - 2, y, w: long - from - 4, h: 26, r: 7, s: far > 1 ? `${far} km` : far, f: 15, c: `${end ? "is-ok" : over ? "is-bad" : "is-cur"} is-f`, g: over ? 0.3 : 0, z: 0.4 });
      if (walk) {
        const x = X(AT[walk[0]]), w = X(AT[walk[1] + 1]) - x - 6;
        L.push({ k: "best", t: "line", x, y: 270, x2: x + w, y2: 270, c: "is-ok is-wide" }, { k: "bestn", t: "text", x: Math.max(x + w / 2, X0 + 48), y: 287, s: t(`best walk: ${legs(best)}`, `paras kävely: ${legs(best)}`), f: 13, c: "is-ok" });
      }
      // One token for each move. The rows are as long as the list.
      for (const [name, many, c, ry] of [["right", right + 1, "is-cur", 325], ["left", outs, "is-c1", 355]]) {
        L.push({ k: `${name}-c`, t: "text", x: X0, y: ry, s: t(`moves of ${name}`, `${name} siirtyi`), a: "start", f: 13, c }, { k: `${name}-v`, t: "text", x: 672, y: ry, s: many, f: 20, c: "is-num" });
        range(n).forEach((i) => { L.push({ k: `${name}-s${i}`, t: "cell", x: 214 + 54 * i, y: ry, w: 46, h: 20, r: 7, c: "is-slot" }); if (i < many) L.push({ k: `${name}-t${i}`, t: "cell", x: 214 + 54 * i, y: ry, w: 46, h: 20, r: 7, c: `${c} is-f`, g: 0, z: 0.35, start: [name === "right" ? (X(AT[right]) + X(AT[right + 1])) / 2 : x1, TOP + HIGH + 40, 14, 14] }); });
      }
      L.push({ k: "atmost", t: "text", x: 704, y: 340, s: t(`at most ${n} each`, `kumpikin enintään ${n}`), a: "start", f: 13 });
      board.draw(L, instant);
      board.follow(going ? (x1 + x2) / 2 : 0, instant);
      program.set(...f.lines);
      ui.setCaption(f.cap);
    }
    player = film(fig, steps(), 900, draw);
    tools(ui).slider(t("Limit", "Raja"), { min: 1, max: 25, value: limit, format: (q) => `${q} km` }, (q) => { limit = q; swap(player, steps()); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- two-values
     Each bar below the list is a sublist that ends at i. Its key is the place where it begins, so a bar gets longer when
     i moves on and its sublist still has two values. The first and the last picture show all of these sublists. */
  V.register("two-values", (fig) => {
    const ui = V.frame(fig, { title: t("Where can the sublist begin?", "Mistä osalista voi alkaa?"), split: true });
    const board = new Board(ui, 860, 320, { min: 640 });
    const program = new Program(ui, {
      cpp: `
for (int i = 1; i < n; i++) {
    if (numbers[i] != numbers[i - 1]) {  §if
        if (a != -1 && numbers[i] != numbers[a]) {  §if2
            b = a;  §b
        }
        a = i - 1;  §a
    }
    result += a - b;  §add
}`,
      python: `
for i in range(1, n):
    if numbers[i] != numbers[i - 1]:  §if
        if ${t("a != -1 and ", "")}numbers[i] != numbers[a]:  §if2
            b = a  §b
        a = i - 1  §a
    result += a - b  §add`,
    });
    const KIND = [null, "is-c0", "is-c1", "is-c3", "is-c6"], EXAMPLE = [1, 2, 3, 3, 2, 2, 4, 2], n = EXAMPLE.length;
    const TOP = 18, HIGH = 50, STEP = 84, X = (i) => 128 + STEP * i, ROW = 294, lists = (q) => plural(q, t("sublist", "osalista"), t("sublists", "osalistaa"));
    let list = EXAMPLE.slice(), player = null, every = [];          // `every`: all sublists with two values, [begin, end]

    function steps() {
      const F = [], counts = [0], done = {};
      let a = -1, b = -1, result = 0, shown = null;                 // `shown`: the last sublists that were counted
      const step = (i, lines, cap, hold, more = {}) => F.push({ i, a, b, counts: counts.slice(), result, shown, lines, cap, hold, ...more });
      const new_ = (key) => (done[key] ? false : (done[key] = true));
      const count = (i) => { result += a - b; counts.push(a - b); shown = { i, a, b }; for (let s = b + 1; s <= a; s++) every.push([s, i]); };
      every = [];
      step(-1, [], t("Each bar is a sublist with exactly two different values. For each index `i`, we ask how many of them end there. At the beginning, `a` and `b` stand in front of the list.", "Jokainen palkki on osalista, jossa on tasan kaksi eri lukua. Kysymme jokaisessa kohdassa `i`, montako niistä päättyy siihen. Alussa `a` ja `b` ovat listan edessä."), 4.8);
      for (let i = 1; i < n; i++) {
        const v = list[i];
        if (v === list[i - 1]) {
          count(i);
          step(i, ["if", "add"], a < 0 ? t("All values so far are the same, so no sublist with two values ends here.", "Kaikki luvut tähän asti ovat samoja, joten tähän ei pääty yhtään sopivaa osalistaa.")
            : t(`The value is ${v} again. So \`a\` and \`b\` stay where they are, and ${a - b === 1 ? "one sublist ends" : `${a - b} sublists end`} here too.`, `Luku on taas ${v}. Siksi \`a\` ja \`b\` pysyvät paikallaan, ja tähänkin päättyy ${lists(a - b)}.`), new_("same") ? 3.4 : 2.4);
          continue;
        }
        const far = a >= 0 && v !== list[a], slow = new_(`move${far}`) || i > 5;
        step(i, far || a < 0 ? ["if"] : ["if", "if2"], a < 0 ? t(`The value ${v} at index ${i} is different from the one before it.`, `Kohdassa ${i} on luku ${v}, joka on eri kuin edellinen.`)
          : far ? t(`The value ${v} is different from the one before it, and also from the value at \`a\`, which is ${list[a]}.`, `Luku ${v} on eri kuin edellinen ja myös eri kuin kohdan \`a\` luku ${list[a]}.`)
            : t(`The value ${v} is different from the one before it, but it's **the same as the value at \`a\`**.`, `Luku ${v} on eri kuin edellinen, mutta **sama kuin kohdan \`a\` luku**.`), slow ? 3.4 : 1.8);
        if (far) { b = a; step(i, ["b"], t("A sublist that begins at `a` would now have three different values. So `b` moves to this place.", "Kohdasta `a` alkavassa osalistassa olisi nyt kolme eri lukua. Siksi `b` siirtyy tähän kohtaan."), slow ? 3.4 : 1.8, { was: a }); }
        const stays = !far && a >= 0;
        a = i - 1;
        step(i, ["a"], stays ? t(`So \`b\` stays where it is, and only \`a\` moves, to index ${a}.`, `Siksi \`b\` pysyy paikallaan, ja vain \`a\` siirtyy kohtaan ${a}.`) : t(`The last index with another value is now ${a}, so \`a\` moves there.`, `Viimeinen kohta, jossa on eri luku, on nyt ${a}, joten \`a\` siirtyy siihen.`), slow ? 2.8 : 1.6);
        count(i);
        step(i, ["add"], a - b === 1 ? t(`A sublist that ends at index ${i} can only begin at index ${a}. This is ${minus(a, b)} = **1** sublist.`, `Kohtaan ${i} päättyvä osalista voi alkaa vain kohdasta ${a}. Osalistoja on ${minus(a, b)} = **1**.`)
          : t(`A sublist that ends at index ${i} can begin at ${a - b === 2 ? `index ${b + 1} or ${a}` : `any index from ${b + 1} to ${a}`}. These are ${minus(a, b)} = **${a - b}** sublists.`, `Kohtaan ${i} päättyvä osalista voi alkaa ${a - b === 2 ? `kohdasta ${b + 1} tai ${a}` : `mistä tahansa kohdasta väliltä ${b + 1}\u2013${a}`}. Osalistoja on ${minus(a, b)} = **${a - b}**.`), slow ? 3.4 : 2.2);
      }
      step(n, [], t(`Altogether, there are **${lists(result)}** with two different values. The loop goes through the list once, and all it needs are \`a\` and \`b\`.`, `Yhteensä osalistoja, joissa on kaksi eri lukua, on **${result}**. Silmukka käy listan läpi kerran ja tarvitsee vain muuttujat \`a\` ja \`b\`.`), 1);
      return F;
    }

    function draw(f, instant) {
      const L = [], { i, a, b, counts, result, shown, lines } = f, going = i > 0 && i < n, adds = lines.includes("add");
      const now = adds, first = shown && going ? shown.b + 1 : 0, last = shown && going ? shown.a : -1;
      if (now && a > b) L.push({ k: "zone", t: "area", x: X(b + 1) - 38, y: TOP - 8, w: STEP * (a - b - 1) + 76, h: HIGH + 28, r: 13, c: "is-ok" });
      L.push({ k: "front", t: "cell", x: X(-1), y: TOP + HIGH / 2, w: 44, h: HIGH - 8, r: 9, c: "is-ghost", o: 0.75 }, { k: "front-i", t: "text", x: X(-1), y: TOP + HIGH + 9, s: num(-1), c: "is-tick" });
      list.forEach((v, j) => { const here = j === i; L.push({ k: `v${j}`, t: "cell", x: X(j), y: TOP + HIGH / 2, w: 60, h: HIGH, r: 10, s: v, f: 21, sub: j, c: `is-pick ${KIND[v]} ${here ? "is-f" : ""}`, o: going && j > i ? 0.5 : 1, g: here ? 0.3 : 0, z: here ? 0.7 : 0.25, say: t(`index ${j}, value ${v}`, `kohta ${j}, luku ${v}`) }); });
      // The pointers. When a and b are at the same place, their arrows stand next to each other.
      const both = a === b, py = TOP + HIGH + 27;
      if (i < n) L.push(...pointer("a", X(a) - (both ? 11 : 0), py, "is-strong"), ...pointer("b", X(b) + (both ? 11 : 0), py, "is-strong"));
      if (going) L.push(...pointer("i", X(i), py, "is-cur"));
      // The sublists that end at i, one below the other. The longest one is at the top.
      if (shown && going) range(last - first + 1).forEach((q) => { const s = first + q, x1 = X(s) - 28, x2 = X(shown.i) + 28, y = 152 + 15.5 * q; L.push({ k: `s${s}`, t: "cell", x: (x1 + x2) / 2, y, w: x2 - x1, h: 10, r: 5, c: "is-ok is-f", o: now ? 1 : 0.3, g: now ? 0.08 : 0, z: now ? 0.4 : 0.1, start: [X(shown.i), y, 10, 10] }); });
      if (!going) {
        const y0 = i < 0 ? 148 : 106, pitch = Math.min(16, (ROW - 34 - y0) / Math.max(1, every.length - 1)), h = Math.min(10, pitch * 0.68);
        every.forEach(([s, e], q) => L.push({ k: `all${q}`, t: "cell", x: (X(s) + X(e)) / 2, y: y0 + pitch * q, w: X(e) - X(s) + 56, h, r: h / 2, c: i < 0 ? "is-ok" : "is-ok is-f", o: i < 0 ? 0.55 : 1, g: 0, z: i < 0 ? 0.1 : 0.35 }));
      }
      // How many they are, and the sum of these numbers.
      L.push({ k: "rule", t: "line", x: X(-1) - 24, y: ROW - 22, x2: 836, y2: ROW - 22, c: "is-axis" }, { k: "rown", t: "text", x: X(-1), y: ROW, s: "a - b", f: 14, c: "is-code" });
      range(n).forEach((j) => { const known = j < counts.length, here = now && j === i; L.push({ k: known ? `r${j}` : `q${j}`, t: "text", x: X(j), y: ROW, s: known ? counts[j] : "\u00b7", f: here ? 22 : 17, c: known ? `is-num ${here ? "is-ok" : ""}` : "is-tick", ...(here ? { start: [X(j), 200] } : {}) }); });
      const old = now ? result - counts[i] : result;
      L.push({ k: "resn", t: "text", x: 806, y: ROW - 42, s: "result", f: 14, c: "is-code is-ok" }, { k: "res", t: "text", x: 806, y: ROW + 1, s: result, f: 26, c: "is-num is-ok", ...(now && old !== result ? { from: old, delay: 0.35, time: 0.4 } : {}) });
      board.draw(L, instant);
      board.follow(going ? X(Math.max(1, i - 1)) : i >= n ? 700 : 0, instant);
      program.set(...lines);
      ui.setCaption(f.cap);
    }
    function change(next) { list = next; swap(player, steps()); }
    player = film(fig, steps(), 900, draw);
    const T = tools(ui), random = rng(11);
    T.button(t("Random values", "Satunnaiset luvut"), () => change(range(n, () => 1 + Math.floor(4 * random()))));
    T.button(t("Only two values", "Vain kaksi eri lukua"), () => change([1, 1, 2, 1, 2, 2, 2, 1]));
    T.button(t("Example", "Esimerkki"), () => change(EXAMPLE.slice()));
    board.pick((key) => { const j = +key.slice(1); change(list.map((v, q) => (q === j ? (v % 4) + 1 : v))); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ largest-sum
     The first picture is the loop: a bar covers the best sublist that ends at the present number. The other two pictures
     show the sums of all sublists as a map. A column of the map has the sublists with the same end, and the loop takes
     only the best one of each column. */
  V.register("largest-sum", (fig) => {
    const ui = V.frame(fig, { title: t("When is it better to begin again?", "Milloin kannattaa aloittaa alusta?"), split: true });
    const board = new Board(ui, 860, 376, { min: 620 });
    const program = new Program(ui, {
      cpp: `
long long best = numbers[0];
long long sum = 0;
for (long long x : numbers) {
    sum = std::max(sum + x, x);  §sum
    best = std::max(best, sum);  §best
}`,
      python: `
best = numbers[0]
total = 0
for x in numbers:
    total = max(total + x, x)  §sum
    best = max(best, total)  §best`,
    });
    const EXAMPLE = [3, -5, 4, -1, 2, 1, -6, 5, -2], n = EXAMPLE.length, BIG = 120, X = (i) => 116 + 84 * i, MID = 104, U = 9;
    const MX = 62, MY = 50, S = 316;                                        // the map: its left top corner and its size
    const draws = (seed, many) => { const r = rng(seed); return range(many, () => Math.floor(19 * r()) - 9); };
    let list = EXAMPLE.slice(), long = draws(1812, BIG), view = "loop", player = null, cloud = null, web = null, shownMap = false;

    // The loop of the chapter. For each number: the sum, the place where the best sublist begins, and the best one so far.
    function run(numbers) {
      let sum = 0, begin = 0, best = numbers[0], pair = [0, 0];
      return numbers.map((x, i) => {
        const before = sum, again = i === 0 || sum < 0;
        if (again) begin = i;
        sum = Math.max(sum + x, x);
        const more = i === 0 || sum > best;
        if (more) { best = sum; pair = [begin, i]; }
        return { x, i, before, again, begin, sum, best, pair, more };
      });
    }
    // The sums of all sublists, with the smallest and the largest one.
    function table(numbers) {
      const cells = [];
      let low = Infinity, high = -Infinity;
      numbers.forEach((_, a) => { let sum = 0; for (let b = a; b < numbers.length; b++) { sum += numbers[b]; cells.push([a, b, sum]); low = Math.min(low, sum); high = Math.max(high, sum); } });
      return { cells, low, high };
    }
    const plus = (a, b) => nb(`${num(a)} ${b < 0 ? "\u2212" : "+"} ${Math.abs(b)}`), part = (R) => { const [a, b] = R[R.length - 1].pair; return list.slice(a, b + 1).map(num).join(", "); };

    function steps() {
      const F = [], R = run(view === "big" ? long : list), last = R[R.length - 1];
      if (view === "loop") {
        const done = {}, new_ = (key) => (done[key] ? false : (done[key] = true));
        F.push({ i: -1, R, lines: [], hold: 4, cap: t("We look for the sublist with the largest sum. For each number, the loop finds the best sublist that **ends there**.", "Etsimme osalistan, jonka summa on suurin. Silmukka laskee jokaisen luvun kohdalla parhaan osalistan, joka **päättyy siihen**.") });
        R.forEach((q, i) => {
          const good = q.more && i ? t(" This is the largest sum so far.", " Se on suurin summa tähän mennessä.") : "", slow = new_(`${q.again}${q.sum < 0}`);
          F.push({ i, R, lines: q.more ? ["sum", "best"] : ["sum"], hold: slow ? 3.8 : q.more ? 2.4 : 1.8, cap: i === 0 ? t(`At the first number, there's only one sublist, and its sum is ${num(q.sum)}.`, `Ensimmäisen luvun kohdalla on vain yksi osalista, ja sen summa on ${num(q.sum)}.`)
            : q.again ? t(`The sum so far is ${num(q.before)}, and this would only make the new sum smaller. So the old sublist is left out, and we **begin again** with ${num(q.x)}.`, `Summa on tähän mennessä ${num(q.before)}, ja se vain pienentäisi uutta summaa. Siksi vanha osalista jää pois, ja **aloitamme alusta** luvusta ${num(q.x)}.`) + good
              : q.sum < 0 ? t(`The sublist goes on with ${num(q.x)}, and its sum is ${plus(q.before, q.x)} = ${num(q.sum)}. The sum is now negative.`, `Osalista jatkuu luvulla ${num(q.x)}, ja sen summa on ${plus(q.before, q.x)} = ${num(q.sum)}. Summa on nyt negatiivinen.`)
                : t(`The sum so far is ${q.before}. It isn't negative, so the sublist goes on, and the new sum is ${plus(q.before, q.x)} = ${q.sum}.`, `Summa on tähän mennessä ${q.before}. Se ei ole negatiivinen, joten osalista jatkuu, ja uusi summa on ${plus(q.before, q.x)} = ${q.sum}.`) + good });
        });
        F.push({ i: n, R, lines: [], cap: t(`The largest sum is **${num(last.best)}**, and its sublist ${last.pair[0] === last.pair[1] ? "has only this number" : `is ${part(R)}`}. For each number, the loop only had to compare two sums.`, `Suurin summa on **${num(last.best)}**, ja sen osalistassa on ${last.pair[0] === last.pair[1] ? "vain tämä luku" : `luvut ${part(R)}`}. Silmukka vertasi jokaisen luvun kohdalla vain kahta summaa.`) });
        return F;
      }
      const m = R.length, all = (m * (m + 1)) / 2, map = table(R.map((q) => q.x));
      F.push({ i: -1, R, map, lines: [], hold: 4, cap: t(`Each cell is one of the ${comma(all)} sublists, and its colour is the sum. The sublists in the same column end at the same number.`, `Jokainen ruutu on yksi ${comma(all)} osalistasta, ja väri kertoo sen summan. Samassa sarakkeessa olevat osalistat päättyvät samaan lukuun.`) });
      const walk = t("The loop goes from column to column, and in each one it finds the **best** cell. When the sum so far is negative, it goes down to a sublist with only one number.", "Silmukka kulkee sarakkeesta toiseen ja löytää jokaisesta **parhaan** ruudun. Kun summa on tähän mennessä negatiivinen, se siirtyy alas osalistaan, jossa on vain yksi luku.");
      if (view === "map") R.forEach((q, i) => F.push({ i, R, map, lines: q.more ? ["sum", "best"] : ["sum"], hold: i ? 1.3 : 2.6, cap: walk })); else F.push({ i: m - 1, R, map, lines: ["sum", "best"], hold: 8.5, cap: walk, runs: true });
      F.push({ i: m, R, map, lines: [], cap: t(`The largest sum is **${num(last.best)}**. The loop needed only ${m} of the ${comma(all)} sums, one for each column.`, `Suurin summa on **${num(last.best)}**. Silmukka tarvitsi vain ${m} summaa kaikkiaan ${comma(all)} summasta, yhden jokaisesta sarakkeesta.`) });
      return F;
    }

    function loop(f) {
      const L = [], { i, R } = f, going = i >= 0 && i < n, end = i >= n, q = going ? R[i] : null, best = i >= 0 ? R[Math.min(i, n - 1)] : null;
      if (going) L.push({ k: "beam", t: "area", x: X(i) - 38, y: 8, w: 76, h: 200, r: 11, c: "is-cur is-soft" });
      L.push({ k: "zero", t: "line", x: X(0) - 40, y: MID, x2: X(n - 1) + 40, y2: MID, c: "is-axis" });
      R.forEach(({ x }, j) => {
        const won = end && j >= best.pair[0] && j <= best.pair[1], covered = going && j >= q.begin && j < i, here = j === i, high = Math.max(3, U * Math.abs(x));
        L.push({ k: `c${j}`, t: "cell", x: X(j), y: MID - (Math.sign(x) * high) / 2, w: 54, h: high, r: Math.min(8, high / 2), c: `is-grab ${won ? "is-ok is-f" : here ? "is-cur is-f" : covered ? "is-cur" : ""}`, o: going && j > i ? 0.5 : 1, g: here || won ? 0.3 : 0, z: here || won ? 0.6 : 0.3, say: t(`index ${j}, number ${num(x)}`, `kohta ${j}, luku ${num(x)}`) });
        L.push({ k: `n${j}`, t: "text", x: X(j), y: MID - Math.sign(x || 1) * (high + 13), s: num(x), f: 17, c: `is-num ${here ? "is-cur" : won ? "is-ok" : ""}`, o: going && j > i ? 0.6 : 1 });
      });
      if (going) L.push(...pointer("x", X(i), 215, "is-cur"));
      // The best sublist that ends here. An old one with a negative sum falls down and disappears.
      const rows = [["sub", 278, t("ends here", "päättyy tähän")], ["sum", 310, t("its sum", "sen summa")], ["best", 345, end ? t("the best", "paras") : t("best so far", "paras")]];
      for (const [k, y, name] of rows) L.push({ k: `${k}-n`, t: "text", x: 12, y, s: name, a: "start", f: 12.5, c: k === "best" ? "is-ok" : "" }, k !== "sum" && { k: `${k}-t`, t: "area", x: X(0) - 27, y: y - 11, w: X(n - 1) - X(0) + 54, h: 22, r: 8, c: `is-soft ${k === "best" ? "is-ok" : ""}`, o: 0.8 });
      const bar = (a, b, y, more) => ({ k: `bar${a}`, t: "cell", x: (X(a) + X(b)) / 2, y, w: X(b) - X(a) + 54, h: 22, r: 8, ...more });
      if (going) {
        if (q.again && i) L.push(bar(R[i - 1].begin, i - 1, 330, { c: "is-bad", o: 0 }));
        L.push(bar(q.begin, i, 278, { c: `${q.sum < 0 ? "is-bad" : "is-cur"} is-f`, g: 0.08, z: 0.4, start: [X(i), 250, 54, 22] }));
      }
      R.forEach((r, j) => { if (j <= i) L.push({ k: `s${j}`, t: "text", x: X(j), y: 310, s: num(r.sum), f: j === i ? 22 : 16, c: `is-num ${r.sum < 0 ? "is-bad" : j === i ? "is-cur" : end && j === best.pair[1] ? "is-ok" : ""}`, start: [X(j), 278] }); });
      if (best) { const [a, b] = best.pair; L.push({ k: "best", t: "cell", x: (X(a) + X(b)) / 2, y: 345, w: X(b) - X(a) + 54, h: 22, r: 8, s: num(best.best), f: 16, c: "is-ok is-f", g: end ? 0.2 : 0.06, z: 0.4 }); }
      return L;
    }

    // The map with all sums. With 9 numbers, its cells are shapes with a number. With 120, they are points.
    function atlas(f, instant) {
      const L = [], { i, R, map, runs } = f, m = R.length, small = m === n, cell = S / m, X2 = (b) => MX + (b + 0.5) * cell, Y2 = (a) => MY + (a + 0.5) * cell, tone = (sum) => (map.high > map.low ? (sum - map.low) / (map.high - map.low) : 0.5);
      const end = i >= m, q = i >= 0 ? R[Math.min(i, m - 1)] : null, all = map.cells.length;
      if (small) {
        if (i >= 0 && !end) L.push({ k: "col", t: "area", x: MX + i * cell - 1, y: 8, w: cell + 2, h: MY + (i + 1) * cell + 2 - 8, r: 9, c: "is-cur is-soft" });
        R.forEach(({ x }, b) => L.push({ k: `t${b}`, t: "text", x: X2(b), y: 26, s: num(x), f: 16, c: `is-num ${b === i ? "is-cur" : ""}` }, { k: `i${b}`, t: "text", x: MX - 14, y: Y2(b), s: b, c: "is-tick" }));
        map.cells.forEach(([a, b, sum]) => {
          const taken = b <= i && R[b].begin === a, won = end && a === q.pair[0] && b === q.pair[1];
          L.push({ k: `m${a}-${b}`, t: "cell", x: X2(b), y: Y2(a), w: cell - 4, h: cell - 4, r: 7, s: num(sum), f: 14, v: won ? null : tone(sum), c: won ? "is-ok is-f" : "", o: i < 0 || taken || won ? 1 : 0.66, g: won || (taken && b === i) ? 0.3 : 0, z: won ? 0.8 : taken ? 0.55 : 0.1, say: t(`from ${a} to ${b}, sum ${num(sum)}`, `kohdasta ${a} kohtaan ${b}, summa ${num(sum)}`) });
        });
        // The way of the loop: one cell in each column.
        R.forEach((r, b) => { if (b && b <= i) L.push({ k: `w${b}`, t: "line", x: X2(b - 1), y: Y2(R[b - 1].begin), x2: X2(b), y2: Y2(r.begin), c: "is-strong is-hair", o: 0 }); });
      } else {
        L.push({ k: "zero2", t: "line", x: MX, y: 24, x2: MX + S, y2: 24, c: "is-hair is-grid" });
        if (end) { const [a, b] = q.pair; L.push({ k: "won", t: "dot", x: X2(b), y: Y2(a), r: 7, c: "is-ok is-f", g: 0.3, z: 0.8 }, { k: "wonv", t: "cell", x: Math.min(MX + S - 26, X2(b) + 34), y: Math.max(MY + 18, Y2(a) - 26), w: 46, h: 27, r: 8, s: num(q.best), f: 17, c: "is-ok is-f", g: 0, z: 0.9 }); }
      }
      L.push({ k: "ax1", t: "text", x: MX + 2, y: MY + S - 26, s: t("a row: the same beginning", "rivi: sama alkukohta"), a: "start", f: 12.5 }, { k: "ax2", t: "text", x: MX + 2, y: MY + S - 8, s: t("a column: the same end", "sarake: sama loppukohta"), a: "start", f: 12.5 });
      // The right side: how much of the map the loop needs, and the scale of the colours.
      const px = 446, pw = 384, seen = Math.max(0, Math.min(m, i + 1));
      const bar = (k, y, name, value, c, w) => L.push({ k: `${k}n`, t: "text", x: px, y, s: name, a: "start", f: 14 }, { k: `${k}v`, t: "text", x: px + pw, y, s: comma(value), a: "end", f: 22, c: "is-num", ...(k === "seen" && runs ? { from: 0, time: 6.5, ease: "lin" } : {}) }, { k: `${k}t`, t: "area", x: px, y: y + 17, w: pw, h: 16, r: 6, c: "is-soft" }, w > 0.5 && { k: `${k}b`, t: "cell", x: px + w / 2, y: y + 25, w, h: 16, r: Math.min(6, w / 2), c: `${c} is-f`, g: 0.06, z: 0.3 });
      bar("all", 74, t("all sublists", "kaikki osalistat"), all, "is-c1", pw);
      bar("seen", 142, t("sums that the loop calculates", "summat, jotka silmukka laskee"), seen, "is-cur", (pw * seen) / all);
      L.push({ k: "bn", t: "text", x: px, y: 214, s: end || i < 0 || runs ? t("largest sum", "suurin summa") : t("largest sum so far", "suurin summa tähän mennessä"), a: "start", f: 14 }, { k: "bv", t: "text", x: px + pw, y: 214, s: q && !runs ? num(q.best) : "", a: "end", f: 26, c: "is-num is-ok" });
      range(24, (k) => L.push({ k: `leg${k}`, t: "cell", x: px + 8 * k + 4, y: 316, w: 8.4, h: 14, r: 1, v: k / 23, c: "bd-flat" }));
      L.push({ k: "leg-a", t: "text", x: px, y: 338, s: num(map.low), a: "start", f: 13, c: "is-num" }, { k: "leg-b", t: "text", x: px + 192, y: 338, s: num(map.high), a: "end", f: 13, c: "is-num" }, { k: "leg-n", t: "text", x: px, y: 296, s: t("the sum of a sublist", "osalistan summa"), a: "start", f: 12.5 });
      return L;
    }
    // The cloud of the large map, the numbers above it, and the way of the loop through it.
    function weave(R, map) {
      if (!cloud) {
        cloud = new Points(board, [MX, MY, S, S], { palette: range(24, (k) => ramp(k / 23)), size: (1.42 * S) / BIG, arc: 0, ground: true });
        web = new Lines(board, [["var(--fg)", 2.4], ["var(--vz-edge)", 1.6]], { light: 0.5 });
      }
      const m = R.length, cell = S / m, ends = [], kind = [], from = [], to = [], line = (a, b, c, d, k, p, q) => { ends.push(a, b, c, d); kind.push(k); from.push(p); to.push(q); };
      cloud.set({ x: Float32Array.from(map.cells, (q) => (q[1] + 0.5) / m), y: Float32Array.from(map.cells, (q) => (q[0] + 0.5) / m), c: map.cells.map((q) => Math.min(23, Math.floor((24 * (q[2] - map.low)) / (map.high - map.low)))) }, { time: 0.8 });
      R.forEach((r, b) => {
        const x = MX + b * cell, y = MY + (r.begin + 0.5) * cell, next = R[b + 1], mid = x + cell / 2;
        line(mid, 24, mid, 24 - 1.9 * r.x, 1, -1, -0.5);
        line(x, y, x + cell, y, 0, b, b + 0.7);
        if (next && next.begin !== r.begin) line(x + cell, y, x + cell, MY + (next.begin + 0.5) * cell, 0, b + 0.7, b + 1);
      });
      web.set({ ends, kind, from, to });
    }

    function draw(f, instant) {
      const big = view === "big";
      if (big && !shownMap) weave(f.R, f.map);
      if (!big && shownMap) { cloud.clear(); web.set({ ends: [], kind: [], from: [], to: [] }); }
      shownMap = big;
      board.draw(view === "loop" ? loop(f) : atlas(f, instant), instant);
      if (big) board.clock(f.i < 0 ? -0.4 : f.R.length, f.runs && !instant ? 6.5 : 0);
      board.follow(view === "loop" ? (f.i < 0 ? 0 : f.i < n ? X(f.i) : (X(f.R[n - 1].pair[0]) + X(f.R[n - 1].pair[1])) / 2) : f.i < 0 ? 0 : 430, instant);
      program.set(...f.lines);
      ui.setCaption(f.cap);
    }
    function change(next) { if (view === "big") { long = next; shownMap = false; } else list = next; swap(player, steps()); }
    player = film(fig, steps(), 900, draw);
    const T = tools(ui);
    let seed = 40;
    T.toggle(null, [["loop", t("One loop", "Yksi silmukka")], ["map", t("All 45 sublists", "Kaikki 45 osalistaa")], ["big", t("120 numbers", "120 lukua")]], view, (key) => { view = key; swap(player, steps(), 0); player.play(); });
    T.button(t("Random numbers", "Satunnaiset luvut"), () => change(draws(++seed, view === "big" ? BIG : n)));
    T.button(t("Example", "Esimerkki"), () => change(view === "big" ? draws(1812, BIG) : EXAMPLE.slice()));
    board.drag((key, x, y) => { const j = +key.slice(1), v = Math.max(-9, Math.min(9, Math.round((MID - y) / U))); if (v !== list[j]) change(list.map((q, k) => (k === j ? v : q))); });
    player.playWhenVisible();
  });
})();
