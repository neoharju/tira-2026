/* Figures for Part IV (pages and hash tables): chapters 27 and 28. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame, reduced, CodePanel, onPaper } = V;
  const { Board, Points, Lines, tools, facts, chart, bracket, ramp, rng, shuffle, range, comma, plural, onView, story } = V.kit;

  // The kinds of things, without the red one: red means that something is wrong.
  const HUES = ["is-c0", "is-c1", "is-c2", "is-c3", "is-c6", "is-c5", "is-c7"], hue = (i) => HUES[i % HUES.length];

  // The mixing hash of hash.hpp and sketch.hpp: the finalizer of MurmurHash3. It works on 64 bits, so the numbers are BigInts.
  const U64 = (x) => BigInt.asUintN(64, x);
  function mix(x) {
    x ^= x >> 33n;
    x = U64(x * 0xff51afd7ed558ccdn);
    x ^= x >> 33n;
    x = U64(x * 0xc4ceb9fe1a85ec53n);
    return x ^ (x >> 33n);
  }
  const low = (h) => Number(h & 0xffffffffn), high = (h) => Number(h >> 32n);

  /* --------------------------------------------- 27: a page with two ends */
  register("slotted-page", (fig) => {
    // The rules of `SlottedPage` in page.hpp, for a page of 256 bytes instead of 4096.
    const PAGE = 256, HEAD = 8, SLOT = 4, W = 866, H = 322, PX = 3.2, X0 = (W - PAGE * PX) / 2, Y = 156, BH = 56, LOW = Y + BH, YB = 290;
    const at = (byte) => X0 + byte * PX, slotX = (i) => at(HEAD + SLOT * i + SLOT / 2), begin = (p) => HEAD + SLOT * p.slots.length, gap = (p) => p.end - begin(p);
    const junk = (p) => p.junk.reduce((s, q) => s + q.len, 0), free = (p) => p.slots.findIndex((s) => !s), need = (p, len) => len + (free(p) < 0 ? SLOT : 0);
    const copy = (p) => ({ slots: [...p.slots], end: p.end, junk: [...p.junk] });
    // Moves the records together at the end of the page. Their order there and their slots stay the same.
    function compact(p) {
      let end = PAGE;
      p.slots.map((s, i) => [s, i]).filter(([s]) => s).sort((a, b) => b[0].off - a[0].off).forEach(([s, i]) => { end -= s.len; p.slots[i] = { ...s, off: end }; });
      return { slots: p.slots, end, junk: [] };
    }
    // Puts a record just before the others, into the smallest free slot or into a new one.
    function put(p, len, id) {
      const slot = free(p) < 0 ? p.slots.length : free(p), q = copy(p);
      q.end -= len;
      q.slots[slot] = { off: q.end, len, id };
      return [q, slot];
    }
    const room = (p, len) => (need(p, len) <= gap(p) ? "fits" : need(p, len) <= gap(p) + junk(p) ? "fits after compacting" : "doesn't fit");
    let ids = 0, size = null;
    const ui = frame(fig, { title: "A slotted page of 256 bytes" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function draw(f, instant) {
      const { page: p, next } = f, n = p.slots.length, list = [], fit = room(p, next.len), left = at(begin(p)), right = at(p.end), full = right - left < 104;
      // When the page compacts, the records slide one after another, from the right.
      const order = p.slots.filter((s) => s).sort((a, b) => b.off - a.off), slide = (s) => (f.old ? { delay: 0.14 * order.indexOf(s), time: 0.7, ease: "io" } : {}), last = f.old ? slide(order[order.length - 1]) : {};
      list.push({ k: "title", t: "text", x: X0 - 7, y: 18, s: "page 7", a: "start", c: "is-strong", f: 14 }, { k: "bytes", t: "text", x: X0 + 48, y: 18, s: `${PAGE} bytes`, a: "start", f: 12.5 });
      list.push({ k: "page", t: "area", x: X0 - 7, y: Y - 7, w: PAGE * PX + 14, h: BH + 14, r: 13 }, { k: "head", t: "cell", x: at(HEAD / 2), y: Y + BH / 2, w: HEAD * PX - 3, h: BH - 4, r: 6, c: "is-c7 bd-flat", g: 0 });
      list.push({ k: "header", t: "text", x: X0 - 7, y: Y - 18, s: "header", a: "start" }, ...bracket("sb", at(HEAD) + 1, left - 1, LOW + 16, null, { up: false }), { k: "sl", t: "text", x: left + 8, y: LOW + 17, s: "slots", a: "start" });
      list.push({ k: "gap", t: "text", x: (left + right) / 2, y: Y + BH / 2, s: `${gap(p)} bytes free`, c: "is-strong", f: 14, o: full ? 0 : 1, ...(f.old ? { ...last, from: gap(f.old) } : {}) });
      for (const q of p.junk) list.push({ k: `j${q.id}`, t: "cell", x: at(q.off + q.len / 2), y: Y + BH / 2, w: q.len * PX - 3, h: BH - 6, r: 7, c: "is-ghost bd-flat", s: q.len * PX > 62 ? "garbage" : "" });
      // An arc goes from each slot to the start of its record.
      p.slots.forEach((s, i) => {
        const x = slotX(i), now = f.slot === i, x2 = s ? at(s.off) + 9 : 0;
        if (s) list.push({ k: `a${s.id}`, t: "line", x, y: Y + 1, x2, y2: Y + 4, q: [(x + x2) / 2, Y - 0.35 * (x2 - x) - 14], head: 8, c: `${hue(i)} ${now ? "is-bold" : ""}`, g: now ? 0.5 : 0.08, start: [x, Y + 1], ...slide(s) });
        list.push({ k: `s${i}`, t: "cell", x, y: Y + BH / 2, w: SLOT * PX - 1.6, h: BH - 4, r: 4, s: i, f: 10.5, c: s ? `${hue(i)} is-f` : "is-ghost", g: now ? 0.4 : 0, z: now ? 0.5 : 0.15 });
      });
      if (order.length && !full) list.push({ k: "off", t: "text", x: right - 8, y: LOW + 17, s: "offsets", a: "end", ...last });
      p.slots.forEach((s, i) => {
        if (!s) return;
        const was = f.old && f.old.slots[i], now = f.slot === i;
        list.push({ k: `r${s.id}`, t: "cell", x: at(s.off + s.len / 2), y: Y + BH / 2, w: s.len * PX - 3, h: BH - 4, r: 7, s: `${s.len} B`, f: 13.5, c: `${hue(i)} is-pick`, g: now ? 0.45 : 0, z: now ? 0.7 : 0.3, say: `Erase the record of slot ${i}, ${s.len} bytes`, ...slide(s) });
        list.push({ k: `o${s.id}`, t: "text", x: at(s.off) + 2, y: LOW + 17, s: String(s.off), a: "start", c: `is-tick ${hue(i)}`, f: 11.5, ...slide(s), ...(was && was.off !== s.off ? { from: was.off } : {}) });
      });
      // An index keeps the record id of one record. The page can move this record, and the id stays right.
      const keep = p.slots[f.id] ? f.id : p.slots.findIndex((s) => s);
      if (keep >= 0) list.push({ k: "id-l", t: "line", x: slotX(keep), y: YB - 15, x2: slotX(keep), y2: LOW + 1, head: 8, c: hue(keep) }, { k: "id", t: "cell", x: Math.max(slotX(keep), 46), y: YB, w: 60, h: 28, r: 14, s: `7, ${keep}`, f: 13, c: `${hue(keep)} is-mono`, g: 0 }, { k: "id-t", t: "text", x: Math.max(slotX(keep), 46) + 40, y: YB, s: "record id in an index", a: "start" });
      const w = next.len * PX;
      list.push({ k: `r${next.id}`, t: "cell", x: W - 18 - w / 2, y: YB, w: w - 3, h: 38, r: 7, s: `${next.len} B`, f: 13.5, c: f.fail ? "is-bad" : "is-cur", g: f.fail ? 0.5 : 0.15, z: 0.4, start: [W - 18 - w / 2, H + 30] });
      list.push({ k: "nx", t: "text", x: W - 28 - w, y: YB, s: f.fail ? "the next record doesn't fit" : "the next record", a: "end", c: f.fail ? "is-bad is-strong" : "" });
      board.draw(list, instant);
      board.follow(f.slot != null ? right : f.fail ? W : f.old ? W / 2 : f.look || 0, instant);
      show([["slot array", `${SLOT * n} B`], ["free space", `${gap(p)} B`], ["garbage", `${junk(p)} B`], ["records", `${order.reduce((s, q) => s + q.len, 0)} B`], ["the next record", fit, fit === "fits" ? "is-ok" : fit === "doesn't fit" ? "is-bad" : ""]]);
      ui.setCaption(f.say);
      if (size) size.set(next.len);
    }
    const step = (f, more) => ({ ...f, slot: null, old: null, look: null, fail: false, ...more });
    // The steps of an insert. `then` is the size of the record that comes after it.
    function insert(f, then = f.next.len) {
      const { len, id } = f.next, fit = room(f.page, len), steps = [];
      let p = f.page;
      if (fit === "doesn't fit") return [step(f, { fail: true, say: `${free(p) < 0 ? "With its slot, the" : "The"} record requires ${need(p, len)} bytes, but only ${gap(p)} are free. ${junk(p) ? `Even with the ${junk(p)} bytes of garbage, this isn't enough.` : "Since the page contains no garbage, compacting wouldn't help."} A database would now **put the record into another page**.` })];
      if (fit !== "fits") {
        steps.push(step(f, { ms: 2600, say: `The next record requires ${need(p, len)} bytes, although only ${gap(p)} are free. Together with the ${junk(p)} bytes of garbage, there would be enough space.` }));
        p = compact(copy(p));
        const s = f.page.slots[f.id], t = p.slots[f.id];
        steps.push(step(f, { page: p, old: f.page, ms: 3200, say: `For this reason, the page is **compacted** first. ${s && s.off !== t.off ? `The record of slot ${f.id} now begins at byte ${t.off} rather than ${s.off}. Its slot is still the same, and the record id in the index remains valid.` : "The offsets change, while the slot numbers stay the same."}` }));
      }
      const old = free(p), [q, slot] = put(p, len, id);
      steps.push(step(f, { page: q, slot, next: { len: then, id: ++ids }, ms: 2000, say: old < 0 ? `The new record is placed in front of the others. Since no slot is free, the array grows by a new one, **slot ${slot}**.` : `The new record is placed in front of the others and takes **slot ${slot}**, the smallest one that is free.` }));
      return steps;
    }
    function erase(f, slot) {
      const p = copy(f.page), s = p.slots[slot];
      p.junk.push(s); p.slots[slot] = null;
      return step(f, { page: p, look: at(s.off), ms: 1900, say: junk(f.page) ? `The record of slot ${slot} is erased in the same way, leaving behind another ${s.len} bytes of garbage.` : `Erasing the record of slot ${slot} merely sets the slot free. The ${s.len} bytes of the record are still in the page, where they're now **garbage**.` });
    }
    // The film: a small record comes, two records are erased, and then a large record needs their space.
    function film() {
      ids = 0;
      let p = { slots: [], end: PAGE, junk: [] };
      for (const len of [36, 28, 44, 20, 32]) [p] = put(p, len, ++ids);
      const frames = [{ page: p, next: { len: 24, id: ++ids }, id: 2, ms: 3000, say: "The slots fill the page from the left and the records from the right. A slot contains the offset and the length of its record. You can click on a record to erase it." }], last = () => frames[frames.length - 1];
      frames.push(...insert(last(), 52));
      frames.push(erase(last(), 1));
      frames.push(erase(last(), 3));
      frames.push(...insert(last(), 64));
      frames.push(...insert(last()));
      return frames;
    }
    const player = story(fig, film(), draw, 1800), now = () => player.frames[player.i];
    const T = tools(ui);
    T.button("Insert", () => player.add(insert(now())), "is-primary");
    T.button("Compact", () => {
      const f = now(), n = junk(f.page);
      player.add([step(f, { page: compact(copy(f.page)), old: f.page, say: n ? `The records have moved together, turning ${n} bytes of garbage into free space. Their offsets have changed, but the **slot numbers** are still the same.` : "Since this page contains no garbage, compacting it changes nothing." })]);
    });
    size = T.slider("Size of the next record", { min: 20, max: 100, step: 4, value: 24, format: (v) => `${v} B` }, (len) => {
      player.touched = true;
      player.pause();
      const f = now(), p = f.page, fit = room(p, len), needs = `${free(p) < 0 ? "With its slot, the" : "The"} next record requires ${need(p, len)} bytes`;
      const say = fit === "fits" ? `${needs}, and ${gap(p)} are free. It **fits**.` : fit === "doesn't fit" ? `${needs}, but only ${gap(p)} are free. ${junk(p) ? `Even with the ${junk(p)} bytes of garbage, it` : "It"} **doesn't fit**.` : `${needs}, although only ${gap(p)} are free. Thanks to the ${junk(p)} bytes of garbage, it **fits after compacting**.`;
      player.frames[player.i] = step(f, { look: W, next: { ...f.next, len }, say });
      draw(now(), false);
    });
    T.button("Reset", () => { player.touched = true; player.setFrames(film()); });
    board.pick((key) => { const slot = now().page.slots.findIndex((s) => s && `r${s.id}` === key); if (slot >= 0) player.add([erase(now(), slot)]); });
    player.playWhenVisible(1200);
  });

  /* ------------------------------------------------- 27: the hand of CLOCK */
  register("buffer-pool", (fig) => {
    // The rules of `BufferPool` and `ClockReplacer` in buffer_pool.hpp. A frame is null as long as it has never held a page.
    const FRAMES = 8, PAGES = 20, W = 866, H = 384, CX = 348, CY = 200, R = 134, CELL = [78, 50], TILE = [56, 38];
    const turn = (f, r) => [CX + r * Math.sin(f * 2 * Math.PI / FRAMES), CY - r * Math.cos(f * 2 * Math.PI / FRAMES)];
    const tile = (p) => [620 + ((p - 1) % 4) * 66, 88 + Math.floor((p - 1) / 4) * 48], line = (i) => [34, 50 + 26 * i];
    const next = (f) => (f + 1) % FRAMES, copy = (s) => ({ ...s, frames: s.frames.map((f) => f && { ...f }), log: s.log.map((q) => ({ ...q })) });
    /* A request, step by step: each step has a copy of the pool and a sentence. Then the page is unpinned again,
       unless `keep` is set. `cur` is the number of the request in the list. */
    function fetch(s, cur, keep = false) {
      const { p, write } = s.log[cur], steps = [], at = s.frames.findIndex((f) => f && f.p === p);
      const step = (t, f, ms, say) => steps.push({ ...copy(s), cur, ev: { t, f, p }, ms, say });
      const use = (f) => { const q = s.frames[f]; q.bit = 1; q.dirty = q.dirty || !!write; if (keep) q.pin = true; };
      if (at >= 0) {
        const had = s.frames[at].bit;
        s.log[cur].hit = true; s.hits++; use(at);
        step("hit", at, 1500, `Page ${p} is in the pool. For this **hit**, ${had ? "there's nothing left to do, since the bit of the frame is already set" : "the pool only sets the bit of the frame"}.${write ? " As the request changes the page, the frame is now **dirty**." : ""}`);
        return steps;
      }
      let f = s.frames.indexOf(null), miss = `Page ${p} isn't in the pool, and the hand starts to search. `;
      const fresh = f >= 0;
      if (!fresh && s.frames.every((q) => q.pin)) { step("fail", null, 2000, "Since every frame is pinned, the hand can't find a victim and **`fetch` fails**. Usually, this means that somebody has forgotten an `unpin`."); return steps; }
      s.log[cur].hit = false; s.misses++;
      if (!fresh) {
        // The first search of the film explains the miss in a step of its own.
        if (!s.searched) { step("miss", null, 1900, `Page ${p} isn't in the pool either, and this time all of the frames are full. The hand must therefore find a **victim**.`); miss = ""; s.searched = true; }
        for (const seen = new Set(); ; s.hand = next(s.hand), miss = "") {
          const q = s.frames[s.hand], more = miss ? 1100 : 0;
          if (q.pin) step("skip", s.hand, 1200 + more, `${miss}Page ${q.p} is **pinned**, meaning that somebody is still working with it. The hand must skip its frame.`);
          else if (q.bit) { q.bit = 0; seen.add(s.hand); step("clear", s.hand, 560 + more, `${miss}A page whose bit is set gets a **second chance**: the hand clears the bit and moves on.`); } else {
            step("victim", s.hand, 1700 + more, `${miss}${seen.has(s.hand) ? `After a full round, the hand is back at page ${q.p}, whose bit is still clear. The second chance is over, and page ${q.p} is the **victim**.` : `Nobody has used page ${q.p} since the last visit of the hand. Its bit is still clear, which makes it the **victim**.`}`);
            break;
          }
        }
        f = s.hand; s.hand = next(s.hand); miss = "";
        const old = s.frames[f];
        if (old.dirty) { old.dirty = false; s.written++; step("write", f, 1600, `Since page ${old.p} is **dirty**, the pool must first write it to the disk.`); }
      }
      s.frames[f] = { p, bit: 0, dirty: false, pin: false }; s.read++; use(f);
      step("load", f, 1700, fresh ? `Page ${p} isn't in the pool, which is a **miss**. One of the frames has never held a page and can take it. Reading it from the disk takes about 100 µs, a thousand times as long as from memory.` : `The pool reads page ${p} from the disk into this frame.`);
      return steps;
    }
    const ui = frame(fig, { title: "A buffer pool with CLOCK" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const TONE = { hit: "is-ok", victim: "is-bad", write: "is-bad", skip: "is-cur", clear: "is-cur", load: "is-cur" };
    function draw(f, instant) {
      const ev = f.ev || {}, list = [], above = [], top = Math.max(0, f.log.length - 12), from = line(Math.max(0, f.cur - top)), search = ev.t && !/hit|fail/.test(ev.t);
      list.push({ k: "tp", t: "text", x: 208, y: 18, s: `buffer pool with ${FRAMES} frames`, a: "start", c: "is-strong", f: 13 }, { k: "tq", t: "text", x: 14, y: 18, s: "requests", a: "start", c: "is-strong", f: 13 });
      // The disk. The pages that are also in the pool are dim.
      list.push({ k: "disk", t: "area", x: 576, y: 34, w: 286, h: 334, r: 16 }, { k: "td", t: "text", x: 592, y: 54, s: "disk", a: "start", c: "is-strong", f: 13 }, { k: "ts", t: "text", x: 719, y: 340, s: "one read takes about 100 µs", f: 12 });
      for (let p = 1; p <= PAGES; p++) {
        const [x, y] = tile(p), want = search && ev.p === p, here = f.frames.some((q) => q && q.p === p);
        list.push({ k: `d${p}`, t: "cell", x, y, w: TILE[0], h: TILE[1], r: 7, s: p, f: 14, c: `${want ? "is-cur" : here ? "is-slot" : ""} is-pick`, g: want ? 0.3 : 0, z: here ? 0 : 0.25, say: `Request page ${p}` });
      }
      list.push({ k: "dial", t: "dot", x: CX, y: CY, r: 84, c: "is-slot bd-flat" });
      // A spark goes from the present request to the frame of the page, or to the page on the disk.
      const spark = (x, y, r, to) => to.push({ k: `s${f.cur}`, t: "dot", x, y, r, c: "is-cur is-f", g: 0.3, z: 0.9, start: from, time: 0.45, ease: "io" });
      if (ev.t === "hit") spark(...turn(ev.f, 78), 8, list);
      f.frames.forEach((q, i) => {
        const [x, y] = turn(i, R), [a, b] = turn(i, 78), mine = ev.f === i, fly = mine && ev.t === "load" ? { time: 0.65, hop: 26 } : {}, to = mine ? above : list;
        list.push({ k: `h${i}`, t: "cell", x, y, w: CELL[0], h: CELL[1], r: 9, c: "is-slot" }, { k: `z${i}`, t: "dot", x: a, y: b, r: 11, s: "0", f: 11.5, c: "is-slot is-mono" });
        if (!q) return;
        if (q.bit) list.push({ k: `b${i}`, t: "dot", x: a, y: b, r: 11, s: "1", f: 11.5, c: "is-c3 is-f is-mono", g: mine ? 0.3 : 0.22, z: 0.4, ...(mine ? { start: [a, b], delay: ev.t === "hit" ? 0.4 : 0.55 } : {}) });
        const note = [q.dirty && "dirty", q.pin && "pinned"].filter(Boolean).join(", ");
        to.push({ k: `p${q.p}`, t: "cell", x, y, w: CELL[0] - 4, h: CELL[1] - 4, r: 8, c: `${mine ? TONE[ev.t] : q.dirty ? "is-c0" : ""} is-pick`, z: mine ? 0.8 : 0.3, g: !mine || ev.t === "clear" ? 0 : ev.t === "victim" ? 0.6 : 0.3, start: [...tile(q.p), ...TILE], ...fly, say: `${q.pin ? "Unpin" : "Pin"} page ${q.p}` });
        to.push({ k: `n${q.p}`, t: "text", x, y: y - (note ? 7 : 0), s: q.p, c: "is-strong", f: 18, start: tile(q.p), ...fly });
        if (note) to.push({ k: `m${q.p}`, t: "text", x, y: y + 13, s: note, c: q.dirty ? "is-c0" : "is-strong", f: 11.5 });
      });
      const [hx, hy] = turn(/skip|clear|victim/.test(ev.t) ? ev.f : f.hand, 62);
      list.push({ k: "hand", t: "line", x: CX, y: CY, x2: hx, y2: hy, head: 13, c: "is-cur is-wide", g: 0.3, time: 0.3, ease: "io" }, { k: "hub", t: "dot", x: CX, y: CY, r: 9, c: "is-cur is-f", g: 0 }, ...above);
      if (ev.t === "write") { const old = f.frames[ev.f].p; list.push({ k: `w${f.written}`, t: "cell", x: tile(old)[0], y: tile(old)[1], w: TILE[0], h: TILE[1], r: 7, s: old, f: 14, c: "is-c0 is-f", z: 0.9, g: 0.3, start: [...turn(ev.f, R), ...CELL], time: 0.8, hop: 30 }); }
      if (search && ev.t !== "load") spark(tile(ev.p)[0] + 26, tile(ev.p)[1] - 18, 6, list);
      f.log.slice(top).forEach((q, j) => {
        const i = top + j, [x, y] = line(j), now = i === f.cur;
        list.push({ k: `q${i}`, t: "cell", x, y, w: now ? 40 : 34, h: now ? 24 : 20, r: 6, s: q.p, f: now ? 14 : 12.5, c: now ? "is-cur is-f" : i < f.cur ? "bd-flat is-bare" : "bd-flat", g: now ? 0.25 : 0 });
        if (q.hit != null && i <= f.cur) list.push({ k: `r${i}`, t: "text", x: x + 28, y, s: q.hit ? "hit" : "miss", a: "start", c: q.hit ? "is-ok" : "is-bad" });
        if (q.write) list.push({ k: `v${i}`, t: "text", x: x + 62, y, s: "write", a: "start", c: "is-c0", f: 11.5 });
      });
      board.draw(list, instant);
      board.follow(/load|write|miss/.test(ev.t) ? 560 : CX, instant);
      show([["requests", f.hits + f.misses], ["hits", f.hits, "is-ok"], ["misses", f.misses, "is-bad"], ["pages read", f.read], ["pages written", f.written]]);
      ui.setCaption(f.say);
    }
    // The film starts with a pool that has been used a little.
    function film() {
      const zero = { hits: 0, misses: 0, read: 0, written: 0 }, s = { frames: Array(FRAMES).fill(null), hand: 0, ...zero };
      for (const [p, write, keep] of [[3], [11, true], [2], [14, false, true], [7], [18], [5]]) { s.log = [{ p, write }]; fetch(s, 0, keep); }
      Object.assign(s, zero, { log: [[2], [9], [16], [2], [7, true], [20], [4], [2]].map(([p, write]) => ({ p, write })) });
      const frames = [{ ...copy(s), cur: -1, ms: 2800, say: "Seven of the eight frames contain a page. The lamp of a frame shows its **reference bit**, which is set whenever somebody uses the page." }];
      s.log.forEach((q, i) => frames.push(...fetch(s, i)));
      frames[frames.length - 1].say = "Since page 2 is used again before the hand comes back, it will **stay in the pool**. You can click on a page of the disk to request it or on a page of the pool to pin it.";
      return frames;
    }
    const player = story(fig, film(), draw), now = () => copy(player.frames[player.i]);
    // A request of the reader replaces the requests of the film that haven't happened yet.
    let write = false;
    const ask = (p) => { const s = now(), i = s.cur + 1; s.log = [...s.log.slice(0, i), { p, write }]; player.add(fetch(s, i)); };
    const T = tools(ui), rand = rng(28), often = shuffle(range(PAGES, (i) => i + 1), rand);
    T.button("Random request", () => ask(often[Math.floor((PAGES + 1) ** rand()) - 1]), "is-primary");       // some pages are used more often than others
    T.toggle("A request", [["read", "reads the page"], ["write", "changes it"]], "read", (m) => { write = m === "write"; });
    T.button("Reset", () => { player.touched = true; player.setFrames(film()); });
    board.pick((key) => {
      const p = +key.slice(1), s = now(), q = s.frames.find((f) => f && f.p === p);
      if (key[0] === "d") { ask(p); return; }
      if (!q) return;
      q.pin = !q.pin;
      player.add([{ ...s, ev: null, say: q.pin ? `Page ${p} is now **pinned**. As long as somebody is working with it, the hand must skip its frame.` : `Page ${p} isn't pinned any more and can become a victim again.` }]);
    });
    player.playWhenVisible(1200);
  });

  /* ------------------------------------------- 27: counting with a few bytes */
  register("count-min", (fig) => {
    // The rules of `FrequencySketch` in sketch.hpp: 4 rows of 16 counters that stop at 15, and `row_index` from the two halves of the hash.
    const ROWS = 4, WIDTH = 16, TOP = 15, NAMES = "ABCDEF", OTHERS = 40, MOST = 280, HALVE = -1, W = 866, H = 372;
    const D = 13, TW = 12.2, GX = (r) => 15 + r * 213.6, YT = 96, YB = YT + TOP * D + 4, colX = (r, c) => GX(r) + c * TW + TW / 2, chipX = (k) => 32 + Math.min(k, NAMES.length) * 121, YC = 32;
    const columns = range(NAMES.length + OTHERS, (k) => { const h = mix(BigInt(k ^ 9299)); return range(ROWS, (r) => (low(h) + r * high(h)) % WIDTH); });
    /* Counts all of the events again: the number of a key, or HALVE. A column of the sketch is a list of balls, and ball 4e + r
       belongs to event e and row r. `few`: the conservative update. */
    function count(events, few) {
      const rows = range(ROWS, () => range(WIDTH, () => [])), truth = Array(NAMES.length).fill(0);
      events.forEach((k, e) => {
        if (k === HALVE) { rows.forEach((row) => row.forEach((c, i) => { row[i] = c.filter((_, j) => j % 2); })); truth.forEach((n, i) => { truth[i] = n >> 1; }); return; }
        const mine = columns[k].map((c, r) => rows[r][c]), least = Math.min(...mine.map((c) => c.length));
        mine.forEach((c, r) => { if (c.length < TOP && (!few || c.length === least)) c.push(4 * e + r); });
        if (k < truth.length) truth[k]++;
      });
      const estimate = truth.map((_, k) => Math.min(...columns[k].map((c, r) => rows[r][c].length)));
      return { rows, truth, estimate, error: estimate.reduce((s, n, k) => s + n - truth[k], 0) };
    }
    const ui = frame(fig, { title: "A Count-Min sketch with 4 rows of 16 counters" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage), HIDE = NAMES.length + 1;
    const balls = new Points(board, [0, 0, W, H], { palette: [0, 1, 2, 3, 6, 5, 7].map((c) => `var(--vz-c${c})`).concat("transparent"), size: 10.6, arc: 0.2 });
    // The places of the balls. A ball that isn't in the sketch is hidden at the name of its key.
    function places(events, rows) {
      const n = ROWS * MOST, x = new Float32Array(n), y = new Float32Array(n), c = new Uint8Array(n).fill(HIDE);
      for (let i = 0; i < n; i++) { x[i] = chipX(events[i >> 2] < 0 ? 0 : events[i >> 2] || 0) / W; y[i] = YC / H; }
      rows.forEach((row, r) => row.forEach((col, j) => col.forEach((b, i) => { x[b] = colX(r, j) / W; y[b] = (YB - 2 - D * (i + 0.5)) / H; c[b] = Math.min(events[b >> 2], NAMES.length); })));
      return { x, y, c };
    }
    let last = null;
    function pour(f, rows, instant) {
      const to = places(f.events, rows), fresh = [];
      if (last && !instant) {
        // The new balls start at the names of their keys. The others fall or stay.
        const from = { x: last.x.slice(), y: last.y.slice(), c: last.c.slice() };
        to.c.forEach((c, b) => { if (c !== HIDE && last.c[b] === HIDE) { from.x[b] = chipX(c) / W; from.y[b] = YC / H; from.c[b] = c; fresh.push(b); } });
        const first = fresh.length ? fresh[0] >> 2 : 0, many = Math.max(1, (fresh[fresh.length - 1] >> 2) - first);
        to.delay = new Float32Array(to.x.length);
        fresh.forEach((b) => { to.delay[b] = 0.95 * ((b >> 2) - first) / many; });
        balls.set(from, { instant: true });
        balls.set(to, { time: fresh.length > 8 ? 2.2 : 1 });
      } else balls.set(to, { instant: true });
      last = to;
    }
    function draw(f, instant) {
      const now = count(f.events, f.few), other = count(f.events, !f.few), list = [], mine = f.key == null ? null : columns[f.key], sizes = mine && mine.map((c, r) => now.rows[r][c].length), least = mine && Math.min(...sizes);
      const chip = f.key == null ? null : Math.min(f.key, NAMES.length);
      now.rows.forEach((row, r) => {
        row.forEach((_, c) => list.push({ k: `t${r}-${c}`, t: "area", x: colX(r, c) - TW / 2 + 0.5, y: YT, w: TW - 1, h: YB - YT, r: 5, c: mine && mine[r] === c ? (f.least && sizes[r] === least ? "is-ok" : "is-cur") : "is-soft", o: mine && mine[r] === c ? 1 : 0.75 }));
        list.push({ k: `n${r}`, t: "text", x: GX(r) + 8 * TW, y: YB + 38, s: `row ${r}`, c: "is-tick", f: 11.5 });
        if (!mine) return;
        const best = f.least && sizes[r] === least, x = colX(r, mine[r]);
        list.push({ k: `l${r}`, t: "line", x: chipX(chip), y: YC + 20, x2: x, y2: YT - 3, c: best ? "is-ok is-bold" : "is-cur", o: f.least && !best ? 0.35 : 1, g: best ? 0.4 : 0.1 });
        list.push({ k: `v${r}`, t: "cell", x, y: YB + 17, w: 26, h: 20, r: 6, s: sizes[r], f: 13, c: best ? "is-ok is-f" : f.least ? "is-bare" : "is-cur", g: best ? 0.3 : 0 });
      });
      [...NAMES, "…"].forEach((name, k) => {
        const x = chipX(k), exact = now.estimate[k] === now.truth[k], sel = chip === k;
        list.push({ k: `c${k}`, t: "dot", x, y: YC, r: 17, s: name, f: 15, c: `${k < NAMES.length ? hue(k) : "is-c7"} is-f is-pick`, z: sel ? 0.9 : 0.4, g: sel ? 0.3 : 0, say: k < NAMES.length ? `Count key ${name}` : "Count one of the other keys" });
        if (k === NAMES.length) { list.push({ k: "o1", t: "text", x: x + 26, y: YC - 8, s: "other keys", a: "start", c: "is-strong", f: 12.5 }, { k: "o2", t: "text", x: x + 26, y: YC + 9, s: `seen ${f.events.filter((e) => e >= NAMES.length).length}`, a: "start" }); return; }
        list.push({ k: `s${k}`, t: "text", x: x + 26, y: YC - 8, s: `seen ${now.truth[k]}`, a: "start", c: "is-strong", f: 12.5 }, { k: `e${k}`, t: "text", x: x + 26, y: YC + 9, s: `estimate ${now.estimate[k]}`, a: "start", c: exact ? "is-ok" : "is-bad" });
      });
      board.draw(list, instant);
      pour(f, now.rows, instant);
      const plain = f.few ? other : now, few = f.few ? now : other;
      show([["keys counted", f.events.filter((e) => e >= 0).length], ["the six estimates are too large by", plain.error, f.few ? "" : "is-bad"], ["with the conservative update by", few.error, f.few ? "is-ok" : ""]]);
      ui.setCaption(f.say);
    }
    // 61 keys: A eight times, B five times and so on, and other keys that come once or twice.
    const rand = rng(9299), any = () => NAMES.length + Math.floor(rand() * OTHERS), some = () => (rand() < 0.45 ? [0, 0, 0, 1, 1, 2, 2, 3, 4, 5][Math.floor(rand() * 10)] : any());
    const start = shuffle([...[8, 5, 4, 3, 2, 2].flatMap((n, k) => Array(n).fill(k)), ...range(36, any)], rand), more = range(40, some);
    const step = (f, keys, say, rest) => ({ ...f, events: [...f.events, ...keys], key: null, least: false, say, ...rest });
    function film(few) {
      const frames = [{ events: start, few, key: null, ms: 3000, say: "Every column is a counter, and every ball in it is one increment. The colours tell us which key it came from, but the sketch itself **only knows the heights**." }], last = () => frames[frames.length - 1];
      frames.push(step(last(), [1], "We count key B. In every row, a different hash function chooses a counter for this key, and all **four counters** go up by one.", { key: 1, ms: 2600 }));
      const s = count(last().events, few), n = columns[1].map((c, r) => s.rows[r][c].length);
      frames.push({ ...last(), least: true, ms: 3200, say: `How often have we seen B? Its four counters say ${n.slice(0, 3).join(", ")} and ${n[3]}. Since other keys can only make them larger, **the smallest one** must be closest to the truth.` });
      frames.push(step(last(), [HALVE], "From time to time, all of the counters are halved. This is known as **aging**: a key that was popular long ago then counts less than a recent one.", { ms: 2600 }));
      frames.push(step(last(), more, "After 40 more keys, many of the counters are shared by several keys. Most of the six estimates are now too large.", { ms: 3200 }));
      return frames;
    }
    const compare = (f) => { const a = count(f.events, false).error, b = count(f.events, true).error; return step(f, [], f.few ? `These are the same keys with the **conservative update**, which only increases the smallest of the four counters. The six estimates are now too large by ${b} in total rather than by ${a}.` : `These are the same keys, with all four counters increased every time. The six estimates are too large by ${a} in total, compared to ${b} with the conservative update.`, { ms: 2600 }); };
    let rule = null;
    const first = film(false), player = story(fig, [...first, compare({ ...first[first.length - 1], few: true })], (f, instant) => { draw(f, instant); if (rule) rule.set(f.few ? "few" : "all"); }), now = () => player.frames[player.i];
    const add = (keys, say, rest) => { if (now().events.length + keys.length > MOST) ui.setCaption("The figure has no room for more keys. You can start again."); else player.add([step(now(), keys, say, rest)]); };
    const T = tools(ui);
    T.button("Add 20 keys", () => add(range(20, some), "With 20 more keys, even more of the counters are shared. This can only make an estimate too large, but never too small."), "is-primary");
    rule = T.toggle("Add 1 to", [["all", "all 4 counters"], ["few", "only the smallest"]], "all", (m) => player.add([compare({ ...now(), few: m === "few" })]));
    T.button("Halve all", () => add([HALVE], "Every counter is halved, and so are the true counts with which we compare the estimates."));
    T.button("Reset", () => { player.touched = true; player.setFrames(film(now().few)); });
    board.pick((key) => {
      const k = +key.slice(1), one = k < NAMES.length ? k : any();
      const s = count([...now().events, one], now().few), n = columns[one].map((c, r) => s.rows[r][c].length);
      add([one], one < NAMES.length ? `Key ${NAMES[one]} once more. Its counters say ${n.slice(0, 3).join(", ")} and ${n[3]}, which makes the estimate **${Math.min(...n)}**. In truth, we've seen this key ${plural(s.truth[one], "time")}.` : "This was one of the other keys. With its four counters, the estimates of the keys that share them may go up as well.", { key: one, least: true });
    });
    player.playWhenVisible(1200);
  });

  /* --------------------------------- 27: a new key has to win against an old one */
  register("wtinylfu", (fig) => {
    // The rules of `WTinyLfu` in task5_wtinylfu.hpp for 10 keys, with exact counts instead of a sketch. The first key of a list was used last.
    const KEYS = 10, WINDOW = 1, MAIN = KEYS - WINDOW, SAFE = Math.floor(0.8 * MAIN), W = 866, H = 392;
    const copy = (s) => ({ ...s, window: [...s.window], probation: [...s.probation], safe: [...s.safe], lru: [...s.lru], count: { ...s.count } });
    const take = (list, k) => { const i = list.indexOf(k); if (i >= 0) list.splice(i, 1); return i >= 0; };
    /* Key k is used. `t` tells where it was, c is the key that left the window, v the victim that it met, and `out` the
       one of them that had to leave the cache. The LRU cache gets the same key. */
    function use(s, k) {
      const ev = { k, t: "new" };
      s.count[k] = (s.count[k] || 0) + 1;
      if (take(s.window, k)) { ev.t = "window"; s.window.unshift(k); } else if (take(s.probation, k)) {
        ev.t = "probation"; s.safe.unshift(k);
        if (s.safe.length > SAFE) { ev.down = s.safe.pop(); s.probation.unshift(ev.down); }
      } else if (take(s.safe, k)) { ev.t = "protected"; s.safe.unshift(k); } else {
        s.window.unshift(k);
        if (s.window.length > WINDOW) {
          const c = ev.c = s.window.pop();
          if (s.probation.length + s.safe.length < MAIN) s.probation.unshift(c); else {
            const from = s.probation.length ? s.probation : s.safe, v = ev.v = from[from.length - 1];
            if (s.count[c] > s.count[v]) { from.pop(); s.probation.unshift(c); ev.out = v; } else ev.out = c;
          }
        }
      }
      if (ev.t !== "new") s.hits++;
      if (take(s.lru, k)) { ev.lru = true; s.lruHits++; }
      s.lru.unshift(k);
      if (s.lru.length > KEYS) ev.lruOut = s.lru.pop();
      return ev;
    }
    const ui = frame(fig, { title: "A cache for ten keys" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const X0 = 204, DX = 53, YS = 126, YP = 240, YL = 352, WX = 58, CAND = 632, VICT = 732, place = (i) => X0 + i * DX, heat = (n) => Math.min(1, (n - 1) / 6);
    function draw(f, instant) {
      const { s, ev, queue = [], duel } = f, list = [], above = [], here = new Map(), from = [X0 - 8, 18, 30, 22], fast = ev && ev.quick ? { time: 0.42, ease: "io" } : {};
      const label = (k, x, y, text, c = "is-strong", f = 13, a = "end") => list.push({ k, t: "text", x, y, s: text, a, c, f }), slot = (k, x, y, h) => list.push({ k, t: "cell", x, y, w: 47, h, r: 9, c: "is-slot" });
      label("tw", 12, 62, "W-TinyLFU", "is-strong", 14, "start"); label("tn", 12, 80, `${KEYS} keys`, "", 12, "start");
      label("tl", 12, YL - 8, "LRU", "is-strong", 14, "start"); label("tm", 12, YL + 9, `${KEYS} keys`, "", 12, "start");
      label("l1", X0 - 36, YS - 8, "protected"); label("l2", X0 - 36, YS + 9, `at most ${SAFE}`, "", 12); label("l3", X0 - 36, YP, "probation"); label("l4", WX, YP + 33, "window", "is-strong", 13, "middle");
      range(SAFE).forEach((i) => slot(`s${i}`, place(i), YS, 37));
      range(MAIN - s.safe.length).forEach((i) => slot(`p${i}`, place(i), YP, 37));
      range(KEYS).forEach((i) => slot(`u${i}`, place(i), YL, 32));
      slot("w0", WX, YP, 37);
      // The place where the candidate and the victim meet.
      list.push({ k: "ar", t: "area", x: 574, y: 98, w: 216, h: 186, r: 16, c: duel ? "is-cur" : "" });
      label("at", 682, 116, "which was used more often?", duel ? "is-strong" : "", 12, "middle"); label("ac", CAND, YP + 33, "candidate", "", 12, "middle"); label("av", VICT, YP + 33, "victim", "", 12, "middle");
      slot("a0", CAND, YP, 37); slot("a1", VICT, YP, 37);
      if (queue.length) label("qn", X0 - 36, 18, "next keys", "", 12);
      queue.slice(0, 16).forEach((k, i) => list.push({ k: `q${f.i + 1 + i}`, t: "cell", x: X0 - 8 + i * 35, y: 18, w: 30, h: 22, r: 6, s: k, f: 12.5, c: "bd-flat", start: [X0 - 8 + 16 * 35, 18] }));
      // The keys of the cache, each with a bar for its count. In a scan, the victim stays in the middle: it wins again and again.
      s.window.forEach((k) => here.set(k, [WX, YP])); s.safe.forEach((k, i) => here.set(k, [place(i), YS])); s.probation.forEach((k, i) => here.set(k, [place(i), YP]));
      const meet = duel || (ev && ev.quick && ev.v);
      if (meet && ev.out !== ev.v || duel) here.set(ev.v, [VICT, YP]);
      if (duel) here.set(ev.c, [CAND, YP]); else if (ev && ev.out) here.set(ev.out, [ev.out === ev.c ? CAND : VICT, YP + 66]);
      for (const [k, [x, y]] of here) {
        const n = s.count[k], now = ev && ev.k === k, gone = ev && ev.out === k && !duel, big = meet && !gone && (k === ev.c || k === ev.v), tall = (big ? 11 : 7) * Math.min(n, 8), to = now || big || gone ? above : list;
        to.push({ k: `w-${k}`, t: "cell", x, y, w: 45, h: 35, r: 8, s: k, f: k.length > 1 ? 14 : 16, v: heat(n), c: `is-pick ${now || big ? "is-thick" : ""}`, o: gone ? 0.35 : 1, z: now || big ? 0.9 : gone ? 0 : 0.35, g: duel && big ? 0.5 : now ? 0.3 : 0, start: from, ...fast, ...(gone && fast.time ? { hop: 60 } : {}), say: `Use key ${k} again` });
        if (!gone) to.push({ k: `b-${k}`, t: "cell", x, y: y - 22 - tall / 2, w: big ? 34 : 24, h: tall, r: 3, v: heat(n), c: "bd-flat", start: [x, y - 22, 24, 0], ...fast }, { k: `n-${k}`, t: "text", x, y: y - (big ? 33 : 31) - tall, s: n, c: "is-num", f: big ? 17 : 12.5, ...fast });
      }
      const old = ev && ev.lruOut;
      (old ? [...s.lru, old] : s.lru).forEach((k, i) => { const now = ev && ev.k === k, gone = k === old; (now ? above : list).push({ k: `l-${k}`, t: "cell", x: gone ? place(KEYS) + 6 : place(i), y: gone ? YL + 18 : YL, w: 45, h: 30, r: 7, s: k, f: k.length > 1 ? 13 : 15, v: heat(s.count[k]), c: "is-pick", o: gone ? 0.35 : 1, z: now ? 0.9 : gone ? 0 : 0.3, g: now ? 0.3 : 0, start: from, ...fast, say: `Use key ${k} again` }); });
      list.push(...above);
      // The result of this access, and the hits so far.
      [["W", YP - 46, s.hits, ev && ev.t !== "new"], ["L", YL, s.lruHits, ev && ev.lru]].forEach(([k, y, n, hit]) => {
        list.push({ k: `${k}h`, t: "text", x: W - 38, y: y - 28, s: hit ? "hit" : "miss", c: hit ? "is-ok is-strong" : "is-bad is-strong", f: 13, o: ev ? 1 : 0 });
        list.push({ k: `${k}c`, t: "text", x: W - 38, y, s: n, c: "is-strong is-num", f: 28 }, { k: `${k}s`, t: "text", x: W - 38, y: y + 22, s: n === 1 ? "hit so far" : "hits so far", f: 11.5 });
      });
      board.draw(list, instant);
      board.follow(!ev ? 0 : duel || ev.out ? 640 : here.get(ev.k)[0], instant);
      ui.setCaption(f.say);
    }
    const seen = (s, k) => (s.count[k] === 1 ? "once" : s.count[k] === 2 ? "twice" : `${s.count[k]} times`);
    // The steps of one access. If a candidate meets a victim, they first stand next to each other, except for the quick keys of a scan.
    function steps(s, k, { quick, say, first, ...rest } = {}) {
      const before = copy(s), ev = { ...use(s, k), quick }, out = [], comes = `Key ${k} ${s.count[k] > 1 ? "isn't in the cache any more" : "is new"}`;
      if (ev.v && !quick) {
        const mid = copy(s);
        for (const q of ["probation", "safe"]) mid[q] = [...before[q]];
        const list = before.probation.length ? "probation" : "protected";
        out.push({ s: mid, ev, duel: true, ms: 3000, say: first ? `${comes} and enters the window, pushing out ${ev.c}. This key becomes a **candidate** for the main part, where it meets the **victim** ${ev.v}, the last key of ${list}. Which of them was used more often?` : `${comes}. It enters the window and pushes out ${ev.c}, which must now compete with ${ev.v}, the last key of ${list}.`, ...rest });
      }
      const text = say || (ev.t === "window" ? `Key ${k} is used again while it's still in the window. This is the purpose of the window: it gives a new key some time to show that it's popular.`
        : ev.t === "protected" ? `Key ${k} is a hit in the protected list and moves to its front.`
        : ev.t === "probation" ? `Key ${k} is used again while it's in probation, which **moves it to the protected list**.${ev.down ? ` Since this list is full, its last key, ${ev.down}, goes back to probation.` : ""}`
        : !ev.v ? `${comes}. It enters the window and pushes out ${ev.c}, for which there's still room in the main part.`
        : ev.out === ev.c ? `The sketch has seen ${ev.c} ${seen(s, ev.c)} and ${ev.v} ${seen(s, ev.v)}, and ${ev.c} must **leave the cache**.${first ? " A candidate only gets in if it was used more often than the victim." : ""}`
        : `The sketch has seen ${ev.c} ${seen(s, ev.c)} and ${ev.v} ${seen(s, ev.v)}. This time, the candidate wins: ${ev.c} **enters the main part**, and ${ev.v} leaves.`);
      out.push({ s: copy(s), ev, ms: quick ? 520 : 2200, say: text, ...rest });
      return out;
    }
    const scans = "As the scan goes on, its keys lose every time, since they were only used once. In the LRU cache, however, they **push out the popular keys** one by one.";
    function film() {
      let s = { window: [], probation: [], safe: [], lru: [], count: {}, hits: 0, lruHits: 0 };
      for (const k of "acebhcbaddihcibfbaagedajffcagbecdebda") use(s, k);
      s = { ...s, hits: 0, lruHits: 0 };
      const story = ["c", "i", "n", "n", "n", ...range(10, (i) => `x${i + 1}`), "a", "b", "c", "n"], frames = [{ s: copy(s), ev: null, i: -1, queue: story, ms: 3400, say: "The bar of a key shows how often the sketch has seen it. For comparison, an LRU cache of the same size receives the same requests." }];
      story.forEach((k, i) => {
        const more = { i, queue: story.slice(i + 1), first: i === 2 }, n = +k.slice(1);
        frames.push(...steps(s, k, { ...more, quick: k[0] === "x" && n > 2, say: n > 2 ? scans : i >= 15 ? "After the scan, the popular keys are requested again. **W-\u2060TinyLFU still contains all of them**, while the LRU cache has lost them to the scan and misses every time." : undefined }));
        if (k === "x1") frames[frames.length - 2].say = "Now a **scan** begins, reading x1, x2, x3 and so on once each. With x1 in the window, n becomes the candidate and must compete with h.";
        if (i >= 15) frames[frames.length - 1].ms = 1300;
      });
      return frames;
    }
    const player = story(fig, film(), draw, 1800), now = () => copy(player.frames[player.i].s);
    let fresh = 10;
    const T = tools(ui), rand = rng(7);
    T.button("New key", () => player.add(steps(now(), `x${++fresh}`)), "is-primary");
    T.button("Scan 10 new keys", () => { const s = now(); player.add(range(10, () => `x${++fresh}`).flatMap((k) => steps(s, k, { quick: true, say: scans }))); });
    T.button("Popular key", () => { const s = now(), all = Object.keys(s.count).filter((k) => s.count[k] > 2); player.add(steps(s, all[Math.floor(rand() * all.length)])); });
    T.button("Reset", () => { player.touched = true; fresh = 10; player.setFrames(film()); });
    board.pick((id) => player.add(steps(now(), id.slice(2))));
    player.playWhenVisible(1200);
  });

  /* --------------------------------- 27: four policies on the same requests */
  // LRU lists of the keys 0 … n - 1 in two arrays. The entry n + h is the head of list h: after it comes the key that was used last.
  function lists(n, heads) {
    const next = new Int32Array(n + heads), prev = new Int32Array(n + heads), home = new Uint8Array(n), size = Array(heads).fill(0);
    for (let h = 0; h < heads; h++) next[n + h] = prev[n + h] = n + h;
    return {
      home, size,                                                  // home[k]: 1 + the list of key k, or 0
      cut(k) { next[prev[k]] = next[k]; prev[next[k]] = prev[k]; size[home[k] - 1]--; home[k] = 0; },
      front(k, h) { const a = n + h, b = next[a]; next[a] = k; prev[k] = a; next[k] = b; prev[b] = k; home[k] = h + 1; size[h]++; },
      last: (h) => prev[n + h],
    };
  }
  // Each policy gets the requests t, the number of different keys n and the size of the cache. It returns 1 for a hit and 0 for a miss.
  const POLICIES = {
    LRU(t, n, cap) {
      const q = lists(n, 1);
      return t.map((k) => { const hit = q.home[k]; if (hit) q.cut(k); else if (q.size[0] === cap) q.cut(q.last(0)); q.front(k, 0); return hit; });
    },
    CLOCK(t, n, cap) {
      const at = new Int32Array(n).fill(-1), page = new Int32Array(cap), bit = new Uint8Array(cap);
      let hand = 0, used = 0;
      return t.map((k) => {
        if (at[k] >= 0) { bit[at[k]] = 1; return 1; }
        let f = used;
        if (used < cap) used++; else {
          while (bit[hand]) { bit[hand] = 0; hand = (hand + 1) % cap; }
          f = hand; hand = (hand + 1) % cap;
          at[page[f]] = -1;
        }
        page[f] = k; bit[f] = 1; at[k] = f;
        return 0;
      });
    },
    // List 0 is the window, 1 is probation and 2 is protected. The counts are exact, stop at 15 and are halved after 10 * cap requests.
    "W-TinyLFU"(t, n, cap) {
      const q = lists(n, 3), count = new Uint8Array(n), room = Math.max(1, Math.floor(cap / 100)), safe = Math.floor((cap - room) * 8 / 10);
      let added = 0;
      return t.map((k) => {
        if (count[k] < 15) count[k]++;
        if (++added === 10 * cap) { for (let i = 0; i < n; i++) count[i] >>= 1; added >>= 1; }
        const was = q.home[k];
        if (was) {
          q.cut(k); q.front(k, was === 1 ? 0 : 2);
          if (q.size[2] > safe) { const down = q.last(2); q.cut(down); q.front(down, 1); }
          return 1;
        }
        q.front(k, 0);
        if (q.size[0] <= room) return 0;
        const c = q.last(0), v = q.last(q.size[1] ? 1 : 2);        // the candidate and the victim
        q.cut(c);
        if (q.size[1] + q.size[2] < cap - room) q.front(c, 1); else if (count[c] > count[v]) { q.cut(v); q.front(c, 1); }
        return 0;
      });
    },
    // Bélády's rule: the key that is needed again the farthest in the future leaves. A heap holds the time of the next use of each key.
    OPT(t, n, cap) {
      const after = Int32Array.from({ length: n }, (_, k) => t.length + k), due = new Int32Array(t.length), here = new Uint8Array(n), heap = [];
      for (let i = t.length - 1; i >= 0; i--) { due[i] = after[t[i]]; after[t[i]] = i; }       // t.length + k: key k never comes again
      const push = (v) => { let i = heap.push(v) - 1; for (; i && heap[(i - 1) >> 1] < v; i = (i - 1) >> 1) heap[i] = heap[(i - 1) >> 1]; heap[i] = v; };
      const pop = () => {
        const top = heap[0], v = heap.pop(), m = heap.length;
        let i = 0;
        for (let c = 1; c < m; c = 2 * i + 1) { if (c + 1 < m && heap[c + 1] > heap[c]) c++; if (heap[c] <= v) break; heap[i] = heap[c]; i = c; }
        if (m) heap[i] = v;
        return top;
      };
      let used = 0;
      return t.map((k, i) => {
        const hit = here[k];
        if (!hit) { if (used < cap) used++; else { const d = pop(); here[d < t.length ? t[d] : d - t.length] = 0; } here[k] = 1; }
        push(due[i]);
        return hit;
      });
    },
  };
  register("cache-policies", (fig) => {
    const N = 60000, KEYS = 3000, SCAN = 1500, NEW = 3000, TURN = 15000, LOOP = 500, SHOWN = 5000, SIZES = range(16, (i) => 50 * (i + 1));
    const W = 866, H = 408, BX = 62, BW = 190, GAP = 14.6, BY = 32, BH = 172, names = Object.keys(POLICIES), TONE = ["is-c0", "is-c3", "is-c1", "is-c7"], rand = rng(5);
    // Zipf's law: key r comes with a probability that is proportional to 1 / (r + 1)^0.9.
    function zipf(seed) {
      const next = rng(seed), sum = new Float64Array(KEYS);
      let all = 0;
      for (let r = 0; r < KEYS; r++) sum[r] = all += (r + 1) ** -0.9;
      return () => { const u = next() * all; let lo = 0, hi = KEYS - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (sum[mid] < u) lo = mid + 1; else hi = mid; } return lo; };
    }
    // The height of key k in a field. On this scale a key gets as much room as it gets requests.
    const popular = (r, n) => Math.log(r + 1 + rand()) / Math.log(n + 1);
    const TRACES = {
      zipf: { name: "Zipf's law", from: 40000, step: 1, make() { const z = zipf(1); return () => z(); }, y: (k) => 1 - popular(k, KEYS), top: "rare", low: "popular" },
      scans: { name: "with scans", from: 43000, step: 1, make() { const z = zipf(2); let fresh = KEYS; return (i) => (i % (NEW + SCAN) < NEW ? z() : fresh++); }, y: (k) => (k < KEYS ? 1 - 0.76 * popular(k, KEYS) : 0.17 * (1 - ((k - KEYS) % SCAN) / SCAN)), top: "scan", low: "popular" },
      shift: { name: "other keys become popular", from: 40000, step: 2, make() { const z = zipf(4); return (i) => (Math.floor(i / TURN) % 2 ? KEYS - 1 - z() : z()); }, y: (k) => (2 * k < KEYS ? 1 - popular(k, KEYS / 2) / 2 : popular(KEYS - 1 - k, KEYS / 2) / 2), top: "popular|later", low: "popular|first" },
      loop: { name: `a loop over ${LOOP} keys`, from: 40000, step: 1, make: () => (i) => i % LOOP, y: (k) => 1 - (k + 0.5) / LOOP, top: `key ${LOOP}`, low: "key 1" },
    };
    // The requests of a trace, the places of the points that we show, and later the results for each size of the cache.
    function load(id) {
      const T = TRACES[id];
      if (T.t) return T;
      const key = T.make();
      T.t = Int32Array.from({ length: N }, (_, i) => key(i));
      T.n = T.t.reduce((a, b) => Math.max(a, b), 0) + 1;
      T.at = range(SHOWN, (i) => T.from + i * T.step);
      const y = Float32Array.from(T.at, (i) => T.y(T.t[i]));
      T.x = new Float32Array(4 * SHOWN); T.h = new Float32Array(4 * SHOWN);
      for (let p = 0; p < 4; p++) for (let i = 0; i < SHOWN; i++) { T.x[p * SHOWN + i] = (BX + p * (BW + GAP) + ((i + 0.5) / SHOWN) * BW) / W; T.h[p * SHOWN + i] = (BY + 3 + y[i] * (BH - 6)) / H; }
      T.runs = SIZES.map(() => []);
      return T;
    }
    // One policy on all of the requests: the share of hits, and the hits among the points that we show.
    function run(T, size, p) {
      const runs = T.runs[size / 50 - 1];
      if (!runs[p]) { const hit = POLICIES[names[p]](T.t, T.n, size); runs[p] = { ratio: hit.reduce((s, v) => s + v, 0) / N, hits: Uint8Array.from(T.at, (i) => hit[i]) }; }
      return runs[p];
    }
    const ui = frame(fig, { title: "Four policies for the same requests" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const dim = (c, share) => `color-mix(in srgb, var(--vz-${c}) ${share}%, var(--fig))`;
    const cloud = new Points(board, [0, 0, W, H], { palette: [dim("bad", 62), "var(--vz-ok)"], size: 1.9, arc: 0.12 });
    let trace = "zipf", size = 300, before = null, timer = 0, tools1 = null;
    const percent = (v) => `${(100 * v).toFixed(1)}\u202f%`;
    // `how`: "fly" for new requests, "wave" when the same requests come again and the hits are found from left to right.
    function draw(how, instant) {
      const T = load(trace), now = range(4, (p) => run(T, size, p)), list = [];
      const c = new Uint8Array(4 * SHOWN), dots = new Float32Array(4 * SHOWN);
      now.forEach((r, p) => { c.set(r.hits, p * SHOWN); });
      for (let i = 0; i < c.length; i++) dots[i] = c[i] ? 1.15 : 0.9;
      if (how === "wave" && before && !instant) {
        const at = new Float32Array(4 * SHOWN);
        for (let i = 0; i < at.length; i++) at[i] = (i % SHOWN) / SHOWN;
        board.clock(0, 0); cloud.set({ x: T.x, y: T.h, c, size: dots, at, was: before }); board.clock(1, 1);
      } else cloud.set({ x: T.x, y: T.h, c, size: dots }, { time: 1.6, instant: instant || how !== "fly" });
      before = { c, size: dots };
      // Four fields, one for each policy.
      now.forEach((r, p) => {
        const x = BX + p * (BW + GAP);
        list.push({ k: `f${p}`, t: "area", x: x - 1, y: BY, w: BW + 2, h: BH, r: 7, c: "" }, { k: `n${p}`, t: "text", x: x + 1, y: 15, s: names[p], a: "start", c: `${TONE[p]} is-strong`, f: 14 }, { k: `r${p}`, t: "text", x: x + BW - 26, y: 15, s: percent(r.ratio), a: "end", c: "is-num", f: 18 }, { k: `u${p}`, t: "text", x: x + BW, y: 17, s: "hits", a: "end", f: 11.5 });
      });
      T.top.split("|").forEach((s, i) => list.push({ k: `ht${i}`, t: "text", x: BX - 8, y: BY + 10 + 14 * i, s, a: "end", f: 11.5 }));
      T.low.split("|").reverse().forEach((s, i) => list.push({ k: `hl${i}`, t: "text", x: BX - 8, y: BY + BH - 10 - 14 * i, s, a: "end", f: 11.5 }));
      // The hit ratio for each size of the cache. The curves grow while the browser computes them.
      const ax = chart({ k: "c", x: BX, y: 256, w: 706, h: 110, xs: [50, 800], ys: [0, 1], xt: [50, 200, 400, 600, 800], yt: [0, 0.5, 1], yf: (v) => `${100 * v}\u202f%` });
      list.push(...ax.shapes, { k: "cy", t: "text", x: BX - 8, y: 238, s: "hits", a: "end", f: 11.5 }, { k: "cn", t: "text", x: BX + 706, y: 398, s: "size of the cache, in keys", a: "end", f: 11.5 });
      const ends = [];
      names.forEach((name, p) => {
        const pts = SIZES.map((s, j) => (T.runs[j][p] ? [ax.X(s), ax.Y(T.runs[j][p].ratio)] : null));
        pts.forEach((q, j) => { if (j && q && pts[j - 1]) list.push({ k: `${name}${j}`, t: "line", x: pts[j - 1][0], y: pts[j - 1][1], x2: q[0], y2: q[1], c: `${TONE[p]} is-bold`, start: pts[j - 1] }); });
        list.push({ k: `d${p}`, t: "dot", x: ax.X(size), y: ax.Y(now[p].ratio), r: 5, c: `${TONE[p]} is-f`, g: 0.2 });
        if (pts[15]) ends.push([name, pts[15][1], p]);
      });
      // The names at the ends of the curves need some room between them.
      ends.sort((a, b) => a[1] - b[1]);
      for (let turn = 0; turn < 12; turn++) for (let i = 1; i < ends.length; i++) { const lack = 13 - (ends[i][1] - ends[i - 1][1]); if (lack > 0) { ends[i][1] += lack / 2; ends[i - 1][1] -= lack / 2; } }
      ends.forEach(([name, y, p]) => list.push({ k: `e${p}`, t: "text", x: BX + 706 + 10, y, s: name, a: "start", c: TONE[p], f: 11.5 }));
      list.push({ k: "at", t: "line", x: ax.X(size), y: 244, x2: ax.X(size), y2: 366, c: "is-cur" }, { k: "size", t: "cell", x: ax.X(size), y: 232, w: 74, h: 24, r: 12, s: `${size} keys`, f: 12.5, c: "is-cur is-f is-grab", g: 0.3, z: 0.7, say: `The cache has ${size} keys. You can move this.` });
      board.draw(list, instant);
    }
    // The other sizes are computed one by one, so that the page stays quick.
    function rest() {
      clearTimeout(timer);
      const T = load(trace), job = SIZES.flatMap((s, j) => range(4, (p) => [s, j, p])).find(([, j, p]) => !T.runs[j][p]);
      if (!job) return;
      timer = setTimeout(() => { run(T, job[0], job[2]); if (job[2] === 3) draw("", false); rest(); }, 12);
    }
    // What the picture shows for the requests `trace` and a cache of `size` keys.
    function words(trace, size) {
      if (trace === "zipf" && size !== 300) return "**A larger cache helps less and less.** The most popular keys already fit into a small one, and every further key is used less often than those.";
      if (trace === "zipf") return "Every point is a request: time runs to the right, and the popular keys are at the bottom. A **hit** is green and a **miss** is red. Only OPT knows the future.";
      if (trace === "scans" && size !== 300) return "A scan reads more new keys than the cache can hold. At its end, **LRU has lost all of the popular keys**. With W-\u2060TinyLFU, the scanned keys hardly ever get beyond the window.";
      if (trace === "scans") return `After every ${comma(NEW)} requests, a scan reads ${comma(SCAN)} new keys. No cache can have a hit for them. But after the scan, **LRU and CLOCK also miss popular keys**, which it has pushed out.`;
      if (trace === "shift" && size !== 300) return "W-\u2060TinyLFU halves its counts after a number of requests that grows with the cache. A larger cache therefore **forgets the old keys more slowly**, and from 700 keys on, LRU has a few more hits.";
      if (trace === "shift") return "In the middle of the picture, other keys become popular. LRU adapts quickly, since it lets every new key in. W-\u2060TinyLFU must first **forget its old counts** by halving them.";
      if (size >= LOOP) return `All of the ${LOOP} keys in the loop now fit into the cache. After the first round, **every request is a hit**.`;
      return `**LRU doesn't have a single hit**: before a key comes back, ${LOOP - 1} others have been used. OPT keeps ${size - 1} of them and lets the rest pass. W-\u2060TinyLFU is almost as good.`;
    }
    function show(how, instant) {
      draw(how, instant);
      if (tools1) { tools1.trace.set(trace); tools1.size.set(size); }
      ui.setCaption(words(trace, size));
      rest();
    }
    // Paper shows the whole curves.
    onPaper(() => { clearTimeout(timer); for (const s of SIZES) for (let p = 0; p < 4; p++) run(load(trace), s, p); draw("", true); });
    const TOUR = [["zipf", 300], ["scans", 300], ["shift", 300], ["loop", 500], ["loop", 300]];
    const player = new Player(fig, { frames: TOUR, interval: 6500, say: ([t, s]) => words(t, s), apply([t, s], i, instant) { const how = t !== trace ? "fly" : "wave"; trace = t; size = s; show(how, instant); } });
    const T = tools(ui);
    tools1 = {
      trace: T.toggle("Requests", Object.entries(TRACES).map(([id, q]) => [id, q.name]), trace, (id) => { player.touched = true; player.pause(); trace = id; show("fly", false); }),
      size: T.slider("Size of the cache", { min: 50, max: 800, step: 50, value: size, format: (v) => `${v} keys` }, (v) => { player.touched = true; player.pause(); size = v; show("", false); }),
    };
    board.drag((key, x) => { const s = Math.max(50, Math.min(800, 50 * Math.round((50 + ((x - BX) / 706) * 750) / 50))); if (s === size) return; player.touched = true; player.pause(); size = s; show("", false); });
    player.playWhenVisible(5000);
  });

  /* ------------------------------------------- 28: the low bits choose the bucket */
  register("hash-flooding", (fig) => {
    const KEYS = 4096, B = 64, LOW = 6, BITS = 24, W = 866, H = 394, X0 = 14, DX = (W - 2 * X0) / B, YB = 382, TALL = 232, PER = 4, SEED = 0x5ec2e7n;
    const bx = (b) => X0 + (b + 0.5) * DX, bitX = (i) => 688 - i * 23, CHIP = 774, YK = 30, YH = 66;
    // mix can be inverted, so for each hash value there is a key. These keys all have hashes with six zeros at the end.
    const inverse = (c) => { let x = c; for (let i = 0; i < 6; i++) x = U64(x * (2n - c * x)); return x; }, C1 = inverse(0xff51afd7ed558ccdn), C2 = inverse(0xc4ceb9fe1a85ec53n);
    const unmix = (h) => { h ^= h >> 33n; h = U64(h * C2); h ^= h >> 33n; h = U64(h * C1); return h ^ (h >> 33n); };
    const HASH = { identity: (key) => key, mix, seed: (key) => mix(key ^ SEED) }, keyOf = (q, i) => (q.keys === "attack" ? unmix(BigInt(i * B)) : BigInt(i) << BigInt(q.k));
    const done = {};                                       // the buckets of all keys, for each setting that we have seen
    function fill(q) {
      const id = `${q.hash} ${q.keys} ${q.keys === "attack" ? "" : q.k}`;
      if (!done[id]) {
        const at = Uint8Array.from({ length: KEYS }, (_, i) => (q.hash === "identity" && q.keys !== "attack" ? (i * 2 ** q.k) % B : Number(HASH[q.hash](keyOf(q, i)) & 63n))), size = new Uint16Array(B), place = Uint16Array.from(at, (b) => size[b]++);
        done[id] = { at, size, place, most: Math.max(...size), empty: size.filter((n) => !n).length, compares: size.reduce((s, n) => s + n * (n + 1) / 2, 0) / KEYS };
      }
      return done[id];
    }
    const ui = frame(fig, { title: "4,096 keys in 64 buckets" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage), rand = rng(28), noise = Float32Array.from({ length: KEYS }, rand);
    const cloud = new Points(board, [0, 0, W, H], { palette: range(32, (i) => ramp(i / 31)), size: 2.7, arc: 0.18 }), colour = Uint8Array.from({ length: KEYS }, (_, i) => (i % B) >> 1);
    let state = { hash: "identity", keys: "steps", k: 0 }, pick = 1389, controls = null;
    // `rain`: the keys come from above. Otherwise they fly from their old buckets to the new ones.
    function pour(rain, instant) {
      const s = fill(state), step = Math.min(4.2, TALL / Math.ceil(s.most / PER)), x = new Float32Array(KEYS), y = new Float32Array(KEYS), delay = new Float32Array(KEYS);
      for (let i = 0; i < KEYS; i++) {
        const n = s.place[i];
        x[i] = (bx(s.at[i]) + ((n % PER) - 1.5) * 2.9) / W;
        y[i] = (YB - 3 - (Math.floor(n / PER) + 0.5) * step) / H;
        delay[i] = rain ? 0.2 * noise[i] + 0.8 * (n / s.most) : 0.6 * noise[i];
      }
      if (rain && !instant) cloud.set({ x: x.map((v, i) => v + (noise[i] - 0.5) * 0.02), y: y.map((_, i) => 0.24 + 0.05 * noise[(i * 7) % KEYS]), c: colour }, { instant: true });
      cloud.set({ x, y, c: colour, delay }, { time: rain ? 2.2 : 1.5, instant });
    }
    function draw(instant) {
      const s = fill(state), list = [], key = keyOf(state, pick), hash = HASH[state.hash](key), b = s.at[pick], step = Math.min(4.2, TALL / Math.ceil(s.most / PER)), top = (n) => YB - 3 - Math.ceil(n / PER) * step;
      for (let i = 0; i < B; i++) list.push({ k: `b${i}`, t: "area", x: bx(i) - DX / 2 + 0.6, y: YB - TALL - 6, w: DX - 1.2, h: TALL + 6, r: 4, c: `is-pick ${i === b ? "is-cur" : "is-soft"}`, o: i === b ? 1 : 0.7, say: `Bucket ${i}: ${plural(s.size[i], "key")}` });
      // The bits of one key and of its hash. A bit of i keeps its cell, so a larger k pushes the bits to the left.
      const shift = state.keys === "attack" ? 0 : state.k, bit = (v, i) => Number((v >> BigInt(i)) & 1n);
      list.push({ k: "low", t: "area", x: bitX(LOW - 1) - 15, y: YH - 16, w: LOW * 23 + 7, h: 32, r: 9, c: "is-cur" });
      list.push({ k: "kn", t: "text", x: 122, y: YK, s: state.keys === "attack" ? "attacker's key" : `key ${pick} · 2`, a: "end", c: "is-strong", f: 13 }, { k: "hn", t: "text", x: 122, y: YH, s: { identity: "hash = key", mix: "mix(key)", seed: "mix(key ^ seed)" }[state.hash], a: "end", c: "is-code is-strong", f: 13 });
      if (state.keys !== "attack") list.push({ k: "ke", t: "text", x: 123, y: YK - 6, s: state.k, a: "start", c: "is-strong", f: 10.5 });
      [key, hash].forEach((v, i) => { if (v >> BigInt(BITS)) list.push({ k: `d${i}`, t: "text", x: 137, y: i ? YH : YK, s: "…", f: 13 }); });       // there are more bits
      for (let i = 0; i < BITS; i++) {
        const one = bit(key, i), h = bit(hash, i), mine = i >= shift, id = mine ? `i${i - shift}` : `z${i}`;
        list.push({ k: `k${id}`, t: "cell", x: bitX(i), y: YK, w: 20, h: 23, r: 5, s: one, f: 12, c: `is-mono bd-flat ${mine ? (one ? "is-c1" : "") : "is-slot"}`, start: [bitX(i) + (mine ? 0 : 40), YK] });
        const same = state.hash === "identity", hid = same ? id : `m${i}`;
        list.push({ k: `h${hid}`, t: "cell", x: bitX(i), y: YH, w: 20, h: 23, r: 5, s: h, f: 12, c: `is-mono bd-flat ${i < LOW ? "is-cur is-f" : same && !mine ? "is-slot" : h ? "is-c1" : ""}`, g: i < LOW ? 0.12 : 0, start: [bitX(i), YK] });
      }
      const x = bx(b);
      list.push({ k: "bn", t: "cell", x: CHIP, y: YH, w: 104, h: 28, r: 14, s: `bucket ${b}`, f: 14, c: "is-cur is-f", g: 0.25, z: 0.5 }, { k: "eq", t: "line", x: bitX(0) + 17, y: YH, x2: CHIP - 55, y2: YH, head: 7, c: "is-cur" });
      list.push({ k: "go", t: "line", x: CHIP, y: YH + 15, x2: x, y2: Math.max(YH + 44, top(s.size[b]) - 16), q: [x + 0.3 * (CHIP - x), YH + 60], head: 9, c: "is-cur", g: 0.1 }, { k: "me", t: "dot", x, y: top(s.size[b]) - 5, r: 5, c: "is-cur is-f", g: 0.3, z: 0.6 });
      // How many keys there are in the fullest bucket.
      const bad = s.most > 2 * KEYS / B, x0 = bx(s.size.indexOf(s.most)) + 12, y0 = top(s.most) + 14, room = DX * B / (B - s.empty);
      if (bad && room > 100) list.push({ k: "most", t: "text", x: x0, y: y0, s: `${comma(s.most)} keys`, a: "start", c: "is-bad is-strong is-num", f: room > 150 ? 20 : 15 }, { k: "one", t: "text", x: x0, y: y0 + 20, s: "in one bucket", a: "start", f: 12 });
      board.draw(list, instant);
      board.follow(x, instant);
      show([["keys", comma(KEYS)], ["empty buckets", `${s.empty} of ${B}`, s.empty > 8 ? "is-bad" : "is-ok"], ["keys in the fullest bucket", comma(s.most), bad ? "is-bad" : "is-ok"], ["compares to find a key, on average", s.compares < 1000 ? s.compares.toFixed(1) : comma(s.compares), bad ? "is-bad" : "is-ok"]]);
    }
    // What the picture shows for these keys and this hash.
    function words({ hash, keys, k }) {
      if (keys === "attack") return hash === "mix" ? `If somebody knows the mixing hash, they can compute keys for which the low ${LOW} bits of the hash are 0. **All of these keys fall into one bucket**, and a few kilobytes of them keep a server busy for minutes.` : hash === "seed" ? "With a **secret seed**, the attacker can no longer compute the hashes. The same keys now spread over all of the buckets." : "These keys were computed for the mixing hash. With the identity, they spread over all of the buckets.";
      if (hash === "seed") return "This is the mixing hash with a secret seed. For these keys, it makes no difference, since the seed only helps **against an attacker**.";
      if (hash === "mix") return `The mixing hash makes every bit of the result depend on every bit of the key. The low ${LOW} bits therefore **look random**, ${k ? `even for these multiples of ${comma(2 ** k)}` : "whatever the keys look like"}.`;
      if (!k) return `The low ${LOW} bits of the hash choose the bucket of a key. With the identity, this hash is simply the key itself, which works perfectly for the keys 0, 1, 2, …`;
      if (k < LOW) return `These keys are multiples of ${2 ** k}, and their last ${k === 1 ? "bit is" : `${k} bits are`} always 0. **Only ${B - fill({ hash, keys, k }).empty} of the ${B} buckets** can ever get a key.`;
      return `As multiples of ${comma(2 ** k)}, all of these keys end with at least ${LOW} zeros and **fall into bucket 0**. In our measurement, 40,000 such keys made the table 1,700 times slower.`;
    }
    function set(more, { rain = false, instant = false } = {}) {
      state = { ...state, ...more };
      if (controls) { controls.hash.set(state.hash); controls.keys.set(state.keys); controls.k.set(state.k); }
      pour(rain, instant);
      draw(instant);
      ui.setCaption(words(state));
    }
    const TOUR = [{ hash: "identity", keys: "steps", k: 0 }, { hash: "identity", keys: "steps", k: 3 }, { hash: "identity", keys: "steps", k: 8 }, { hash: "mix", keys: "steps", k: 8 }, { hash: "mix", keys: "attack", k: 8 }, { hash: "seed", keys: "attack", k: 8 }];
    const player = new Player(fig, { frames: TOUR, interval: 5500, say: words, apply(f, i, instant) { set(f, { instant }); } });
    const mine = (more, how) => { player.touched = true; player.pause(); set(more, how); }, T = tools(ui);
    // The button also chooses another key for the bits above, so it does something for a reader who has turned off motion.
    T.button("Drop the keys", () => {
      pick = Math.floor(rand() * KEYS);
      mine({}, { rain: !reduced.matches });
      ui.setCaption(`The same keys fall once more, and the bits above now belong to another one of them. The low ${LOW} bits of its hash choose **bucket ${fill(state).at[pick]}**.`);
    }, "is-primary");
    controls = {
      hash: T.toggle("Hash", [["identity", "identity"], ["mix", "mixing"], ["seed", "secret seed"]], state.hash, (hash) => mine({ hash })),
      keys: T.toggle("Keys", [["steps", "multiples of 2ᵏ"], ["attack", "from an attacker"]], state.keys, (keys) => mine({ keys })),
      k: T.slider("k", { min: 0, max: 12, value: state.k }, (k) => mine({ k, keys: "steps" })),
    };
    // A click on a bucket shows one of its keys.
    board.pick((key) => {
      const b = +key.slice(1), s = fill(state), all = range(KEYS).filter((i) => s.at[i] === b);
      player.touched = true; player.pause();
      if (all.length) { pick = all[Math.floor(rand() * all.length)]; draw(false); ui.setCaption(`This is ${all.length === 1 ? "the only key" : `one of the ${comma(all.length)} keys`} in bucket ${b}, which means that the low ${LOW} bits of its hash are the number ${b}.`); } else ui.setCaption(`Bucket ${b} is empty, since none of these keys has a hash that ends with the bits of ${b}.`);
    });
    onView(fig, () => { if (!player.touched && !reduced.matches && player.i === 0) pour(true, false); });
    player.playWhenVisible(5000);
  });

  /* ------------------------------- 28: linear probing and Robin Hood hashing */
  register("open-addressing", (fig) => {
    // A slot holds [key, home slot], or nothing. How far is the key with this home from it, if it lies in slot i?
    const far = (t, i, home) => (i - home + t.length) % t.length;
    // Puts a key into the table and returns the stops of its walk: the slots where a key lands, and the key that it pushes out.
    function insert(t, key, home, robin) {
      const stops = [];
      let hand = [key, home];
      for (let i = home; ; i = (i + 1) % t.length) {
        const there = t[i];
        if (there && !(robin && far(t, i, there[1]) < far(t, i, hand[1]))) continue;      // Robin Hood: a key that is closer to its home has to give up its slot
        t[i] = hand;
        stops.push({ key: hand[0], i, out: there && there[0] });
        if (!there) return stops;
        hand = there;                                                                      // the key that was pushed out walks on
      }
    }
    // The slots that a lookup reads. It ends at the key, at an empty slot, and with Robin Hood at a key that is closer to its home.
    function find(t, key, home, robin) {
      const read = [];
      for (let i = home; ; i = (i + 1) % t.length) {
        const there = t[i];
        read.push(i);
        if (!there || there[0] === key || (robin && far(t, i, there[1]) < far(t, i, home))) return read;
      }
    }
    const RULES = [["linear", "probing"], ["Robin", "Hood"]], SLOTS = 16, FULL = 14, W = 866, H = 388, DX = 47, X = (i) => 131 + i * DX, Y = [118, 306], PACE = 0.13;
    const ui = frame(fig, { title: "Linear probing and Robin Hood hashing" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    const sum = (t) => t.reduce((s, q, i) => s + (q ? far(t, i, q[1]) : 0), 0), most = (t) => t.reduce((s, q, i) => Math.max(s, q ? far(t, i, q[1]) : 0), 0);

    /* --- the small tables. f.t: both tables, f.walk: a key that walks, with the slots that it reads in each table, f.land: the stops of the last insert */
    function small(f, instant) {
      const list = [], top = [];
      RULES.forEach((name, r) => {
        const t = f.t[r], y = Y[r], walk = f.walk && f.walk.read[r], land = f.land ? f.land[r] : [], order = new Map(land.map((q, j) => [q.key, j]));
        list.push({ k: `n${r}`, t: "text", x: 12, y: y - 9, s: name[0], a: "start", c: "is-strong", f: 14 }, { k: `m${r}`, t: "text", x: 12, y: y + 9, s: name[1], a: "start", c: "is-strong", f: 14 }, { k: `d${r}`, t: "text", x: X(0) - 32, y: y + 32, s: "distance", a: "end", f: 11.5 });
        for (let i = 0; i < SLOTS; i++) list.push({ k: `s${r}${i}`, t: "cell", x: X(i), y, w: 43, h: 38, r: 9, c: "is-slot" }, { k: `i${r}${i}`, t: "text", x: X(i), y: y + 49, s: i, c: "is-tick" });
        // The slots that the walk has read. They light up one after another.
        if (walk) walk.forEach((i, j) => list.push({ k: `r${r}${i}`, t: "area", x: X(i) - 23.5, y: y - 21, w: 47, h: 42, r: 11, c: "is-cur", delay: 0.25 + j * PACE }));
        t.forEach((q, i) => {
          if (!q) return;
          const [key, home] = q, d = far(t, i, home), j = order.has(key) ? order.get(key) : -1, late = j >= 0 ? { delay: 0.1 + j * 0.3 } : {}, now = f.walk && f.walk.key === key && f.found && walk[walk.length - 1] === i, v = Math.min(1, d / 9);
          // An arc from the home slot to the place of the key.
          const rise = 12 + 6.2 * d, tone = { v, c: d > 5 ? "is-bold" : "", o: f.walk && !now ? 0.35 : 1, ...late };
          if (d && i > home) list.push({ k: `a${r}${key}`, t: "line", x: X(home), y: y - 21, x2: X(i), y2: y - 21, q: [(X(home) + X(i)) / 2, y - 21 - 2 * rise], head: 7, ...tone });
          else if (d) list.push({ k: `a${r}${key}`, t: "line", x: X(home), y: y - 21, x2: W + 20, y2: y - 21 - rise, q: [X(home) + 20, y - 21 - rise], ...tone }, { k: `b${r}${key}`, t: "line", x: X(0) - 44, y: y - 21 - rise, x2: X(i), y2: y - 21, q: [X(i) - 12, y - 21 - rise], head: 7, ...tone });
          (j >= 0 || now ? top : list).push({ k: `c${r}${key}`, t: "cell", x: X(i), y, w: 41, h: 36, r: 8, s: key, f: 16, v, c: `is-pick ${now ? "is-thick" : ""}`, z: j >= 0 || now ? 0.9 : 0.35, g: now || (j >= 0 && !f.walk) ? 0.3 : 0, ...late, ...(j >= 0 ? { hop: j ? 34 : 0, start: [X(i), y - 46] } : { start: [X(i), y - 46] }), say: `Look up key ${key}` }, { k: `t${r}${key}`, t: "text", x: X(i), y: y + 32, s: d, c: "is-num", f: 13, ...late, start: [X(i), y + 32] });
        });
        // The key that walks above the table. After the last slot comes slot 0.
        if (walk) {
          const { key, home } = f.walk, end = walk[walk.length - 1], wrap = end < home, tile = { t: "cell", w: 37, h: 32, r: 9, s: key, f: 15, c: "is-cur is-f", g: 0.3, z: 1.2 }, up = y - 46;
          if (!wrap) top.push({ k: `w${r}`, ...tile, x: X(end), y: up, start: [X(home), up], delay: 0.25, time: Math.max(0.05, (walk.length - 1) * PACE) });
          else top.push({ k: `w${r}`, ...tile, x: X(SLOTS) + 20, y: up, start: [X(home), up], delay: 0.25, time: (SLOTS - home) * PACE }, { k: `v${r}`, ...tile, x: X(end), y: up, start: [X(-1), up], delay: 0.25 + (SLOTS - home) * PACE, time: (end + 1) * PACE });
          top.push({ k: `wt${r}`, t: "text", x: 12, y: y - 42, s: walk.length, a: "start", c: "is-cur is-strong is-num", f: 24, from: 0, delay: 0.25, time: walk.length * PACE }, { k: `wu${r}`, t: "text", x: 12, y: y - 66, s: walk.length === 1 ? "slot read" : "slots read", a: "start", f: 11.5 });
        }
      });
      board.draw([...list, ...top], instant);
      // On a phone, the board shows the middle between the ends of the two walks.
      const ends = f.walk ? f.walk.read.map((q) => q[q.length - 1]) : f.land ? f.land.map((q) => q[0].i) : null;
      board.follow(ends ? X((ends[0] + ends[1]) / 2) : 0, instant);
      show([["keys", `${f.t[0].filter(Boolean).length} in ${SLOTS} slots`], ["all distances together", `${sum(f.t[0])} and ${sum(f.t[1])}`], ["longest distance, linear probing", most(f.t[0]), most(f.t[0]) > 5 ? "is-bad" : ""], ["Robin Hood", most(f.t[1]), "is-ok"]]);
    }

    /* --- the large tables: a slot is a bar, and its height is the distance of its key, up for linear probing and down for Robin Hood.
       A new key only takes a slot from a key with a smaller distance, so a bar can only grow. The clock of the board is the load factor.
       It has a short break at each load that the slider can choose, and the newest bars lose their light there. */
    const BIG = 4096, SEED = 7936n, MOST = 0.9, LX = 60, LW = 794, MID = 302, SCALE = 0.93, BAND = 8, SHADES = 28, loads = {};
    const moment = (share) => share + 0.008 * Math.max(0, Math.floor(40 * share + 1e-6) - 19);
    let homes = null, bars = null;
    const hashes = () => homes || (homes = Uint16Array.from({ length: BIG }, (_, k) => Number(mix(BigInt(k) ^ SEED) & BigInt(BIG - 1))));
    function build(load) {
      if (loads[load]) return loads[load];
      const home = hashes(), n = Math.round(BIG * load);
      return loads[load] = RULES.map((_, r) => {
        const t = Array(BIG).fill(null);
        for (let k = 0; k < n; k++) insert(t, k, home[k], r === 1);
        let read = 0;
        for (let h = 0; h < BIG; h++) read += find(t, -1, h, r === 1).length;
        return { n, most: most(t), mean: sum(t) / n, miss: read / BIG };
      });
    }
    // All of the bars, cut into short pieces: a piece appears when its key is inserted, and its colour is its height.
    function skyline() {
      const home = hashes(), ends = [], kind = [], from = [], to = [];
      RULES.forEach((_, r) => {
        const t = Array(BIG).fill(null), top = new Float32Array(BIG), way = r ? 1 : -1, y = (d) => MID + way * (4 + d * SCALE);
        for (let k = 0; k < BIG * MOST; k++) for (const stop of insert(t, k, home[k], r === 1)) {
          const x = LX + ((stop.i + 0.5) / BIG) * LW, d = far(t, stop.i, home[stop.key]) + 2, was = top[stop.i], when = (h) => moment(k / BIG) + (h - was) / (d - was) / BIG;
          for (let a = was; a < d;) {
            const b = Math.min(d, (Math.floor(a / BAND) + 1) * BAND);
            ends.push(x, y(a), x, y(b)); kind.push(Math.min(SHADES - 1, Math.floor((SHADES - 1) * Math.sqrt(a / 230)))); from.push(when(a)); to.push(when(b));
            a = b;
          }
          top[stop.i] = d;
        }
      });
      return { ends, kind, from, to };
    }
    function large(f, instant, fresh) {
      const both = build(f.load);
      if (!bars) { bars = new Lines(board, range(SHADES, (i) => [ramp(i / (SHADES - 1)), 1.1]), { fade: 0.0016 }); bars.set(skyline()); }
      if (fresh) board.clock(-0.01, 0);
      board.clock(moment(f.load) - 0.0005, instant ? 0 : f.ms ? 2.2 : 0.3);
      const list = [], tick = (v, r) => { const ty = MID + (r ? 1 : -1) * (4 + (v + 2) * SCALE); list.push({ k: `g${r}${v}`, t: "line", x: LX - 4, y: ty, x2: LX + LW, y2: ty, c: "is-hair is-grid" }, { k: `l${r}${v}`, t: "text", x: LX - 10, y: ty, s: v, a: "end", c: "is-tick" }); };
      [50, 100, 150, 200, 250].forEach((v) => tick(v, 0)); tick(50, 1);
      list.push({ k: "mid", t: "line", x: LX - 4, y: MID, x2: LX + LW, y2: MID, c: "is-axis" });
      both.forEach((q, r) => {
        const ty = r ? H - 14 : 22;
        list.push({ k: `N${r}`, t: "text", x: LX + 6, y: ty, s: RULES[r].join(" "), a: "start", c: "is-strong", f: 15 }, { k: `M${r}`, t: "text", x: LX + LW, y: ty, s: `longest distance ${q.most}`, a: "end", c: `${r ? "is-ok" : "is-bad"} is-strong`, f: 15 });
      });
      list.push({ k: "yn", t: "text", x: 8, y: 22, s: "distance", a: "start", f: 11.5 });
      board.draw(list, instant);
      show([["keys", `${comma(both[0].n)} in ${comma(BIG)} slots`], ["mean distance", `${both[0].mean.toFixed(1)} and ${both[1].mean.toFixed(1)}`], ["slots read for a missing key, linear probing", both[0].miss.toFixed(1), "is-bad"], ["Robin Hood", both[1].miss.toFixed(1), "is-ok"]]);
    }

    /* --- the film */
    let view = "small", load = 0.875, T = null;
    function draw(f, instant) {
      const was = view;
      view = f.load ? "large" : "small";
      if (f.load) { load = f.load; large(f, instant, was === "small"); } else { if (was === "large") board.clock(-0.01, 0); small(f, instant); }
      if (T) { T.view.set(view); T.load.set(100 * load); }
      ui.setCaption(f.say);
    }
    const copy = (t) => t.map((q) => [...q]), slots = (n) => plural(n, "slot");
    // An insert has two steps: first the key walks, then it lands, and with Robin Hood it pushes other keys on.
    function put(t, key, home) {
      const next = copy(t), land = next.map((q, r) => insert(q, key, home, r === 1)), read = land.map((stops, r) => { const out = []; for (let i = home; ; i = (i + 1) % SLOTS) { out.push(i); if (i === stops[0].i) return out; } });
      const [a, b] = land.map((stops, r) => far(next[r], stops[0].i, home)), stop = land[1][0], d = stop.out ? far(next[1], stop.i, t[1][stop.i][1]) : 0, most = Math.max(...read.map((q) => q.length));
      const first = a === 0 && b === 0 ? `Key ${key} belongs in slot ${home}, which is free in both tables.` : stop.out ? `Key ${key} belongs in slot ${home}. Linear probing takes it to the next free slot, ${slots(a)} from home. With Robin Hood, it **stops at ${stop.out}**, which is only ${slots(d)} from home, while ${key} has already walked ${b}.` : `Key ${key} belongs in slot ${home}. Both tables put it into the next free slot, ${slots(a)} from home.`;
      const second = stop.out ? `${key} takes the slot of ${stop.out}, which must walk on. ${land[1].length > 2 ? `Other keys are pushed out in the same way. In the end, ${land[1].length - 1} keys have moved a little, and **none of them is far from home**.` : "This key has only moved a little and is still **close to its home**."}` : `Key ${key} is now in its slot.`;
      return [{ t: copy(t), walk: { key, home, read }, ms: 1500 + 1000 * most * PACE + (stop.out ? 1800 : 0), say: first }, { t: next, land, ms: stop.out ? 3600 : 1200, say: second }];
    }
    function look(t, key, home) {
      const read = t.map((q, r) => find(q, key, home, r === 1)), end = read[1][read[1].length - 1], there = t[1][end], hit = there && there[0] === key, [a, b] = read.map((q) => q.length);
      const say = hit ? `We look for key ${key}, starting at its home slot ${home}. ${a === b ? `Both lookups read ${slots(a)}.` : `Linear probing reads ${slots(a)}, compared to ${b} with Robin Hood.`}`
        : `Key ${key} isn't in the table. Linear probing reads ${slots(a)}, up to the next empty one. Robin Hood stops after ${b}${there ? `: ${there[0]} is closer to its home than ${key} would be in this slot, and **${key} would have taken it**` : ""}.`;
      return { t: copy(t), walk: { key, home, read }, found: hit, ms: 3000 + 1000 * Math.max(a, b) * PACE, say };
    }
    const words = (l, first) => {
      const [a, b] = build(l), part = `${+(100 * l).toFixed(1)}\u202f%`;
      return first ? `In these tables of ${comma(BIG)} slots, a bar shows how far the key in a slot is from its home. With ${part} of the slots full, the **longest distance** is ${a.most} with linear probing and ${b.most} with Robin Hood.`
        : l < 0.7 ? `With ${part} of the slots full, most of the keys are still close to home. The **longest distance** is ${a.most} with linear probing and ${b.most} with Robin Hood.`
        : `At ${part}, the mean distance is still ${a.mean.toFixed(1)} slots in both tables. However, a key behind a long cluster can be ${a.most} slots from home with linear probing, compared to at most **${b.most} with Robin Hood**.`;
    };
    const wide = (l, first) => ({ load: l, ms: 5000, say: words(l, first) });
    function film() {
      let t = [Array(SLOTS).fill(null), Array(SLOTS).fill(null)];
      const homeOf = (q) => [q[0], +q.slice(1)], add = (list) => list.split(" ").map(homeOf).forEach(([k, h]) => t.forEach((q, r) => insert(q, k, h, r === 1)));
      add("A2 B2 C3 D2 E4 F7 G3 H8");
      const out = [{ t: copy(t), ms: 4200, say: "Both tables contain the same eight keys. An arc leads from the home slot of a key to the slot in which the key has ended up, and the number is its distance." }];
      const go = (k, h) => { const s = put(t, k, h); out.push(...s); t = copy(s[1].t); };
      go("I", 2);
      const before = copy(t);
      const land = [[], []];
      for (const [k, h] of ["J9", "K12", "L12"].map(homeOf)) t.forEach((q, r) => land[r].push(...insert(q, k, h, r === 1)));
      out.push({ t: copy(t), land, ms: 2600, say: "J, K and L find a free slot close to their homes in both tables." });
      go("M", 5);
      out[out.length - 1].say = `The sum of all distances is ${sum(t[0])} in both tables, since a swap merely passes the walk on to another key. But the **longest distance** is ${most(t[0])} with linear probing and ${most(t[1])} with Robin Hood.`;
      out[out.length - 1].ms = 5200;
      out.push(look(t, "M", 5), look(t, "Z", 3), wide(0.75, true), wide(0.875));
      return out;
    }
    const player = story(fig, film(), draw, 2400), rand = rng(16);
    const now = () => { for (let i = player.i; i >= 0; i--) if (player.frames[i].t) { const f = player.frames[i], next = player.frames[i + 1]; return copy(f.walk && !f.found && next && next.land && next.land[0][0].key === f.walk.key ? next.t : f.t); } return film()[0].t; };
    const T0 = tools(ui);
    T0.button("Insert a key", () => {
      const t = now(), used = t[0].filter(Boolean);
      if (used.length >= FULL) { player.add([{ t, ms: 3000, say: `With ${FULL} of the ${SLOTS} slots full, the load factor is 7/8. At this point, our table would double its capacity before taking another key.` }]); return; }
      const key = "ABCDEFGHIJKLMNOP".split("").find((k) => !used.some((q) => q[0] === k)), full = range(SLOTS).filter((i) => t[0][i]);
      player.add(put(t, key, full[Math.floor(rand() * full.length)]));
    }, "is-primary");
    T0.button("Look up a missing key", () => { const t = now(), full = range(SLOTS).filter((i) => t[0][i] && t[1][i]); player.add([look(t, "Z", full[Math.floor(rand() * full.length * 0.7)])]); });
    T = {
      view: T0.toggle("Slots", [["small", SLOTS], ["large", comma(BIG)]], view, (v) => player.add([v === "large" ? wide(load, true) : { t: now(), ms: 2400, say: "These are the small tables again. You can click on a key to look it up." }])),
      load: T0.slider("Full slots", { min: 50, max: 90, step: 2.5, value: 100 * load, format: (v) => `${v}\u202f%` }, (v) => { player.touched = true; player.pause(); draw({ load: v / 100, say: words(v / 100) }, false); }),
    };
    T0.button("Reset", () => { player.touched = true; player.setFrames(film()); });
    board.pick((id) => { const t = now(), q = t[+id[1]].find((s) => s && s[0] === id.slice(2)); if (q) player.add([look(t, q[0], q[1])]); });
    player.playWhenVisible(1200);
  });

  /* ------------------------------------------ 28: one lookup in a Swiss table */
  register("swiss-probe", (fig) => {
    const CODE = `const auto h2 = static_cast<std::int8_t>(h & 127);  // g = (h >> 7) & (groups() - 1)
const auto bytes = _mm_loadu_si128(reinterpret_cast<const __m128i*>(&ctrl[16 * g]));
const __m128i eq = _mm_cmpeq_epi8(bytes, _mm_set1_epi8(h2));
for (Mask m = _mm_movemask_epi8(eq); m != 0; m &= m - 1)
    if (auto& s = slots[16 * g + std::countr_zero(m)]; s.key == key) return s.value;
if (Group::match_empty(&ctrl[16 * g]) != 0) return std::nullopt;
g = (g + step) & (groups() - 1);  // the step is 1, then 2, 3 and so on`;
    // The table: 46 keys in 4 groups of 16 slots, put in by the rules of swiss.hpp. With this seed, all the interesting cases come up.
    const SEED = 4703, GROUPS = 4, EMPTY = 0x80, ctrl = Array(64).fill(EMPTY), keys = Array(64).fill(null), rand = rng(SEED);
    const hash = (k) => mix(BigInt(k) ^ BigInt(SEED)), H1 = (h) => Number((h >> 7n) & BigInt(GROUPS - 1)), H2 = (h) => Number(h & 127n);
    const probe = (k, stop) => { for (let g = H1(hash(k)), step = 1; ; g = (g + step++) % GROUPS) { const s = stop(g); if (s != null) return s; } };
    while (keys.filter((k) => k != null).length < 46) {
      const k = 10 + Math.floor(rand() * 89);
      if (keys.includes(k)) continue;
      const s = probe(k, (g) => { const j = ctrl.slice(16 * g, 16 * g + 16).indexOf(EMPTY); return j < 0 ? null : 16 * g + j; });
      ctrl[s] = H2(hash(k)); keys[s] = k;
    }
    const hex = (b) => b.toString(16).toUpperCase().padStart(2, "0"), many = (n, one = "slot") => (n === 1 ? `one ${one}` : n === 2 ? `two ${one}s` : `${n} ${one}s`);
    /* The steps of a lookup. show: 1 the hash, 2 the control bytes, 3 the copies of H2, 4 the compare, 5 the mask m. read: the slots whose key was
       compared, `at`: the slot that is compared now. A `short` lookup makes the compare in one step. */
    function lookup(key, first, short) {
      const h = hash(key), h2 = H2(h), out = [], read = [];
      let was = -1;                                              // the bit that `m &= m - 1` has cleared
      const step = (line, say, more) => out.push({ key, h, g: H1(h), show: 1, m: 0, read: [...read], line, say, ms: 2600, ...more });
      step([1], first, { ms: 3600 });
      for (let g = H1(h), jump = 1; ; g = (g + jump++) % GROUPS) {
        const bytes = ctrl.slice(16 * g, 16 * g + 16), full = bytes.filter((b) => b !== EMPTY).length;
        let m = bytes.reduce((s, b, j) => s | (b === h2) << j, 0);
        const all = m, n = bytes.filter((b) => b === h2).length;
        step([2], jump > 1 ? `The next group is ${g}, whose 16 control bytes are loaded in the same way.` : `One instruction loads the 16 **control bytes** of group ${g}.${short ? "" : ` An empty slot has the byte \`0x80\`, and a full slot has the H2 of its key.`}`, { g, show: 2, ms: short ? 1600 : 3400 });
        if (short) step([3, 4], !n ? "None of these bytes is equal to H2, which **rules out all 16 slots** at once." : `${n === 1 ? "Only one" : n === 2 ? "Only two" : n} of these bytes ${n === 1 ? "is" : "are"} equal to H2. The key can only be in ${n === 1 ? "**this slot**" : "**these slots**"}.`, { g, show: 5, m, all });
        else {
          step([3], `\`_mm_set1_epi8\` makes 16 copies of H2, one for every control byte.`, { g, show: 3, ms: 2000 });
          step([3], `\`_mm_cmpeq_epi8\` compares all **16 pairs at once**. Two equal bytes give \`0xFF\`, and all others give 0.`, { g, show: 4 });
          step([4], `\`_mm_movemask_epi8\` collects the top bits of the 16 bytes in the mask \`m\`. ${!n ? "None of them is 1, which **rules out all 16 slots** at once." : `${n === 1 ? "One of them is" : `${n === 2 ? "Two" : n} of them are`} 1, and **only ${many(n)}** can contain the key.`}`, { g, show: 5, m, all, ms: 3200 });
        }
        for (; m; m &= m - 1) {
          const j = 31 - Math.clz32(m & -m), s = 16 * g + j, there = keys[s];
          read.push(s);
          if (there === key) { step([5], `${was < 0 ? "The" : "Having cleared this bit, we go on with the next one. The"} lowest 1 in the mask is ${was < 0 ? "" : "now "}bit ${j}, and slot ${s} contains key ${key}. We've only had to read **${many(read.length, "key")}**.`, { g, show: 5, m, all, at: s, ms: 4200 }); return out; }
          step([5], `The lowest 1 in the mask is bit ${j}, but the key in slot ${s} is ${there} rather than ${key}. By chance, the hashes of both keys end with the same 7 bits. The probability of this is **1/128**.`, { g, show: 5, m, all, at: s, ms: 4800 });
          was = j;
        }
        if (full < 16) { step([6], `Group ${g} has an empty slot, in which an insert would have put key ${key}. The key therefore **isn't in the table**, and we know this ${read.length ? `after reading only ${many(read.length, "key")}` : "without reading a single key"}.`, { g, show: 5, all, empty: true, ms: 4600 }); return out; }
        step([7], `Since group ${g} doesn't have an empty slot, an insert may have put key ${key} into a later group. The lookup must **go on in group ${(g + jump) % GROUPS}**.`, { g, show: 5, all, full: true, ms: 3800 });
      }
    }
    const ends = (key) => `\`0x${hex(H2(hash(key)))}\``, starts = (key) => `group\u00a0${H1(hash(key))}`;
    const TOUR = { present: 77, missing: 19, behind: 14 }, film = () => [
      ...lookup(TOUR.present, `We look for key ${TOUR.present}. The last 7 bits of its hash are **H2** = ${ends(TOUR.present)}, while the bits in front of them, H1, choose ${starts(TOUR.present)}.`),
      ...lookup(TOUR.missing, `Next, we look for key ${TOUR.missing}. Its H2 is ${ends(TOUR.missing)}, and H1 chooses ${starts(TOUR.missing)}.`, true),
      ...lookup(TOUR.behind, `The last key is ${TOUR.behind}. Its H2 is ${ends(TOUR.behind)}, and H1 chooses ${starts(TOUR.behind)}.`, true),
    ];

    const W = 866, H = 338, X = (j) => 110 + 48 * j, YH = 34, YS = 80, YB = 153, YE = 194, YM = 231, YK = 290, GX = (g) => 88 + g * 194, CHIP = [470, YH, 46, 28];
    const ui = frame(fig, { title: "A lookup in a Swiss table", split: true });
    ui.main.classList.remove("is-split");                      // the lines of the code are long, so they come below the drawing
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 }), code = new CodePanel(ui.side, CODE, "c++");
    code.pre.style.fontSize = ".77rem";                        // so that they also fit on paper
    let T = null;
    function draw(f, instant) {
      const { key, h, g, show, read } = f, h2 = H2(h), v = h2 / 127, list = [], top = [], small = (s) => [GX(s >> 4) + 10 + (s & 15) * 11, YS];
      // The key, the end of its hash, and H2.
      list.push({ k: "kt", t: "text", x: 12, y: YH, s: "key", a: "start", f: 13 }, { k: `K${key}`, t: "cell", x: 66, y: YH, w: 46, h: 30, r: 9, s: key, f: 16, c: "is-cur is-f", g: show === 1 ? 0.3 : 0, z: 0.5, start: [66, YH - 40] });
      list.push({ k: "ka", t: "line", x: 94, y: YH, x2: 132, y2: YH, head: 8 }, { k: "ht", t: "text", x: 140, y: YH, s: "hash", a: "start", f: 13 }, { k: "dots", t: "text", x: 192, y: YH, s: "…", f: 14 });
      range(9).forEach((i) => { const bit = Number((h >> BigInt(8 - i)) & 1n); list.push({ k: `h${i}`, t: "cell", x: 214 + i * 22 + (i > 1 ? 8 : 0), y: YH, w: 19, h: 25, r: 5, s: bit, f: 12.5, c: `is-mono bd-flat ${i < 2 ? "is-c0" : ""}`, ...(i > 1 ? { v } : {}) }); });
      list.push({ k: "t1", t: "text", x: 225, y: 11, s: "H1", c: "is-c0 is-strong", f: 12.5 }, { k: "t2", t: "text", x: 354, y: 11, s: "H2", c: "is-strong", f: 12.5 }, { k: "ha", t: "line", x: 412, y: YH, x2: 442, y2: YH, head: 8 });
      list.push({ k: `C${key}`, t: "cell", x: CHIP[0], y: YH, w: CHIP[2], h: CHIP[3], r: 8, s: hex(h2), f: 14.5, v, c: "is-mono", g: show === 3 ? 0.3 : 0, z: 0.6, start: [354, YH] });
      list.push({ k: "rt", t: "text", x: W - 48, y: YH, s: "keys read", a: "end", f: 13 }, { k: "rn", t: "text", x: W - 16, y: YH, s: read.length, a: "end", c: "is-strong is-num", f: 26 });
      // The whole table: a small cell for each control byte.
      range(GROUPS).forEach((q) => { list.push({ k: `g${q}`, t: "area", x: GX(q), y: YS - 14, w: 185, h: 49, r: 9, c: q === g ? "is-c0" : "is-soft" }, { k: `G${q}`, t: "text", x: GX(q) + 8, y: YS + 22, s: `group ${q}`, a: "start", c: q === g ? "is-c0 is-strong" : "", f: 12 }); });
      list.push({ k: "gl", t: "line", x: 225, y: YH + 15, x2: GX(g) + 92, y2: YS - 16, q: [230, YS - 23], c: "is-c0", head: 8 });
      ctrl.forEach((b, s) => list.push({ k: `s${s}`, t: "cell", x: small(s)[0], y: YS, w: 9.5, h: 19, r: 2.5, c: `bd-flat ${b === EMPTY ? "is-slot" : "is-pick"}`, ...(b === EMPTY ? {} : { v: b / 127 }), say: `Slot ${s}: look up its key` }));
      // One group, large: its control bytes, the copies of H2 or the result of the compare, the mask, and the slots with the keys.
      const label = (k, y, s, on) => list.push({ k, t: "text", x: 78, y, s, a: "end", c: `is-code ${on ? "is-strong" : ""}`, f: 12.5, o: on ? 1 : 0.5 });
      label("lb", YB, "bytes", show > 1); label("le", YE, show === 3 ? "h2" : "eq", show > 2); label("lm", YM, "m", show > 4); label("lk", YK, "slots", show > 4);
      range(16).forEach((j) => {
        const s = 16 * g + j, b = ctrl[s], none = b === EMPTY, hit = b === h2, one = (f.all >> j) & 1, left = (f.m >> j) & 1, fly = { start: [...small(s), 9.5, 19] }, drop = { delay: 0.012 * j };
        if (show < 2) list.push({ k: `x${j}`, t: "cell", x: X(j), y: YB, w: 44, h: 35, r: 8, c: "is-slot" });
        else list.push({ k: `b${s}`, t: "cell", x: X(j), y: YB, w: 44, h: 35, r: 8, s: hex(b), f: 14, c: `is-mono ${none ? (f.empty ? "is-cur is-thick" : "is-slot") : ""}`, ...(none ? {} : { v: b / 127 }), o: show > 3 && !hit && !(none && f.empty) ? (none ? 0.6 : 0.34) : 1, g: show === 4 && hit ? 0.45 : 0, z: hit && show > 3 ? 0.7 : 0.3, ...fly, ...drop });
        if (show === 3) list.push({ k: `c${s}`, t: "cell", x: X(j), y: YE, w: 44, h: 32, r: 8, s: hex(h2), f: 13.5, v, c: "is-mono", start: CHIP, hop: 14, ...drop });
        if (show > 3) list.push({ k: `e${s}`, t: "cell", x: X(j), y: YE, w: 44, h: 32, r: 8, s: hit ? "FF" : "00", f: 13.5, c: `is-mono ${hit ? "is-ok is-f" : "bd-flat"}`, o: hit ? 1 : 0.42, g: hit && show === 4 ? 0.3 : 0, ...(show === 4 ? {} : drop) });
        if (show > 4) list.push({ k: `m${s}`, t: "cell", x: X(j), y: YM, w: 24, h: 24, r: 6, s: left ? 1 : 0, f: 13.5, c: `is-mono ${left ? "is-ok is-f" : one ? "is-bad" : "bd-flat"}`, o: one ? 1 : 0.42, start: [X(j), YE], ...drop });
        // A slot stays closed until its key is read.
        const open = read.includes(s) && show > 4, right = open && keys[s] === key;
        list.push({ k: `k${j}`, t: "cell", x: X(j), y: YK, w: 44, h: 40, r: 8, s: none || read.includes(s) || (show > 4 && !one) ? "" : "?", f: 17, c: `${none ? "is-slot" : one && show > 4 ? "is-cur" : "bd-flat"} ${none ? "" : "is-pick"}`, o: none ? 0.7 : show > 4 && !one ? 0.35 : 0.8, say: `Slot ${s}: look up its key` }, { k: `i${j}`, t: "text", x: X(j), y: YK + 32, s, c: "is-tick" });
        if (open) top.push({ k: `o${s}`, t: "cell", x: X(j), y: YK, w: 44, h: 40, r: 8, s: keys[s], f: 16, c: right ? "is-ok is-f" : "is-bad", g: f.at === s ? 0.45 : 0, z: 0.9, delay: f.at === s ? 0.35 : 0 }, { k: `r${s}`, t: "line", x: X(j), y: YM + 13, x2: X(j), y2: YK - 22, head: 8, c: right ? "is-ok" : f.at === s ? "is-bad" : "is-done" });
      });
      if (show > 1) list.push({ k: "z1", t: "line", x: GX(g) + 4, y: YS + 35, x2: X(0) - 22, y2: YB - 19, c: "is-hair is-c0" }, { k: "z2", t: "line", x: GX(g) + 181, y: YS + 35, x2: X(15) + 22, y2: YB - 19, c: "is-hair is-c0" });
      board.draw([...list, ...top], instant);
      board.follow(f.at != null ? X(f.at & 15) : show === 1 ? 250 : W / 2, instant);
      code.set(f.line);
      const now = Object.keys(TOUR).find((q) => TOUR[q] === key);
      if (T) T.set(now || "");
      ui.setCaption(f.say);
    }
    const player = story(fig, film(), draw, 2600), tool = tools(ui), pick = rng(3);
    const own = (key) => player.add(lookup(key, `We look for key ${key}. Its H2 is ${ends(key)}, and H1 chooses ${starts(key)}.`, true));
    tool.button("Look up a random key", () => own(10 + Math.floor(pick() * 89)), "is-primary");
    T = tool.toggle("Or", [["present", "a key in the table"], ["missing", "a missing key"], ["behind", "a key behind a full group"]], "present", (q) => {
      const all = film();
      player.touched = true;
      player.setFrames(all); player.go(all.findIndex((f) => f.key === TOUR[q])); player.play();
    });
    board.pick((id) => own(keys[id[0] === "s" ? +id.slice(1) : 16 * player.frames[player.i].g + +id.slice(1)]));
    player.playWhenVisible(1200);
  });

  /* ------------------------------------------------------ 28: cuckoo hashing */
  register("cuckoo", (fig) => {
    const NAMES = "ABCDEFGHIJKLMNOP".split(""), SLOTS = 16, KICKS = 500, SEED = 1069287n, W = 866, H = 330, TOP = 226, YS = 250, YH = 108, YQ = 20;
    const other = (two, b) => (two[0] === b ? two[1] : two[0]);
    // The two buckets of key number k in a table of B buckets: the low bits of its hash, and bits of the high half.
    const pair = (k, B) => { const h = mix(BigInt(65 + k) ^ SEED); return [low(h) & (B - 1), high(h) & (B - 1)]; };
    // Where things are with `per` slots in each bucket: the middle of slot s, of bucket b, and a nice gap between the buckets.
    const look = (per) => { const B = SLOTS / per, gap = { 1: 5, 2: 14, 4: 34 }[per], x0 = (W - SLOTS * 46 - (B - 1) * gap) / 2; return { B, slot: (s) => x0 + (s + 0.5) * 46 + Math.floor(s / per) * gap, mid: (b) => x0 + (b + 0.5) * 46 * per + b * gap, wide: 46 * per + 4 }; };
    const list3 = (t) => t.map((b) => [...b]), full = (t) => t.reduce((s, b) => s + b.length, 0), share = (n, of) => `${Math.round((100 * n) / of)}\u202f%`;

    /* The steps of one insert, with the rules of cuckoo.hpp. `hand` is the key without a slot, over: the bucket that it's above (or null: between its
       two buckets), way: the flights of the keys so far, and lit: the buckets that the insert looks at. */
    function insert(s, k, short) {
      const { per, rand } = s, B = SLOTS / per, two = pair(k, B), [a, b] = two, t = s.t, N = NAMES[k], out = [], way = [], room = (q) => t[q].length < per;
      const step = (say, more) => out.push({ per, t: list3(t), next: k + 1, hand: null, over: null, way: [...way], lit: two, kicks: 0, say, ms: 2400, ...more });
      if (room(a) || room(b)) {
        const q = room(a) ? a : b, why = q === a ? "has a free slot" : `is full, but bucket ${b} has a free slot`;
        if (!short) step(`The two buckets of key ${N} are ${a} and ${b}. Bucket ${a} ${why}.`, { hand: k, next: k + 1, ms: 3000 });
        t[q].push(k);
        step(short ? "The next keys also find a free slot in one of their two buckets." : `Key ${N} goes into bucket ${q}, while all other keys stay where they are.`, { ms: short ? 1500 : 1700, now: k });
        return out;
      }
      step(`The buckets of key ${N} are ${a} and ${b}, and **both are full**. For this reason, ${N} throws another key out of bucket ${a}.`, { hand: k, ms: 3000 });
      let hand = k, q = a, kicks = 0, loop = false;             // loop: the chain has come back to a bucket
      const seen = new Set();
      while (kicks < KICKS) {
        const j = Math.floor(rand() * per), into = hand;
        hand = t[q][j]; t[q][j] = into; kicks++;
        const to = other(pair(hand, B), q);
        if (!loop) {
          way.push([q, to]); seen.add(q);
          step(`${NAMES[into]} takes the slot of ${NAMES[hand]}, whose other bucket is ${to}. ${room(to) ? "This one **has a free slot**." : seen.has(to) ? "The chain has **already been there**." : "This one is full as well."}`, { hand, over: q, lit: [to], kicks, now: into, ms: kicks > 1 ? 1700 : 2400 });
          loop = seen.has(to) && !room(to);
        }
        q = to;
        if (room(q)) {
          t[q].push(hand);
          step(`${NAMES[hand]} moves to its other bucket, and every key has a slot again. This insert required **${plural(kicks, "kick")}**.`, { kicks, lit: [q], now: hand });
          return out;
        }
      }
      s.failed = hand;
      step(`From now on, the keys only push each other around in circles. After ${KICKS} kicks, ${NAMES[hand]} still has no slot, and the table **must grow** although it's only ${share(full(t), SLOTS)} full.`, { hand, over: q, lit: [], kicks, bad: true, ms: 4600 });
      return out;
    }
    function find(s, k) {
      const [a, b] = pair(k, SLOTS / s.per);
      return { per: s.per, t: list3(s.t), next: s.next, way: [], lit: [a, b], find: k, kicks: 0, ms: 4200, say: `We look for key ${NAMES[k]}, which can only be in bucket ${a} or in bucket ${b}. Even in the worst case, a lookup reads **these two buckets** and nothing else.` };
    }
    const fresh = (per) => ({ per, t: range(SLOTS / per, () => []), next: 0, rand: rng(Number(SEED)) });

    /* Four large tables get the same keys, each until its first insert fails. An insert fills one new slot, so a slot is a point that changes its
       colour at one moment, and the result for a table has the colours, the moments and the number of keys. */
    const BIG = 4096, PERS = [1, 2, 4, 8], SIDE = 64, BOX = 198, BX = (p) => 4 + p * 220, BY = 34, SHADES = 24;
    const grid = { x: Float32Array.from({ length: BIG }, (_, i) => ((i % SIDE) + 0.5) / SIDE), y: Float32Array.from({ length: BIG }, (_, i) => (Math.floor(i / SIDE) + 0.5) / SIDE), was: { c: new Uint8Array(BIG).fill(SHADES), size: new Float32Array(BIG).fill(0.62) } };
    function race(seed) {
      const one = new Uint32Array(BIG), two = new Uint32Array(BIG);
      for (let k = 0; k < BIG; k++) { const h = mix(BigInt(k) ^ BigInt(seed * 7919)); one[k] = low(h); two[k] = high(h); }
      return PERS.map((per) => {
        const mask = BIG / per - 1, used = new Uint8Array(BIG / per), slot = new Uint16Array(BIG), rand = rng(seed), c = new Uint8Array(BIG), at = new Float32Array(BIG).fill(2);
        let k = 0;
        for (; k < BIG; k++) {
          let hand = k, q = one[k] & mask, kicks = 0;
          if (used[q] === per) { q = two[k] & mask; if (used[q] === per) q = one[k] & mask; }
          while (used[q] === per && kicks < KICKS) { const s = q * per + Math.floor(rand() * per), into = hand; hand = slot[s]; slot[s] = into; kicks++; const f = one[hand] & mask; q = f === q ? two[hand] & mask : f; }
          if (used[q] === per) break;
          const s = q * per + used[q]++;
          slot[s] = hand; c[s] = Math.min(SHADES - 1, Math.round((SHADES - 1) * Math.log2(1 + kicks) / 8)); at[s] = (k + 1) / BIG;
        }
        return { c, at, keys: k };
      });
    }
    const RUN = 4.5, runs = {};
    let clouds = [];

    const ui = frame(fig, { title: "Two buckets for every key" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let T = null;
    function large(f, instant) {
      const r = runs[f.race] = runs[f.race] || race(f.race), list = [];
      if (!clouds.length) clouds = PERS.map((_, p) => new Points(board, [BX(p), BY, BOX, BOX], { palette: [...range(SHADES, (i) => ramp(i / (SHADES - 1))), "color-mix(in srgb, var(--fg) 13%, var(--fig))"], size: 2.75, arc: 0 }));
      clouds.forEach((q, p) => q.set({ ...grid, c: r[p].c, at: r[p].at }, { instant: true }));
      board.clock(0, 0); board.clock(1, instant ? 0 : RUN);
      PERS.forEach((per, p) => {
        const x = BX(p) + BOX / 2;
        list.push({ k: `L${p}`, t: "text", x, y: 16, s: `${plural(per, "slot")} per bucket`, c: "is-strong", f: 13.5 }, { k: `P${p}`, t: "text", x, y: BY + BOX + 30, s: share(r[p].keys, BIG), c: "is-strong is-num", f: 30, from: 0, time: RUN * r[p].keys / BIG }, { k: `Q${p}`, t: "text", x, y: BY + BOX + 54, s: "full when an insert fails", f: 12 });
      });
      board.draw(list, instant);
      show([["slots in each table", comma(BIG)], ["kicks for an insert, at most", KICKS]]);
    }
    function small(f, instant) {
      const { per, t, way } = f, at = look(per), list = [], top = [], lit = new Set(f.lit), n = full(t), sits = new Map();
      t.forEach((b, q) => b.forEach((k, j) => sits.set(k, [at.slot(q * per + j), YS, q])));
      for (let q = 0; q < at.B; q++) list.push({ k: `b${q}`, t: "area", x: at.mid(q) - at.wide / 2, y: TOP, w: at.wide, h: 48, r: 12, c: lit.has(q) ? "is-cur" : "" }, { k: `n${q}`, t: "text", x: at.mid(q), y: YS + 40, s: q, c: lit.has(q) ? "is-cur is-strong" : "", f: 13 });
      list.push({ k: "bt", t: "text", x: W / 2, y: YS + 62, s: "buckets", f: 12 });
      for (let s = 0; s < SLOTS; s++) list.push({ k: `s${s}`, t: "cell", x: at.slot(s), y: YS, w: 40, h: 38, r: 9, c: "is-slot" });
      // Each key has an arc to its other bucket.
      sits.forEach(([x, , q], k) => { const b = other(pair(k, at.B), q), far = Math.abs(at.mid(b) - x); if (b !== q) list.push({ k: `a${k}`, t: "line", x, y: TOP - 3, x2: at.mid(b), y2: TOP - 3, q: [(x + at.mid(b)) / 2, TOP - 21 - 0.36 * far], head: 7, c: `${hue(k)} is-thin`, o: f.lit.length || f.bad ? 0.2 : 0.85, start: [x, TOP - 3] }); });
      // The flights of the keys that were thrown out. The last one goes to the key's other bucket.
      way.forEach(([a, b], i) => {
        const last = i === way.length - 1 && f.over != null && !f.bad, xa = at.mid(a), xb = at.mid(b), far = Math.abs(xa - xb), y0 = TOP - 5;
        list.push({ k: `w${i}`, t: "line", x: xa, y: y0, x2: xb, y2: y0, q: [(xa + xb) / 2, y0 - 46 - 0.3 * far], head: 9, c: f.bad ? "is-bad is-bold" : last ? "is-c0 is-bold" : "is-c0", o: f.bad || last ? 1 : 0.4, start: [xa, y0] });
      });
      // The key in hand, and the lines to its two buckets.
      if (f.hand != null) {
        const between = f.over == null, x = between ? f.lit.reduce((s, b) => s + at.mid(b), 0) / 2 : at.mid(f.over);
        sits.set(f.hand, [x, YH]);
        if (between) f.lit.forEach((b, i) => list.push({ k: `h${i}`, t: "line", x, y: YH + 24, x2: at.mid(b), y2: TOP - 5, q: [at.mid(b), YH + 40], head: 9, c: "is-cur", start: [x, YH + 24], delay: 0.35 }));
      }
      if (f.find != null) f.lit.forEach((b, i) => list.push({ k: `f${i}`, t: "line", x: W / 2, y: YH + 24, x2: at.mid(b), y2: TOP - 5, q: [at.mid(b), YH + 40], head: 9, c: sits.get(f.find)[2] === b ? "is-ok is-bold" : "is-cur", start: [W / 2, YH + 24] }));
      if (f.find != null) top.push({ k: "fk", t: "cell", x: W / 2, y: YH, w: 44, h: 42, r: 10, s: NAMES[f.find], f: 19, c: "is-cur is-f", g: 0.3, z: 1 });
      // The keys: in the table, in hand, or waiting at the top.
      if (f.next < SLOTS && !f.bad) list.push({ k: "qt", t: "text", x: at.slot(0) - 20, y: YQ, s: "next keys", a: "start", f: 12.5 });
      NAMES.forEach((name, k) => {
        const p = sits.get(k), hand = k === f.hand, now = hand || k === f.now || k === f.find, wait = !p;
        if (wait && (k < f.next || f.bad && k > f.hand)) return;
        (now ? top : list).push({ k: `K${name}`, t: "cell", x: wait ? at.slot(0) + 66 + (k - f.next) * 36 : p[0], y: wait ? YQ : p[1], w: wait ? 30 : hand ? 44 : 38, h: wait ? 25 : hand ? 42 : 36, r: wait ? 7 : 9, s: name, f: wait ? 13 : hand ? 19 : 16, c: `${hand && f.bad ? "is-bad is-thick" : hue(k)} ${wait ? "bd-flat" : "is-f"} ${p && !hand ? "is-pick" : ""}`, g: k === f.find ? 0.5 : now ? 0.3 : 0, z: hand ? 1.2 : now ? 0.9 : wait ? 0 : 0.35, hop: hand ? 0 : 26, ...(hand && f.over != null && !f.bad ? { delay: 0.12 } : {}), say: `Look up key ${name}` });
      });
      board.draw([...list, ...top], instant);
      const eye = f.hand != null ? sits.get(f.hand)[0] : f.find != null ? sits.get(f.find)[0] : f.now != null ? sits.get(f.now)[0] : W / 2;
      board.follow(eye, instant);
      show([["keys", `${n} in ${SLOTS} slots`], ["full", share(n, SLOTS), f.bad ? "is-bad" : ""], ["kicks for this key", f.kicks, f.kicks ? "is-cur" : ""]]);
    }
    let view = "";
    function draw(f, instant) {
      if (f.race) large(f, instant); else { if (view === "large") clouds.forEach((q) => q.clear()); small(f, instant); }
      view = f.race ? "large" : "small";
      if (T) T.set(f.race ? 0 : f.per);
      ui.setCaption(f.say);
    }

    const tables = (seed) => ({ race: seed, ms: 7000, say: "Four tables get the same keys until an insert fails. The colour of a slot shows the number of kicks, from none (blue) to hundreds (yellow). With larger buckets, the tables get **much fuller**." });
    // The film begins with the keys that find a free slot at once, and ends when an insert fails, or when all of the keys are in the table.
    function film(per) {
      const s = fresh(per), kicked = { 1: 8, 2: 9, 4: 14 }[per], out = [];
      while (s.next < kicked - 1) insert(s, s.next++, true);
      out.push({ per, t: list3(s.t), next: s.next, way: [], lit: [], kicks: 0, ms: 3600, say: `This table has ${plural(SLOTS / per, "bucket")} and already contains ${s.next} keys. The hash of a key chooses **two buckets**, and the key is always in one of them. An arc leads from the key to the other one.` });
      while (s.next < SLOTS && s.failed == null) { const k = s.next++; out.push(...insert(s, k, k > kicked)); }
      if (s.failed == null) out[out.length - 1].say += ` All ${SLOTS} keys fit into the table, which is now completely full.`;
      out.push(find(s, s.t[2][0]), tables(2));
      return out;
    }
    const player = story(fig, film(2), draw, 2400);
    // The present table, as the start of the reader's own steps.
    function now() {
      let i = player.i;
      while (i > 0 && player.frames[i].race) i--;
      while (player.frames[i].hand != null && !player.frames[i].bad && player.frames[i + 1]) i++;
      const f = player.frames[i], s = { ...fresh(f.per), t: list3(f.t), next: f.next, rand: rand0 };
      if (f.bad || player.frames.slice(0, i + 1).some((q) => q.bad && q.per === f.per)) s.failed = true;
      return s;
    }
    const rand0 = rng(11), T0 = tools(ui);
    let turn = 2;
    T0.button("Insert a key", () => {
      const s = now();
      if (s.failed || s.next >= SLOTS) { player.add([{ per: s.per, t: s.t, next: s.next, way: [], lit: [], kicks: 0, ms: 3000, say: s.failed ? "This table must grow before it can take another key. You can start again or choose another number of slots per bucket." : `All ${SLOTS} slots are full. You can start again or choose another number of slots per bucket.` }]); return; }
      player.add(insert(s, s.next++, false));
    }, "is-primary");
    T = T0.toggle("Slots per bucket", [[1, "1"], [2, "2"], [4, "4"]], 2, (per) => { player.touched = true; player.setFrames(film(per)); player.play(); });
    T0.button("Fill four large tables", () => player.add([tables(++turn)]));
    T0.button("Reset", () => { player.touched = true; const f = player.frames[player.i]; player.setFrames(film(f.per || 2)); });
    board.pick((id) => { const s = now(); player.add([find(s, NAMES.indexOf(id[1]))]); });
    player.playWhenVisible(1200);
  });

  /* -------------------------------------------------- 28: consistent hashing */
  register("hash-ring", (fig) => {
    const KEYS = 3000, SEED = 450n, MOST = 6, NAMES = "ABCDEF".split(""), KINDS = ["is-c0", "is-c1", "is-c2", "is-c3", "is-c6", "is-c7"], W = 866, H = 340, CY = 172, CX = [164, 602], IN = 76, MID = 108, GOLD = 0x9e3779b97f4a7c15n;
    const unit = (h) => Number(h >> 11n) / 2 ** 53;                                     // a hash as a place on the ring, from 0 to 1
    const keys = range(KEYS, (k) => mix(BigInt(k) ^ SEED)), place = Float64Array.from(keys, unit), order = range(KEYS).sort((a, b) => place[a] - place[b]), rand = rng(28), noise = Float32Array.from({ length: KEYS }, rand);
    const token = (node, i) => unit(mix(((BigInt(node) << 32n) | BigInt(i)) ^ SEED ^ GOLD)), memo = {};
    // The owner of each key, for some servers with v points each. A key belongs to the first point at or after its hash, and after the last point comes the first one.
    function onRing(alive, v) {
      return memo[`${alive}|${v}`] ||= (() => {
        const points = alive.flatMap((s) => range(v, (i) => [token(s, i), s])).sort((a, b) => a[0] - b[0]);
        const next = (u) => { let lo = 0, hi = points.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid][0] < u) lo = mid + 1; else hi = mid; } return points[lo % points.length]; };
        return { points, next, owner: Uint8Array.from(place, (u) => next(u)[1]) };
      })();
    }
    const modulo = (alive) => memo[alive] ||= { owner: Uint8Array.from(keys, (h) => alive[Number(h % BigInt(alive.length))]) };
    const loads = (owner, alive) => { const n = Array(MOST).fill(0); owner.forEach((s) => n[s]++); return alive.map((s) => (n[s] * alive.length) / KEYS); };
    const at = (r, u, side = 0) => [CX[side] + r * Math.sin(2 * Math.PI * u), CY - r * Math.cos(2 * Math.PI * u)];

    const ui = frame(fig, { title: "Servers on a ring" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage), tone = (s) => `var(--vz-${KINDS[s].slice(3)})`, colours = range(MOST, tone);
    const cloud = new Points(board, [0, 0, W, H], { palette: colours, size: 2.5, arc: 0.1, under: true }), dots = new Points(board, [0, 0, W, H], { palette: [...colours, "transparent"], size: 4.2, arc: 0.2, under: true });
    let mine = order[Math.floor(0.52 * KEYS)], controls = null;
    // f: the servers, v points for each of them, and `was`: the servers before, if the keys that move should be on the outer ring.
    function draw(f, instant) {
      const { alive, v, was } = f, now = [onRing(alive, v), modulo(alive)], old = was && [onRing(was, v), modulo(was)], n = alive.length, list = [];
      const moved = now.map((q, side) => (old ? q.owner.reduce((s, o, k) => s + (o !== old[side].owner[k]), 0) : 0)), p = now[0].points, some = v <= 4;
      if (!f.held) {                                           // while the reader holds a key, the points stay as they are
        const x = new Float32Array(2 * KEYS), y = new Float32Array(2 * KEYS), c = new Uint8Array(2 * KEYS), delay = new Float32Array(2 * KEYS);
        for (let side = 0; side < 2; side++) for (let k = 0; k < KEYS; k++) {
          const go = old && old[side].owner[k] !== now[side].owner[k], [px, py] = at(go ? 135 + 21 * noise[k] : 92 + 32 * noise[k], place[k], side), i = side * KEYS + k;
          x[i] = px / W; y[i] = py / H; c[i] = now[side].owner[k]; delay[i] = 0.35 * place[k];
        }
        cloud.set({ x, y, c, delay }, { time: 1.2, instant });
        // The points of the servers on the ring. If there are many, they are small dots.
        const N = MOST * 128, dx = new Float32Array(N), dy = new Float32Array(N), dc = new Uint8Array(N).fill(MOST);
        range(MOST).forEach((s) => { for (let i = 0; i < 128; i++) { const [a, b] = at(IN + 5, token(s, i % v)); dx[128 * s + i] = a / W; dy[128 * s + i] = b / H; if (!some && i < v && alive.includes(s)) dc[128 * s + i] = s; } });
        dots.set({ x: dx, y: dy, c: dc }, { time: 0.9, instant });
      }
      ["on a ring", `hash % ${n}`].forEach((s, side) => list.push({ k: `T${side}`, t: "text", x: CX[side] - 154, y: 14, s, a: "start", c: side ? "is-code is-strong" : "is-strong", f: 15 }));
      if (some) p.forEach(([u, s]) => { const i = range(v).find((j) => token(s, j) === u), [a, b] = at(IN, u); list.push({ k: `p${s}-${i}`, t: "dot", x: a, y: b, r: v === 1 ? 12 : 6.5, s: v === 1 ? NAMES[s] : "", f: 13.5, c: `${KINDS[s]} is-f is-pick`, z: 0.5, g: was && !was.includes(s) ? 0.45 : 0, start: [CX[0], CY], say: `Remove server ${NAMES[s]}` }); });
      // The key of the reader, and its way to its server.
      const u = place[mine], [end, home] = now[0].next(u), turn = (end - u + 1) % 1, [kx, ky] = at(MID, u), [ax, ay] = at(MID, end), [bx, by] = at(some ? IN + (v === 1 ? 14 : 9) : IN + 9, end), other = now[1].owner[mine], [qx, qy] = at(MID, u, 1);
      list.push({ k: "way", t: "path", d: `M${kx.toFixed(1)} ${ky.toFixed(1)}A${MID} ${MID} 0 ${turn > 0.5 ? 1 : 0} 1 ${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`, c: "is-cur is-bold", head: 9 });
      list.push({ k: "key", t: "dot", x: kx, y: ky, r: 9, c: "is-cur is-f is-grab", g: 0.3, z: 1, say: "A key. You can move it around the ring." }, { k: "same", t: "dot", x: qx, y: qy, r: 7, c: "is-cur is-f", z: 0.6 });
      // How many keys have moved, in the middle of each ring.
      const share = (m) => `${Math.round((100 * m) / KEYS)}\u202f%`;
      moved.forEach((m, side) => {
        if (was) list.push({ k: `M${side}`, t: "text", x: CX[side], y: CY - 7, s: share(m), c: `is-num is-strong ${side ? "is-bad" : "is-ok"}`, f: 32, ...(f.held ? {} : { from: 0, time: 1.2 }) }, { k: `N${side}`, t: "text", x: CX[side], y: CY + 19, s: "of the keys moved", f: 12 });
        else list.push({ k: `S${side}`, t: "text", x: CX[side], y: CY - 7, s: n, c: "is-num is-strong", f: 32 }, { k: `R${side}`, t: "text", x: CX[side], y: CY + 19, s: "servers", f: 12 });
      });
      // The load of each server. The line is the mean.
      const load = now.map((q) => loads(q.owner, alive));
      load.forEach((l, side) => {
        const lx = CX[side] + 180, y0 = CY - (n - 1) * 15;
        l.forEach((q, i) => {
          const s = alive[i], ly = y0 + i * 30, its = s === (side ? other : home);
          list.push({ k: `l${side}${s}`, t: "area", x: lx + 17, y: ly - 7, w: 27 * q, h: 14, r: 4, c: "bd-solid", tone: tone(s), start: [lx + 17, ly - 7, 0, 14] }, { k: `c${side}${s}`, t: "dot", x: lx, y: ly, r: 11, s: NAMES[s], f: 12.5, c: `${KINDS[s]} is-f is-pick`, say: `Remove server ${NAMES[s]}` });
          if (its) list.push({ k: `o${side}`, t: "dot", x: lx, y: ly, r: 15, c: "is-cur is-ring" });
        });
        list.push({ k: `m${side}`, t: "line", x: lx + 44, y: y0 - 17, x2: lx + 44, y2: y0 + (n - 1) * 30 + 17, c: "is-hair is-dash" }, { k: `u${side}`, t: "text", x: lx - 12, y: y0 - 27, s: "load", a: "start", f: 11.5 }, { k: `v${side}`, t: "text", x: lx + 46, y: y0 - 27, s: "mean", f: 11.5 });
      });
      board.draw(list, instant);
      board.follow(CX[f.look || 0], instant);
      const worst = (l) => `${Math.max(...l).toFixed(2)} × the mean`;
      show([["keys", comma(KEYS)], ["points on the ring", n * v], ["busiest server on the ring", worst(load[0]), Math.max(...load[0]) > 1.5 ? "is-bad" : "is-ok"], [`hash % ${n}`, worst(load[1])]]);
      if (controls) controls.set(Math.log2(v));
      ui.setCaption(f.say);
    }
    const busiest = (alive, v) => { const l = loads(onRing(alive, v).owner, alive), top = Math.max(...l); return [NAMES[alive[l.indexOf(top)]], top.toFixed(2)]; };
    function join(alive, v) {
      const s = range(MOST).find((q) => !alive.includes(q));
      return { alive: [...alive, s], was: alive, v, ms: 6000, say: `Server ${NAMES[s]} joins, and the outer ring shows the keys that must move. On the left, ${v === 1 ? `these are merely the ones **between ${NAMES[s]} and the server before it**` : `${NAMES[s]} takes over **a few keys from the others**, and no other key moves`}. On the right, most of the keys get another server.` };
    }
    function leave(alive, s, v) {
      const next = alive.filter((q) => q !== s);
      return { alive: next, was: alive, v, ms: 6000, say: `Server ${NAMES[s]} fails. On the ring, its keys go to ${v === 1 ? "the next server" : "the servers that come next"}, while **all other keys** stay where they are. With \`hash % ${next.length}\`, most of the keys must move.` };
    }
    function points(alive, v) {
      const [s, top] = busiest(alive, v);
      return { alive, v, ms: 4600, say: v === 1 ? `With **one point per server**, the arcs between the points are very unequal, and so are the loads. Server ${s} has ${top} times the mean load.` : v < 16 ? `Every server now has ${v} points on the ring, which are known as its **virtual nodes**. The busiest server, ${s}, has ${top} times the mean load.` : `With ${v} points, every server has a large number of arcs, and the long ones and the short ones even out. The busiest server, ${s}, only has **${top} times** the mean load.` };
    }
    function film() {
      const five = [0, 1, 2, 3, 4], six = join(five, 1), again = leave(six.alive, 1, 1), end = again.alive;
      return [{ alive: five, v: 1, ms: 6000, say: "Servers and keys are points on a **ring** of hash values. Going clockwise, a key belongs to the first server that follows it. On the right, the same keys get their server from `hash % 5`." },
        six, { ...again, look: 1 }, points(end, 1), points(end, 4), points(end, 64), join(end, 64)];
    }
    const player = story(fig, film(), draw, 5000), now = () => player.frames[player.i], T = tools(ui);
    const say = (text) => player.add([{ ...now(), was: null, look: 0, ms: 3000, say: text }]);
    T.button("Add a server", () => { const { alive, v } = now(); if (alive.length === MOST) say(`This figure only has room for ${MOST} servers.`); else player.add([join(alive, v)]); }, "is-primary");
    const drop = (s) => { const { alive, v } = now(); if (alive.length < 3) say("At least two servers must remain."); else player.add([leave(alive, s, v)]); };
    T.button("Remove a server", () => { const { alive } = now(); drop(alive[Math.floor(rand() * alive.length)]); });
    controls = T.slider("Points per server", { min: 0, max: 7, value: 0, format: (e) => 2 ** e }, (e) => player.add([points(now().alive, 2 ** e)]));
    T.button("Reset", () => { player.touched = true; player.setFrames(film()); });
    board.pick((id) => drop(id[0] === "p" ? +id[1] : +id[2]));
    // The reader moves a key around the ring. It jumps to the nearest one of the keys.
    board.drag((id, x, y, state) => {
      player.touched = true; player.pause();
      const u = (Math.atan2(x - CX[0], CY - y) / (2 * Math.PI) + 1) % 1;
      let lo = 0, hi = KEYS - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (place[order[mid]] < u) lo = mid + 1; else hi = mid; }
      mine = order[lo];
      const f = now(), a = onRing(f.alive, f.v).owner[mine], b = modulo(f.alive).owner[mine];
      draw({ ...f, held: true, look: 0, say: `This key belongs to server ${NAMES[a]}, the first one that follows it on the ring. With \`hash % ${f.alive.length}\`, it ${a === b ? "belongs to the same server" : `belongs to server ${NAMES[b]}`}.` }, state === "move");
    });
    player.playWhenVisible(1500);
  });
})();
