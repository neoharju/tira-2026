/* Figures for chapter 34: a shuffle in each half and a permute across the halves, a table in a register, the decoder
   for hexadecimal text, compress and expand, a gather, two layouts of a table, and the width of a std::simd register.
   Each of them runs the steps of the chapter's C++ code on a few lanes. The times are those of the chapter. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame, reduced } = V;
  const { Board, tools, facts, range, plural, bracket, rng } = V.kit;
  const hex1 = (v) => v.toString(16).toUpperCase(), hex2 = (v) => hex1(v).padStart(2, "0");
  const ones = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };

  /* ------------------------------------- in a half, and across the halves */
  register("shuffle-lanes", (fig) => {
    // The same pattern with two instructions. A step of the player is a cycle: the shuffle needs one, the permute three.
    const A = [..."ABCDEFGH"], W = 868, H = 404, X = (l) => 196 + 78 * l + (l > 3 ? 34 : 0), YA = 194, Y = [84, 334], YI = [44, 374], LAST = 3;
    const PATTERN = { reverse: [[3, 2, 1, 0], [7, 6, 5, 4, 3, 2, 1, 0]], rotate: [[1, 2, 3, 0], [1, 2, 3, 4, 5, 6, 7, 0]], copy: [[0, 0, 0, 0], range(8, () => 0)] };
    const kind = (l) => (l < 4 ? "is-c5" : "is-c0");
    let index = PATTERN.reverse.map((p) => p.slice()), t = 0;
    const ui = frame(fig, { title: "In-lane shuffle vs. cross-lane permute" });
    const board = new Board(ui, W, H, { min: 640 });
    const from = (s, l) => (s ? index[1][l] : (l & 4) + index[0][l & 3]), text = (s) => [0, 4].map((a) => range(4, (l) => A[from(s, a + l)]).join(" "));
    function draw(instant) {
      const L = [], way = [t ? 1 : 0, t / 3];                              // how far the values have come
      [0, 4].forEach((a) => L.push({ k: `h${a}`, t: "area", x: X(a) - 45, y: 22, w: 324, h: H - 26, r: 14, c: "is-soft" }, { k: `hn${a}`, t: "text", x: X(a) + 117, y: 10, s: `${a ? "high" : "low"} half: 128 bits`, c: kind(a), f: 12 }));
      ["shuffle_epi32", "permutevar8x32"].forEach((s, i) => L.push({ k: `n${i}`, t: "text", x: 136, y: Y[i], a: "end", s, c: "is-code is-strong", f: 13 }, { k: `i${i}`, t: "text", x: 136, y: YI[i], a: "end", s: i ? "8 indices" : "4 indices", f: 12 }));
      L.push({ k: "na", t: "text", x: 136, y: YA, a: "end", s: "a", c: "is-code is-strong", f: 13 });
      for (const i of [1, 2]) L.push({ k: `c${i}`, t: "text", x: 136, y: YA + ((Y[1] - YA) * i) / 3, a: "end", s: plural(i, "cycle"), c: "is-tick", o: t === i ? 1 : 0.5 });
      // The ways of the values. A way across the middle is a thick line.
      for (const s of [0, 1]) for (let l = 0; l < 8; l++) {
        const f = from(s, l), far = (f ^ l) & 4;
        L.push({ k: `w${s}-${l}-${f}`, t: "line", x: X(f), y: YA + (s ? 20 : -20), x2: X(l), y2: Y[s] + (s ? -20 : 20), c: `${kind(f)}${far ? " is-bold" : ""}`, o: !way[s] ? 0.3 : far ? 0.95 : 0.6, g: 0 });
      }
      for (const s of [0, 1]) for (let l = 0; l < 8; l++) {
        const i = s ? index[1][l] : index[0][l & 3];
        L.push({ k: `e${s}-${l}`, t: "cell", x: X(l), y: Y[s], w: 78, h: 36, r: 9, c: "is-thin", o: 0.7 }, { k: `i${s}-${l}`, t: "cell", x: X(l), y: YI[s], w: 34, h: 24, r: 8, s: String(i), f: 13, c: "is-mono is-pick", say: `index ${i} of result lane ${l}, ${s ? "permute" : "shuffle"}`, g: 0, z: 0.3 });
      }
      A.forEach((s, l) => L.push({ k: `a${l}`, t: "cell", x: X(l), y: YA, w: 78, h: 36, r: 9, s, f: 17, c: kind(l), g: 0, z: 0.3 }));
      for (const s of [0, 1]) for (let l = 0; l < 8; l++) {
        const f = from(s, l), u = way[s], there = u === 1;
        if (u) L.push({ k: `v${s}-${l}-${f}`, t: "cell", x: X(f) + (X(l) - X(f)) * u, y: YA + (Y[s] - YA) * u, w: there ? 78 : 24, h: there ? 36 : 28, r: 9, s: A[f], f: there ? 17 : 15, c: `${kind(f)} is-f`, start: [X(f), YA, 24, 28], time: 0.7, ease: "lin", g: !there || t === 1 ? 0.12 : 0, z: 0.6 });
      }
      board.draw(L, instant);
      ui.setCaption(say(null, t));
    }
    function say(f, t) {
      const [a, b] = [text(0), text(1)], imm = index[0].reduce((v, f, l) => v | (f << (2 * l)), 0), far = range(8).filter((l) => (from(1, l) ^ l) & 4).length;
      if (t === 0) return `Each index selects the source lane for its result. The shuffle takes just four indices, encoded in the instruction's \`0x${hex2(imm)}\` immediate, and reuses them identically in both halves.`;
      if (t === 1) return "The shuffle completes in 1 cycle, but it only permutes values within each 128-bit half: **nothing crosses the middle**.";
      if (t === 2) return "The permute takes 3 cycles: it reads eight indices from a second register, each free to select any lane from 0 to 7.";
      if (a.join() === b.join()) return "Both instructions produce the same result because no value crosses the 128-bit boundary — in this case, the faster shuffle wins.";
      return `Here the permute moves ${plural(far, "value")} across the 128-bit boundary. That flexibility carries a cost: a core can issue two shuffles per cycle, but only one permute.`;
    }
    const player = new Player(fig, { frames: range(LAST + 1, (i) => ({ hold: [2.6, 1.6, 1, 1][i] })), interval: 1000, say, apply: (f, i, instant) => { t = i; draw(instant); } });
    board.pick((key) => {
      const [s, l] = key.slice(1).split("-").map(Number), n = s ? 8 : 4, q = s ? l : l & 3;
      index[s][q] = (index[s][q] + 1) % n;
      player.pause();
      if (t < LAST) player.go(LAST); else draw(false);
    });
    tools(ui).toggle("Pattern", [["reverse", "Reverse"], ["rotate", "Rotate by 1"], ["copy", "Broadcast lane 0"]], "reverse", (p) => { index = PATTERN[p].map((q) => q.slice()); player.go(0, true); player.play(); });
    player.playWhenVisible();
  });

  /* --------------------------------------- a table of 16 entries: the 1 bits */
  register("pshufb-popcount", (fig) => {
    // One half of the register: 16 bytes, and the 16 entries that pshufb can reach from there.
    const CODE = `const __m256i low  = _mm256_and_si256(v, low_mask);
const __m256i high = _mm256_and_si256(_mm256_srli_epi16(v, 4), low_mask);
const __m256i a = _mm256_shuffle_epi8(table, low);
const __m256i b = _mm256_shuffle_epi8(table, high);
const __m256i bits = _mm256_add_epi8(a, b);
total = _mm256_add_epi64(total, _mm256_sad_epu8(bits, zero));`;
    const TABLE = range(16, ones), W = 868, H = 388, X = (i) => 100 + 49 * i, YV = 24, YD = 88, YT = 202, YR = 288, YS = 328, YB = 370;
    const ui = frame(fig, { title: "Counting set bits with a byte shuffle", split: true });
    const board = new Board(ui, W, H, { min: 700 }), code = new CodePanel(ui.side, CODE, "c++");
    const rand = rng(341);
    let v, ex;
    const make = () => { v = range(16, () => Math.floor(rand() * 256)); ex = Math.max(0, v.findIndex((b) => ones(b >> 4) > 1 && ones(b & 15) > 1 && b >> 4 !== (b & 15))); };
    // digit 0 is the low one (on the right side of the byte), and digit 1 is the high one
    const digit = (i, d) => (d ? v[i] >> 4 : v[i] & 15), DX = [11.5, -11.5], KIND = ["is-c0", "is-c1"];
    function draw(at, instant) {
      const L = [], look = at === 3 ? 0 : at === 4 ? 1 : -1, sum = v.map(ones), name = (k, y, s, on) => L.push({ k, t: "text", x: 66, y, a: "end", s, c: "is-code is-strong", f: 13, o: on ? 1 : 0.4 });
      name("nv", YV, "v", true); name("nt", YT, "table", true); name("nd", YD, at > 1 ? "digits" : "low", at > 0); name("nr", YR, "a, b", at > 2); name("ns", YS, "bits", at > 4); name("nb", YB, "sad", at > 5);
      // The ways of the digits to their entries, and of the entries back to the lanes.
      const ways = look >= 0 ? range(16, (i) => [i, look]) : at > 4 ? [[ex, 0], [ex, 1]] : [];
      for (const [i, which] of ways) {
        const d = digit(i, which), x = X(i) + DX[which], me = i === ex, more = { c: `${KIND[which]}${me ? " is-bold" : ""}`, o: me ? 1 : 0.42, g: 0, time: 0.45, ease: "out" };
        L.push({ k: `p${which}-${i}`, t: "line", x, y: YD + 15, x2: X(d), y2: YT - 47, start: [x, YD + 15], ...more }, { k: `q${which}-${i}`, t: "line", x: X(d), y: YT + 16, x2: x, y2: YR - 15, start: [X(d), YT + 16], delay: 0.45, ...more });
      }
      for (const [k, y] of [["d", YD], ["r", YR], ["s", YS]]) for (let i = 0; i < 16; i++) L.push({ k: `${k}s${i}`, t: "cell", x: X(i), y, w: 43, h: 27, r: 7, c: "is-slot", o: 0.6 });
      for (const a of [3.5, 11.5]) L.push({ k: `ns${a}`, t: "cell", x: X(a), y: YB, w: 74, h: 28, r: 8, c: "is-slot", o: 0.6 });
      for (let i = 0; i < 16; i++) {
        const used = look >= 0 && v.some((_, j) => digit(j, look) === i), me = i === ex;
        L.push({ k: `v${i}`, t: "cell", x: X(i), y: YV, w: 43, h: 30, r: 7, s: hex2(v[i]), f: 15, c: `is-mono is-pick${me && at ? " is-cur" : ""}`, g: 0, z: 0.3, say: `byte ${hex2(v[i])}` });
        for (let j = 0; j < 8; j++) { const on = (v[i] >> (7 - j)) & 1, high = j < 4; L.push({ k: `d${i}-${j}`, t: "dot", x: X(i) + (j - 3.5) * 5.3 + (high ? -1.2 : 1.2), y: YV + 25, r: 2.2, c: on ? `${KIND[high ? 1 : 0]} is-f bd-flat` : "is-c7 is-f bd-flat", o: on ? 1 : 0.35 }); }
        L.push({ k: `ti${i}`, t: "text", x: X(i), y: YT - 38, s: hex1(i), c: "is-code", f: 13, o: used || look < 0 ? 1 : 0.4 });
        for (let j = 0; j < 4; j++) L.push({ k: `td${i}-${j}`, t: "dot", x: X(i) + (j - 1.5) * 5.3, y: YT - 25, r: 2.2, c: "is-c7 is-f bd-flat", o: (i >> (3 - j)) & 1 ? 1 : 0.3 });
        L.push({ k: `t${i}`, t: "cell", x: X(i), y: YT, w: 40, h: 28, r: 7, s: TABLE[i], f: 15, c: used ? "is-cur" : "", o: used || look < 0 ? 1 : 0.5, g: 0, z: 0.25 });
        for (const d of [0, 1]) {
          if (at > d) L.push({ k: `g${d}-${i}`, t: "cell", x: X(i) + DX[d], y: YD, w: 21, h: 27, r: 6, s: hex1(digit(i, d)), f: 14, c: `is-mono ${KIND[d]}${at === d + 1 || look === d ? " is-f" : ""}`, start: [X(i) + DX[d] * 0.4, YV], g: 0, z: 0.4 });
          if (at > d + 2) L.push({ k: `r${d}-${i}`, t: "cell", x: X(i) + DX[d], y: YR, w: 21, h: 27, r: 6, s: TABLE[digit(i, d)], f: 14, c: `${KIND[d]}${at < 5 ? " is-f" : ""}`, start: [X(digit(i, d)), YT], delay: look === d ? 0.45 : 0, o: at > 4 ? 0.65 : 1, g: look === d ? 0.1 : 0, z: 0.5 });
        }
        if (at > 4) L.push({ k: `s${i}`, t: "cell", x: X(i), y: YS, w: 43, h: 28, r: 7, s: sum[i], f: 15, c: `is-ok${at === 5 ? " is-f" : ""}`, start: [X(i), YR, 43, 27], g: at === 5 ? 0.12 : 0, z: 0.5 });
      }
      if (at > 5) [0, 8].forEach((a) => {
        const n = sum.slice(a, a + 8).reduce((x, y) => x + y, 0);
        L.push(...bracket(`b${a}`, X(a) - 21, X(a + 7) + 21, YS + 22, "", { up: false }), { k: `n${a}`, t: "cell", x: X(a + 3.5), y: YB, w: 74, h: 30, r: 8, s: String(n), from: 0, time: 0.8, f: 17, c: "is-ok is-f", start: [X(a + 3.5), YS], g: 0.2, z: 0.7 });
      });
      board.draw(L, instant);
      board.follow(at ? X(ex) : W / 2, instant);
      code.set(at ? [at] : []);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const b = hex2(v[ex]), [lo, hi] = [0, 1].map((d) => hex1(digit(ex, d))), [n, m] = [0, 1].map((d) => TABLE[digit(ex, d)]), part = [0, 8].map((a) => v.slice(a, a + 8).reduce((x, y) => x + ones(y), 0));
      return ["Here we show 16 bytes of `v` (one 128-bit half of the register). Each byte splits into two hexadecimal nibbles, with its 8 bits dotted below; the lookup table holds the popcount of every 4-bit value.",
        `We first mask out the low nibble of each byte. For \`${b}\`, that gives \`${lo}\`.`,
        "Next we extract the high nibble. Because AVX2 has no byte-granularity shift, we shift 16-bit lanes right by 4 and mask away the bits shifted in from the neighbouring byte.",
        `\`_mm256_shuffle_epi8(table, low)\` indexes the table in parallel, returning ${n} for nibble \`${lo}\`. **One instruction performs all 32 lookups at once.**`,
        `Repeating the lookup on the high nibbles yields ${m} for \`${hi}\`.`,
        `Adding the two lookups gives the set-bit count per byte: ${m} + ${n} = ${m + n} for \`${b}\`.`,
        `\`_mm256_sad_epu8\` sums each group of 8 byte counts into a 64-bit lane. Across these 16 bytes, we get ${part[0]} + ${part[1]} = ${part[0] + part[1]} set bits.`][at];
    }
    make();
    const player = new Player(fig, { frames: [2.2, 1, 1.4, 1.5, 1.1, 1, 1.4].map((hold) => ({ hold })), interval: 1900, say, apply: (f, i, instant) => draw(i, instant) });
    board.pick((key) => { ex = +key.slice(1); player.pause(); draw(player.i || 1, false); if (!player.i) player.go(1); });
    tools(ui).button("New bytes", () => { make(); player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* --------------------------------------------------- hexadecimal text */
  register("hex-decode", (fig) => {
    // The ASCII table: the high 4 bits of a code are the row, and the low 4 bits are the column. The two class tables of
    // the decoder have one entry for each row and one for each column. Bit 0 is a digit, bit 1 is a letter.
    const ROW = range(16, (r) => (r === 3 ? 1 : r === 4 || r === 6 ? 2 : 0)), COL = range(16, (c) => (c < 1 ? 1 : c < 7 ? 3 : c < 10 ? 1 : 0)), PLUS9 = range(16, (r) => (r === 4 || r === 6 ? 9 : 0));
    const START = "4a6F3d2B7e00C9f1", WRONG = "4a6F3d2Bxe00C9f1", W = 868, H = 404, LAST = 6;
    const XT = (i) => 104 + 48 * i, YC = 22, YV = 60, YB = 98, XG = (c) => 230 + 38 * c, YH = 148, YL = 171, YG = (r) => 204 + 31 * (r - 2);
    const NAMES = ["nothing", "a digit", "a letter", "a digit or a letter"], KIND = ["", "is-c0", "is-c1"];
    const ui = frame(fig, { title: "Decoding hexadecimal digits in the ASCII table" });
    const board = new Board(ui, W, H, { min: 700 });
    let text = START, sel = 1, at = 0;
    const name = (c) => (c === " " ? "The space" : c === "`" ? "The backtick" : `The character \`${c}\``);
    // What the decoder computes for each character. A character that isn't ASCII has bytes from 0x80, and row 8 or more.
    const look = (c) => { const code = c.codePointAt(0), row = code > 127 ? -1 : code >> 4, col = code & 15, bit = row < 0 ? 0 : ROW[row] & COL[col]; return { c, code, row, col, bit, value: row < 0 ? 0 : (col + PLUS9[row]) & 15, seen: row > 1 }; };
    const glyph = (code) => (code === 32 ? "␣" : code === 127 ? "del" : String.fromCharCode(code));
    function draw(instant) {
      const L = [], ch = [...text].map(look), me = ch[sel], on = at > 0 && me && me.seen, label = (k, y, s, show = true) => L.push({ k, t: "text", x: 72, y, a: "end", s, c: "is-strong", f: 13, o: show ? 1 : 0.4 });
      label("lt", YC, "text"); label("lv", YV, "value", at > 4); label("lb", YB, "byte", at > 5);
      for (let i = 0; i < 16; i++) {
        const q = ch[i], bad = q && at > 3 && !q.bit;
        L.push({ k: `vs${i}`, t: "cell", x: XT(i), y: YV, w: 42, h: 28, r: 7, c: "is-slot", o: 0.6 });
        L.push({ k: `t${i}`, t: "cell", x: XT(i), y: YC, w: 42, h: 32, r: 7, s: q ? (q.c === " " ? "␣" : q.c) : "", f: 16, c: `is-mono${q ? " is-pick" : ""}${bad ? " is-bad" : i === sel && at ? " is-cur" : ""}`, o: q ? 1 : 0.3, g: 0, z: 0.3, say: q ? `character ${q.c}` : "" });
        if (q && at > 4) L.push({ k: `v${i}-${q.code}`, t: "cell", x: XT(i), y: YV, w: 42, h: 28, r: 7, s: q.bit ? q.value : "✗", f: 14, c: `${q.bit ? KIND[q.bit] : "is-bad"}${at === 5 ? " is-f" : ""}`, start: q.seen ? [XG(q.col), YG(q.row)] : [XT(i), YC], time: 0.7, ease: "io", g: at === 5 ? 0.1 : 0, z: 0.5 });
      }
      for (let k = 0; k < 8; k++) {
        const [a, b] = [ch[2 * k], ch[2 * k + 1]], good = a && b && a.bit && b.bit;
        L.push({ k: `bs${k}`, t: "cell", x: XT(2 * k + 0.5), y: YB, w: 90, h: 28, r: 7, c: "is-slot", o: 0.6 });
        if (at > 5 && b) L.push({ k: `b${k}`, t: "cell", x: XT(2 * k + 0.5), y: YB, w: 90, h: 28, r: 7, s: good ? hex2(16 * a.value + b.value) : "✗", f: 15, c: `is-mono is-f ${good ? "is-ok" : "is-bad"}`, start: [XT(2 * k + 0.5), YV], g: 0.1, z: 0.6 });
      }
      // The table with its two margins.
      if (on) L.push({ k: "br", t: "area", x: 134, y: YG(me.row) - 15, w: 684, h: 30, r: 9, c: "is-cur is-soft", o: 0.75 }, { k: "bc", t: "area", x: XG(me.col) - 19, y: YH - 12, w: 38, h: YG(7) + 27 - YH, r: 9, c: "is-cur is-soft", o: 0.75 });
      L.push({ k: "hc", t: "text", x: 204, y: YH, a: "end", s: "low 4 bits", f: 12 }, { k: "hr", t: "text", x: 122, y: YG(4.5), a: "end", s: "high 4 bits", f: 12 });
      const lamps = (k, x, y, entry, show) => [1, 2].forEach((bit) => { const lit = show && entry & bit; L.push({ k: `${k}-${bit}`, t: "cell", x: x + (bit === 1 ? -8.5 : 8.5), y, w: 15.5, h: 18, r: 5, s: lit ? "DL"[bit - 1] : "", f: 11, c: lit ? `${KIND[bit]} is-f` : "is-slot", o: lit ? 1 : 0.55, g: 0, z: lit ? 0.35 : 0 }); });
      for (let c = 0; c < 16; c++) { L.push({ k: `hc${c}`, t: "text", x: XG(c), y: YH, s: hex1(c), c: "is-code", f: 13 }); lamps(`lc${c}`, XG(c), YL, COL[c], at > 2); }
      for (let r = 2; r < 8; r++) {
        L.push({ k: `hr${r}`, t: "text", x: 146, y: YG(r), s: hex1(r), c: "is-code", f: 13 }); lamps(`lr${r}`, 184, YG(r), ROW[r], at > 1);
        for (let c = 0; c < 16; c++) {
          const code = 16 * r + c, bit = ROW[r] & COL[c], good = at > 3 && bit;
          L.push({ k: `g${code}`, t: "cell", x: XG(c), y: YG(r), w: 33, h: 26, r: 6, s: glyph(code), f: code === 127 ? 10.5 : 14, c: `is-mono is-pick ${good ? KIND[bit] : "is-thin"}`, o: at > 3 && !bit ? 0.45 : 1, g: 0, z: 0.15, say: `character ${glyph(code)}` });
        }
        if (at > 4 && ROW[r]) L.push({ k: `p${r}`, t: "text", x: 842, y: YG(r), s: `+ ${PLUS9[r]}`, c: `is-num ${KIND[ROW[r]]}`, f: 14 });
      }
      L.push({ k: "rest", t: "text", x: 146, y: YG(8) - 3, a: "start", s: "remaining rows: control characters and non-ASCII bytes", f: 11.5 });
      if (at > 4) L.push({ k: "pn", t: "text", x: 842, y: YL, s: "plus9", c: "is-code", f: 11.5 });
      // The characters of the text at their places in the table.
      if (at) ch.forEach((q, i) => { if (q.seen) L.push({ k: `c${i}-${q.code}`, t: "cell", x: XG(q.col), y: YG(q.row), w: 33, h: 26, r: 6, s: glyph(q.code), f: 14, c: `is-mono is-f ${at < 4 ? "is-cur" : q.bit ? KIND[q.bit] : "is-bad"}`, start: [XT(i), YC], time: 0.75, ease: "io", delay: at === 1 ? i * 0.03 : 0, g: i === sel ? 0.2 : 0, z: i === sel ? 0.7 : 0.4 }); });
      board.draw(L, instant);
      board.follow(at > 4 ? XT(sel) : me && me.seen && at ? XG(me.col) : W / 2, instant);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const ch = [...text].map(look), q = ch[sel] || ch[0], bad = ch.find((x) => !x.bit);
      if (!ch.length) return "Enter hexadecimal text using the digits 0–9 and letters a–f or A–F.";
      if (at === 0) return `We map ${ch.length === 1 ? "this character" : `these ${ch.length} characters`} into the ASCII table, where the high 4 bits select the row and the low 4 bits select the column.`;
      if (at === 1) return q.seen ? `The character \`${q.c}\` has code 0x${hex2(q.code)}, placing it in row ${hex1(q.row)}, column ${hex1(q.col)}.` : `${name(q.c)} lies outside the printable ASCII rows.`;
      if (at === 2) return "The first table classifies each row: row 3 can hold a digit (D), rows 4 and 6 can hold a letter (L), and all other rows are excluded.";
      if (at === 3) return "The second table classifies each column: digits occupy columns 0–9, while hexadecimal letters occupy columns 1–6.";
      if (bad) return `${name(bad.c)} is not a valid hexadecimal digit: ${bad.row < 0 ? "its byte is at least 0x80, whose row mask is zero" : `its row permits ${NAMES[ROW[bad.row]]} and its column ${NAMES[COL[bad.col]]}, sharing no common bit`}. The loop finishes, but the function will return **false**.`;
      if (at === 4) return "A character is a valid hexadecimal digit precisely when its row and column masks share a set bit. Two table lookups and a bitwise AND validate all 22 valid characters at once.";
      if (at === 5) return `A digit's numeric value is simply its column index, whereas a letter needs an offset of +9 from a third lookup table. For \`${q.c}\`, that gives ${q.col}${q.row === 3 ? "" : ` + 9 = ${q.value}`}.`;
      if (ch.length % 2) return `The input has ${plural(ch.length, "character")}. Because the length is odd, the function returns **false** before reading a single byte.`;
      const k = sel >> 1 < ch.length >> 1 ? sel >> 1 : 0, [a, b] = [ch[2 * k], ch[2 * k + 1]];
      return `Each pair of nibbles combines into one byte: 16 × ${a.value} + ${b.value} = ${16 * a.value + b.value} (0x${hex2(16 * a.value + b.value)}) for \`${a.c}${b.c}\`. All characters pass validation, so the function returns **true**.`;
    }
    const player = new Player(fig, { frames: [2.4, 1.6, 2, 1.8, 2, 1.8, 2].map((hold) => ({ hold })), interval: 1400, say, apply: (f, i, instant) => { at = i; draw(instant); } });
    const show = () => { player.pause(); if (at < LAST) player.go(LAST); else draw(false); };
    const tool = tools(ui), input = tool.text("Text", { value: text, max: 16, width: 12 }, (v) => { const old = [...text], now = [...v], i = now.findIndex((c, j) => c !== old[j]); text = v; sel = i < 0 ? Math.max(0, now.length - 1) : i; show(); });
    const put = (v, i) => { text = v; sel = i; input.set(v); show(); };
    tool.button("Invalid character", () => put(WRONG, 8));
    tool.button("Reset", () => { text = START; sel = 1; input.set(text); player.go(0); player.play(); });
    // A click on a character of the text chooses it. A click in the table puts another character into its place.
    board.pick((key) => {
      const n = +key.slice(1);
      if (key[0] === "t") { sel = n; player.pause(); if (at) draw(false); else player.go(1); return; }
      const now = [...text], i = Math.min(sel, now.length);
      now[i] = String.fromCharCode(n);
      put(now.join(""), i);
    });
    player.playWhenVisible();
  });

  /* --------------------------------------- masks: compress and expand */
  register("mask-compress", (fig, { mode }) => {
    // Three rounds of 16 lanes. The arrays are drawn as columns, so that all of their values fit on the stage.
    const expand = mode === "expand", N = 48, NULL = -1, W = 868, H = expand ? 364 : 374, P = 11.6, X0 = 97, XS = (i) => X0 + P * (i + 0.5), XL = (l) => 118 + 47 * l, YI = expand ? 98 : 84, U = 0.62;
    const [YV, YM, YP, YO] = expand ? [0, 156, 228, 326] : [134, 174, 240, 340];
    const CODE = expand
      ? `std::memcpy(&bits, valid + i / 8, sizeof bits);  // 16 rows: 2 bytes
const __m512i rows = _mm512_mask_expandloadu_epi32(nulls, bits, values + next);
_mm512_storeu_si512(out + i, rows);
next += std::popcount(bits);`
      : `const __m512i v = _mm512_loadu_si512(in + i);
const __mmask16 ge = _mm512_cmpge_epi32_mask(v, vfirst);
const __mmask16 keep = _mm512_mask_cmplt_epi32_mask(ge, v, vlast);
const __m512i packed = _mm512_maskz_compress_epi32(keep, v);
_mm512_storeu_si512(out + k, packed);
k += std::popcount(keep);`;
    // The first round goes step by step, the others are faster. `done`: rounds that are finished, `p`: the step of round r.
    const STEPS = expand
      ? [{ p: 0 }, { p: 1, code: [1] }, { p: 2, code: [2] }, { p: 3, code: [3] }, { p: 4, code: [4] }, ...[1, 2].flatMap((r) => [{ r, p: 2, code: [1, 2] }, { r, p: 4, code: [3, 4] }]), { r: 2, p: 5 }]
      : [{ p: 0 }, { p: 1, code: [1] }, { p: 2, code: [2] }, { p: 3, code: [3] }, { p: 4, code: [4] }, { p: 5, code: [5] }, { p: 6, code: [6] }, ...[1, 2].flatMap((r) => [{ r, p: 3, code: [1, 2, 3] }, { r, p: 4, code: [4] }, { r, p: 6, code: [5, 6] }]), { r: 2, p: 7 }];
    const ui = frame(fig, { title: expand ? "Expanding a nullable column with AVX-512" : "Filtering with AVX-512 compress", split: true });
    const board = new Board(ui, W, H, { min: 700 }), code = new CodePanel(ui.side, CODE, "c++"), rand = rng(expand ? 344 : 343);
    let v, bit, first = 30, last = 70;
    const make = () => { v = range(N, () => 4 + Math.floor(rand() * 95)); if (expand) bit = v.map(() => (rand() < 0.6 ? 1 : 0)); };
    const count = (a, b) => range(b - a, (i) => bit[a + i]).reduce((x, y) => x + y, 0);
    // One value of an array as a column.
    const bar = (k, i, base, x, c, more) => ({ k, t: "cell", x: XS(i), y: base - Math.max(2, x * U) / 2, w: 8, h: Math.max(2, x * U), r: 2.5, c: `${c} bd-flat`, ...more });
    const tall = (i, base, x) => [XS(i), base - Math.max(2, x * U) / 2, 8, Math.max(2, x * U)];
    const label = (L, k, y, s, on = true) => L.push({ k, t: "text", x: 84, y, a: "end", s, c: "is-code is-strong", f: 13, o: on ? 1 : 0.4 });
    const windowAt = (L, k, i, n, y, h) => L.push({ k, t: "area", x: XS(i) - P / 2 - 1, y, w: Math.max(4, n * P) + 2, h, r: 7, c: "is-cur", g: 0, z: 0 });
    const slots = (L, k, y, w, h) => range(16, (l) => L.push({ k: `${k}${l}`, t: "cell", x: XL(l), y, w, h, r: h > 26 ? 7 : 12, c: "is-slot", o: 0.6 }));

    function drawCompress(f, instant) {
      const L = [], r = f.r || 0, p = f.p, a = 16 * r, lane = range(16, (l) => a + l), k0 = count(0, a), n = count(a, a + 16), k = p > 5 ? k0 + n : k0;
      const kept = lane.filter((i) => bit[i]), seen = p > 6 ? N : p > 4 ? a + 16 : a;
      label(L, "li", YI - 24, "in"); label(L, "lv", YV, "v", p > 0); label(L, "lm", YM, p === 2 ? "ge" : "keep", p > 1); label(L, "lp", YP, "packed", p > 3); label(L, "lo", YO - 24, "out");
      // The input, and the two limits as lines that the reader can move.
      const x2 = XS(N - 1) + P / 2, y1 = YI - first * U, y2 = YI - last * U;
      L.push({ k: "band", t: "area", x: X0, y: y2, w: x2 - X0, h: y1 - y2, r: 0, c: "is-ok is-soft", o: 0.8 });
      if (p && p < 7) windowAt(L, "win", a, 16, 14, YI - 8);
      L.push({ k: "bi", t: "line", x: X0, y: YI + 1, x2, y2: YI + 1, c: "is-axis" });
      for (let i = 0; i < N; i++) L.push(bar(`i${i}`, i, YI, v[i], bit[i] ? "is-ok is-f" : "is-c7 is-f", { o: bit[i] ? (i < seen ? 1 : 0.5) : i < seen ? 0.3 : 0.6, g: 0, z: 0.1 }));
      [["first", y1, `${first} ≤ v`, 0], ["last", y2, `v < ${last}`, 1]].forEach(([key, y, s, i]) => L.push({ k: `${key}l`, t: "line", x: X0, y, x2: x2 + 12 + i * 74, y2: y, c: "is-ok", o: 0.8 }, { k: key, t: "cell", x: x2 + 46 + i * 78, y, w: 68, h: 24, r: 8, s, f: 12.5, c: "is-ok is-grab is-mono", say: `limit ${s}`, g: 0, z: 0.4 }));
      // The three registers of the round.
      slots(L, "sv", YV, 42, 30); slots(L, "sm", YM, 26, 24); slots(L, "sp", YP, 42, 30);
      const pass = lane.map((i) => (p === 2 ? v[i] >= first : bit[i]) ? 1 : 0);
      if (p === 4) kept.forEach((i, j) => L.push({ k: `w${i}`, t: "line", x: XL(i - a), y: YM + 13, x2: XL(j), y2: YP - 16, c: "is-ok", o: 0.6, start: [XL(i - a), YM + 13] }));
      if (p) lane.forEach((i, l) => {
        const out = p > 1 && !pass[l];
        L.push({ k: `v${i}`, t: "cell", x: XL(l), y: YV, w: 42, h: 30, r: 7, s: v[i], f: 14, c: p > 1 ? (pass[l] ? "is-ok" : "") : "is-cur", o: out ? 0.45 : 1, start: tall(i, YI, v[i]), time: 0.6, ease: "io", g: 0, z: 0.35 });
        if (p > 1) L.push({ k: `m${i}`, t: "cell", x: XL(l), y: YM, w: 26, h: 24, r: 12, s: String(pass[l]), f: 13, c: `is-mono ${pass[l] ? "is-ok is-f" : p === 3 && v[i] >= first ? "is-bad" : ""}`, o: pass[l] || p < 4 ? 1 : 0.5, start: [XL(l), YV], g: 0, z: 0.3 });
      });
      if (p > 3) for (let j = 0; j < 16; j++) L.push(j < n
        ? { k: `p${r}-${j}`, t: "cell", x: XL(j), y: YP, w: 42, h: 30, r: 7, s: v[kept[j]], f: 14, c: "is-ok is-f", start: [XL(kept[j] - a), YV], time: 0.7, ease: "io", g: p === 4 ? 0.12 : 0, z: 0.5 }
        : { k: `p${r}-${j}`, t: "cell", x: XL(j), y: YP, w: 42, h: 30, r: 7, s: "0", f: 14, c: "", o: 0.5, delay: p === 4 ? 0.45 : 0, z: 0.2 });
      // The output. A store writes 16 lanes, and the last ones of them are zeros.
      const stored = p > 4, ends = stored ? k0 + 16 : r ? k0 + 16 - 16 + Math.max(0, 16 - count(a - 16, a)) : 0;
      if (stored && p < 7) windowAt(L, "wout", k0, 16, YO - 70, 77);
      L.push({ k: "bo", t: "line", x: X0, y: YO + 1, x2: XS(63) + P / 2, y2: YO + 1, c: "is-axis" }, ...bracket("room", XS(48) - P / 2 + 2, XS(63) + P / 2, YO + 7, "", { up: false }), { k: "roomt", t: "text", x: XS(55.5), y: YO + 25, s: "room for 16 extra", f: 12 });
      for (let j = 0; j < 64; j++) L.push({ k: `os${j}`, t: "cell", x: XS(j), y: YO - 8, w: 8.5, h: 14, r: 2.5, c: "is-slot bd-flat", o: 0.75 });
      const all = range(N).filter((i) => bit[i]);
      for (let j = 0; j < ends; j++) {
        const now = stored && j >= k0, i = all[j], real = j < (stored ? k0 + n : k0);
        L.push(real ? bar(`o${j}`, j, YO, v[i], "is-ok is-f", { start: [XL(j - k0), YP, 42, 30], time: 0.65, ease: "io", g: now && p < 7 ? 0.08 : 0, z: 0.3 }) : bar(`z${r}-${j}-${stored}`, j, YO, 0, "is-c7 is-f", { start: now ? [XL(j - k0), YP, 42, 30] : null, time: 0.65, ease: "io", g: 0, z: 0.1 }));
      }
      L.push({ k: "kl", t: "line", x: XS(k) - P / 2, y: YO + 14, x2: XS(k) - P / 2, y2: YO + 3, c: "is-cur is-bold" }, { k: "k", t: "text", x: XS(k) - P / 2, y: YO + 25, s: `k = ${k}`, c: "is-code is-cur", f: 13 });
      board.draw(L.filter(Boolean), instant);
      board.follow(p > 4 ? XS(k0 + 8) : p === 4 ? W * 0.22 : p ? W / 2 : XS(20), instant);
    }

    function drawExpand(f, instant) {
      const L = [], r = f.r || 0, p = f.p, a = 16 * r, lane = range(16, (l) => a + l), n0 = count(0, a), n = count(a, a + 16), next = p > 3 ? n0 + n : n0, total = count(0, N);
      const dense = range(N).filter((i) => bit[i]), place = new Map(dense.map((i, j) => [i, j])), seen = p > 4 ? N : p > 2 ? a + 16 : a;
      label(L, "li", YI - 24, "values"); label(L, "lm", YM, "bits", p > 0); label(L, "lp", YP, "rows", p > 1); label(L, "lo", YO - 24, "out");
      L.push({ k: "bi", t: "line", x: X0, y: YI + 1, x2: XS(N - 1) + P / 2, y2: YI + 1, c: "is-axis" });
      if (p > 1 && p < 4 && n) windowAt(L, "win", n0, n, YI - 70, 76);
      dense.forEach((i, j) => L.push(bar(`i${i}`, j, YI, v[i], "is-ok is-f", { o: j < next || p > 4 ? 0.4 : 1, g: 0, z: 0.1 })));
      L.push({ k: "kl", t: "line", x: XS(next) - P / 2, y: 17, x2: XS(next) - P / 2, y2: YI + 1, c: "is-cur is-bold" }, { k: "k", t: "text", x: XS(next) - P / 2, y: 8, s: `next = ${next}`, c: "is-code is-cur", f: 13 });
      L.push({ k: "tot", t: "text", x: XS(N) + 8, y: YI - 24, a: "start", s: `${total} values`, f: 12.5 }, { k: "tou", t: "text", x: XS(N) + 8, y: YO - 24, a: "start", s: `${N} rows`, f: 12.5 });
      slots(L, "sm", YM, 26, 24); slots(L, "sp", YP, 42, 30);
      if (p === 2) lane.filter((i) => bit[i]).forEach((i) => L.push({ k: `w${i}`, t: "line", x: XS(place.get(i)), y: YI + 4, x2: XL(i - a), y2: YM - 14, c: "is-ok", o: 0.6, start: [XS(place.get(i)), YI + 4] }, { k: `u${i}`, t: "line", x: XL(i - a), y: YM + 13, x2: XL(i - a), y2: YP - 16, c: "is-ok", o: 0.6 }));
      if (p) lane.forEach((i, l) => {
        L.push({ k: `m${i}`, t: "cell", x: XL(l), y: YM, w: 26, h: 24, r: 12, s: String(bit[i]), f: 13, c: `is-mono is-pick ${bit[i] ? "is-ok is-f" : ""}`, start: [XS(i), YO + 13], g: 0, z: 0.3, say: `bit ${bit[i]} of row ${i}` });
        if (p > 1) L.push(bit[i]
          ? { k: `p${i}`, t: "cell", x: XL(l), y: YP, w: 42, h: 30, r: 7, s: v[i], f: 14, c: "is-ok is-f", start: tall(place.get(i), YI, v[i]), time: 0.75, ease: "io", g: p === 2 ? 0.12 : 0, z: 0.5 }
          : { k: `q${i}`, t: "cell", x: XL(l), y: YP, w: 42, h: 30, r: 7, s: "−1", f: 13, c: "", o: 0.5, delay: p === 2 ? 0.45 : 0, z: 0.2 });
      });
      if (p === 3 || (p === 4 && r)) windowAt(L, "wout", a, 16, YO - 70, 77);
      L.push({ k: "bo", t: "line", x: X0, y: YO + 1, x2: XS(N - 1) + P / 2, y2: YO + 1, c: "is-axis" });
      for (let i = 0; i < N; i++) {
        L.push({ k: `os${i}`, t: "cell", x: XS(i), y: YO - 8, w: 8.5, h: 14, r: 2.5, c: "is-slot bd-flat", o: 0.75 });
        L.push({ k: `b${i}`, t: "dot", x: XS(i), y: YO + 13, r: 3.2, c: `bd-flat ${bit[i] ? "is-ok is-f" : "is-c7"}`, o: bit[i] ? 0.9 : 0.6 });
        if (i < seen) L.push(bit[i] ? bar(`o${i}`, i, YO, v[i], "is-ok is-f", { start: [XL(i - a), YP, 42, 30], time: 0.65, ease: "io", g: i >= a && p < 5 ? 0.08 : 0, z: 0.3 }) : bar(`z${i}`, i, YO, 0, "is-c7 is-f", { start: [XL(i - a), YP, 42, 30], time: 0.65, ease: "io", g: 0, z: 0.1 }));
      }
      L.push({ k: "bt", t: "text", x: XS(N) + 8, y: YO + 13, a: "start", s: "validity bitmap", f: 12 });
      board.draw(L.filter(Boolean), instant);
      board.follow(p === 3 || p === 4 ? XS(a + 8) : p ? W / 2 : XS(20), instant);
    }

    function say(f) {
      const r = f.r || 0, p = f.p, a = 16 * r, n = count(a, a + 16), total = count(0, N), zeros = 16 - n;
      if (expand) {
        if (p === 0) return `This column has ${N} rows, yet the file stores only the ${total} non-null values. To vectorise downstream loops, we unpack them to one slot per row.`;
        if (p === 1) return `The validity bitmap holds one bit per row, so two bytes supply the 16-bit mask for this block (${plural(n, "bit")} set). Click any bit to toggle it.`;
        if (p === 5) return "Every row now sits at its own index `out[i]`, with missing entries filled by the sentinel −1.";
        if (r) return "Subsequent iterations repeat the same step, each load starting immediately after the values consumed by the previous one.";
        if (p === 2) return `\`expandloadu\` reads only the next ${plural(n, "value")} and scatters them in order into the lanes whose mask bit is 1; masked-off lanes take the null sentinel (−1).`;
        return `One store writes all 16 rows, and \`next\` advances by ${n} (the mask's popcount). The loop is completely branchless, so its throughput is independent of the null rate.`;
      }
      if (p === 0) return `We filter these ${N} values, keeping those in [${first}, ${last}). Drag either bound to adjust the window.`;
      if (p === 7) return `We have packed ${plural(total, "value")} contiguously. ${zeros ? `The final store also wrote ${plural(zeros, "trailing zero")}, which is why` : "Because every store writes a full 16 lanes,"} \`out\` requires 16 elements of tail padding.`;
      if (r) return "Remaining iterations repeat the same pipeline, each store beginning immediately after the last valid element.";
      if (p === 1) return "Each iteration loads the next 16 elements into a vector register.";
      if (p === 2) return `The first comparison yields a 16-bit **mask**, setting bit l to 1 wherever lane l is at least ${first}.`;
      if (p === 3) return `The masked second comparison tests the upper bound only on lanes that passed the first check; here, ${n || "none"} of the values ${n === 1 ? "passes" : "pass"} both bounds.`;
      if (p === 4) return "`compress` packs every lane with a set mask bit contiguously into the low lanes, preserving order and zeroing the remaining lanes.";
      if (p === 5) return `The unmasked store always writes all 16 lanes at \`out + k\`${zeros ? ", trailing zeros included" : ""}.`;
      return `We then advance \`k\` by ${n} (the mask's popcount), so the next store starts right after the valid elements and overwrites the trailing zeros.`;
    }
    const cut = () => { if (!expand) bit = v.map((x) => (x >= first && x < last ? 1 : 0)); };
    const draw = (f, instant) => { (expand ? drawExpand : drawCompress)(f, instant); code.set(f.code || []); ui.setCaption(say(f)); };
    make(); cut();
    const player = new Player(fig, { frames: STEPS.map((f, i) => ({ ...f, hold: i === 0 ? 1.7 : f.r ? 1.1 : 1.5 })), interval: 1700, say, apply: (f, i, instant) => draw(f, instant) });
    if (expand) board.pick((key) => { bit[+key.slice(1)] ^= 1; player.pause(); draw(player.frames[player.i], false); });
    else board.drag((key, x, y, phase) => {
      if (phase === "start") player.pause();
      const u = Math.round((YI - y) / U);
      if (key === "first") first = Math.max(0, Math.min(last, u)); else last = Math.max(first, Math.min(100, u));
      cut();
      draw(player.frames[player.i], false);
    });
    tools(ui).button("New values", () => { make(); cut(); player.go(0); player.play(); });
    player.playWhenVisible();
  });

  /* ----------------------------------------- a gather from a dictionary */
  register("gather-dict", (fig) => {
    const PRICE = [4.5, 12, 7, 30, 2.5, 9, 15, 1.5, 22, 6, 11, 3, 18, 8, 25, 5], QTY = [2, 1, 4, 1, 3, 2, 1, 6], BAD = 5;
    const CODES = { good: [3, 9, 0, 15, 3, 7, 12, 1], near: range(8, (i) => i + 4), bad: [3, 9, 0, 15, 3, 200, 12, 1] };
    const W = 868, H = 372, XL = (l) => 142 + 94 * l, XD = (i) => 108 + 43 * i, YC = 24, YK = 56, YT = 154, YP = 246, YQ = 290, YO = 346;
    const CODE = `const __m256i idx = _mm256_loadu_si256((const __m256i*)(codes + i));
const __m256i below = _mm256_cmpgt_epi32(vlimit, _mm256_xor_si256(idx, flip));
if (_mm256_movemask_epi8(below) != -1) { /* a wrong code: one row at a time */ }
const __m256 p = _mm256_i32gather_ps(price, idx, 4);
const __m256 q = _mm256_loadu_ps(quantity + i);
_mm256_storeu_ps(out + i, _mm256_mul_ps(p, q));`;
    const ui = frame(fig, { title: "Bounds-checked gather from a dictionary", split: true });
    const board = new Board(ui, W, H, { min: 680 }), code = new CodePanel(ui.side, CODE, "c++"), rand = rng(344);
    let kind = "good", codes = CODES.good.slice(), at = 0;
    const wrong = () => codes.findIndex((c) => c >= PRICE.length);
    function draw(instant) {
      const L = [], bad = wrong(), label = (k, y, s, on = true) => L.push({ k, t: "text", x: 76, y, a: "end", s, c: "is-code is-strong", f: 13, o: on ? 1 : 0.4 });
      label("lc", YC, "codes"); label("lt", YT, "price"); label("lp", YP, "p", at > 1 && bad < 0); label("lq", YQ, "q", at > 2); label("lo", YO, "out", at > 3 || (at === 2 && bad >= 0));
      for (const [k, y] of [["p", YP], ["q", YQ], ["o", YO]]) for (let l = 0; l < 8; l++) L.push({ k: `s${k}${l}`, t: "cell", x: XL(l), y, w: 80, h: 32, r: 8, c: "is-slot", o: 0.6 });
      // The core starts three loads in a cycle: the ways of three lanes come together.
      if (at > 1) codes.forEach((c, l) => {
        const wait = at === 2 ? 0.32 * Math.floor(l / 3) : 0, x = XD(c), o = at === 2 ? 0.7 : 0.3;
        if (bad >= 0) { if (l === bad) L.push({ k: "wb", t: "line", x: XL(l), y: YK + 12, x2: 822, y2: YT - 20, c: "is-bad is-dash is-bold", head: 10, start: [XL(l), YK + 12], time: 0.6 }); return; }
        L.push({ k: `a${l}-${c}`, t: "line", x: XL(l), y: YK + 12, x2: x, y2: YT - 40, c: "is-c1", o, start: [XL(l), YK + 12], delay: wait, time: 0.35 }, { k: `b${l}-${c}`, t: "line", x, y: YT + 17, x2: XL(l), y2: YP - 18, c: "is-c0", o, start: [x, YT + 17], delay: at === 2 ? wait + 0.35 : 0, time: 0.35 });
      });
      PRICE.forEach((p, i) => {
        const used = at === 2 && bad < 0 && codes.includes(i);
        L.push({ k: `n${i}`, t: "text", x: XD(i), y: YT - 28, s: i, c: "is-tick", o: used || at !== 2 ? 1 : 0.5 }, { k: `d${i}`, t: "cell", x: XD(i), y: YT, w: 38, h: 30, r: 7, s: p, f: 13.5, c: "is-c0", o: at === 2 && !used ? 0.45 : 1, g: used ? 0.1 : 0, z: 0.25 });
      });
      if (bad >= 0 && at > 0) L.push({ k: "far", t: "cell", x: 832, y: YT, w: 52, h: 30, r: 7, s: "?", f: 15, c: "is-ghost is-bad", g: 0 }, { k: "fart", t: "text", x: 858, y: YT + 32, a: "end", s: `${4 * codes[bad] - 4 * PRICE.length} bytes past the end`, c: "is-bad", f: 12 });
      codes.forEach((c, l) => {
        const ok = c < PRICE.length;
        L.push({ k: `c${l}`, t: "cell", x: XL(l), y: YC, w: 80, h: 32, r: 8, s: c, f: 16, c: `is-pick ${at && !ok ? "is-bad is-f" : "is-c1"}`, g: 0, z: 0.35, say: `code ${c} in lane ${l}` });
        if (at) L.push({ k: `k${l}`, t: "text", x: XL(l), y: YK, s: ok ? "✓" : "✗", c: ok ? "is-ok is-strong" : "is-bad is-strong", f: 15 });
        // With a wrong code, the function goes through the 8 rows one at a time, until it comes to the wrong one.
        if (bad >= 0) {
          if (at === 2 && l <= bad) L.push({ k: `o${l}-${c}`, t: "cell", x: XL(l), y: YO, w: 80, h: 32, r: 8, s: ok ? PRICE[c] * QTY[l] : "✗", f: 17, c: `is-f ${ok ? "is-ok" : "is-bad"}`, delay: 0.16 * l, g: ok ? 0.05 : 0.2, z: 0.5 });
          return;
        }
        const p = PRICE[c], wait = at === 2 ? 0.32 * Math.floor(l / 3) + 0.35 : 0;
        if (at > 1) L.push({ k: `p${l}-${c}`, t: "cell", x: XL(l), y: YP, w: 80, h: 32, r: 8, s: p, f: 16, c: `is-c0${at < 4 ? " is-f" : ""}`, start: [XD(c), YT, 38, 30], delay: wait, time: 0.45, ease: "io", g: at === 2 ? 0.12 : 0, z: 0.5 });
        if (at > 2) L.push({ k: `q${l}`, t: "cell", x: XL(l), y: YQ, w: 80, h: 32, r: 8, s: `× ${QTY[l]}`, f: 16, c: `is-c5${at < 4 ? " is-f" : ""}`, start: [XL(l) + 300, YQ], time: 0.6, ease: "out", g: at === 3 ? 0.12 : 0, z: 0.45 });
        if (at > 3) L.push({ k: `o${l}-${c}`, t: "cell", x: XL(l), y: YO, w: 80, h: 32, r: 8, s: p * QTY[l], f: 17, c: "is-ok is-f", start: [XL(l), YQ], g: 0.12, z: 0.6 });
      });
      board.draw(L, instant);
      board.follow(at === 2 && bad >= 0 ? W : at === 2 ? W * 0.4 : W / 2, instant);
      code.set([[1], [2, 3], bad < 0 ? [4] : [3], [5], [6]][at]);
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const bad = wrong(), near = codes.every((c, i) => !i || c === codes[i - 1] + 1);
      if (at === 0) return "Each row stores a small integer code indexing into a compact price dictionary. Click any code to change it.";
      if (at === 1) return bad < 0 ? `Because codes come from untrusted input, we bounds-check all 8 lanes against the dictionary size before gathering. Here every code is below ${PRICE.length}.`
        : `Lane ${bad} holds code ${codes[bad]}, exceeding the ${PRICE.length}-entry dictionary. The vector comparison catches it before any gather load issues.`;
      if (at === 2 && bad >= 0) return `Falling back to the scalar path, the function processes rows one by one and returns **false** at lane ${bad}. Without this guard, the gather would perform an out-of-bounds read well past the dictionary.`;
      if (at === 2) return near ? "Although these 8 prices sit contiguously in memory, the gather cannot coalesce them into a vector load — the core still issues 8 separate scalar loads." : "One gather instruction fetches 8 prices from scattered dictionary slots, yet the core still decomposes it into 8 separate loads (issuing up to three per cycle).";
      if (at === 3) return "Quantities lie contiguously in memory, so a single vector load fetches all 8 lanes.";
      return "One vector multiply and one store finish all 8 rows. The gather itself is no faster than 8 scalar loads; the win lies in vectorising the surrounding work.";
    }
    const STEPS = [2, 1.7, 2, 1.2, 1.6], frames = () => STEPS.slice(0, wrong() < 0 ? 5 : 3).map((hold) => ({ hold }));
    const player = new Player(fig, { frames: frames(), interval: 1700, say, apply: (f, i, instant) => { at = i; draw(instant); } });
    const set = (list) => { codes = list; player.setFrames(frames()); player.play(); };
    board.pick((key) => {
      const l = +key.slice(1), was = wrong(), now = at;
      let c = codes[l];
      while (c === codes[l]) c = Math.floor(rand() * PRICE.length);
      codes[l] = c;
      player.pause();
      if (was !== wrong()) player.setFrames(frames());
      player.go(now);
      draw(false);
    });
    tools(ui).toggle("Codes", [["good", "Valid codes"], ["near", "Contiguous codes"], ["bad", "Out-of-bounds code"]], kind, (k) => { kind = k; set(CODES[k].slice()); });
    player.playWhenVisible();
  });

  /* --------------------------------------- an array of structs, or columns */
  register("record-layout", (fig) => {
    // 16 orders are 512 bytes in both layouts. Each value keeps its key, so it flies when the layout changes.
    const FIELD = [["day", 0, 4, "days"], ["quantity", 4, 4, "quantities"], ["amount", 8, 4, "amounts"], ["customer", 12, 4, "customers"], ["id", 16, 8, "ids"], ["address", 24, 8, "addresses"]], KIND = ["is-c0", "is-c1", "is-c2", "is-c3", "is-c5", "is-c6"], N = 16;
    const W = 868, H = 372, B = 11.5, X0 = 116, X = (byte) => X0 + B * byte, Y = (line) => 104 + 35 * line, YR = 34;
    const ui = frame(fig, { title: "Cache-line traffic: array of structs vs. struct of arrays" });
    const board = new Board(ui, W, H, { min: 700 }), show = facts(ui.stage);
    let used = [1, 1, 1, 0, 0, 0], at = 0;
    const column = [];                                                     // the first cache line of each column
    FIELD.reduce((line, f) => { column.push(line); return line + (N * f[2]) / 64; }, 0);
    const place = (soa, i, f) => { const b = soa ? 64 * column[f] + i * FIELD[f][2] : 32 * i + FIELD[f][1]; return [b % 64, b >> 6]; };
    function draw(instant) {
      const L = [], soa = at > 2, F = used.indexOf(1), lanes = 32 / FIELD[F][2], load = at && at !== 3, now = at === 1 || at === 4, sum = FIELD.reduce((s, f, i) => s + used[i] * f[2], 0);
      const want = range(8, (n) => (at === 1 ? n < lanes / 2 : at === 2 ? true : at === 4 ? n === column[F] : at === 5 ? FIELD.some((f, i) => used[i] && n >= column[i] && n < column[i] + f[2] / 4) : false));
      L.push({ k: "reg", t: "area", x: X0 - 3, y: YR - 19, w: 32 * B + 6, h: 38, r: 10, c: now ? "is-cur" : "", g: 0, z: 0 }, { k: "regt", t: "text", x: X0 - 16, y: YR, a: "end", s: "register", c: "is-strong", f: 13 });
      // The names of the fields. A click takes a field into the query, or out of it.
      FIELD.forEach(([s], i) => L.push({ k: `f${i}`, t: "cell", x: 574 + 98 * (i % 3), y: YR - 15 + 30 * Math.floor(i / 3), w: 90, h: 25, r: 12, s, f: 13, c: `is-pick ${used[i] ? `${KIND[i]} is-f` : ""}`, o: used[i] ? 1 : 0.65, g: 0, z: 0.3, say: `${s}, ${used[i] ? "used" : "not used"}` }));
      for (let n = 0; n < 8; n++) {
        const f = FIELD.findIndex((q, i) => n >= column[i] && n < column[i] + q[2] / 4);
        L.push({ k: `l${n}`, t: "area", x: X0 - 4, y: Y(n) - 17, w: 64 * B + 8, h: 34, r: 9, c: want[n] ? "is-cur" : "", o: want[n] ? 1 : 0.35, g: 0, z: 0 });
        L.push({ k: `n${n}-${soa}`, t: "text", x: X0 - 16, y: Y(n), a: "end", s: soa ? FIELD[f][0] : `orders ${2 * n}, ${2 * n + 1}`, c: soa && used[f] ? `is-strong ${KIND[f]}` : "", f: 12.5 });
      }
      for (let i = 0; i < N; i++) FIELD.forEach(([, , size], f) => {
        const [b, n] = place(soa, i, f), on = used[f];
        L.push({ k: `v${i}-${f}`, t: "cell", x: X(b + size / 2), y: Y(n), w: size * B - 3, h: 27, r: 6, s: String(i), f: 12.5, c: `is-mono ${on ? `${KIND[f]}${want[n] || !at ? " is-f" : ""}` : "is-c7"}`, o: on ? 1 : at && !want[n] ? 0.3 : 0.5, delay: at === 3 ? 0.012 * i + 0.05 * f : 0, time: at === 3 ? 0.9 : undefined, ease: "io", hop: at === 3 ? 14 : 0, g: 0, z: at === 3 ? 0.5 : 0.2 });
      });
      if (load) for (let i = 0; i < lanes; i++) { const [b, n] = place(soa, i, F), size = FIELD[F][2]; L.push({ k: `r${soa}-${i}`, t: "cell", x: X((i + 0.5) * size), y: YR, w: size * B - 3, h: 29, r: 6, s: String(i), f: 12.5, c: `is-mono ${KIND[F]} is-f`, start: [X(b + size / 2), Y(n)], delay: soa ? 0.1 : 0.1 + 0.07 * i, time: 0.6, ease: "io", g: now ? 0.12 : 0, z: 0.7 }); }
      board.draw(L, instant);
      const bytes = !soa ? 32 : sum, plain = used.join("") === "111000";
      show([["cache lines (16 orders)", soa ? sum / 4 : 8, soa && sum < 32 ? "is-ok" : ""], ["bytes / order", bytes, soa && sum < 32 ? "is-ok" : ""], plain && ["measured (4M orders)", soa ? "0.41 ns / order" : "5.20 ns / order", soa ? "is-ok" : "is-bad"]].filter(Boolean));
      board.follow(now ? X(16) : W / 2, instant);
      layout.set(soa ? "soa" : "aos");
      ui.setCaption(say(null, at));
    }
    function say(f, at) {
      const F = used.indexOf(1), many = FIELD[F][3], lanes = 32 / FIELD[F][2], sum = FIELD.reduce((s, q, i) => s + used[i] * q[2], 0);
      if (at === 0) return "These 16 orders are laid out as an array of structs, packing two 32-byte records per 64-byte cache line. The query reads only the highlighted fields — click any field pill to toggle it.";
      if (at === 1) return `One 256-bit register holds the ${many} of ${lanes} orders, but because consecutive fields sit 32 bytes apart across ${lanes / 2} cache lines, a single vector load cannot fetch them.`;
      if (at === 2) return `Memory transfers whole 64-byte cache lines, forcing us to fetch all 8 lines for 16 orders${sum < 32 ? ` even though the query uses only ${sum} of every 32 bytes` : ""}.`;
      if (at === 3) return "Reorganising into a struct of arrays gives each field its own contiguous column — the transformation performed by `to_columns` in Task 6.";
      if (at === 4) return `Now the ${many} sit contiguously in memory, so a single vector load fills the register.`;
      return sum === 32 ? "Because this query touches every field, both layouts pull the same 8 cache lines." : `Now the query touches only ${sum / 4} of the 8 cache lines (${sum} bytes per order), leaving unused fields untouched in memory.`;
    }
    const layout = tools(ui).toggle("Layout", [["aos", "Array of structs"], ["soa", "Struct of arrays"]], "aos", (k) => { player.pause(); player.go(k === "soa" ? 5 : 2); });
    const player = new Player(fig, { frames: [2.6, 2, 2, 1.6, 1.6, 2].map((hold) => ({ hold })), interval: 1400, say, apply: (f, i, instant) => { at = i; draw(instant); } });
    board.pick((key) => { const f = +key.slice(1), next = used.slice(); next[f] ^= 1; if (next.some(Boolean)) used = next; player.pause(); draw(false); });
    player.playWhenVisible();
  });

  /* ------------------------------------------------ the width of a register */
  register("simd-width", (fig) => {
    // Three builds of the same source work on 32 values. The speeds are the measured times of the chapter, in ns for each value.
    const TARGET = [{ s: "x86-64", set: "SSE2", lanes: 4, does: ["cmpltps", "andps", "andnps", "orps"] }, { s: "x86-64-v3", set: "AVX2", lanes: 8, does: ["vminps"] }, { s: "x86-64-v4", set: "AVX-512", lanes: 16, does: ["vminps"] }];
    const TIME = { cache: [0.31, 0.067, 0.032], memory: [0.46, 0.43, 0.44] }, N = 32, STEPS = 40, W = 868, H = 340, X = (i) => 160 + 17 * i, Y = [82, 190, 298];
    const ui = frame(fig, { title: "One source across three SIMD register widths" });
    const board = new Board(ui, W, H, { min: 700 });
    let kind = "cache";
    const total = (r) => N * TIME[kind][r];
    function draw(step, instant) {
      const L = [], cache = kind === "cache", clock = (Math.max(...range(3, total)) * step) / STEPS;
      L.push({ k: "src", t: "text", x: X(0) - 8, y: 12, a: "start", s: cache ? "lo = simd::min(lo, simd::unchecked_load<simd::vec<float>>(x.subspan(i)));" : "Task 8 query over 32 of 4 million orders", c: cache ? "is-code" : "is-strong", f: 13 });
      TARGET.forEach((t, r) => {
        const round = t.lanes * TIME[kind][r], rounds = N / t.lanes, ended = clock >= total(r) - 1e-9, now = ended ? rounds : Math.floor(clock / round + 1e-9), part = clock / round - now, y = Y[r], spent = Math.min(clock, total(r));
        L.push({ k: `n${r}`, t: "text", x: 138, y: y - 8, a: "end", s: t.s, c: "is-code is-strong", f: 13.5 }, { k: `m${r}`, t: "text", x: 138, y: y + 11, a: "end", s: `${t.set}, ${t.lanes} lanes`, f: 12 });
        // The instructions of a round.
        if (cache) t.does.forEach((s, i) => { const on = step && !ended && Math.floor(part * t.does.length) === i; L.push({ k: `d${r}-${i}`, t: "cell", x: X(0) + 24 + 74 * i, y: y - 36, w: 68, h: 22, r: 7, s, f: 12, c: `is-mono ${on ? "is-cur is-f" : ""}`, g: 0, z: on ? 0.4 : 0.1 }); });
        L.push({ k: `c${r}`, t: "text", x: cache ? X(0) + 24 + 74 * t.does.length - 28 : X(0) - 8, y: y - 36, a: "start", s: `${cache ? "in each round, " : ""}${plural(rounds, "round")}`, f: 12 });
        for (let i = 0; i < N; i++) { const at = Math.floor(i / t.lanes), done = step > 0 && at < now, here = step > 0 && at === now; L.push({ k: `v${r}-${i}`, t: "cell", x: X(i), y, w: 14, h: 26, r: 4, c: done ? "is-ok is-f bd-flat" : here ? "is-cur bd-flat" : "bd-flat", o: done ? 0.9 : 1, g: 0, z: 0.15 }); }
        // The frames of the registers, and the one that works now.
        for (let q = 1; q < rounds; q++) L.push({ k: `s${r}-${q}`, t: "line", x: X(q * t.lanes) - 8.5, y: y - 18, x2: X(q * t.lanes) - 8.5, y2: y + 18, c: "is-axis" });
        const q = Math.min(now, rounds - 1);
        L.push({ k: `f${r}`, t: "area", x: X(q * t.lanes) - 10, y: y - 18, w: 17 * t.lanes + 3, h: 36, r: 7, c: "is-cur is-line", o: ended ? 0 : 1, g: ended ? 0 : 0.08, z: 0.4 });
        L.push({ k: `t${r}`, t: "text", x: 858, y: y - 7, a: "end", s: `${spent.toFixed(1)} ns`, c: `is-num${ended ? " is-ok" : ""}`, f: 20 }, { k: `u${r}`, t: "text", x: 858, y: y + 13, a: "end", s: `${TIME[kind][r]} ns per ${cache ? "value" : "order"}`, f: 12 });
      });
      board.draw(L, instant);
      board.follow(step ? (step < 12 ? W * 0.35 : W) : W * 0.3, instant);
      ui.setCaption(say(null, step));
    }
    function say(f, step) {
      if (kind === "memory") {
        if (step === 0) return "Here we run the query over 4 million orders. The working set spills out of cache, so all three builds stall on main memory.";
        return step < STEPS ? "Wider registers process more orders per iteration, yet wait correspondingly longer for memory to deliver them." : "All three targets converge to the same time per order: once memory bandwidth is the bottleneck, wider SIMD registers bring no gain.";
      }
      if (step === 0) return "Compiling the same C++ line for three targets gives `vec<float>` 4, 8, or 16 lanes; each frame shows one register's slice of the 32 floats, paced by measured timings.";
      if (step < STEPS) return "**AVX-512 clears all 32 floats in two iterations**, AVX2 takes four, and SSE2 needs eight iterations of four instructions each.";
      return "SSE2 has half the width of AVX2 yet takes 4.6× longer: to preserve IEEE semantics, GCC 16.2 avoids `minps` and synthesises the minimum from a compare-and-blend sequence.";
    }
    const player = new Player(fig, { frames: range(STEPS + 1, (i) => ({ hold: i ? 1 : 26 })), interval: 120, say, apply: (f, i, instant) => draw(i, instant) });
    tools(ui).toggle("Data", [["cache", "In cache"], ["memory", "In memory"]], kind, (k) => { kind = k; player.go(0, true); player.play(); });
    player.playWhenVisible();
  });
})();
