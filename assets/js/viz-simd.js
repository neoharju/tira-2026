/* Figures for Part V, chapter 34: shuffles in a half and permutes across the
   halves, a table of 16 entries in a register (the count of 1 bits), the
   decoder of hexadecimal text, the masks of AVX-512 with compress and expand,
   a gather from a dictionary, the two layouts of a table, and the width of a
   std::simd register.
   The small examples run the steps of the chapter's C++ code on a few lanes;
   the times are the measurements that the chapter gives.
   Part V pages load this file after viz-perf.js (the `viz` list in _config.yml). */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Player, CodePanel, frame, h, s } = V;

  /* -------------------------------------------------------------- helpers */
  function toolbar(ui) {
    const tools = h("div", { class: "viz-tools" });
    ui.main.after(tools);
    return tools;
  }
  function button(tools, text, onClick, cls = "") {
    const b = h("button", { type: "button", class: `viz-btn is-text ${cls}`, text });
    b.addEventListener("click", onClick);
    tools.appendChild(b);
    return b;
  }
  function toggle(tools, name, options, value, onChange) {
    const group = h("span", { class: "ix-ctl is-wrap" });
    tools.appendChild(group);
    if (name) group.appendChild(h("span", { class: "viz-label", text: name }));
    const buttons = options.map(([key, text]) => {
      const b = h("button", { type: "button", class: "viz-btn is-text", text, "aria-pressed": String(key === value) });
      b.addEventListener("click", () => {
        buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        onChange(key);
      });
      group.appendChild(b);
      return b;
    });
    return buttons;
  }
  function rng(seed) {  // mulberry32: the same numbers on every visit
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const fx = (v) => (+v).toFixed(1);
  const seg = (g, x1, y1, x2, y2, cls) => s("line", { x1: fx(x1), y1: fx(y1), x2: fx(x2), y2: fx(y2), class: cls }, g);
  const label = (g, x, y, text, cls = "st-lbl", anchor = "middle") => {
    const t = s("text", { x: fx(x), y: fx(y), class: cls, "text-anchor": anchor }, g);
    t.textContent = text;
    return t;
  };
  const rect = (g, x, y, w, hh, cls, rx = 4) => s("rect", { x: fx(x), y: fx(y), width: fx(Math.max(0, w)), height: fx(Math.max(0, hh)), rx, class: cls }, g);
  // A drawing that keeps a readable size: on a narrow screen it scrolls sideways.
  const chart = (parent, W, H, minWidth = 540) => {
    const wrap = h("div", { class: "st-scroll" });
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "st-svg pf-chart", role: "img", "aria-hidden": "true" });
    svg.style.minWidth = `${minWidth}px`;
    wrap.appendChild(svg);
    parent.appendChild(wrap);
    return svg;
  };
  const stats = (pairs) => h("div", { class: "en-stats" }, ...pairs.map(([k, v, cls]) => h("span", {}, k, h("b", { class: cls || "", text: String(v) }))));
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const hex1 = (v) => v.toString(16).toUpperCase();
  const hex2 = (v) => v.toString(16).toUpperCase().padStart(2, "0");
  const popcount = (v) => { let c = 0; for (; v; v &= v - 1) c++; return c; };

  // Rows of lanes: a name, and one cell for each lane (or for each `span` lanes).
  function lanesGrid(lanes, { name = "7.6rem", min = "2.1rem", half = 0 } = {}) {
    const grid = h("div", { class: "sd-grid" });
    grid.style.setProperty("--sd-lanes", lanes);
    grid.style.setProperty("--sd-name", name);
    grid.style.setProperty("--sd-min", min);
    const row = (title, values, { cls = "", cell = null, span = 1 } = {}) => {
      const r = h("div", { class: `sd-row ${cls}` }, h("span", { class: "sd-name", text: title }));
      values.forEach((v, i) => {
        const c = h("span", { class: `sd-cell ${(cell && cell(i, v)) || ""}${half && i && (i * span) % half === 0 ? " is-half" : ""}`, text: v == null ? "" : String(v) });
        if (span > 1) c.style.gridColumn = `span ${span}`;
        r.appendChild(c);
      });
      grid.appendChild(r);
      return r;
    };
    return { grid, row, clear: () => { grid.textContent = ""; } };
  }

  /* ================================== in a half, and across the halves */
  register("shuffle-lanes", (fig) => {
    const SRC = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const PATTERN = {
      reverse: { name: "Opposite sequence", inHalf: (l) => 3 - l, any: (l) => 7 - l },
      rotate: { name: "Rotate by one lane", inHalf: (l) => (l + 1) % 4, any: (l) => (l + 1) % 8 },
      copy: { name: "Copy lane 0", inHalf: () => 0, any: () => 0 },
    };
    let op = "epi32", pat = "reverse";
    const ui = frame(fig, { title: "A shuffle in each half, and a permute across the halves", kicker: "Try it" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 222;
    const svg = chart(ui.stage, W, H, 500);
    const tools = toolbar(ui);
    toggle(tools, "Instruction", [["epi32", "shuffle_epi32"], ["perm", "permutevar8x32"]], op, (k) => { op = k; draw(); });
    toggle(tools, "Pattern", Object.entries(PATTERN).map(([k, v]) => [k, v.name]), pat, (k) => { pat = k; draw(); });
    const CW = 46, X = (l) => 136 + l * 56 + (l >= 4 ? 30 : 0);
    function draw() {
      const P = PATTERN[pat];
      // The result lane l takes the source lane from[l].
      const from = SRC.map((_, l) => (op === "epi32" ? Math.floor(l / 4) * 4 + P.inHalf(l % 4) : P.any(l)));
      svg.textContent = "";
      rect(svg, X(0) - 10, 22, 4 * 56 + 10, 190, "sd-half", 10);
      rect(svg, X(4) - 10, 22, 4 * 56 + 10, 190, "sd-half", 10);
      label(svg, (X(0) + X(3) + CW) / 2, 11, "low half: 128 bits", "st-tick");
      label(svg, (X(4) + X(7) + CW) / 2, 11, "high half: 128 bits", "st-tick");
      label(svg, 116, 50, "source a", "st-lbl", "end");
      label(svg, 116, 162, "result", "st-lbl", "end");
      label(svg, 116, 196, op === "epi32" ? "index in the half" : "index", "st-tick", "end");
      from.forEach((f, l) => {
        const crosses = (f < 4) !== (l < 4);
        seg(svg, X(f) + CW / 2, 66, X(l) + CW / 2, 146, `sd-wire ${f < 4 ? "is-lo" : "is-hi"}${crosses ? " is-cross" : ""}`);
      });
      SRC.forEach((name, l) => {
        rect(svg, X(l), 34, CW, 32, `sd-lane ${l < 4 ? "is-lo" : "is-hi"}`, 7);
        label(svg, X(l) + CW / 2, 50, name, "sd-lanelbl");
        rect(svg, X(l), 146, CW, 32, `sd-lane ${from[l] < 4 ? "is-lo" : "is-hi"}`, 7);
        label(svg, X(l) + CW / 2, 162, SRC[from[l]], "sd-lanelbl");
        label(svg, X(l) + CW / 2, 196, String(op === "epi32" ? from[l] % 4 : from[l]), "st-tick");
      });
      const result = `${from.slice(0, 4).map((f) => SRC[f]).join(" ")} | ${from.slice(4).map((f) => SRC[f]).join(" ")}`;
      if (op === "epi32") {
        const imm = [0, 1, 2, 3].reduce((a, l) => a | (P.inHalf(l) << (2 * l)), 0);
        ui.setCaption(`\`_mm256_shuffle_epi32(a, 0x${hex2(imm)})\`: the pattern is 2 bits for each lane, and each half uses it for its own 4 lanes. **No line crosses the middle.** The result is ${result}${pat === "reverse" ? ": two halves in the opposite sequence, not the register in the opposite sequence" : ""}. Latency: 1 cycle, and 2 of these shuffles start in a cycle.`);
      } else {
        ui.setCaption(`\`_mm256_permutevar8x32_epi32(a, idx)\` with idx = ${from.join(", ")}: each lane can take any lane, so the lines cross the middle (the dashed lines). The result is ${result}. Latency: 3 cycles, and only 1 of these permutes starts in a cycle, on port 5.`);
      }
    }
    draw();
  });

  /* ============================== a table of 16 entries: the 1 bits */
  register("pshufb-popcount", (fig) => {
    const TABLE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
    const CODE = `const __m256i low  = _mm256_and_si256(v, low_mask);
const __m256i high = _mm256_and_si256(_mm256_srli_epi16(v, 4), low_mask);
const __m256i a = _mm256_shuffle_epi8(table, low);
const __m256i b = _mm256_shuffle_epi8(table, high);
const __m256i bits = _mm256_add_epi8(a, b);
total = _mm256_add_epi64(total, _mm256_sad_epu8(bits, zero));`;
    const rand = rng(34);
    let rows, used;
    const ui = frame(fig, { title: "The 1 bits of 8 bytes, with a table of 16 entries", kicker: "Animation", split: true });
    ui.stage.classList.add("is-plain");
    const table = lanesGrid(16, { min: "1.55rem" });
    const lanes = lanesGrid(8);
    ui.stage.append(table.grid, h("div", { class: "sd-space" }), lanes.grid);
    const code = new CodePanel(ui.side, CODE, "c++");
    function make() {
      const bytes = Array.from({ length: 8 }, () => Math.floor(rand() * 256));
      const low = bytes.map((b) => b & 15), high = bytes.map((b) => b >> 4);
      const a = low.map((x) => TABLE[x]), b = high.map((x) => TABLE[x]);
      const sum = a.map((x, i) => x + b[i]);
      const total = sum.reduce((x, y) => x + y, 0);
      rows = [
        ["bytes v", bytes.map(hex2)], ["low = v & 0x0F", low.map(hex1)], ["high = v >> 4", high.map(hex1)],
        ["table[low]", a], ["table[high]", b], ["1 bits of the byte", sum], ["sad: their sum", [total]],
      ];
      used = [null, null, null, new Set(low), new Set(high), null, null];
      const i = bytes.findIndex((x) => x > 15 && (x & 15) > 1);
      const ex = i < 0 ? 0 : i;
      return [
        { cap: "Eight of the 32 bytes of a register, as two hexadecimal digits each. One digit is 4 bits. The table has the number of 1 bits for each value of 4 bits.", line: [] },
        { cap: `The low 4 bits of each byte: the second digit. For \`${hex2(bytes[ex])}\` that is \`${hex1(low[ex])}\`.`, line: [1] },
        { cap: `The high 4 bits: the first digit. AVX2 has no shift for bytes, so the code shifts lanes of 16 bits and removes the bits of the neighbour with the same mask.`, line: [2] },
        { cap: `\`_mm256_shuffle_epi8(table, low)\` takes the table entry for each low digit: 32 lookups in one instruction. For the digit \`${hex1(low[ex])}\` the entry is ${a[ex]}.`, line: [3] },
        { cap: `The same lookup for the high digits. For the digit \`${hex1(high[ex])}\` the entry is ${b[ex]}.`, line: [4] },
        { cap: `The sum of the two lookups is the number of 1 bits of each byte: \`${hex2(bytes[ex])}\` has ${a[ex]} + ${b[ex]} = ${sum[ex]}.`, line: [5] },
        { cap: `\`_mm256_sad_epu8\` adds each 8 bytes into one number of 64 bits: these 8 bytes have **${total}** bits that are 1. The register has 4 such numbers.`, line: [6] },
      ];
    }
    function draw(k) {
      table.clear();
      table.row("4 bits", TABLE.map((_, i) => hex1(i)), { cls: "is-head" });
      table.row("table", TABLE, { cls: "is-const", cell: (i) => (used[k] && used[k].has(i) ? "is-hl" : "") });
      lanes.clear();
      rows.slice(0, k + 1).forEach(([name, vals], r) => lanes.row(name, vals, { cls: r === k && k ? "is-new" : "", span: vals.length === 1 ? 8 : 1 }));
    }
    const player = new Player(fig, { frames: make(), interval: 2600, apply: (f, i) => { draw(i); code.set(f.line); ui.setCaption(f.cap); } });
    button(toolbar(ui), "New bytes", () => player.setFrames(make()));
  });

  /* ============================================== hexadecimal text */
  register("hex-decode", (fig) => {
    const START = "4a6F3d2B7e00C9f1", WRONG = "4a6F3d2Bxe00C9f1";
    const HIGH_CLASS = [0, 0, 0, 1, 2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0];  // bit 0: a digit is possible, bit 1: a letter
    const LOW_CLASS = [1, 3, 3, 3, 3, 3, 3, 1, 1, 1, 0, 0, 0, 0, 0, 0];
    const PLUS9 = [0, 0, 0, 0, 9, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const SAYS = ["–", "D", "L", "D L"];
    const ui = frame(fig, { title: "Decode 16 characters of hexadecimal text", kicker: "Try it" });
    ui.stage.classList.add("is-plain");
    const lanes = lanesGrid(16, { name: "6.4rem", min: "1.8rem" });
    ui.stage.appendChild(lanes.grid);
    const tools = toolbar(ui);
    const input = h("input", { type: "text", class: "viz-input sd-text", value: START, maxlength: 16, spellcheck: "false", autocomplete: "off", "aria-label": "Hexadecimal text, at most 16 characters" });
    tools.append(h("span", { class: "ix-ctl" }, h("span", { class: "viz-label", text: "Text" }), input));
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => e.stopPropagation());
    button(tools, "A wrong character", () => { input.value = WRONG; draw(); });
    button(tools, "Reset", () => { input.value = START; draw(); });
    function draw() {
      const text = Array.from(input.value).slice(0, 16);
      const ch = Array.from({ length: 16 }, (_, i) => {
        if (i >= text.length) return null;
        const code = text[i].codePointAt(0);
        if (code > 127) return { c: text[i], code: null, valid: false };
        const high = code >> 4, low = code & 15;
        return { c: text[i] === " " ? "␣" : text[i], code, high, low, plus: PLUS9[high], value: (low + PLUS9[high]) & 15, hs: HIGH_CLASS[high], ls: LOW_CLASS[low], valid: (HIGH_CLASS[high] & LOW_CLASS[low]) !== 0 };
      });
      const of = (f) => ch.map((x) => (x && x.code != null ? f(x) : x ? "?" : null));
      const empty = (i) => (ch[i] ? "" : "is-ghost");
      lanes.clear();
      lanes.row("character", ch.map((x) => (x ? x.c : null)), { cell: (i) => (ch[i] ? (ch[i].valid ? "is-hl" : "is-bad") : "is-ghost") });
      lanes.row("code", of((x) => hex2(x.code)), { cell: empty });
      lanes.row("high 4 bits", of((x) => hex1(x.high)), { cell: empty });
      lanes.row("low 4 bits", of((x) => hex1(x.low)), { cell: empty });
      lanes.row("plus9[high]", of((x) => x.plus), { cls: "is-const", cell: empty });
      lanes.row("value", of((x) => x.value), { cell: empty });
      lanes.row("high says", of((x) => SAYS[x.hs]), { cls: "is-const", cell: empty });
      lanes.row("low says", of((x) => SAYS[x.ls]), { cls: "is-const", cell: empty });
      lanes.row("valid", ch.map((x) => (x ? (x.valid ? "✓" : "✗") : null)), { cell: (i) => (ch[i] ? (ch[i].valid ? "is-on" : "is-bad") : "is-ghost") });
      const pairs = Array.from({ length: 8 }, (_, k) => {
        const a = ch[2 * k], b = ch[2 * k + 1];
        if (!a) return null;
        if (!b) return "…";
        return a.valid && b.valid ? hex2(16 * a.value + b.value) : "✗";
      });
      lanes.row("byte", pairs, { span: 2, cell: (k, v) => (v == null ? "is-ghost" : v === "✗" ? "is-bad" : v === "…" ? "is-off" : "is-on") });
      const bad = ch.findIndex((x) => x && !x.valid);
      const note = " D: a digit is possible. L: a letter is possible. A character is valid if the two answers have a letter in common.";
      if (!text.length) ui.setCaption("Type some hexadecimal text: the digits 0 to 9 and the letters a to f or A to F.");
      else if (bad >= 0) ui.setCaption(`The character \`${ch[bad].c}\` at position ${bad} is not a hexadecimal digit${ch[bad].code == null ? "" : `: its high 4 bits say “${SAYS[ch[bad].hs]}” and its low 4 bits say “${SAYS[ch[bad].ls]}”`}. The loop does not stop. It remembers the answer, and at the end the function returns **false**.${note}`);
      else if (text.length % 2) ui.setCaption(`${plural(text.length, "character")}: a text with an odd number of characters has the wrong size, and the function returns **false** before it reads a character.`);
      else ui.setCaption(`All ${text.length} characters are valid: the function returns **true**, and the ${plural(text.length / 2, "byte")} ${text.length > 2 ? "are" : "is"} \`${pairs.filter((x) => x != null).join(" ")}\`. A byte is 16 × the first value + the second value.${note}`);
    }
    draw();
  });

  /* ======================================= masks: compress and expand */
  register("mask-compress", (fig, { mode }) => {
    const expand = mode === "expand";
    const FIRST = 30, LAST = 70, NULL = -1;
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
    const rand = rng(expand ? 344 : 343);
    let rows;
    const ui = frame(fig, {
      title: expand ? "Expand: values go back to the lanes of their rows" : `A filter with compress: keep the values v with ${FIRST} ≤ v < ${LAST}`,
      kicker: "Animation", split: true,
    });
    ui.stage.classList.add("is-plain");
    const lanes = lanesGrid(16, { name: "8.2rem", min: "1.85rem" });
    ui.stage.appendChild(lanes.grid);
    const code = new CodePanel(ui.side, CODE, "c++");
    const bit = (on) => (on ? "is-on" : "is-off");
    function make() {
      if (expand) {
        const valid = Array.from({ length: 16 }, () => rand() < 0.6);
        const ones = valid.filter(Boolean).length;
        const dense = Array.from({ length: 16 }, () => 10 + Math.floor(rand() * 90));
        let next = 0;
        const out = valid.map((on) => (on ? dense[next++] : NULL));
        rows = [
          ["values + next", dense, (i) => (i < ones ? "is-hl" : "is-off")],
          ["bits of the rows", valid.map((on) => (on ? 1 : 0)), (i) => bit(valid[i])],
          ["expand", out, (i) => (valid[i] ? "is-hl" : "is-off")],
        ];
        return [
          { show: 1, cap: `The dense array has only the values that exist. The rows of this round have ${ones} values (yellow). The values after them belong to later rows.`, line: [] },
          { show: 2, cap: `The bitmap has one bit for each row: 1 if the row has a value. Two bytes of the bitmap are the mask of 16 rows. Here ${ones} bits are 1.`, line: [1] },
          { show: 3, cap: `\`expandloadu\` reads ${ones} values, not 16, and puts them into the lanes whose bit is 1, in their sequence. The other lanes get the null value (${NULL}). One store writes the 16 rows.`, line: [2, 3] },
          { show: 3, same: true, cap: `\`next\` moves on by ${ones}, the number of 1 bits. The next round reads the dense array from there. No branch depends on the bits.`, line: [4] },
        ];
      }
      const v = Array.from({ length: 16 }, () => Math.floor(rand() * 100));
      const ge = v.map((x) => x >= FIRST), keep = v.map((x) => x >= FIRST && x < LAST);
      const kept = v.filter((_, i) => keep[i]);
      const packed = Array.from({ length: 16 }, (_, i) => (i < kept.length ? kept[i] : 0));
      rows = [
        ["v", v, (i) => (keep[i] ? "is-hl" : "")],
        [`${FIRST} ≤ v`, ge.map((on) => (on ? 1 : 0)), (i) => bit(ge[i])],
        [`keep: and v < ${LAST}`, keep.map((on) => (on ? 1 : 0)), (i) => bit(keep[i])],
        ["compress(keep, v)", packed, (i) => (i < kept.length ? "is-hl" : "is-off")],
        ["stored at out + k", packed, (i) => (i < kept.length ? "is-on" : "is-off")],
      ];
      return [
        { show: 1, cap: `A register of 16 values. The filter keeps the values from ${FIRST} to ${LAST - 1} (yellow).`, line: [1] },
        { show: 2, cap: `A compare of AVX-512 gives a **mask**: one bit for each lane. Here: is the value at least ${FIRST}?`, line: [2] },
        { show: 3, cap: `The second compare takes the first mask as its input: a bit is 1 only if the two tests are true. ${plural(kept.length, "value")} pass.`, line: [3] },
        { show: 4, cap: `\`compress\` moves the lanes whose bit is 1 to the low lanes, in their sequence, without gaps. The other lanes are 0.`, line: [4] },
        { show: 5, cap: `The store writes all 16 lanes at \`out + k\`. Then \`k\` moves on by ${kept.length}, the number of 1 bits: the next round writes over the ${16 - kept.length} zeros. So \`out\` needs room for 16 values more.`, line: [5, 6] },
      ];
    }
    function draw(f) {
      lanes.clear();
      lanes.row("lane", Array.from({ length: 16 }, (_, i) => i), { cls: "is-head" });
      rows.slice(0, f.show).forEach(([name, vals, cell], r) => lanes.row(name, vals, { cell, cls: r === f.show - 1 && f.show > 1 && !f.same ? "is-new" : "" }));
    }
    const player = new Player(fig, { frames: make(), interval: 2800, apply: (f) => { draw(f); code.set(f.line); ui.setCaption(f.cap); } });
    button(toolbar(ui), "New values", () => player.setFrames(make()));
  });

  /* ========================================= a gather from a dictionary */
  register("gather-dict", (fig) => {
    const PRICE = [4.5, 12, 7, 30, 2.5, 9, 15, 1.5, 22, 6, 11, 3, 18, 8, 25, 5];
    const QTY = [2, 1, 4, 1, 3, 2, 1, 6];
    const CODES = { good: [3, 9, 0, 15, 3, 7, 12, 1], bad: [3, 9, 0, 15, 3, 200, 12, 1] };
    const CODE = `const __m256i idx = _mm256_loadu_si256((const __m256i*)(codes + i));
const __m256i below = _mm256_cmpgt_epi32(vlimit, _mm256_xor_si256(idx, flip));
if (_mm256_movemask_epi8(below) != -1) { /* a wrong code: one row at a time */ }
const __m256 p = _mm256_i32gather_ps(price, idx, 4);
const __m256 q = _mm256_loadu_ps(quantity + i);
_mm256_storeu_ps(out + i, _mm256_mul_ps(p, q));`;
    let kind = "good", rows, used;
    const ui = frame(fig, { title: "Prices from a dictionary of 16 entries, 8 rows in one round", kicker: "Animation", split: true });
    ui.stage.classList.add("is-plain");
    const dict = lanesGrid(16, { min: "1.9rem" });
    const lanes = lanesGrid(8);
    ui.stage.append(dict.grid, h("div", { class: "sd-space" }), lanes.grid);
    const code = new CodePanel(ui.side, CODE, "c++");
    function make() {
      const codes = CODES[kind];
      const ok = codes.map((c) => c < PRICE.length);
      const p = codes.map((c) => PRICE[c]);
      rows = [
        ["codes", codes, (i) => (ok[i] ? "" : "is-bad")],
        ["code < 16", ok.map((x) => (x ? "✓" : "✗")), (i) => (ok[i] ? "is-on" : "is-bad")],
        ["gather: price[code]", p, () => "is-hl"],
        ["quantity", QTY, () => ""],
        ["out = price × quantity", p.map((x, i) => x * QTY[i]), () => "is-on"],
      ];
      const first = [
        { show: 1, cap: "The column has a small code for each row. The prices are in the dictionary, one time for each product.", line: [1], use: false },
        { show: 2, cap: kind === "good"
          ? "The codes come from a file, so they are input. Before the gather uses them, one compare checks all 8: each code must be below the size of the dictionary."
          : "One code is 200, but the dictionary has 16 entries. The compare finds it: the bit of lane 5 is 0.", line: [2, 3], use: false },
      ];
      if (kind === "bad") {
        return first.concat([{ show: 2, cap: `The function handles these 8 rows one at a time, finds the wrong code, and returns **false**. Without the check, the gather reads the 4 bytes that are ${4 * 200} bytes after the start of the dictionary: ${4 * 200 - 4 * PRICE.length} bytes after its end. The result is some other data of the program.`, line: [3], use: false }]);
      }
      used = new Set(codes);
      return first.concat([
        { show: 3, cap: "The gather loads 8 prices from 8 places of the dictionary (yellow) into one register. It is one instruction, but the core does 8 loads.", line: [4], use: true },
        { show: 4, cap: "The quantities are a normal column: one load gives 8 of them.", line: [5], use: true },
        { show: 5, cap: "One multiplication and one store complete 8 rows. The gather itself is not faster than 8 scalar loads. The gain comes from the SIMD work around it.", line: [6], use: true },
      ]);
    }
    function draw(f) {
      dict.clear();
      dict.row("index", PRICE.map((_, i) => i), { cls: "is-head" });
      dict.row("price", PRICE, { cls: "is-const", cell: (i) => (f.use && used.has(i) ? "is-hl" : "") });
      lanes.clear();
      lanes.row("lane", QTY.map((_, i) => i), { cls: "is-head" });
      rows.slice(0, f.show).forEach(([name, vals, cell]) => lanes.row(name, vals, { cell }));
    }
    const player = new Player(fig, { frames: make(), interval: 2800, apply: (f) => { draw(f); code.set(f.line); ui.setCaption(f.cap); } });
    toggle(toolbar(ui), "Codes", [["good", "All correct"], ["bad", "One wrong code"]], kind, (k) => { kind = k; player.setFrames(make()); });
  });

  /* =============================== an array of structs, or columns */
  register("record-layout", (fig) => {
    const FIELDS = [["day", 4, "day"], ["quantity", 4, "qty"], ["amount", 4, "amt"], ["customer", 4, "none"], ["id", 8, "none"], ["address", 8, "none"]];
    let layout = "aos";
    const ui = frame(fig, { title: "The memory that a query on three fields must load", kicker: "Compare" });
    ui.stage.classList.add("is-plain");
    const W = 640, B = 8, X0 = 112, LH = 22;
    const svg = chart(ui.stage, W, 150, 540);
    const legend = h("div", { class: "pf-legend" },
      h("span", { class: "sd-key is-day", text: "day" }), h("span", { class: "sd-key is-qty", text: "quantity" }), h("span", { class: "sd-key is-amt", text: "amount" }),
      h("span", { class: "sd-key is-none", text: "fields that the query does not use" }));
    const numbers = h("div", {});
    ui.stage.append(legend, numbers);
    toggle(toolbar(ui), "Layout", [["aos", "Array of structs"], ["soa", "Struct of arrays (columns)"]], layout, (k) => { layout = k; draw(); });
    const line = (y, name, cls, mark) => {  // one cache line: 64 bytes; cls(byte) gives the class of a byte, mark(byte) is true where a field starts
      label(svg, X0 - 10, y + LH / 2, name, "st-tick", "end");
      for (let b = 0; b < 64; b++) rect(svg, X0 + b * B + (mark(b) ? 1 : 0), y, B - (mark(b) ? 1 : 0), LH, `sd-byte is-${cls(b)}`, 0);
    };
    function draw() {
      svg.textContent = "";
      label(svg, X0 + 64 * B, 10, "one row of the drawing: a cache line of 64 bytes", "st-tick", "end");
      if (layout === "aos") {
        const kind = [], start = new Set();
        let at = 0;
        for (const [, size, cls] of FIELDS) { start.add(at); for (let k = 0; k < size; k++) kind.push(cls); at += size; }
        const H = 34 + 4 * (LH + 12);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        for (let ln = 0; ln < 4; ln++) {
          const y = 34 + ln * (LH + 12);
          line(y, `orders ${2 * ln} and ${2 * ln + 1}`, (b) => kind[b % 32], (b) => start.has(b % 32));
          seg(svg, X0 + 32 * B, y - 3, X0 + 32 * B, y + LH + 3, "sd-split");
        }
        rect(svg, X0 - 1, 33, 32 * B + 1, LH + 2, "sd-reg", 3);
        label(svg, X0 + 16 * B, 26, "one order: 32 bytes", "st-tick");
        numbers.textContent = "";
        numbers.append(stats([["bytes that the memory delivers for each order", 32], ["bytes that the query uses", 12], ["measured, 4 million orders", "5.20 ns for each order", "is-bad"]]));
        ui.setCaption("`struct Order` is 32 bytes, and a cache line holds 2 orders. The query uses the first 12 bytes of each order, but the memory must deliver all 64 bytes of each line. And the 8 days that a register needs are 32 bytes away from each other.");
      } else {
        const H = 34 + 3 * (LH + 12);
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        [["day", "day"], ["quantity", "qty"], ["amount", "amt"]].forEach(([name, cls], k) => {
          const y = 34 + k * (LH + 12);
          line(y, `${name}, orders 0 to 15`, () => cls, (b) => b % 4 === 0);
          rect(svg, X0 - 1, y - 1, 32 * B + 1, LH + 2, "sd-reg", 3);
        });
        label(svg, X0 + 16 * B, 26, "one AVX2 register: 8 values", "st-tick");
        numbers.textContent = "";
        numbers.append(stats([["bytes that the memory delivers for each order", 12], ["bytes that the query uses", 12], ["measured, 4 million orders", "0.41 ns for each order", "is-ok"]]));
        ui.setCaption("Each field is an array of its own. A cache line holds one field of 16 orders, and each byte that the memory delivers is a byte that the query uses. One load gives a register 8 days, the next one 8 quantities.");
      }
    }
    draw();
  });

  /* ======================================= the width of a register */
  register("simd-width", (fig) => {
    const TARGET = {
      v1: { name: "-march=x86-64", set: "SSE2", lanes: 4, makes: "cmpltps, andps, andnps, orps (128 bits)", ns: "0.31" },
      v3: { name: "-march=x86-64-v3", set: "AVX2", lanes: 8, makes: "vminps (256 bits)", ns: "0.067" },
      v4: { name: "-march=x86-64-v4", set: "AVX-512", lanes: 16, makes: "vminps (512 bits)", ns: "0.032" },
    };
    let target = "v3";
    const ui = frame(fig, { title: "One source, three widths of a register", kicker: "Measured" });
    ui.stage.classList.add("is-plain");
    const W = 640, N = 32, CW = 17, X0 = 48;
    const svg = chart(ui.stage, W, 96, 520);
    const source = h("pre", { class: "sd-source" }, h("code", { text: "using V = std::simd::vec<float>;\nlo = std::simd::min(lo, std::simd::unchecked_load<V>(x.subspan(i)));" }));
    const numbers = h("div", {});
    ui.stage.append(source, numbers);
    toggle(toolbar(ui), "Target", Object.entries(TARGET).map(([k, v]) => [k, `${v.name} (${v.set})`]), target, (k) => { target = k; draw(); });
    function draw() {
      const t = TARGET[target];
      svg.textContent = "";
      label(svg, X0, 12, "an array of 32 floats, and the values that one register loads in a round", "st-tick", "start");
      for (let i = 0; i < N; i++) rect(svg, X0 + i * CW + 1, 42, CW - 2, 22, `sd-lane ${Math.floor(i / t.lanes) % 2 ? "is-hi" : "is-lo"}`, 3);
      for (let r = 0; r < N / t.lanes; r++) {
        rect(svg, X0 + r * t.lanes * CW - 1, 38, t.lanes * CW + 2, 30, "sd-reg", 5);
        label(svg, X0 + (r + 0.5) * t.lanes * CW, 82, t.lanes > 4 ? `round ${r + 1}` : String(r + 1), "st-tick");
      }
      label(svg, X0 - 8, 53, "x", "st-lbl", "end");
      numbers.textContent = "";
      numbers.append(stats([["lanes of a vec<float>", t.lanes], ["rounds for 32 floats", N / t.lanes], ["GCC 16.2 makes", t.makes], ["measured", `${t.ns} ns for each value`, target === "v1" ? "" : "is-ok"]]));
      ui.setCaption(target === "v1"
        ? "The oldest target has registers of 128 bits: 4 floats, and 8 rounds for the array. GCC 16.2 does not use the instruction `minps` here. It builds the minimum from a compare and a select, so this build is more than 2 times slower than the next one."
        : target === "v3"
          ? "With AVX2, the same two lines of source give registers of 8 floats, 4 rounds, and one `vminps` for each load. The source did not change."
          : "With AVX-512, a `vec<float>` has 16 lanes: 2 rounds. For data in the cache this is two times faster than AVX2. For data that waits for memory, the three targets have the same speed.");
    }
    draw();
  });
})();
