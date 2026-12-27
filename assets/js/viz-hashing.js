/* Figures of chapter 4: the last position of a song in a map, prefix sums in a
   map, a hash table with ten places, and an attack on a hash table. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Points, Program, t, tools, film, swap, story, pointer, rng, ramp, comma, plural, num, minus, nb, range, onView } = V.kit;

  /* --------------------------------------------------------------------------- playlist
     Each song has its colour. An arc goes back to the last position of the present song, which stands in the map, and
     the left side of the frame jumps to the place after it. */
  V.register("playlist", (fig) => {
    const ui = V.frame(fig, { title: t("The longest part without a repeated song", "Mistä osan pitää alkaa?"), split: true });
    const board = new Board(ui, 860, 352, { min: 640 });
    const program = new Program(ui, {
      cpp: `
for (int i = 0; i < n; i++) {
    int song = songs[i];
    if (position.contains(song)) {  §if
        start = std::max(start, position[song] + 1);  §start
    }
    position[song] = i;  §put
    length = std::max(length, i - start + 1);  §put
}`,
      python: t(`
for i, song in enumerate(songs):
    if song in position:  §if
        start = max(start, position[song] + 1)  §start
    position[song] = i  §put
    length = max(length, i - start + 1)  §put`, `
for i, song in enumerate(songs):
    if song in pos:  §if
        start = max(start, pos[song] + 1)  §start
    length = max(length, i - start + 1)  §put
    pos[song] = i  §put`),
    });
    const KIND = [null, "is-c0", "is-c1", "is-c3", "is-c6", "is-c5", "is-c2"], EXAMPLE = [1, 2, 1, 3, 5, 4, 3, 1], n = EXAMPLE.length;
    const STEP = 80, X = (i) => 152 + STEP * i, Y = 104, ROW = 236, TRAY = 306, PAIR = (q) => 150 + 114 * q, songs = (q) => plural(q, t("song", "laulu"), t("songs", "laulua"));
    let list = EXAMPLE.slice(), player = null;

    function steps() {
      const F = [], counts = [], map = new Map(), done = {};           // `map` keeps the order in which the songs came
      let start = 0, best = 0, part = null;
      const new_ = (key) => (done[key] ? false : (done[key] = true));
      const step = (i, lines, cap, hold, more = {}) => F.push({ i, start, last: -1, counts: counts.slice(), best, part, map: [...map], lines, cap, hold, ...more });
      step(-1, [], t("Each number is a song, with arcs connecting the same songs. We're looking for the longest part in which no song occurs twice.", "Jokainen luku on laulu, ja kaaret yhdistävät samat laulut. Etsimme pisimmän osan, jossa mikään laulu ei toistu."), 4.4);
      list.forEach((song, i) => {
        const last = map.has(song) ? map.get(song) : -1, inside = last >= start, k = () => i - start + 1;
        let hold = 2;
        // All steps of a song share their text.
        const cap = last < 0 ? t("This song isn't in the map yet, so the part simply gets longer. The map stores its position.", "Laulua ei ole vielä sanakirjassa, joten osa vain pitenee. Laulun kohta tallennetaan sanakirjaan.")
          : inside ? t("We've already had this song, and the map tells us where. Since the part can't contain both of them, `start` **jumps** to the place behind the first one.", "Laulu on tullut vastaan jo aiemmin, ja sanakirja kertoo, missä. Osassa ei saa olla molempia, joten `start` **hyppää** ensimmäisen jälkeiseen kohtaan.")
            : t("This song is in the map too, but its last position is **before `start`**. The part no longer contains it, which means that `start` can stay where it is.", "Myös tämä laulu on sanakirjassa, mutta se on ollut viimeksi **ennen kohtaa `start`**. Se ei ole enää osassa, joten `start` pysyy paikallaan.");
        if (last < 0 && !i) {
          step(i, ["if"], cap, 2.4);
          hold = 2.4;
        } else if (inside) {
          const slow = new_("inside");
          step(i, ["if"], cap, slow ? 2.6 : 1.8, { last, twice: true });
          start = last + 1;
          step(i, ["start"], cap, slow ? 2.6 : 1.8, { last });
          hold = slow ? 2.6 : 1.8;
        } else if (last >= 0) {
          step(i, ["if", "start"], cap, new_("outside") ? 3 : 2, { last });
          hold = 2.4;
        }
        map.set(song, i);
        counts.push(k());
        if (k() > best) { best = k(); part = [start, i]; }
        step(i, ["put"], cap, hold, { last: last >= 0 ? last : -1, put: true });
      });
      step(n, [], t(`The longest part has **${songs(best)}**. For every song, a single look into the map was enough.`, `Pisimmässä osassa on **${songs(best)}**${best > 1 ? `: ${list.slice(part[0], part[1] + 1).join(", ")}` : ""}. Jokaisen laulun kohdalla silmukka katsoo sanakirjaan vain kerran.`), 1);
      return F;
    }

    function draw(f, instant) {
      const L = [], { i, start, last, counts, best, part, map, put, twice } = f, going = i >= 0 && i < n, end = i >= n, now = going ? list[i] : 0;
      // The frame from `start` to i. It is red as long as the same song is in it twice.
      const x1 = X(going ? start : end ? part[0] : 0) - 37, x2 = X(going ? i : end ? part[1] : 0) + 37, frame = { t: "area", x: x1, y: Y - 38, w: x2 - x1, h: 86, r: 15 };
      if (going) L.push({ k: "win", ...frame, c: "is-cur", o: twice ? 0 : 1 }, { k: "win2", ...frame, c: "is-bad", o: twice ? 1 : 0 });
      if (end) L.push({ k: "won", ...frame, c: "is-ok" });
      // The arcs between the same songs. During the loop there is only the one from the present song to its last position.
      const arc = (p, q, more) => { const high = Math.min(54, 20 + 9 * (q - p)); L.push({ k: `arc${p}-${q}`, t: "line", x: X(q), y: Y - 33, x2: X(p), y2: Y - 33, q: [(X(p) + X(q)) / 2, Y - 33 - 2 * high], ...more }); };
      if (going) { if (last >= 0) arc(last, i, { head: 9, c: last >= start || (!twice && start === last + 1) ? `${KIND[now]} is-bold` : "is-c7 is-dash", o: put && last < start - 1 ? 0.6 : 1, start: [X(i), Y - 33] }); }
      else list.forEach((v, q) => { const p = list.lastIndexOf(v, q - 1); if (q && p >= 0) arc(p, q, { head: 0, c: KIND[v], o: end ? 0.35 : 0.8 }); });
      list.forEach((v, j) => {
        const here = j === i, gone = going && j < start, out = end && (j < part[0] || j > part[1]);
        L.push({ k: `s${j}`, t: "cell", x: X(j), y: Y, w: 58, h: 50, r: 11, s: v, f: 21, sub: j, c: `is-pick ${KIND[v]} ${here || (end && !out) ? "is-f" : ""}`, o: gone || out ? 0.34 : going && j > i ? 0.55 : 1, g: here ? 0.3 : 0, z: here ? 0.7 : 0.25, say: t(`index ${j}, song ${v}`, `kohta ${j}, laulu ${v}`) });
      });
      if (going) { const near = i === start; L.push(...pointer("start", X(start) - (near ? 22 : 0), Y + 56, "is-strong"), ...pointer("i", X(i) + (near ? 22 : 0), Y + 56, "is-cur")); }
      // The length of the part that ends at each index, and the best one.
      const label = (k, y, s) => L.push({ k, t: "text", x: 10, y, s, a: "start", f: 13, c: "is-code" });
      label("l-songs", Y, "songs");
      label("l-row", ROW, "i - start + 1");
      label("l-map", TRAY, t("position", "pos"));
      L.push({ k: "rule", t: "line", x: 10, y: ROW - 23, x2: 850, y2: ROW - 23, c: "is-axis" });
      range(n, (j) => { const known = j < counts.length, here = put && j === i, win = end && counts[j] === best && j === part[1]; L.push({ k: known ? `r${j}` : `q${j}`, t: "text", x: X(j), y: ROW, s: known ? counts[j] : "\u00b7", f: here || win ? 22 : 17, c: known ? `is-num ${here ? "is-cur" : win ? "is-ok" : ""}` : "is-tick", ...(here ? { start: [X(j), Y + 30] } : {}) }); });
      L.push({ k: "besn", t: "text", x: 806, y: ROW - 40, s: "length", f: 14, c: "is-code is-ok" }, { k: `bes${best}`, t: "text", x: 806, y: ROW + 1, s: best, f: 26, c: "is-num is-ok", ...(put && best === counts[i] && part[1] === i ? { start: [X(i), ROW] } : {}) });
      // The map: a pair for each song. A new position flies from the index in the list to its pair.
      L.push({ k: "tray", t: "area", x: 134, y: TRAY - 29, w: 716, h: 58, r: 15, c: "is-done is-soft" });
      map.forEach(([song, p], q) => {
        const x = PAIR(q), asked = going && song === now, fresh = put && song === now;
        L.push({ k: `m${song}`, t: "cell", x: x + 20, y: TRAY, w: 38, h: 34, r: 9, s: song, f: 16, c: `${KIND[song]} ${asked ? "is-f" : ""}`, g: asked ? 0.2 : 0, z: asked ? 0.5 : 0.2, start: [X(i), Y, 58, 50] });
        L.push({ k: `ma${song}`, t: "line", x: x + 45, y: TRAY, x2: x + 64, y2: TRAY, head: 6, c: asked ? "is-strong" : "" });
        L.push({ k: `p${song}-${p}`, t: "text", x: x + 82, y: TRAY, s: p, f: asked ? 21 : 18, c: `is-num ${fresh ? "is-cur" : asked ? "is-strong" : "is-done"}`, start: [X(p), Y + 36] });
      });
      board.draw(L, instant);
      board.follow(going ? X(i) - 70 : end ? (X(part[0]) + X(part[1])) / 2 : 0, instant);
      program.set(...f.lines);
      ui.setCaption(f.cap);
    }
    function change(next) { list = next; swap(player, steps()); }
    player = film(fig, steps(), 900, draw);
    const T = tools(ui), random = rng(4);
    T.button(t("Random songs", "Satunnaiset laulut"), () => change(range(n, () => 1 + Math.floor(6 * random()))));
    T.button(t("Example", "Esimerkki"), () => change(EXAMPLE.slice()));
    board.pick((key) => { const j = +key.slice(1); change(list.map((v, q) => (q === j ? (v % 6) + 1 : v))); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- prefix-map
     The path goes through the prefix sums. A sublist has the sum x if the path is x higher at its end, so from the
     present height we go down by x and look along this line to the left. */
  V.register("prefix-map", (fig) => {
    const ui = V.frame(fig, { title: t("Sublists with the sum x", "Missä summa oli x:n verran pienempi?"), split: true });
    const board = new Board(ui, 860, 394, { min: 640 });
    const program = new Program(ui, {
      cpp: `
counts[0] = 1;  §zero
for (int number : numbers) {
    sum += number;  §sum
    if (counts.contains(sum - x)) {  §if
        result += counts[sum - x];  §add
    }
    counts[sum] += 1;  §put
}`,
      python: `
counts = {0: 1}  §zero
for number in numbers:
    prefix_sum += number  §sum
    if prefix_sum - x in counts:  §if
        result += counts[prefix_sum - x]  §add
    counts[prefix_sum] = counts.get(prefix_sum, 0) + 1  §put`,
    });
    const EXAMPLE = [2, 3, 5, -3, 4, 4, 6, 2], DIARY = [1, 1, -1, 1, -1, -1, 1, 1], n = EXAMPLE.length, all = (n * (n + 1)) / 2;
    const X = (k) => 84 + 76 * k, TOP = 32, HIGH = 146, LOW = 306, TRAY = 364, PAIR = (q) => 104 + 82 * q;
    let list = EXAMPLE.slice(), x = 5, player = null, controls = null, scale = null, held = false;
    const heights = () => { const h = [0]; for (const v of list) h.push(h[h.length - 1] + v); return h; };
    const lists = (q) => plural(q, t("sublist", "osalista"), t("sublists", "osalistaa"));

    function steps() {
      const F = [], H = heights(), map = new Map([[0, 1]]), found = [], done = {};
      let result = 0;
      const new_ = (key) => (done[key] ? false : (done[key] = true));
      const step = (i, lines, cap, hold, more = {}) => F.push({ i, H, map: [...map], found: found.slice(), result, was: result, lines, cap, hold, ...more });
      step(-1, [], x > 0 ? t(`The points of the path are the prefix sums. A sublist has the sum ${x} whenever the path climbs by exactly ${x} from its beginning to its end.`, `Polun pisteet ovat alkusummia. Osalistan summa on ${x}, jos polku on sen lopussa tasan ${x} korkeammalla kuin alussa.`)
        : x < 0 ? t(`The points of the path are the prefix sums. A sublist has the sum ${num(x)} whenever the path falls by exactly ${-x} from its beginning to its end.`, `Polun pisteet ovat alkusummia. Osalistan summa on ${num(x)}, jos polku on sen lopussa tasan ${-x} matalammalla kuin alussa.`)
          : t("The points of the path are the prefix sums. A sublist has the sum 0 whenever the path ends at the height at which it began.", "Polun pisteet ovat alkusummia. Osalistan summa on 0, jos polku on sen alussa ja lopussa samalla korkeudella."), 5);
      step(0, ["zero"], t("The map counts how often each height has occurred so far. We start with the height 0, at which the path begins.", "Sanakirja laskee, montako kertaa kukin korkeus on tullut vastaan. Alussa siinä on vain polun alkukorkeus 0."), 3.6);
      for (let i = 1; i <= n; i++) {
        const p = H[i], v = p - x, c = map.get(v) || 0, was = result;
        result += c;
        if (c) for (let j = 0; j < i; j++) if (H[j] === v) found.push([j, i]);
        // Both steps of a point share their text.
        const cap = c ? t("The path has been at the height of the dashed line before, and the map tells us how often. Every time, a sublist began there which ends here.", "Polku on ollut katkoviivan korkeudella jo aiemmin, ja sanakirja kertoo, montako kertaa. Joka kerta siitä alkoi osalista, joka päättyy tähän.")
          : t("A sublist that ends here would have to begin at the height of the dashed line. According to the map, the path has never been there.", "Tähän päättyvän osalistan pitäisi alkaa katkoviivan korkeudelta. Sanakirjan mukaan polku ei ole ollut siellä kertaakaan.");
        step(i, c ? ["sum", "if", "add"] : ["sum", "if"], cap, new_(c ? "hit" : "miss") ? 3.4 : c ? 2.4 : 1.8, { look: v, hits: c, was });
        map.set(p, (map.get(p) || 0) + 1);
        step(i, ["put"], cap, 1.3, { put: p });
      }
      step(n + 1, [], result ? t(`Out of all ${all} sublists, **${result}** ${result === 1 ? "has" : "have"} the sum ${num(x)}. The loop needed only ${n} looks into the map to find ${result === 1 ? "it" : "them"}.`, `Osalistoja on kaikkiaan ${all}, ja niistä **${result}** antaa summan ${num(x)}. Silmukka katsoi sanakirjaan vain ${n} kertaa.`)
        : t(`None of the ${all} sublists has the sum ${num(x)}. The loop needed only ${n} looks into the map to find this out.`, `Osalistoja on kaikkiaan ${all}, eikä mikään niistä anna summaa ${num(x)}. Silmukka katsoi sanakirjaan vain ${n} kertaa.`), 1);
      return F;
    }

    function draw(f, instant) {
      const L = [], { i, H, map, found, look, hits, put } = f, going = i >= 1 && i <= n, end = i > n, at = Math.max(0, i), asks = look != null;
      if (!scale || !held) { const lo = Math.min(...H), hi = Math.max(lo + 3, ...H); scale = { lo, u: (LOW - HIGH) / (hi - lo) }; }
      const Y = (v) => LOW - scale.u * (v - scale.lo), edge = (v) => Math.max(HIGH - 22, Math.min(LOW + 20, Y(v))), before = i < 0;
      const hit = (j) => asks && hits > 0 && j < i && H[j] === look;
      // The list, and a bar for each sublist that was found.
      L.push({ k: "l-list", t: "text", x: 8, y: TOP, s: "numbers", a: "start", f: 13, c: "is-code" });
      list.forEach((v, j) => { const here = going && asks && j === i - 1; L.push({ k: `n${j}`, t: "cell", x: X(j) + 38, y: TOP, w: 52, h: 38, r: 9, s: num(v), f: 18, c: here ? "is-cur is-f" : "", o: going && j >= i ? 0.55 : 1, g: here ? 0.25 : 0, z: here ? 0.6 : 0.2 }); });
      const pitch = Math.min(12, 52 / Math.max(1, found.length - 1));
      found.forEach(([a, b], q) => { const fresh = asks && b === i; L.push({ k: `b${a}-${b}`, t: "cell", x: (X(a) + X(b)) / 2, y: 65 + pitch * q, w: X(b) - X(a) - 22, h: Math.min(8, 0.7 * pitch), r: 4, c: "is-ok is-f", o: fresh || end ? 1 : 0.6, g: fresh ? 0.2 : 0, z: fresh ? 0.5 : 0.2, start: [X(b), Y(H[b]), 10, 8] }); });
      // The path of the prefix sums. The part that the loop has seen is bright, and the part over the new sublists is green.
      const first = asks && hits ? H.indexOf(look) : i, y = asks ? edge(look) : 0;
      range(n, (j) => L.push({ k: `s${j}`, t: "line", x: X(j), y: Y(H[j]), x2: X(j + 1), y2: Y(H[j + 1]), c: `is-bold ${j >= first && j < i ? "is-ok" : "is-done"}`, o: before || end || j < i ? 0.9 : 0.3 }));
      // From the present point we go down by x, and then to the left.
      if (asks) {
        const c = hits ? "is-ok" : "is-c7", own = Y(H[i]), way = x >= 0 ? 1 : -1;
        // The two numbers next to the arrow keep away from the next part of the path.
        const near = Math.max(0, i < n ? way * (Y(H[i + 1]) - own) * 0.47 : 0), one = way * Math.max(way * ((y - own) / 2) + 2, near + 12), two = way * Math.max(way * (y - own) + 3, way * one + 18);
        L.push({ k: "level", t: "line", x: X(i), y, x2: hits ? X(first) : X(0) - 20, y2: y, c: `${c} is-dash`, start: [X(i), own] });
        if (x) L.push({ k: "down", t: "line", x: X(i), y: own + 10 * way, x2: X(i), y2: y, head: 8, c: "is-cur is-bold", start: [X(i), own] }, { k: "downn", t: "text", x: X(i) + 13, y: own + one, s: x > 0 ? num(-x) : `+${-x}`, a: "start", f: 16, c: "is-num is-cur" },
          { k: "leveln", t: "text", x: X(i) + 13, y: own + two, s: num(look), a: "start", f: 18, c: `is-num ${c}` });
      }
      H.forEach((v, j) => {
        // The number of a point stands above it. If the line to the left goes through this place, it stands below.
        const here = going && j === i, up = j < n && H[j + 1] > v, fell = j > 0 && H[j - 1] > v, seen = before || end || j <= at;
        const steep = up && fell && Math.min(Y(v) - Y(H[j - 1]), Y(v) - Y(H[j + 1])) > 60;
        const under = here ? asks && x < 0 : steep || asks && j < i && j >= (hits ? first : 0) && Math.abs(Y(v) - 21 - y) < 14, side = up === fell ? 0 : up !== under ? -8 : 8;
        L.push({ k: `p${j}`, t: "dot", x: X(j), y: Y(v), r: here ? 10 : hit(j) ? 9.5 : 7, c: `${j ? "is-grab" : ""} ${here ? "is-cur is-f" : hit(j) ? "is-ok is-f" : "is-done is-f"}`, o: seen ? 1 : 0.35, g: here || hit(j) ? 0.3 : 0.04, z: here || hit(j) ? 0.6 : 0.25, say: t(`prefix sum ${j}, ${num(v)}`, `alkusumma ${j}, ${num(v)}`) });
        L.push({ k: `h${j}`, t: "text", x: X(j) + side, y: Y(v) + (under ? 21 : -21), s: num(v), f: here ? 20 : 15, c: `is-num ${here ? "is-cur" : hit(j) ? "is-ok" : ""}`, o: seen ? 1 : 0.45 });
      });
      // How many sublists there are so far.
      L.push({ k: "resn", t: "text", x: 790, y: 196, s: "result", f: 14, c: "is-code is-ok" }, { k: "res", t: "text", x: 790, y: 230, s: f.result, f: 30, c: "is-num is-ok", ...(f.was !== f.result ? { from: f.was, delay: 0.5, time: 0.4 } : {}) });
      // The map: a pair for each prefix sum, with the number of times that it has come.
      L.push({ k: "l-map", t: "text", x: 8, y: TRAY, s: "counts", a: "start", f: 13, c: "is-code" }, { k: "tray", t: "area", x: 92, y: TRAY - 25, w: 758, h: 50, r: 14, c: "is-done is-soft" });
      map.forEach(([v, c], q) => {
        const px = PAIR(q), asked = asks && hits > 0 && v === look, fresh = put === v;
        L.push({ k: `m${v}`, t: "cell", x: px + 18, y: TRAY, w: 38, h: 30, r: 8, s: num(v), f: 15, c: asked ? "is-ok is-f" : fresh ? "is-cur is-f" : "is-done", g: asked ? 0.25 : 0, z: asked || fresh ? 0.5 : 0.2, start: [X(at), Y(v), 14, 14] });
        L.push({ k: `ma${v}`, t: "line", x: px + 40, y: TRAY, x2: px + 54, y2: TRAY, head: 5.5, c: asked ? "is-ok" : "" });
        L.push({ k: `c${v}-${c}`, t: "text", x: px + 65, y: TRAY, s: c, f: asked || fresh ? 20 : 17, c: `is-num ${asked ? "is-ok" : fresh ? "is-cur" : ""}`, start: [px + 65, TRAY - 22] });
      });
      board.draw(L, instant);
      board.follow(going ? X(i) - 60 : end ? 600 : 0, instant);
      program.set(...f.lines);
      ui.setCaption(f.cap);
    }
    function change(next, z = x) { list = next; x = z; if (controls) controls.set(x); swap(player, steps()); }
    player = film(fig, steps(), 900, draw);
    const T = tools(ui), random = rng(21);
    controls = T.slider("x", { min: -5, max: 12, value: x, format: num }, (v) => change(list, v));
    T.button(t("Ups and downs", "Ylös ja alas"), () => change(DIARY.slice(), 0));
    T.button(t("Random numbers", "Satunnaiset luvut"), () => {
      for (let q = 0; q < 200; q++) {      // heights that fit into the figure, and at least three sublists
        const next = range(n, () => Math.floor(13 * random()) - 5), h = [0];
        for (const v of next) h.push(h[h.length - 1] + v);
        if (Math.min(...h) < -8 || Math.max(...h) > 28 || h.reduce((s, v, b) => s + h.filter((w, a) => a < b && w === v - x).length, 0) < 3) continue;
        change(next);
        return;
      }
    });
    T.button(t("Example", "Esimerkki"), () => change(EXAMPLE.slice(), 5));
    // A point that moves up or down changes the numbers on both of its sides, and the other points stay.
    board.drag((key, _, y, phase) => {
      const k = +key.slice(1), H = heights();
      held = phase !== "end";
      const lo = Math.max(H[k - 1] - 9, k < n ? H[k + 1] - 9 : -99), hi = Math.min(H[k - 1] + 9, k < n ? H[k + 1] + 9 : 99), v = Math.max(lo, Math.min(hi, Math.round(scale.lo + (LOW - y) / scale.u)));
      if (v !== H[k] && phase !== "start") change(list.map((q, j) => (j === k - 1 ? v - H[k - 1] : j === k ? H[k + 1] - v : q)));
      else if (!held) draw(player.frames[player.i], false);
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------- hash-table
     The number stands above the table. Its place is the last digit of 7x: this digit flies to the index of the place, and
     the number follows it. Each button adds a few steps to the film. An element with the value GONE is only a mark. */
  V.register("hash-table", (fig) => {
    const ui = V.frame(fig, { title: t("A hash table with ten places", "Mihin kohtaan luku kuuluu?") });
    const N = 10, GONE = -1, FULL = 9, board = new Board(ui, 860, 314, { min: 640 }), X = (p) => 75 + 79 * p;
    const FIRST = [2, 4, 5, 9, 18, 30], place = (x) => (7 * x) % N;
    // With chaining, a place is the top of a list. With open addressing, there is only one row, and the way goes below it.
    const LOOK = { chain: { index: 115, top: 130, high: 174, hover: 76 }, open: { index: 126, top: 141, high: 62, hover: 86 } };
    let x = 11, player = null, buttons = null, mode = "chain";
    const elements = (T) => T.reduce((s, q) => s + q.filter((v) => v !== GONE).length, 0), many = (k) => plural(k, t("element", "alkio"), t("elements", "alkiota"));

    /* The steps of one operation. `at` is the place where the number stands now, and `end` is the table after the whole
       operation: the next button goes on from there, also if the film is not at its end yet. */
    function operation(from, name, v) {
      const { open } = from, F = [], T = from.T.map((q) => q.slice()), home = place(v), adds = name === "add", seen = [], route = [], known = T.some((q) => q.includes(v));
      let calc = 0, at = -1, count = 0, order = from.order.slice();
      const step = (cap, ms, more = {}) => F.push({ open, T: T.map((q) => q.slice()), v, calc, at, count, seen: seen.slice(), route: route.slice(), hand: true, known, cap, ms, ...more });
      const where = adds ? t(`Let's add ${v}. The last digit of ${nb(`7 · ${v}`)} tells us where it belongs.`, `Lisätään luku ${v}. Tulon ${nb(`7 · ${v}`)} viimeinen numero kertoo, mihin kohtaan se kuuluu.`)
        : open ? t(`${name === "find" ? `Let's look for ${v}.` : `To remove ${v}, we first have to find it.`} The last digit of ${nb(`7 · ${v}`)} tells us where to begin.`, `${name === "find" ? `Haetaan lukua ${v}.` : `Jotta luku ${v} voidaan poistaa, se pitää ensin löytää.`} Tulon ${nb(`7 · ${v}`)} viimeinen numero kertoo, mistä haku alkaa.`)
          : t(`${name === "find" ? `Let's look for ${v}.` : `To remove ${v}, we first have to find it.`} It can only be at the place given by the last digit of ${nb(`7 · ${v}`)}.`, `${name === "find" ? `Haetaan lukua ${v}.` : `Jotta luku ${v} voidaan poistaa, se pitää ensin löytää.`} Se voi olla vain kohdassa, jonka tulon ${nb(`7 · ${v}`)} viimeinen numero kertoo.`);
      calc = 1;
      step(where, 1900);
      calc = 2;
      step(where, 1900);
      // Go through the list, or from place to place. This stops at the number itself, or at the end of the list, or at an empty place.
      let found = -1, mark = -1, free = -1;
      at = home;
      if (!open) {
        for (let d = 0; d < T[home].length && found < 0; d++) {
          const e = T[home][d];
          count++;
          seen.push(e);
          if (e === v) { found = d; break; }
          step(adds ? t(`The place isn't empty, so we have a **collision**. We go through the whole list, because ${v} might already be in it.`, `Kohta ei ole tyhjä, joten syntyy **törmäys**. Koko lista pitää käydä läpi, koska luku ${v} voi olla siinä jo.`)
            : t("This place has a list of its own. We go through it from the first element on.", "Tässä kohdassa on oma listansa. Se käydään läpi ensimmäisestä alkiosta alkaen."), d === 0 ? 2400 : 1100);
        }
      } else {
        for (let q = 0; q < N; q++) {
          at = (home + q) % N;
          route.push(at);
          const e = T[at][0];
          if (e === undefined) { free = at; break; }
          if (e === GONE) { if (mark < 0) mark = at; step(t(`An element was removed here. Its **mark** tells us that ${v} might still come later, so the search isn't over yet.`, `Tästä kohdasta on poistettu alkio. **Merkki** kertoo, että luku ${v} voi olla vielä myöhempänä, joten haku jatkuu.`), 3400); continue; }
          count++;
          seen.push(e);
          if (e === v) { found = at; break; }
          step(at === N - 1 ? t("We've reached the last place, and it's taken as well. From here, we go on at place 0.", "Myös viimeinen kohta on varattu. Sen jälkeen jatketaan kohdasta 0.")
            : adds ? t(`This place is taken, so we have a **collision**. We go on from place to place until there's a free one for ${v}.`, `Kohta on varattu, joten syntyy **törmäys**. Siirrymme kohta kerrallaan eteenpäin, kunnes luvulle ${v} löytyy vapaa kohta.`)
              : t(`There's another number here. We go on from place to place until we find ${v} or an empty place.`, `Tässä on toinen luku. Siirrymme kohta kerrallaan eteenpäin, kunnes vastaan tulee luku ${v} tai tyhjä kohta.`), q === 0 ? 2600 : 1500);
        }
      }
      if (adds && found >= 0) step(t(`Here we find that ${v} is already in the table, so nothing changes.`, `Luku ${v} on jo taulussa, joten mikään ei muutu.`), 2800, { hand: false, hit: v });
      else if (adds) {
        order.push(v);
        if (!open) {
          T[home].push(v);
          step(count === 0 ? t(`The place is still empty, so ${v} goes there right away.`, `Kohta ${home} on tyhjä, joten luku ${v} menee siihen.`) : count === 1 ? t(`With chaining, every place has a list of its own. The number ${v} goes to the end of this list.`, `Ketjuhajautuksessa jokaisessa kohdassa on lista, joten luku ${v} menee kohdan ${home} listan loppuun.`)
            : t(`The number ${v} goes to the end of the list. The longer such a list gets, the more elements we have to look at.`, `Luku ${v} menee kohdan ${home} listan loppuun. Mitä pidemmäksi lista kasvaa, sitä useampaa alkiota pitää katsoa.`), 2800, { hand: false, hit: v });
        } else {
          const to = mark >= 0 ? mark : free;
          at = to;
          T[to] = [v];
          step(mark >= 0 ? t(`Now we know that ${v} isn't in the table yet. It can therefore take the place of the first mark on our way.`, `Lukua ${v} ei ole vielä taulussa, joten se voi mennä matkan ensimmäisen merkin paikalle.`) : count === 0 ? t(`The place is still empty, so ${v} goes there right away.`, `Kohta ${to} on tyhjä, joten luku ${v} menee siihen.`)
            : t(`This place is free, so ${v} stays here. A later search for ${v} will take exactly the same route.`, `Kohta ${to} on vapaa, joten luku ${v} jää siihen. Kun lukua ${v} myöhemmin haetaan, haku kulkee samaa reittiä.`), 3000, { hand: false, hit: v });
        }
      } else if (found < 0) {
        const none = name === "remove" ? t(" There's nothing to remove.", " Mitään ei poisteta.") : "";
        step((!count && !route.slice(0, -1).length ? t(`This place is empty, which means that ${v} isn't in the table.`, `Kohta on tyhjä, joten lukua ${v} ei ole taulussa.`)
          : !open ? t(`We've reached the end of the list without finding ${v}. It can't be anywhere else.`, `Lista päättyy, eikä lukua ${v} löytynyt. Se ei voi olla missään muualla.`) : free >= 0 ? t(`An empty place ends the search. If ${v} were in the table, it would be here at the latest.`, `Tyhjä kohta päättää haun. Jos luku ${v} olisi taulussa, se olisi viimeistään tässä.`) : t(`We've been to all ten places without finding ${v}.`, `Kaikki kymmenen kohtaa on käyty läpi, eikä lukua ${v} löytynyt.`)) + none, 3000, { lost: true });
      } else if (name === "find") step(t(`We've found ${v}. On the way, we looked at ${count} of the ${elements(T)} elements in the table.`, `Luku ${v} löytyi. Katsoimme ${count === 1 ? "yhtä alkiota" : `${count} alkiota`}, ja taulussa on ${many(elements(T))}.`), 2800, { hand: false, hit: v });
      else {
        const after = !open && found < T[home].length - 1;
        if (open) T[found] = [GONE]; else T[home].splice(found, 1);
        order = order.filter((q) => q !== v);
        const cap = open ? t(`The number ${v} leaves a **mark** behind. If its place were simply empty, later searches might stop here too early.`, `Luku ${v} jättää paikalleen **merkin**. Jos kohta olisi vain tyhjä, jokin myöhempi haku voisi pysähtyä tähän liian aikaisin.`)
          : after ? t(`The number ${v} leaves the list, with the elements behind it moving up.`, `Luku ${v} poistuu listasta, ja sen jälkeiset alkiot siirtyvät ylöspäin.`) : t(`The number ${v} leaves the list. Nothing else changes.`, `Luku ${v} poistuu listasta. Muu ei muutu.`);
        step(cap, 1700, { hand: false, out: true });
        step(cap, 2400, { hand: false });
      }
      const end = { open, T: T.map((q) => q.slice()), order };
      for (const f of F) f.end = end;
      return F;
    }
    // A table with these elements, without any steps.
    function build(order, open) {
      const T = range(N, () => []);
      for (const v of order) { let p = place(v); if (open) while (T[p].length) p = (p + 1) % N; T[p].push(v); }
      return { open, T, order: order.slice() };
    }
    const still = (end, cap, more = {}) => ({ open: end.open, T: end.T, v: null, calc: 0, at: -1, count: 0, seen: [], route: [], end, cap, ms: 3600, ...more });

    function opening() {
      const F = [still(build([], false), t("This table has ten places. The number x belongs to place 7x mod 10, which is simply the last digit of 7x.", "Taulussa on kymmenen kohtaa. Luku x kuuluu kohtaan 7x mod 10, ja tämä on luvun 7x viimeinen numero."), { queue: FIRST })];
      FIRST.forEach((v, q) => {
        const steps = operation(F[F.length - 1].end, "add", v), rest = FIRST.slice(q + 1);
        for (const f of q ? steps.slice(-1) : steps) F.push({ ...f, queue: rest, ...(q ? { ms: 950, cap: t("The other numbers get their places in the same way.", "Muut luvut saavat paikkansa samalla tavalla.") } : {}) });
      });
      // Who presses a button before all of them are there goes on with the full table.
      const full = build(FIRST, false);
      for (const f of F) Object.assign(f, { end: full, filling: true });
      F.push(...operation(full, "add", 14));
      return F;
    }

    function draw(f, instant) {
      const L = [], { open, T, v, calc, at, count, seen, route, hand, known, hit, lost, out, queue = [] } = f, G = LOOK[open ? "open" : "chain"], home = v == null ? -1 : place(v), standing = at >= 0;
      // The places. The blue one is the place where the number stands.
      range(N, (p) => L.push({ k: `w${p}`, t: "area", x: X(p) - 34, y: G.top, w: 68, h: G.high, r: 14 }, { k: `i${p}`, t: "text", x: X(p), y: G.index, s: p, f: 15, c: "is-num", o: standing && p === at ? 0 : 1 }));
      if (standing) L.push({ k: "lit", t: "area", x: X(at) - 34, y: G.top, w: 68, h: G.high, r: 14, c: "is-cur", start: [X(at) - 34, G.top, 68, 10] });
      // The way from place to place. After the last place it goes back to the first one.
      const low = G.top + G.high + 7;
      if (open) route.slice(1).forEach((p, q) => {
        const from = route[q], a = X(from) + (q ? 8 : 0), b = X(p) - 8, deep = low + 62;
        L.push(p > from ? { k: `r${q}`, t: "line", x: a, y: low, x2: b, y2: low, q: [(a + b) / 2, low + 60], head: 9, c: "is-cur is-bold", start: [a, low] }
          : { k: `r${q}`, t: "path", d: `M${a} ${low}L${a} ${deep - 22}Q${a} ${deep} ${a - 22} ${deep}L${b + 22} ${deep}Q${b} ${deep} ${b} ${deep - 22}L${b} ${low}`, head: 9, c: "is-cur is-bold" });
      });
      // The elements. With chaining, a longer list has flatter ones.
      T.forEach((q, p) => {
        const step = Math.min(41, (G.high - 8) / Math.max(1, q.length)), tall = open ? 48 : Math.min(36, step - 4);
        q.forEach((e, d) => {
          const y = open ? G.top + G.high / 2 : G.top + 6 + step * d + tall / 2;
          if (e === GONE) { L.push({ k: `g${p}`, t: "cell", x: X(p), y, w: 58, h: 48, r: 10, s: t("removed", "poistettu"), f: t(11, 10.5), c: "is-ghost" }); return; }
          const now = seen.length && seen[seen.length - 1] === e && !hit && !lost && !out, c = e === hit ? "is-ok is-f" : now ? "is-cur" : seen.includes(e) ? "is-done" : "";
          L.push({ k: `v${e}`, t: "cell", x: X(p), y, w: 54, h: tall, r: Math.min(10, tall / 3), s: e, f: open ? 20 : Math.min(18, Math.max(tall * 0.62, Math.min(11.5, tall * 0.88))), c: `${c} is-pick`, g: e === hit ? 0.3 : now ? 0.12 : 0, z: e === hit || now ? 0.6 : 0.25, say: t(`${e} at place ${p}`, `${e} kohdassa ${p}`) });
        });
      });
      // The numbers that still wait, and the number of this operation.
      const HX = 262, HY = 30, own = known || !hand ? "ask" : `v${v}`;
      queue.forEach((e, q) => L.push({ k: `v${e}`, t: "cell", x: calc ? 34 + 40 * q : 430 + 62 * (q - (queue.length - 1) / 2), y: HY, w: calc ? 34 : 52, h: calc ? 32 : 42, r: 9, s: e, f: calc ? 15 : 20, o: calc ? 0.75 : 1 }));
      if (v != null && (hand || out)) L.push({ k: out ? `v${v}` : own, t: "cell", x: standing ? X(at) : HX, y: standing ? G.hover : HY, w: 52, h: standing ? 36 : 42, r: 10, s: v, f: 20, c: out ? "is-bad is-f" : lost ? "" : "is-cur is-f", o: lost ? 0.45 : 1, g: lost ? 0 : 0.25, z: 1, hop: open && route.length > 1 ? 16 : 0 });
      else if (v != null && known) L.push({ k: "ask", t: "cell", x: X(at), y: G.top + G.high / 2, w: 40, h: 30, r: 10, s: v, f: 16, c: "is-cur is-f", o: 0 });      // it flies to the element with the same number and disappears
      // The calculation. The last digit of 7x is the place, and it flies to the index above the table.
      if (calc) {
        const cw = 11.45, s1 = `7 · ${v} = ${String(7 * v).slice(0, -1)}`, x1 = 304, dx = x1 + cw * s1.length + 9, x2 = dx + 46, s2 = `${7 * v} mod 10 =`, rx = x2 + cw * (s2.length + 1) + 13;
        L.push({ k: "e1", t: "text", x: x1, y: HY, s: s1, a: "start", f: 19, c: "is-num" }, { k: "e1d", t: "cell", x: dx, y: HY, w: 17, h: 30, r: 5, s: home, f: 19, c: `is-mono ${calc > 1 ? "is-cur" : "is-bare"}` });
        if (calc > 1) L.push({ k: "e2", t: "text", x: x2, y: HY, s: s2, a: "start", f: 19, c: "is-num" }, { k: "e2d", t: "text", x: rx, y: HY, s: home, f: 19, c: "is-num is-cur", o: standing ? 1 : 0 },
          { k: "to", t: "cell", x: standing ? X(at) : rx, y: standing ? G.index : HY, w: 28, h: standing ? 21 : 34, r: 8, s: standing ? at : home, f: standing ? 15 : 19, c: "is-mono is-cur is-f", g: 0.2, z: 0.8, start: [dx, HY, 17, 30] });
      }
      L.push({ k: "cnt", t: "text", x: 848, y: HY, s: count, a: "end", f: 25, c: `is-num ${count ? "is-done" : ""}` }, { k: "cntn", t: "text", x: 824, y: HY, s: t("elements looked at", "katsottuja alkioita"), a: "end", f: 13 });
      board.draw(L, instant);
      board.follow(standing ? X(at) : 440, instant);
      ui.setCaption(f.cap);
      const { end } = f, full = end.open && elements(end.T) >= FULL;
      mode = end.open ? "open" : "chain";
      if (buttons) { buttons.add.disabled = full; buttons.add.textContent = full ? t("The table is full", "Taulu on täynnä") : t("Add", "Lisää"); buttons.mode.set(mode); }
    }

    player = story(fig, opening(), draw);
    const now = () => player.frames[player.i].end, T = tools(ui);
    // A new number goes above the table, and waits there for one of the buttons.
    function choose(next, typed = false) {
      x = next;
      buttons.numbers.set(String(x));
      if (!typed) buttons.field.set(String(x));
      player.touched = true;
      player.pause();
      const f = player.frames[player.i];
      if (x != null) draw(still(f.end, t(`The next number is ${x}.`, `Seuraava luku on ${x}.`), { v: x, hand: true, known: true }), false);
    }
    const run = (name) => { if (x != null) player.add(operation(now(), name, x)); };
    buttons = { numbers: T.toggle(t("Number", "Luku"), ["11", "14", "24"].map((q) => [q, q]), "11", (q) => choose(+q)) };
    buttons.field = T.text("", { value: "11", max: 2, width: 3.2, clean: (q) => q.replace(/\D/g, "") }, (q) => choose(q === "" ? null : +q, true));
    buttons.field.input.setAttribute("aria-label", t("A number from 0 to 99", "Luku väliltä 0\u201399"));
    buttons.field.input.inputMode = "numeric";
    buttons.field.input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !buttons.add.disabled) run("add"); });
    buttons.add = T.button(t("Add", "Lisää"), () => run("add"), "is-primary");
    buttons.find = T.button(t("Find", "Hae"), () => run("find"));
    buttons.remove = T.button(t("Remove", "Poista"), () => run("remove"));
    // The other way to deal with collisions: the same elements again, and the last one is added step by step.
    buttons.mode = T.toggle("", [["chain", t("Chaining", "Ketjuhajautus")], ["open", t("Open addressing", "Avoin hajautus")]], mode, (key) => {
      const open = key === "open", order = [...now().order, ...(player.frames[player.i].filling ? [14] : [])], keep = open ? order.slice(0, FULL) : order, last = keep.pop();
      const why = open ? t("With **open addressing**, there's room for only one element at each place.", "**Avoimessa hajautuksessa** jokaisessa kohdassa on tilaa vain yhdelle alkiolle.") : t("With **chaining**, each place has a list with room for any number of elements.", "**Ketjuhajautuksessa** jokaisessa kohdassa on lista, johon mahtuu mikä tahansa määrä alkioita.");
      if (last === undefined) { player.add([still(build([], open), why)]); return; }
      const first = still(build(keep, open), `${why} ${t(`Let's add ${last} once more.`, `Lisäämme luvun ${last} uudestaan.`)}`, { v: last, hand: true });
      player.add([first, ...operation(first.end, "add", last)]);
    });
    board.pick((key) => choose(+key.slice(1)));
    draw(player.frames[0], true);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------ hash-attack
     Each point is a number, and it falls into one of 97 places. When a switch changes, the points fly from their old
     lists to the new ones. The numbers of comparisons are exact: a new number is compared with the whole list. */
  V.register("hash-attack", (fig) => {
    const ui = V.frame(fig, { title: t("An attack on a hash table", "Mitä jos joku tuntee hajautusfunktion?") });
    const COUNT = 3000, N = 97, P = 2147483647, W = 860, H = 392, X0 = 14, DX = (W - 2 * X0) / N, BASE = 362, PER = 2, STEP = 4.3, WORST = (COUNT * (COUNT - 1)) / 2;
    const board = new Board(ui, W, H, { min: 700 }), X = (p) => X0 + (p + 0.5) * DX, random = rng(97), noise = Float32Array.from({ length: COUNT }, random);
    // Ordinary numbers in the order of their places, so in the first picture the colours go from left to right.
    const NUMBERS = { ordinary: [...new Set(range(4 * COUNT, () => 1 + Math.floor(999999 * random())))].slice(0, COUNT).sort((p, q) => (p % N) - (q % N)), attack: range(COUNT, (i) => N * (i + 1)) };
    const cloud = new Points(board, [0, 0, W, H], { palette: range(32, (i) => ramp(i / 31)), size: 3, arc: 0.2 }), colour = Uint8Array.from({ length: COUNT }, (_, i) => Math.floor((32 * i) / COUNT));
    let state = { numbers: "ordinary", hash: "itself", a: 0, b: 0 }, player = null, controls = null, before = 0;
    const draws = () => ({ a: 1 + Math.floor((P - 1) * random()), b: Math.floor(P * random()) });      // a from 1 to p − 1, and b from 0 to p − 1
    Object.assign(state, draws());

    // The place of each number, and its position in the list there. a · x is smaller than 2^53, so it is exact.
    function fill({ numbers, hash, a, b }) {
      const size = new Uint16Array(N), at = Uint8Array.from(NUMBERS[numbers], (x) => (hash === "itself" ? x : (a * x + b) % P) % N), pos = Uint16Array.from(at, (p) => size[p]++), most = Math.max(...size);
      return { size, at, pos, most, top: size.indexOf(most), compared: size.reduce((s, q) => s + (q * (q - 1)) / 2, 0) };
    }
    const pitch = (q) => Math.min(STEP, (BASE - 6) / Math.ceil(q.most / PER));
    // `rain`: the numbers come from above. Otherwise they fly from their old places to the new ones.
    function pour(q, rain, instant) {
      const x = new Float32Array(COUNT), y = new Float32Array(COUNT), delay = new Float32Array(COUNT), step = pitch(q);
      for (let i = 0; i < COUNT; i++) {
        x[i] = (X(q.at[i]) + ((q.pos[i] % PER) - 0.5) * 3.6) / W;
        y[i] = (BASE - 2 - (Math.floor(q.pos[i] / PER) + 0.5) * step) / H;
        delay[i] = rain ? 0.25 * noise[i] + 0.75 * (q.pos[i] / q.most) : 0.6 * noise[i];
      }
      if (rain && !instant) cloud.set({ x: x.map((v, i) => v + 0.03 * (noise[(i * 7) % COUNT] - 0.5)), y: y.map((_, i) => 0.2 + 0.1 * noise[i]), c: colour }, { instant: true });
      cloud.set({ x, y, c: colour, delay }, { time: rain ? 2.4 : 1.6, instant });
    }

    function draw(more, { rain = false, instant = false, cap = null } = {}) {
      state = { ...state, ...more };
      const q = fill(state), L = [], bad = q.most > (6 * COUNT) / N, high = Math.ceil(q.most / PER) * pitch(q), itself = state.hash === "itself", BX = 70, BW = W - BX - X0, phone = fig.clientWidth < 560;
      if (controls) { controls.numbers.set(state.numbers); controls.hash.set(state.hash); }
      pour(q, rain, instant);
      range(N, (p) => L.push({ k: `w${p}`, t: "area", x: X(p) - DX / 2 + 0.6, y: BASE - 112, w: DX - 1.2, h: 114, r: 3, c: "is-soft", o: 0.75 }));
      for (let p = 0; p < N; p += 16) L.push({ k: `i${p}`, t: "text", x: X(p), y: BASE + 17, s: p, f: 12, c: "is-num" });
      // All comparisons together. The whole bar is the worst case, in which all numbers are in one list.
      L.push({ k: "cn", t: "text", x: BX, y: 22, s: t("comparisons to add all of the numbers", "vertailuja kaikkien lukujen lisäämiseen"), a: "start", f: 14 }, { k: "c", t: "text", x: phone ? 466 : W - X0, y: 21, s: comma(q.compared), a: "end", f: phone ? 21 : 25, c: `is-num ${bad ? "is-bad" : "is-ok"}`, from: before, time: instant ? 0 : 1.6 });
      L.push({ k: "track", t: "area", x: BX, y: 42, w: BW, h: 14, r: 7, c: "is-soft" }, { k: "bar", t: "cell", x: BX + Math.max(5, (BW * q.compared) / WORST) / 2, y: 49, w: Math.max(5, (BW * q.compared) / WORST), h: 14, r: 7, c: `${bad ? "is-bad" : "is-ok"} is-f`, g: 0.15, z: 0.4 });
      // The hash function, with the two numbers that the program has chosen.
      L.push({ k: "h", t: "text", x: BX, y: 82, s: `${t("place", "kohta")} = ${itself ? "x" : "(ax + b) mod p"} mod ${N}`, a: "start", f: 14, c: "is-code is-strong" });
      if (!itself) L.push({ k: "p", t: "text", x: BX + 266, y: 82, s: `p = ${comma(P)}`, a: "start", f: 13, c: "is-code" }, { k: `a${state.a}`, t: "text", x: BX, y: 106, s: `a = ${comma(state.a)}`, a: "start", f: 14, c: "is-code is-cur" }, { k: `b${state.b}`, t: "text", x: BX + 170, y: 106, s: `b = ${comma(state.b)}`, a: "start", f: 14, c: "is-code is-cur" });
      // The longest list. Its name comes when the points have landed.
      const id = `${state.numbers}${itself ? "" : state.a}${rain ? "rain" : ""}`, delay = instant ? 0 : rain ? 2.6 : 1.4, tx = bad ? X(q.top) + 26 : Math.max(60, Math.min(W - 60, X(q.top))), ty = bad ? 190 : BASE - high - 34;
      L.push({ k: `most${id}`, t: "text", x: tx, y: ty, s: t(`${comma(q.most)} numbers`, `${comma(q.most)} lukua`), a: bad ? "start" : "middle", f: bad ? 26 : 15, c: `is-num ${bad ? "is-bad" : "is-ok"}`, delay });
      if (bad) L.push({ k: "mostn", t: "text", x: tx, y: ty + 26, s: t(`in place ${q.top} (not to scale)`, `kohdassa ${q.top} (ei mittakaavassa)`), a: "start", f: 14, delay }); else L.push({ k: `mosta${id}`, t: "line", x: X(q.top), y: ty + 10, x2: X(q.top), y2: BASE - high - 6, head: 7, c: "is-ok", delay });
      before = q.compared;
      board.draw(L, instant);
      board.follow(X(q.top), instant);
      ui.setCaption(cap || words(q));
    }
    function words(q) {
      const n = comma(COUNT), attack = state.numbers === "attack";
      if (!attack && state.hash === "itself") return t(`Here we add ${n} random numbers to a table with ${N} places. The hash value is the number itself, just as in GCC, and this is good enough to **spread them evenly**.`, `Lisäämme ${n} satunnaista lukua tauluun, jossa on ${N} kohtaa. Hajautusarvo on luku itse, kuten GCC:ssä, ja luvut **jakautuvat tasaisesti**.`);
      if (state.hash === "itself") return t(`An attacker who knows this can send nothing but multiples of ${N}. All of them end up at **place 0**, where every new number has to be compared with all the others.`, `Hyökkääjä, joka tietää tämän, lähettää vain luvun ${N} kerrannaisia, ja ne kaikki menevät **kohtaan 0**. Jokaista uutta lukua pitää verrata kaikkiin aiempiin.`);
      return attack ? t(`Now the program chooses a and b **at random**, which spreads the same numbers evenly again. Without a and b, the attacker can't tell which numbers will collide.`, `Nyt ohjelma on valinnut luvut a ja b **satunnaisesti**. Samat luvut jakautuvat taas tasaisesti. Hyökkääjä, joka ei tunne lukuja a ja b, ei voi päätellä, mitkä luvut törmäävät.`)
        : t("For ordinary numbers, choosing a and b at random makes no difference. They were spread evenly before, and they still are.", "Tavallisille luvuille satunnaiset a ja b eivät muuta tilannetta. Luvut jakautuvat tasaisesti kuten ennenkin.");
    }
    const TOUR = [{ numbers: "ordinary", hash: "itself" }, { numbers: "attack", hash: "itself", paper: true }, { numbers: "attack", hash: "random" }];
    player = new V.Player(fig, { frames: TOUR, interval: 7000, apply(f, i, instant) { draw(f, { instant }); } });
    const T = tools(ui), mine = (more, how) => { player.touched = true; player.pause(); draw(more, how); };
    controls = {
      numbers: T.toggle(t("Numbers", "Luvut"), [["ordinary", t("ordinary", "tavalliset")], ["attack", t("from an attacker", "hyökkääjältä")]], state.numbers, (numbers) => mine({ numbers })),
      hash: T.toggle(t("Hash function", "Hajautusfunktio"), [["itself", t("the number itself", "luku itse")], ["random", t("random a and b", "satunnaiset a ja b")]], state.hash, (hash) => mine({ hash })),
    };
    T.button(t("New a and b", "Uudet a ja b"), () => mine({ hash: "random", ...draws() }, { cap: t("With new values of a and b, the numbers end up at different places. All of the lists are still **short**, though.", "Kun a ja b vaihtuvat, luvut saavat uudet kohdat, mutta kaikki listat ovat yhä **lyhyitä**.") }));
    onView(fig, () => { if (!player.touched && !V.reduced.matches && player.i === 0) draw({}, { rain: true }); });
    player.playWhenVisible(7000);
  });
})();
