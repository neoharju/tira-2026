/* Figures for chapter 31: LSM trees. A small store and a large one, the log and its recovery, a skip list, a lookup in a
   table, CRC-32C, a compaction with snapshots, Bloom filters, subcompactions, and Merkle trees. The rules are those of
   cpp/week31, and the checksums, the filters and the hashes are computed here. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, frame } = V;
  const { Board, Points, Lines, tools, facts, chart, curve, bracket, ramp, rng, range, comma, plural, story } = V.kit;

  // The internal order: by key, and the newest version of a key first.
  const internal = (a, b) => a.k - b.k || b.q - a.q;

  /* ------------------------------------------------------- a small store */
  register("lsm-tree", (fig) => {
    /* A version is { k, q, d }: its key, its sequence number, and whether it's a delete. A table is { id, v, lo, hi }.
       There are no snapshots here, so a merge keeps only the newest version of each key. */
    const KEYS = 30, MEM = 4, TRIGGER = 3, TABLE = 4, LIMIT = 12, CW = 25.4, X0 = 94, W = 866, H = 390;
    const LOG = 96, Y0 = 200, L0 = 31, ROW = [Y0, 252, 304], X = (k) => X0 + (k - 0.5) * CW, last = [LOG, ...ROW];
    let rand, ids;
    const table = (v) => ({ id: ++ids, v, lo: v[0].k, hi: v[v.length - 1].k }), overlap = (t, lo, hi) => t.hi >= lo && t.lo <= hi, count = (l) => l.reduce((s, t) => s + t.v.length, 0);
    const fresh = () => ({ seq: 0, mem: [], log: [], levels: [[], [], []], user: 0, disk: 0, turn: 0 });
    const step = (s, more) => ({ s, hot: [], gone: [], ...more });

    // One write. It gives the steps that follow from it: the write itself, a flush, and the merges.
    let flushed = false;      // the film explains a flush once
    function write(s, k, d, { ms = 1500, say } = {}) {
      const v = { k, q: s.seq + 1, d }, out = [];
      s = { ...s, seq: s.seq + 1, user: s.user + 1, disk: s.disk + 1, mem: [...s.mem, v].sort(internal), log: [...s.log, v] };
      const what = say || (d ? `We delete key **${k}**. Since the tables never change, the store writes a **tombstone** (✕), which hides the older versions of this key.` : `Key **${k}** goes to the end of the log and into the memtable.`);
      out.push(step(s, { ms: d ? Math.max(ms, 2600) : ms, at: v.q, say: s.mem.length < MEM || say ? what : `${what} The memtable is now full.` }));
      if (s.mem.length < MEM) return out;
      const t = table(s.mem);
      s = { ...s, mem: [], log: [], levels: [[t, ...s.levels[0]], s.levels[1], s.levels[2]], disk: s.disk + t.v.length };
      out.push(step(s, { ms: ms + 600, hot: [t.id], say: flushed ? "Another **flush** writes the memtable to level 0." : "The memtable is full. A **flush** writes it to the disk as a new table of level 0, after which the old log is no longer necessary." }));
      flushed = true;
      for (;;) {
        const from = s.levels[0].length >= TRIGGER ? 0 : count(s.levels[1]) > LIMIT ? 1 : -1;
        if (from < 0) return out;
        const f = merge(s, from);
        s = f.s;
        out.push({ ...f, ms: ms + 1700 });
      }
    }
    // Merges tables of one level with the tables of the next level that they overlap.
    function merge(s, l) {
      const here = s.levels[l], next = l ? here.find((t) => t.lo > s.turn) || here[0] : null, upper = l ? [next] : here;
      const lo = Math.min(...upper.map((t) => t.lo)), hi = Math.max(...upper.map((t) => t.hi)), lower = s.levels[l + 1].filter((t) => overlap(t, lo, hi)), stay = s.levels[l + 1].filter((t) => !overlap(t, lo, hi));
      const all = [...upper, ...lower].flatMap((t) => t.v).sort(internal), a = Math.min(lo, ...lower.map((t) => t.lo)), b = Math.max(hi, ...lower.map((t) => t.hi));
      const bottom = l === 1 || !s.levels[2].some((t) => overlap(t, a, b)), keep = [], gone = [];
      let dels = 0;
      all.forEach((v, i) => { const old = i > 0 && all[i - 1].k === v.k; if (old) gone.push(v); else if (v.d && bottom) { gone.push(v); dels++; } else keep.push(v); });
      const made = range(Math.ceil(keep.length / TABLE), (i) => table(keep.slice(i * TABLE, (i + 1) * TABLE))), levels = [...s.levels];
      levels[l] = l ? here.filter((t) => t !== next) : [];
      levels[l + 1] = [...stay, ...made].sort((p, q) => p.lo - q.lo);
      const old = gone.length - dels, n = lower.length, where = s.levels.map((ts) => ts.flatMap((t) => t.v)), row = new Map(where.flatMap((vs, i) => vs.map((v) => [v.q, i])));
      const start = l ? `Level 1 now exceeds its limit of ${LIMIT} versions. One of its tables, with the ${next.lo < next.hi ? `keys ${next.lo} to ${next.hi}` : `key ${next.lo}`}, ` : `With ${TRIGGER} tables, level 0 is full. The **compaction** `, those = n > 1 ? `${n} tables` : "table";
      const join = l ? (n ? `is merged with the ${those} of level 2 below it` : "moves down to level 2") : n ? `merges them with the ${those} of level 1 that they overlap` : "moves them down to level 1";
      const lost = old ? `, dropping ${plural(old, "old version")}.` : ".";
      const tomb = dels ? ` Since there's no older data below, ${dels === 1 ? "the tombstone goes" : `${dels} tombstones go`} as well.` : "";
      return step({ ...s, levels, disk: s.disk + keep.length, turn: l ? next.hi : s.turn }, { hot: made.map((t) => t.id), gone: gone.map((v) => ({ v, l: row.get(v.q), i: s.levels[0].findIndex((t) => t.v.includes(v)), n: s.levels[0].length })), say: (start + join + lost + tomb) });
    }
    // A read. One step for each place that it searches.
    function find(s, k) {
      const out = [], seen = [], add = (say, more) => out.push(step(s, { ms: 1700, look: k, seen: [...seen], say, ...more }));
      const end = (v, where) => add(v.d ? `The read finds the **tombstone** of key ${k} in ${where}. This key was deleted, and there's no need to search any further.` : `The read finds key ${k} in ${where}. Older versions can only be further down, which means that **this version is the newest one**.`, { hit: v.q, ms: 3200 });
      let v = s.mem.find((q) => q.k === k), places = 0;
      seen.push("mem");
      if (v) { end(v, "the memtable"); return out; }
      add(`Where is key **${k}**? The read starts with the memtable, which contains the newest versions, but doesn't find the key there.`);
      for (let l = 0; l < 3; l++) for (const [i, t] of s.levels[l].entries()) {
        if (k < t.lo || k > t.hi) continue;
        seen.push(t.id); places++;
        v = t.v.find((q) => q.k === k);
        const name = l ? `a table of level ${l}` : i ? "an older table of level 0" : "the newest table of level 0";
        if (v) { end(v, name); return out; }
        add(`The key isn't in ${name} either, although the keys of this table range from ${t.lo} to ${t.hi}.`);
      }
      add(`**The store doesn't contain key ${k}.** To find this out, the read must search the memtable and ${plural(places, "table")}.`, { ms: 3200 });
      return out;
    }

    const ui = frame(fig, { title: "A small LSM tree" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function draw(f, instant) {
      const { s } = f, list = [], n0 = s.levels[0].length, warm = (v) => Math.max(0.02, 1 - (s.seq - v.q) / 44), yOf = (l, i, n) => (l ? ROW[l] : Y0 - (n - 1 - i) * L0);
      list.push({ k: "ram", t: "area", x: 4, y: 14, w: W - 8, h: 48, r: 12 }, { k: "ssd", t: "area", x: 4, y: 72, w: W - 8, h: H - 112, r: 12, c: "is-soft" });
      const name = (k, y, text, sub) => list.push({ k: `n${k}`, t: "text", x: 16, y: y - 7, a: "start", s: text, c: "is-strong", f: 13 }, { k: `m${k}`, t: "text", x: 16, y: y + 8, a: "start", s: sub, f: 11.5 });
      name("mem", 38, "memtable", "in memory");
      name("log", LOG, "log", "on the disk");
      name("l0", Y0 - L0, "level 0", "new tables");
      name("l1", ROW[1], "level 1", `${count(s.levels[1])} versions`);
      name("l2", ROW[2], "level 2", `${count(s.levels[2])} versions`);
      // The places that a table can take. A column is a key.
      for (const [k, y] of [["m", 38], ["a", Y0], ["b", Y0 - L0], ["c", Y0 - 2 * L0], ["d", ROW[1]], ["e", ROW[2]]]) list.push({ k: `t${k}`, t: "area", x: X0 - 4, y: y - 14, w: KEYS * CW + 8, h: 28, r: 8, c: "is-soft", o: k === "m" ? 0.35 : 0.6 });
      if (f.look) {
        const hit = f.hit, deep = f.seen[f.seen.length - 1], at = deep === "mem" ? 38 : (() => { for (let l = 0; l < 3; l++) { const i = s.levels[l].findIndex((t) => t.id === deep); if (i >= 0) return yOf(l, i, n0); } return 38; })();
        list.push({ k: `beam${f.look}`, t: "area", x: X(f.look) - CW / 2, y: 18, w: CW, h: at + 17 - 18, r: 8, c: hit ? "is-ok" : "is-cur", o: 0.5 });
      }
      s.levels.forEach((ts, l) => ts.forEach((t, i) => {
        const y = yOf(l, i, n0), seen = f.look && f.seen.includes(t.id), hot = f.hot.includes(t.id);
        list.push({ k: `T${t.id}`, t: "cell", x: (X(t.lo) + X(t.hi)) / 2, y, w: (t.hi - t.lo + 1) * CW + 2, h: 31, r: 9, c: seen ? "is-c5" : hot ? "is-c0" : "is-c7", g: hot || seen ? 0.2 : 0, z: 0.1, o: seen || hot ? 1 : f.look ? 0.45 : 0.8 });
      }));
      if (f.look && f.seen.includes("mem")) list.push({ k: "Tm", t: "area", x: X0 - 4, y: 24, w: KEYS * CW + 8, h: 28, r: 9, c: "is-c5", o: 0.7 });
      // The versions. A yellow one is new, a blue one is old, and it cools down with every write.
      const tile = (v, y, more) => ({ k: `v${v.q}`, t: "cell", x: X(v.k), y, w: CW - 3, h: 24, r: 6, f: 12.5, ...(v.d ? { s: "✕", c: "is-pick is-bad" } : { s: v.k, c: "is-pick", v: warm(v) }), say: `key ${v.k}`, g: f.hit === v.q ? 0.6 : 0, ...more });
      f.gone.forEach(({ v, l, i, n }) => list.push(tile(v, yOf(l, i, n), { c: "is-bad", v: null, s: v.d ? "✕" : v.k, o: 0.3 })));
      const dim = (v) => (f.look && v.k !== f.look ? 0.55 : 1);
      s.levels.forEach((ts, l) => ts.forEach((t, i) => t.v.forEach((v) => list.push(tile(v, yOf(l, i, n0), { o: dim(v), time: 0.75, ease: "io", ...(f.hit === v.q ? { c: `is-pick ${v.d ? "is-bad is-f" : "is-ok is-f"}`, v: null } : {}) })))));
      s.mem.forEach((v) => list.push(tile(v, 38, { o: dim(v), g: f.at === v.q ? 0.4 : 0, start: [X(v.k), -14], ...(f.hit === v.q ? { c: `is-pick ${v.d ? "is-bad is-f" : "is-ok is-f"}`, v: null } : {}) })));
      // The log has the same versions, in the order in which they came.
      for (let i = 0; i < MEM; i++) list.push({ k: `s${i}`, t: "cell", x: X0 + CW / 2 + i * (CW + 14), y: LOG, w: CW + 9, h: 24, r: 6, c: "is-slot" });
      s.log.forEach((v, i) => list.push({ k: `g${v.q}`, t: "cell", x: X0 + CW / 2 + i * (CW + 14), y: LOG, w: CW + 9, h: 24, r: 6, f: 12, s: v.d ? `✕ ${v.k}` : v.k, c: v.d ? "is-bad" : "is-thin", start: [X(v.k), -14], hop: 6 }));
      if (!f.look) list.push({ k: "logt", t: "text", x: X0 + 4 * (CW + 14) + 8, y: LOG, a: "start", s: "the same writes, in the order in which they came", f: 12 });      // a lookup goes past it
      for (let k = 1; k <= KEYS; k++) list.push({ k: `x${k}`, t: "text", x: X(k), y: H - 55, s: k, c: `is-tick ${f.look === k ? "is-strong" : ""}` });
      list.push({ k: "xn", t: "text", x: 16, y: H - 55, a: "start", s: "key", f: 12 });
      // new versions at the left, old ones at the right
      range(12).forEach((i) => list.push({ k: `c${i}`, t: "cell", x: X0 + 52 + i * 12, y: H - 14, w: 13, h: 10, r: 0, v: 1 - i / 11, g: 0, z: 0 }));
      list.push({ k: "c-a", t: "text", x: X0 + 38, y: H - 14, a: "end", s: "new", f: 12 }, { k: "c-b", t: "text", x: X0 + 52 + 12 * 12, y: H - 14, a: "start", s: "old", f: 12 });
      board.draw(list, instant);
      if (f.look || f.at) board.follow(f.look ? X(f.look) : X((s.mem.find((v) => v.q === f.at) || s.levels.flat().flatMap((t) => t.v).find((v) => v.q === f.at) || { k: 1 }).k), instant);
      show([["versions written by the user", s.user], ["versions written to the disk", s.disk], ["write amplification", (s.disk / Math.max(1, s.user)).toFixed(1)]]);
      ui.setCaption(f.say);
    }
    const some = () => 1 + Math.floor(rand() * KEYS);
    function film() {
      rand = rng(31); ids = 0; flushed = false;
      let s = fresh();
      for (let i = 0; i < 41; i++) s = write(s, some(), rand() < 0.06).pop().s;
      flushed = false;
      const F = [step(s, { ms: 3600, say: "This is a small store after 41 writes. Every tile is a version of a key, in the column of this key. **Yellow versions are new, and blue ones are old.**" })], more = (list) => { F.push(...list); s = list[list.length - 1].s; }, next = { ms: 1200, say: "The next writes take the same way, until the memtable is full." };
      { const k = some(); more(write(s, k, false, { ms: 2800, say: `We write key **${k}**. It goes to the end of the log and then into the memtable, where the keys are in order.` })); }
      while (F.length < 12) more(write(s, some(), false, next));
      const deep = () => s.levels[2].flatMap((t) => t.v).filter((v) => !v.d && ![...s.mem, ...s.levels[0].flatMap((t) => t.v), ...s.levels[1].flatMap((t) => t.v)].some((e) => e.k === v.k));
      more(write(s, deep()[2].k, true));
      while (!s.levels[0].length) more(write(s, some(), false, next));
      F.push(...deep().map((v) => find(s, v.k)).sort((p, q) => q.length - p.length)[0]);
      return F;
    }
    const player = story(fig, film(), draw, 1500), now = () => player.frames[player.i].s, T = tools(ui);
    const many = (n) => { let s = now(); const out = []; for (let i = 0; i < n; i++) { const f = write(s, some(), false, n > 1 ? { ms: 420, say: "Ten writes go to the log and into the memtable. When the memtable is full, a flush brings it to the disk." } : {}); out.push(...f); s = f[f.length - 1].s; } player.add(out); };
    T.button("Write a key", () => many(1), "is-primary");
    T.button("Write 10 keys", () => many(10));
    T.button("Delete a key", () => { const s = now(), live = s.levels.flat().flatMap((t) => t.v).filter((v) => !v.d); player.add(write(s, live.length ? live[Math.floor(rand() * live.length)].k : some(), true)); });
    T.button("Look up a key", () => player.add(find(now(), some())));
    board.pick((k) => { const q = /^v(\d+)$/.exec(k); if (!q) return; const s = now(), v = [...s.mem, ...s.levels.flat().flatMap((t) => t.v)].find((e) => e.q === +q[1]); if (v) player.add(find(s, v.k)); });
    player.playWhenVisible();
  });
  // CRC-32C, one byte per step with a table. The figures compute their checksums with it.
  const CRC = Uint32Array.from(range(256, (i) => { let c = i; for (let j = 0; j < 8; j++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; return c >>> 0; }));
  const crc32c = (bytes, crc = 0) => { let c = ~crc >>> 0; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const hex = (v, n = 8) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(n, "0")}`;
  const le32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24], rd32 = (a, i) => (a[i] | (a[i + 1] << 8) | (a[i + 2] << 16) | (a[i + 3] << 24)) >>> 0;

  /* ------------------------------------------- a log, a crash, a recovery */
  register("wal-recovery", (fig) => {
    // The format of wal.hpp: 4 bytes of checksum, 4 bytes of length, and the payload.
    const TEXT = ["put 7 a", "put 12 bb", "del 7", "put 3 cat", "put 12 d"], SYNCED = 3, W = 866, H = 304, YA = 66, YB = 196;
    const recs = [];
    let total = 0;
    for (const s of TEXT) { const body = [...s].map((c) => c.charCodeAt(0)), len = le32(body.length); recs.push({ s, at: total, n: 8 + body.length, bytes: [...le32(crc32c([...len, ...body])), ...len, ...body] }); total += 8 + body.length; }
    const right = recs.flatMap((r) => r.bytes), safe = recs[SYNCED].at, PX = (W - 40) / total, X = (b) => 20 + b * PX, junk = (() => { const r = rng(8); return right.map(() => 1 + Math.floor(r() * 255)); })();
    const START = recs[4].at + 5;
    let cut = START, tail = "gone";
    // The file on the disk after the crash, and what `recover` does with it.
    const file = () => (tail === "gone" ? right.slice(0, cut) : right.map((b, i) => (i < cut ? b : tail === "zeros" ? 0 : junk[i])));
    function recover(log) {
      const out = [];
      let at = 0;
      for (;;) {
        const left = log.length - at, add = (ok, say) => out.push({ at, ok, n: Math.min(left, ok ? 8 + rd32(log, at + 4) : 8), say }), stop = (say) => { add(false, say); return { steps: out, valid: at }; };
        if (left === 0) return stop("The file ends right after a complete record. **Nothing is broken, and the recovery is finished.**");
        if (left < 8) return stop(`Only ${plural(left, "byte")} ${left === 1 ? "is" : "are"} left, which isn't even enough for a checksum and a length. The next record is **incomplete**, and the recovery stops here.`);
        const len = rd32(log, at + 4), sum = rd32(log, at);
        if (len > left - 8) return stop(`According to its length, the next record has ${comma(len)} bytes, but the file only contains ${left - 8} more. **This record is incomplete${len > 1e6 ? ", or its length is garbage" : ""}**, and the recovery stops here.`);
        const real = crc32c(log.slice(at + 4, at + 8 + len));
        if (real !== sum) return stop(sum === 0 && len === 0 ? `The zeros look like an empty record with the checksum 0. However, the checksum of a length of 0 is \`${hex(real)}\`, and **the recovery stops here**.` : `The record contains the checksum \`${hex(sum)}\`, but the checksum of its bytes is \`${hex(real)}\`. **Something is wrong here**, and the recovery stops.`);
        add(true, out.length ? "The next records are correct as well: all of their bytes are there, and the checksums agree." : `According to its length, record 1 has ${len} bytes, and all of them are there. Since their checksum is also the same as in the record, **this record is correct**.`);
        at += 8 + len;
      }
    }
    const film = () => {
      const log = file(), { steps, valid } = recover(log), good = steps.filter((q) => q.ok).length, more = cut - safe;
      return [
        { ms: 4200, say: `A record consists of a checksum (turquoise), the length of its payload (blue) and the payload. All ${recs.length} records are in the page cache, but **only the first ${SYNCED} have been synced**.` },
        { ms: 3600, crash: true, say: `**The power fails, and the page cache is lost.** ${more ? `Apart from the ${safe} synced bytes, another ${more} have reached the disk by chance` : `Only the ${safe} synced bytes are on the disk`}${tail === "gone" ? "" : `, followed by ${tail === "zeros" ? "zeros" : "garbage"}`}. You can move the end of the correct bytes.` },
        ...steps.map((q, i) => ({ ms: q.ok ? 1900 : 4200, crash: true, done: i, q, say: q.say })),
        { ms: 4000, crash: true, done: good, valid, say: `The recovery returns the ${good} correct records. The **valid prefix** of the log has ${valid} bytes, and the store cuts the log at this point before it appends new records.` },
      ];
    };
    const ui = frame(fig, { title: "A log after a crash" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    let log = file();
    const kind = (r, i) => (i < r.at + 4 ? 0 : i < r.at + 8 ? 1 : 2), of = (i) => recs.find((r) => i < r.at + r.n);
    function draw(f, instant) {
      const L = [];
      L.push({ k: "a", t: "text", x: X(0), y: YA - 38, a: "start", s: "page cache", c: "is-strong", f: 13.5 }, { k: "b", t: "text", x: X(0), y: YB - 48, a: "start", s: "disk", c: "is-strong", f: 13.5 });
      L.push({ k: "a2", t: "text", x: X(0) + 82, y: YA - 38, a: "start", s: f.crash ? "lost" : "what the program has written", f: 12.5, c: f.crash ? "is-bad" : "" }, { k: "b2", t: "text", x: X(0) + 36, y: YB - 48, a: "start", s: f.crash ? "one tile for each byte" : "what fdatasync has brought there", f: 12.5 });
      L.push({ k: "ta", t: "area", x: X(0) - 6, y: YA - 24, w: total * PX + 12, h: 48, r: 11, c: "is-soft" }, { k: "tb", t: "area", x: X(0) - 6, y: YB - 24, w: total * PX + 12, h: 48, r: 11, c: "is-soft" });
      recs.forEach((r, i) => {
        const block = (k, a, n, s, c, more) => ({ k: `${k}${i}`, t: "cell", x: X(a + n / 2), y: YA, w: n * PX - 2, h: 36, r: 7, s, f: 13, c, o: f.crash ? 0.08 : 1, ...more });
        L.push(block("c", r.at, 4, "crc", "is-c1", { f: 12 }), block("l", r.at + 4, 4, r.n - 8, "is-c5 is-mono"), block("p", r.at + 8, r.n - 8, r.s, "is-mono"));
        if (i < SYNCED || f.crash) return;
        L.push({ k: `w${i}`, t: "text", x: X(r.at + r.n / 2), y: YA + 36, s: "not synced", f: 12, c: "is-c0" });
      });
      // The disk, byte by byte.
      const end = f.crash ? log.length : safe, stop = f.valid != null ? f.valid : end, wrong = (i) => i >= cut;
      for (let i = 0; i < end; i++) {
        const r = of(i), q = kind(r, i), good = f.crash && !wrong(i), bad = f.crash && wrong(i), ch = q === 2 ? r.s[i - r.at - 8] : q === 1 ? right[i] : "", gone = i >= stop;
        L.push({ k: `y${i}`, t: "cell", x: X(i + 0.5), y: YB, w: PX - 1.6, h: 34, r: 3.5, f: 11.5, s: bad ? (tail === "zeros" ? "0" : "?") : ch === " " ? "·" : ch, c: `is-mono ${bad ? (tail === "zeros" ? "is-c7" : "is-bad") : q === 0 ? "is-c1" : q === 1 ? "is-c5" : ""}`, o: gone ? 0.18 : 1, ...(i < safe && !good ? { start: [X(i + 0.5), YA] } : { start: [X(i + 0.5), YA], delay: 0.012 * (i - safe) }) });
      }
      if (!f.crash) L.push({ k: "syn", t: "line", x: X(safe), y: YA + 32, x2: X(safe), y2: YB + 30, c: "is-c2 is-dash" }, { k: "synt", t: "text", x: X(safe) + 8, y: (YA + YB) / 2, a: "start", s: `${safe} bytes are synced`, c: "is-c2 is-strong", f: 13 });
      // The records that were checked so far.
      if (f.done != null) for (let i = 0; i < f.done; i++) { const r = recs[i]; L.push({ k: `ok${i}`, t: "cell", x: X(r.at + r.n / 2), y: YB, w: r.n * PX, h: 42, r: 9, c: "is-ok is-ring", g: 0 }, { k: `okt${i}`, t: "text", x: X(r.at + r.n / 2), y: YB + 36, s: "correct", c: "is-ok is-strong", f: 13 }); }
      if (f.q) { const { at, n, ok } = f.q, w = Math.max(n, 0.6); L.push({ k: "now", t: "cell", x: X(at + w / 2), y: YB, w: w * PX + 2, h: 44, r: 9, c: `${ok ? "is-ok" : "is-bad"} is-ring`, g: 0.5 }, { k: "nowt", t: "text", x: Math.min(X(at + w / 2), W - 40), y: YB + 37, s: ok ? "correct" : log.length === at ? "the end" : "stop", c: `${ok || log.length === at ? "is-ok" : "is-bad"} is-strong`, f: 13 }); }
      if (f.valid != null) L.push({ k: "vl", t: "line", x: X(0), y: YB + 58, x2: X(f.valid), y2: YB + 58, c: "is-ok is-bold" }, { k: "vt", t: "text", x: X(0), y: YB + 76, a: "start", s: `valid prefix: ${f.valid} bytes`, c: "is-ok is-strong", f: 13.5 });
      if (f.crash) L.push({ k: "cl", t: "line", x: X(cut), y: YB - 46, x2: X(cut), y2: YB + 25, c: "is-c0 is-bold", g: 0.2 }, { k: "grip", t: "cell", x: Math.min(W - 46, X(cut)), y: YB - 58, w: 88, h: 26, r: 13, s: `${cut} bytes`, f: 12.5, c: "is-c0 is-f is-grab", g: 0.25, say: "the end of the correct bytes" });
      board.draw(L, instant);
      board.follow(f.q ? X(f.q.at) : f.crash ? X(cut) : X(safe), instant);
      ui.setCaption(f.say);
    }
    const player = story(fig, film(), draw, 2400), T = tools(ui);
    // After a change, the figure shows the result at once, if it has shown it before.
    const again = () => { const deep = player.i >= player.frames.length - 1 || player.i > 1; log = file(); player.setFrames(film(), true); player.go(deep ? player.frames.length - 1 : 1, true); };
    T.toggle("After the correct bytes", [["gone", "the file ends"], ["zeros", "zeros"], ["junk", "garbage"]], tail, (v) => { tail = v; cut = v === "gone" ? START : recs[4].at; slide.set(cut); again(); });
    const slide = T.slider("Correct bytes on the disk", { min: safe, max: total, value: cut, format: (v) => `${v} of ${total}` }, (v) => { cut = v; again(); });
    board.drag((k, x) => { cut = Math.max(safe, Math.min(total, Math.round((x - 20) / PX))); slide.set(cut); again(); });
    player.playWhenVisible();
  });
  /* ---------------------------------------------------------- a skip list */
  register("skip-list", (fig) => {
    // The rule for the height is the one of LevelDB: one more level with probability 1/4.
    const START = [[3, 1], [7, 2], [12, 1], [19, 3], [21, 1], [25, 1], [31, 2], [38, 1], [42, 4], [47, 1], [55, 2], [60, 1], [66, 1], [71, 2], [78, 1]], MANY = 1000, W = 866, H = 296, BASE = 238, TOP = 5;
    const large = (() => { const r = rng(12), used = new Set(); while (used.size < MANY) used.add(Math.floor(r() * 9999) + 1); const hs = [...used].map((k) => { let h = 1; while (h < 12 && r() < 0.25) h++; return { k, h }; }); return hs.sort((a, b) => a.k - b.k); })();
    const FIRST = 66, rand = rng(51);
    let nodes = START.map(([k, h]) => ({ k, h })), size = "small", want = FIRST;
    // The way of a search. A step is { x, l, to }: from node x (-1 is the head), to the right on level l, or down.
    function search(list, k) {
      const out = [], before = [];
      let x = -1;
      for (let l = Math.max(...list.map((n) => n.h)) - 1; l >= 0; l--) for (;;) {
        let y = x + 1;
        while (y < list.length && list[y].h <= l) y++;
        const go = y < list.length && list[y].k < k;
        out.push({ x, l, y, go });
        if (!go) { before[l] = x; break; }
        x = y;
      }
      const y = x + 1;
      return { way: out, before, hit: y < list.length && list[y].k === k ? y : -1, x };
    }
    const ui = frame(fig, { title: "A search in a skip list" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    // The colour of a tower in the large list is its height. The last two kinds are the lanes and the way of the search.
    const LANE = 6, WAY = 7, mesh = new Lines(board, [["color-mix(in srgb, var(--vz-c7) 40%, transparent)", 0.8], ...range(5, (i) => [ramp(i / 4), 1.3]), ["color-mix(in srgb, var(--vz-c7) 45%, transparent)", 0.8], ["var(--fg)", 3]], { fade: 0.05, light: 0.3 });
    const show = facts(ui.stage), none = { ends: new Float32Array(0), kind: [], from: null, to: null };
    const place = (x, n) => 42 + (x + 1) * ((W - 96) / (n + 0.4)), gapOf = (top) => Math.min(56, (BASE - 30) / (top - 1));
    function small(f, instant) {
      const { list, s, i, link } = f, L = [], n = list.length, X = (x) => place(x, n), top = Math.max(4, ...list.map((q) => q.h)), cw = Math.min(36, (W - 96) / (n + 0.4) - 12), made = f.made, level = (l) => BASE - l * gapOf(top), at = s ? (i < s.way.length ? s.way[i] : null) : null;
      mesh.set(none);
      const seen = new Set(), used = new Set();
      if (s) for (let j = 0; j <= Math.min(i, s.way.length - 1); j++) { const q = s.way[j]; seen.add(`${q.x}|${q.l}`); if (q.go && j < i) used.add(`${q.x}|${q.l}`); }
      for (let l = 0; l < top; l++) L.push({ k: `n${l}`, t: "text", x: 8, y: level(l), a: "start", s: l, c: "is-tick" });
      // The links. Until the new node is linked on a level, the old link of this level goes past it.
      for (let l = 0; l < top; l++) {
        let x = -1;
        for (;;) {
          let y = x + 1;
          while (y < n && (list[y].h <= l || (y === made && l >= link))) y++;
          const on = used.has(`${x}|${l}`) || (at && !at.go && at.x === x && at.l === l && false), fresh = made != null && (x === made || y === made), ask = at && at.x === x && at.l === l;
          const x1 = X(x) + cw / 2 + 1, x2 = y < n ? X(y) - cw / 2 - 2 : W - 30;
          L.push({ k: `e${x < 0 ? "h" : list[x].k}-${l}`, t: "line", x: x1, y: level(l), x2, y2: level(l), head: 7, c: on ? "is-c5 is-bold" : fresh ? "is-c0 is-bold" : ask ? "is-cur is-thick" : l && y >= n ? "is-hair" : "", g: on || fresh ? 0.25 : 0, o: y >= n && !ask ? 0.6 : 1 });
          if (y >= n) break;
          x = y;
        }
        L.push({ k: `z${l}`, t: "text", x: W - 20, y: level(l), s: "∅", f: 13, o: 0.7 });
      }
      const tower = (x, h, name, key) => {
        for (let l = 0; l < h; l++) { const now = at && at.x === x && at.l === l, hit = s && i >= s.way.length && s.hit === x, was = seen.has(`${x}|${l}`), new_ = x === made; L.push({ k: `c${key}-${l}`, t: "cell", x: X(x), y: level(l), w: cw, h: 32, r: 7, s: l === 0 && x >= 0 ? name : "", f: 13.5, c: `${x >= 0 ? "is-pick" : ""} ${hit ? "is-ok is-f" : new_ ? "is-c0 is-f" : now ? "is-cur" : was ? "is-c5" : ""}`, g: hit || now ? 0.4 : new_ ? 0.3 : 0, say: `key ${name}`, ...(new_ ? { start: [X(x), level(l) + 60], delay: 0.1 * l } : {}) }); }
        L.push({ k: `k${key}`, t: "text", x: X(x), y: BASE + 34, s: x < 0 ? "head" : "", c: "is-strong", f: 13 });
      };
      tower(-1, top, "", "h");
      list.forEach((q, x) => tower(x, q.h, q.k, q.k));
      if (s && s.hit < 0) { const gap = s.x + 1, xx = gap < n ? (X(s.x) + X(gap)) / 2 : X(s.x) + 34; if (i >= s.way.length && made == null) L.push({ k: "miss", t: "text", x: xx, y: BASE + 34, s: `${f.k}?`, c: "is-bad is-strong", f: 14 }); }
      if (s) show([["steps of the search", Math.min(i + 1, s.way.length)], ["steps in a plain list", s.x + 2]]); else show([["nodes", n], ["height of the new node", f.h]]);
      board.draw(L, instant);
      board.follow(at ? X(at.x) : f.made != null ? X(f.made) : s && s.hit >= 0 ? X(s.hit) : 0, instant);
    }
    function wide(f, instant) {
      const { s, k } = f, n = large.length, X = (x) => 42 + ((x + 1) * (W - 66)) / (n + 1), ends = [], kind = [], from = [], to = [], hi = Math.max(...large.map((q) => q.h)), LV = (BASE - 30) / hi, Y = (l) => BASE - l * LV, m = s.way.length;
      const line = (a, b, c, d, q, u = -1, v = -1) => { ends.push(a, b, c, d); kind.push(q); from.push(u); to.push(v); };
      line(X(-1), BASE + 6, X(-1), Y(hi - 1) - 6, LANE);
      for (let l = 0; l < hi; l++) line(X(-1), Y(l), W - 24, Y(l), LANE);
      large.forEach((q, x) => line(X(x), BASE + 6, X(x), Y(q.h - 1) - 6, Math.min(q.h - 1, 5)));
      s.way.forEach((q, j) => { const u = 0.05 + (0.9 * j) / m, v = 0.05 + (0.9 * (j + 1)) / m; if (q.go) line(X(q.x), Y(q.l), X(q.y), Y(q.l), WAY, u, v); else if (q.l) line(X(q.x), Y(q.l), X(q.x), Y(q.l - 1), WAY, u, v); });
      board.clock(0, 0);
      mesh.set({ ends: new Float32Array(ends), kind, from, to });
      board.clock(1, instant ? 0 : 3);
      const at = s.hit >= 0 ? s.hit : s.x, L = [];
      for (let l = 0; l < hi; l++) L.push({ k: `n${l}`, t: "text", x: 8, y: Y(l), a: "start", s: l, c: "is-tick" });
      L.push({ k: "kh", t: "text", x: X(-1), y: BASE + 24, s: "head", c: "is-strong", f: 13 }, { k: "key", t: "cell", x: Math.max(92, Math.min(W - 40, X(at))), y: BASE + 28, w: 64, h: 26, r: 8, s: k, f: 13.5, c: s.hit >= 0 ? "is-ok is-f" : "is-bad", g: 0.3 });
      board.draw(L, instant);
      board.follow(X(at), instant);
      show([["steps of the search", m], ["steps in a plain list", s.x + 2]]);
    }
    const draw = (f, instant) => { const now = f.wide ? "large" : "small"; if (size !== now) { size = now; if (how) { how.set(size); slide.set(want); } } (f.wide ? wide : small)(f, instant); ui.setCaption(f.say); };
    let how = null;
    function find(k, list = nodes) {
      const s = search(list, k), name = (x) => (x < 0 ? "the head" : list[x].k), F = s.way.map((_, i) => ({ list, s, i, k, ms: 1500, say: `We look for key **${k}**, starting at the top of the head. The search moves to the right while the next node is smaller than ${k}, and otherwise it goes down one level.` }));
      F.push({ list, s, i: s.way.length, k, ms: 3400, say: s.hit >= 0 ? `**Here it is**, after ${plural(s.way.length, "step")}. In a plain list, the search would take ${plural(s.x + 2, "step")}.` : `**Key ${k} isn't in the list.** Its place would be between ${name(s.x)} and ${s.x + 1 < list.length ? list[s.x + 1].k : "the end"}.` });
      return F;
    }
    function insert(k) {
      if (nodes.length > 23) nodes = START.map(([q, h]) => ({ k: q, h }));      // the drawing has room for 24 nodes
      const s = search(nodes, k), F = [];
      if (s.hit >= 0) return find(k);
      let h = 1; const coins = [];
      while (h < TOP) { const yes = rand() < 0.25; coins.push(yes); if (!yes) break; h++; }
      const list = [...nodes, { k, h }].sort((a, b) => a.k - b.k), made = list.findIndex((q) => q.k === k), name = (x) => (x < 0 ? "the head" : nodes[x].k);
      F.push({ list: nodes, s, i: s.way.length, k, ms: 2600, say: `Key **${k}** isn't in the list yet. On every level, the search has found the last node before it.` });
      F.push({ list, made, h, link: 0, k, ms: 3000, say: `The new node gets a random **height of ${h}**. Its own ${h > 1 ? "links are" : "link is"} already in place, but no reader can see the node yet.` });
      for (let l = 0; l < h; l++) F.push({ list, made, h, link: l + 1, k, ms: 2200, say: l ? "The levels above follow one at a time. Even in between, a reader never sees a broken list." : `With a single store, ${name(s.before[0])} points to the new node on level 0. **From this moment on, every reader can find it.**` });
      nodes = list;
      return F;
    }
    const big = (k) => { const s = search(large, k); return { wide: true, s, k, ms: 4200, say: `This list contains ${comma(MANY)} keys. The search finds key **${k}** after ${plural(s.way.length, "step")}, compared to ${comma(s.x + 2)} in a plain list. The high levels cover the large distances, and the low ones the last few nodes.` }; };
    const player = story(fig, [...find(FIRST), big(large[Math.floor((FIRST / 80) * MANY)].k)], draw, 1500), T = tools(ui);
    const far = (v) => large[Math.min(MANY - 1, Math.floor((v / 80) * MANY))].k;
    const slide = T.slider("Key", { min: 0, max: 80, value: want, format: (v) => (size === "small" ? String(v) : String(far(v))) }, (v) => { want = v; player.touched = true; if (size === "small") { const F = find(v); player.setFrames(F); player.go(F.length - 1, true); } else player.setFrames([big(far(v))]); });
    T.button("Insert this key", () => { want = +slide.input.value; const F = insert(want); player.setFrames(F); player.go(0); player.play(); });
    how = T.toggle("List", [["small", "a few keys"], ["large", `${comma(MANY)} keys`]], "small", (v) => { player.touched = true; if (v === "small") player.setFrames(find(want)); else player.setFrames([big(far(want))]); if (v === "small") player.play(); });
    board.pick((k) => { const q = /^c(\d+)-/.exec(k); if (q) { want = +q[1]; slide.set(want); player.touched = true; player.setFrames(find(want)); player.play(); } });
    player.playWhenVisible();
  });
  /* --------------------------------------------------- a lookup in a table */
  register("table-lookup", (fig) => {
    // 32 versions in 8 blocks of 4, in the internal order. Two keys have versions in two blocks.
    const TABLE = [
      [[1, 21, "f"], [3, 30, "a"], [3, 9, "c"], [5, 17, "h"]], [[5, 4, "b"], [6, 28, null], [6, 11, "e"], [8, 2, "k"]],
      [[9, 25, "d"], [11, 19, "m"], [11, 6, "g"], [12, 32, "p"]], [[13, 14, "a"], [14, 27, "r"], [14, 16, null], [14, 7, "s"]],
      [[14, 1, "q"], [16, 22, "t"], [18, 13, "b"], [19, 31, "u"]], [[20, 8, "v"], [22, 24, "w"], [22, 18, "n"], [23, 5, null]],
      [[24, 29, "x"], [25, 12, "o"], [27, 26, null], [27, 10, "i"]], [[28, 20, "j"], [29, 3, "y"], [30, 23, "z"], [31, 15, "l"]],
    ].map((b) => b.map(([k, q, v]) => ({ k, q, v })));
    const W = 866, H = 304, YI = 42, YF = 138, YB = 246, BW = 70, X0 = 90, N = TABLE.length, xb = (i) => X0 + i * (BW + 5), index = TABLE.map((b) => b[3]);
    const less = (v, k, s) => v.k < k || (v.k === k && v.q > s), text = (v) => (v.v == null ? "delete" : `put ${v.v}`);
    let key = 14, snap = 10;
    function film() {
      const want = `(${key}, ${snap})`, F = [], add = (say, more) => F.push({ ms: 2300, say, ...more });
      add(`We look for key **${key}** at snapshot **${snap}**. For every data block, the index in memory contains the last version of the block, which is its key and its sequence number.`, { ms: 3800, lo: 0, hi: N });
      let lo = 0, hi = N, n = 0;
      while (lo < hi) {
        const mid = (lo + hi) >> 1, v = index[mid], small = less(v, key, snap);
        n++;
        add(v.k !== key ? `A binary search looks for the first entry that isn't smaller than ${want} in the internal order.` : small ? `Entry ${mid} has the same key, but version ${v.q} is newer than the snapshot. This entry is therefore smaller than ${want}, and the search continues on its right.` : `Entry ${mid} has the same key, and version ${v.q} isn't newer than the snapshot. Our block is therefore this one or one on its left.`, { lo, hi, mid, n });
        if (small) lo = mid + 1; else hi = mid;
      }
      if (lo === N) { add(`All of the entries are smaller than ${want}. **This table has no answer**, and the lookup didn't even have to read a block.`, { lo, hi, n, ms: 3600 }); return F; }
      const b = lo;
      add(`Entry ${b} is the first one that isn't smaller than ${want}. If the table has an answer, it's in **block ${b}**, which the lookup now reads from the disk and checks.`, { lo: b, hi: b + 1, b, n, read: true, ms: 3000 });
      for (let i = 0; i < 4; i++) {
        const v = TABLE[b][i];
        if (less(v, key, snap)) { add(`The scan skips everything that is smaller than ${want}: the versions of smaller keys, and those that are newer than the snapshot.`, { lo: b, hi: b + 1, b, n, i }); continue; }
        if (v.k !== key) add(`The first version that isn't smaller is ${v.k}:${v.q}, which belongs to another key. **This table has no version of key ${key}** that the snapshot can see.`, { lo: b, hi: b + 1, b, n, i, miss: true, ms: 3800 });
        else add(v.v == null ? `**Version ${v.q} is a delete.** At snapshot ${snap}, key ${key} has no value, and there's no need to search the older tables.` : `**Version ${v.q} is the answer.** At snapshot ${snap}, the value of key ${key} is "${v.v}", and the lookup has only read one of the ${N} blocks.`, { lo: b, hi: b + 1, b, n, i, hit: true, ms: 3800 });
        return F;
      }
      return F;
    }
    const ui = frame(fig, { title: "A lookup in a table" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function draw(f, instant) {
      const L = [], on = (i) => i >= f.lo && i < f.hi;
      L.push({ k: "ram", t: "area", x: 4, y: 10, w: W - 8, h: 66, r: 12 }, { k: "ssd", t: "area", x: 4, y: 96, w: W - 8, h: H - 102, r: 12, c: "is-soft" });
      [["index", "in memory", YI + 4], ["table", "on the disk", YF], ["one block", "4 versions", YB]].forEach(([a, b, y], i) => L.push({ k: `ta${i}`, t: "text", x: 14, y: y - 8, a: "start", s: a, c: "is-strong", f: 13.5 }, { k: `tb${i}`, t: "text", x: 14, y: y + 9, a: "start", s: b, f: 12 }));
      // The part of the index in which the binary search still looks.
      if (f.hi > f.lo) L.push({ k: "range", t: "cell", x: (xb(f.lo) + xb(f.hi - 1) + BW) / 2, y: YI + 4, w: (f.hi - f.lo) * (BW + 5) + 3, h: 42, r: 11, c: f.b != null ? "is-ok is-ring" : "is-c5 is-ring", g: 0 });
      index.forEach((v, i) => {
        const mid = f.mid === i, x = xb(i) + BW / 2;
        L.push({ k: `d${i}`, t: "line", x, y: YI + 21, x2: x, y2: YF - 23, head: 7, c: f.b === i ? "is-ok is-bold" : "is-hair", g: f.b === i ? 0.3 : 0, o: on(i) ? 1 : 0.35 });
        L.push({ k: `i${i}`, t: "cell", x, y: YI + 4, w: BW, h: 32, r: 8, s: `${v.k}:${v.q}`, f: 13.5, c: `is-mono ${f.b === i ? "is-ok" : mid ? "is-cur is-f" : ""}`, g: mid ? 0.3 : 0, o: on(i) ? 1 : 0.4 });
      });
      // The file: the data blocks, the filter, the index and the footer.
      TABLE.forEach((b, i) => L.push({ k: `b${i}`, t: "cell", x: xb(i) + BW / 2, y: YF, w: BW, h: 42, r: 8, s: `block ${i}`, f: 13, c: f.b === i ? "is-ok is-f" : "", g: f.b === i ? 0.4 : 0, o: f.b != null && f.b !== i ? 0.5 : 1 }));
      const xr = xb(N) + 3;
      [["filter", 46, "is-c6"], ["index", 46, "is-c1"], ["footer", 48, "is-c7"]].reduce((x, [s, w, c]) => { L.push({ k: `r${s}`, t: "cell", x: x + w / 2, y: YF, w, h: 42, r: 8, s, f: 12, c, o: f.b != null ? 0.5 : 1 }); return x + w + 5; }, xr);
      // The block that was read, with its versions.
      const tw = 144, gap = 8, all = 4 * tw + 3 * gap, x0 = X0 + 8;
      if (f.b == null) L.push({ k: "bg", t: "area", x: x0 - 9, y: YB - 32, w: all + 18, h: 64, r: 12, c: "is-soft" }, ...range(4, (i) => ({ k: `sl${i}`, t: "cell", x: x0 + tw / 2 + i * (tw + gap), y: YB, w: tw, h: 44, r: 9, c: "is-ghost", o: 0.5 })));
      if (f.b != null) {
        const from = [xb(f.b) + BW / 2, YF];
        L.push({ k: "z1", t: "line", x: xb(f.b) + 3, y: YF + 22, x2: x0 - 8, y2: YB - 32, c: "is-c2 is-hair" }, { k: "z2", t: "line", x: xb(f.b) + BW - 3, y: YF + 22, x2: x0 + all + 8, y2: YB - 32, c: "is-c2 is-hair" });
        L.push({ k: `bx${f.b}`, t: "area", x: x0 - 9, y: YB - 32, w: all + 18, h: 64, r: 12, c: "is-c2", start: [xb(f.b), YF - 21, BW, 42] });
        TABLE[f.b].forEach((v, i) => {
          const now = f.i === i, past = f.i != null && i < f.i;
          L.push({ k: `v${f.b}-${i}`, t: "cell", x: x0 + tw / 2 + i * (tw + gap), y: YB, w: tw, h: 44, r: 9, s: `${v.k}:${v.q}  ${text(v)}`, f: 14, c: `is-mono ${now ? (f.hit ? "is-ok is-f" : f.miss ? "is-bad" : "is-cur") : ""}`, g: now ? 0.4 : 0, o: past ? 0.45 : 1, start: from, delay: 0.05 * i });
        });
        L.push({ k: "sum", t: "cell", x: x0 + all + 66, y: YB, w: 92, h: 30, r: 15, s: "crc correct", f: 12.5, c: "is-ok", g: 0, start: from, delay: 0.2 });
      }
      board.draw(L, instant);
      board.follow(f.i != null ? x0 + f.i * (tw + gap) + tw / 2 : f.b != null ? xb(f.b) : f.mid != null ? xb(f.mid) : 0, instant);
      show([["index entries compared", f.n || 0], ["blocks read", `${f.b != null ? 1 : 0} of ${N}`]]);
      ui.setCaption(f.say);
    }
    const player = story(fig, film(), draw, 2300), T = tools(ui), again = () => { player.touched = true; const F = film(); player.setFrames(F); player.go(F.length - 1, true); };
    T.slider("Key", { min: 0, max: 32, value: key }, (v) => { key = v; again(); });
    T.slider("Snapshot", { min: 0, max: 32, value: snap }, (v) => { snap = v; again(); });
    player.playWhenVisible();
  });
  /* --------------------------------------- one chain of crc32, or three */
  register("crc-chains", (fig) => {
    /* A block of 384 bytes: 48 words of 8 bytes. An instruction takes 3 cycles, and the CPU can start one in each cycle.
       The checksums are computed: the one of the whole block, and those of its three parts. */
    const WORDS = 48, LAT = 3, W = 866, H = 342, X0 = 86, PARTS = 3, PER = WORDS / PARTS, ONE = 80, TWO = 206, RH = 27;
    const data = (() => { const r = rng(77); return range(8 * WORDS, () => Math.floor(r() * 256)); })(), whole = crc32c(data), sums = range(PARTS, (p) => crc32c(data.slice(8 * PER * p, 8 * PER * (p + 1))));
    // To move a checksum past n more bytes is the same as to go on with n zeros, without the two flips.
    const past = (c, n) => { for (let i = 0; i < n; i++) c = CRC[c & 255] ^ (c >>> 8); return c >>> 0; };
    const joined = sums.reduce((c, s) => (past(c, 8 * PER) ^ s) >>> 0);
    const one = range(WORDS, (i) => ({ i, at: LAT * i, row: 0, word: i })), three = range(WORDS, (i) => ({ i, at: i, row: i % PARTS, word: PER * (i % PARTS) + Math.floor(i / PARTS) })), END = LAT * WORDS, FAST = WORDS + LAT - 1;
    const hue = ["is-c5", "is-c0", "is-c1"], F = [];
    const add = (t, view, say, more) => F.push({ t, view, say, ms: 1500, ...more });
    add(3, 18, "At the top, there's a single chain. Every `crc32` must wait for the checksum of the one before it, which takes **3 cycles**.", { ms: 3400 });
    add(6, 18, "At the bottom, three chains work on three parts of the block. Since they don't depend on each other, the CPU can start an instruction **in every cycle**.", { ms: 3400 });
    add(12, 18, "The unit for `crc32` is a pipeline: while an instruction is in its second or third cycle, the next ones can already enter.", { ms: 2800 });
    add(18, 18, "After 18 cycles, the single chain has finished 6 instructions, compared to 16 for the three chains.", { ms: 2800 });
    add(FAST, END, `This is the whole block of ${8 * WORDS} bytes. The three chains finish after ${FAST} cycles, when the single chain has only reached a third of the block.`, { ms: 3600, zoom: true });
    add(END, END, `The single chain requires ${END} cycles. In the other case, \`pclmulqdq\` moves two of the three checksums into place, and an XOR combines them. **The result is the same.**`, { ms: 5200, sum: true });
    const ui = frame(fig, { title: "One chain or three" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function draw(f, instant) {
      const L = [], X = (c) => X0 + (c * (W - X0 - 26)) / f.view, cw = X(1) - X(0), small = f.view > 40, bw = (W - X0 - 26) / WORDS;
      // The block, as words of 8 bytes, for both ways. A word gets the colour of its chain when an instruction takes it.
      const lane = (id, list, y, rows, name, sub) => {
        const took = new Map(list.filter((o) => o.at < f.t).map((o) => [o.word, o])), done = list.filter((o) => o.at + LAT <= f.t).length;
        L.push({ k: `${id}n`, t: "text", x: 10, y: y - 42, a: "start", s: name, c: "is-strong", f: 13.5 });
        L.push({ k: `${id}d`, t: "text", x: 10, y: y - 18, a: "start", s: "the block", f: 12 });
        for (let w = 0; w < WORDS; w++) { const o = took.get(w); L.push({ k: `${id}w${w}`, t: "cell", x: X0 + (w + 0.5) * bw, y: y - 18, w: bw - 2, h: 15, r: 3, c: o ? `${hue[rows > 1 ? o.row : 0]} is-f` : "is-slot", g: o && o.at + LAT > f.t ? 0.5 : 0 }); }
        for (let r = 0; r < rows; r++) L.push({ k: `${id}t${r}`, t: "area", x: X0 - 2, y: y + 4 + r * RH, w: W - X0 - 20, h: RH - 4, r: 6, c: "is-soft" }, { k: `${id}r${r}`, t: "text", x: 10, y: y + 15 + r * RH, a: "start", s: rows > 1 ? `chain ${r}` : "chain", c: hue[r], f: 12.5 });
        for (const o of list) {
          if (o.at >= f.t || o.at + LAT > f.view + 3) continue;
          const to = Math.min(o.at + LAT, f.t), run = o.at + LAT > f.t, x = X(o.at), w = X(to) - x;
          L.push({ k: `${id}${o.i}`, t: "cell", x: x + w / 2, y: y + 15 + o.row * RH, w: Math.max(1, w - (small ? 1.6 : 4)), h: RH - 8, r: small ? 3 : 7, s: small || run ? "" : "8 bytes", f: 12, c: `${hue[o.row]} ${run ? "" : "is-f"}`, g: run ? 0.4 : 0, start: [x, y + 15 + o.row * RH, 0, RH - 8], ...(f.zoom || f.sum ? { delay: Math.max(0, (o.at - 18) / END) * 2.4 } : {}) });
          // The next instruction of a chain waits for the result of this one.
          if (!small && o.at + LAT < f.t) L.push({ k: `${id}a${o.i}`, t: "line", x: X(o.at + LAT) - 3, y: y + 15 + o.row * RH, x2: X(o.at + LAT) + 4, y2: y + 15 + o.row * RH, c: "is-strong is-bold" });
        }
        return done;
      };
      const a = lane("a", one, ONE, 1, "one chain"), b = lane("b", three, TWO, 3, "three chains");
      const step = small ? 24 : 3, yy = TWO + 3 * RH + 18;
      for (let c = 0; c <= f.view; c += step) L.push({ k: `x${small ? "L" : ""}${c}`, t: "text", x: X(c), y: yy, s: c, c: "is-tick" });
      L.push({ k: "xn", t: "text", x: W - 26, y: yy + 17, a: "end", s: "clock cycles", f: 12 });
      if (!f.sum) L.push({ k: "now", t: "line", x: X(f.t), y: ONE + 2, x2: X(f.t), y2: yy - 9, c: "is-cur" });
      const hexed = (k, x, y, w, v, c, more) => ({ k, t: "cell", x, y, w, h: 26, r: 8, s: hex(v), f: 12.5, c: `is-mono ${c}`, g: 0.2, ...more });
      if (f.sum) {
        L.push(hexed("ra", W - 80, ONE - 46, 108, whole, "is-ok is-f", { start: [W - 60, ONE + 15] }));
        sums.forEach((s, p) => L.push(hexed(`rb${p}`, X(FAST) + 74, TWO + 15 + p * RH, 104, s, hue[p], { h: 22, start: [X(FAST), TWO + 15 + p * RH] }), { k: `rl${p}`, t: "line", x: X(FAST) + 130, y: TWO + 15 + p * RH, x2: X(FAST) + 208, y2: TWO + 15 + RH, head: p === 1 ? 7 : 0, c: "is-thick" }));
        L.push(hexed("rb", X(FAST) + 266, TWO + 15 + RH, 108, joined, "is-ok is-f", { start: [X(FAST) + 74, TWO + 15 + RH], delay: 0.5 }));
      }
      board.draw(L, instant);
      board.follow(small ? X(f.t) : 0, instant);
      const rate = (n, end) => ((8 * n) / Math.min(f.t, end)).toFixed(1);
      show([["bytes per cycle, one chain", rate(a, END)], ["three chains", rate(b, FAST), "is-ok"]]);
      ui.setCaption(f.say);
    }
    const player = story(fig, F, draw, 2300);
    player.playWhenVisible();
  });
  /* --------------------------------------------- a merge with a snapshot */
  register("compaction-merge", (fig) => {
    // The versions of three tables. In the drawing, each version stands in the column of its rank in the internal order.
    const IN = [[[2, 11, "u"], [7, 9, "c"], [9, 8, null]], [[3, 5, "v"], [7, 6, "b"], [7, 2, "a"], [8, 10, "w"]], [[2, 3, "t"], [7, 4, null], [8, 1, "z"], [9, 7, "y"]]].map((t) => t.map(([k, q, v]) => ({ k, q, v, d: v == null })));
    const all = IN.flatMap((t, row) => t.map((v) => ({ ...v, row }))).sort(internal).map((v, col) => ({ ...v, col })), N = all.length, W = 866, H = 372, X0 = 92, CW = (W - X0 - 12) / N, YT = [58, 98, 138], YO = 236, YD = 316, X = (c) => X0 + (c + 0.5) * CW;
    const text = (v) => `${v.q}: ${v.d ? "del" : v.v}`, keys = [...new Set(all.map((v) => v.k))];
    let snap = 5, bottom = false;
    // Rules 1 and 2 of compaction.hpp, for the versions of one key, newest first.
    function decide(group) {
      const why = new Map();
      group.forEach((v, j) => {
        const seen = snap >= v.q && (j === 0 || snap < group[j - 1].q);
        why.set(v.q, j === 0 ? { keep: true, s: "newest" } : snap && seen ? { keep: true, s: `snapshot ${snap}` } : { keep: false, s: "not seen" });
      });
      if (bottom) for (let j = group.length - 1; j >= 0; j--) { const v = group[j], w = why.get(v.q); if (!w.keep) continue; if (!v.d) break; why.set(v.q, { keep: false, s: "bottom" }); }
      return why;
    }
    function film() {
      const F = [], taken = new Set(), fate = new Map(), add = (say, more) => F.push({ taken: new Set(taken), fate: new Map(fate), say, ms: 1500, ...more });
      add(`We merge three sorted tables${snap ? `, while somebody still reads at **snapshot ${snap}**` : ", without any live snapshot"}. ${bottom ? "The output is at the **bottom**, with no older data below it." : "Below the output, there may be older data of these keys."}`, { ms: 3600 });
      for (const k of keys) {
        const group = all.filter((v) => v.k === k);
        group.forEach((v, i) => { taken.add(v.q); if (k === keys[0] && i < 2) add(i ? `The next version of the same table now enters the heap, and the smallest one is ${v.k}:${v.q}.` : `A heap contains the next version of every table. The merge takes the smallest one, which is ${v.k}:${v.q}.`, { now: v.q, ms: 2200 }); else if (group.length > 2) add(`The merge takes the ${group.length} versions of key ${k}, from the newest to the oldest.`, { now: v.q, ms: 900 }); });
        const why = decide(group), kept = group.filter((v) => why.get(v.q).keep), lost = group.filter((v) => !why.get(v.q).keep), tomb = lost.filter((v) => why.get(v.q).s === "bottom");
        why.forEach((w, q) => fate.set(q, w));
        const name = (list) => (list.length === 1 ? `Version ${list[0].q} is` : `Versions ${list.slice(0, -1).map((v) => v.q).join(", ")} and ${list[list.length - 1].q} are`), old = lost.filter((v) => !tomb.includes(v)), second = kept.filter((v) => v !== group[0]);
        const say = [`Key **${k}** is complete.`];
        if (kept.includes(group[0])) say.push(group.length === 1 ? "Its only version stays." : `Version ${group[0].q} is the newest one and stays.`);
        if (second.length) say.push(`Version ${second[0].q} stays as well, since snapshot ${snap} sees it.`);
        if (old.length) say.push(`${name(old)} dropped, since no reader can see ${old.length > 1 ? "them" : "it"} any more.`);
        if (tomb.length) say.push(`Version ${tomb[tomb.length - 1].q} is a delete with nothing older left to hide, and it can go as well.`);
        add(say.join(" "), { done: k, ms: 3400 });
      }
      const n = [...fate.values()].filter((w) => w.keep).length;
      add(`The merge has read ${N} versions and only writes ${n} of them. **Every reader still sees the same values as before.** You can change the snapshot, or move the output to the bottom.`, { ms: 4200, end: true });
      return F;
    }
    const ui = frame(fig, { title: "The merge of three tables" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const show = facts(ui.stage);
    function draw(f, instant) {
      const L = [], kept = [...f.fate.values()].filter((w) => w.keep).length, lost = f.fate.size - kept;
      // One column for each version, and a head for each key.
      keys.forEach((k) => {
        const g = all.filter((v) => v.k === k), a = g[0].col, b = g[g.length - 1].col, on = f.done === k || g.some((v) => v.q === f.now);
        L.push({ k: `K${k}`, t: "area", x: X0 + a * CW + 3, y: 8, w: (b - a + 1) * CW - 6, h: H - 14, r: 11, c: on ? "is-c5" : "is-soft", o: on ? 0.5 : 0.75 }, { k: `k${k}`, t: "text", x: (X(a) + X(b)) / 2, y: 24, s: `key ${k}`, c: "is-strong", f: 13.5 });
      });
      ["A", "B", "C"].forEach((n, r) => L.push({ k: `n${n}`, t: "text", x: 10, y: YT[r], a: "start", s: `table ${n}`, c: "is-strong", f: 13 }));
      L.push({ k: "no", t: "text", x: 10, y: YO - 7, a: "start", s: "output", c: "is-strong", f: 13 }, { k: "no2", t: "text", x: 10, y: YO + 9, a: "start", s: bottom ? "at the bottom" : "", f: 12 }, { k: "nd", t: "text", x: 10, y: YD, a: "start", s: "dropped", c: "is-strong", f: 13 });
      L.push({ k: "div", t: "line", x: 10, y: 172, x2: W - 10, y2: 172, c: "is-hair" });
      all.forEach((v) => { L.push({ k: `sl${v.q}`, t: "cell", x: X(v.col), y: YT[v.row], w: CW - 12, h: 30, r: 8, c: "is-ghost", o: 0.35 }, { k: `so${v.q}`, t: "cell", x: X(v.col), y: YO, w: CW - 12, h: 30, r: 8, c: "is-slot", o: 0.8 }); });
      // The heads: the next version of each table.
      const next = new Set(IN.map((t) => t.find((v) => !f.taken.has(v.q))).filter(Boolean).map((v) => v.q));
      all.forEach((v) => {
        const w = f.fate.get(v.q), took = f.taken.has(v.q), y = w ? (w.keep ? YO : YD) : took ? 196 : YT[v.row], now = f.now === v.q;
        L.push({ k: `v${v.q}`, t: "cell", x: X(v.col), y, w: CW - 12, h: 30, r: 8, s: text(v), f: 13.5, c: `is-mono ${w ? (w.keep ? "is-ok is-f" : "is-bad") : now ? "is-cur is-f" : took ? "is-cur" : next.has(v.q) ? "is-c5" : ""}`, g: now ? 0.4 : w && f.done === v.k ? 0.25 : 0, o: w && !w.keep ? 0.75 : 1, time: 0.55, ease: "io" });
        if (w) L.push({ k: `w${v.q}`, t: "text", x: X(v.col), y: y + 26, s: w.s, f: w.s.length > 10 ? 10.5 : 11.5, c: w.keep ? "is-ok" : "is-bad", delay: 0.4 });
      });
      board.draw(L, instant);
      const at = f.now != null ? all.find((v) => v.q === f.now) : f.done != null ? all.find((v) => v.k === f.done) : null;
      board.follow(at ? X(at.col) : 0, instant);
      show([["versions read", f.taken.size], ["written", kept, "is-ok"], ["dropped", lost, "is-bad"]]);
      ui.setCaption(f.say);
    }
    const player = story(fig, film(), draw, 1500), T = tools(ui), again = () => { player.touched = true; const F = film(); player.setFrames(F); player.go(F.length - 1, true); };
    T.slider("Live snapshot", { min: 0, max: 11, value: snap, format: (v) => (v ? String(v) : "none") }, (v) => { snap = v; again(); });
    T.toggle("The output is", [["no", "not at the bottom"], ["yes", "at the bottom"]], "no", (v) => { bottom = v === "yes"; again(); });
    player.playWhenVisible();
  });
  /* ------------------------------------------ leveled and tiered compaction */
  register("lsm-compaction", (fig) => {
    /* Two trees get the same writes. The keys are random numbers below 10,000, and a memtable has 100 of them. A run is
       { ids, l, i }: its versions in the order of their keys, its level, and its place there. The number of a version is
       its place in `key`, so a larger number is a newer version. No snapshots and no deletes. */
    const KEYS = 10000, MEM = 100, L0 = 4, LIMIT = 1000, RUNS = 4, WARM = 300, STEPS = 83, W = 866, H = 404, PW = 366, PX = [58, W - PW - 8], TOP = 62;
    const key = [];
    const fill = (() => { const r = rng(17); return () => { const mine = new Map(), first = key.length; let n = 0; while (mine.size < MEM) { const k = Math.floor(r() * KEYS); mine.set(k, 1); n++; } for (const k of [...mine.keys()].sort((a, b) => a - b)) key.push(k); return { ids: Int32Array.from(range(MEM, (i) => first + i)), n }; }; })();
    const last = new Int32Array(KEYS).fill(-1);
    // The union of some runs: the newest version of each key.
    function union(runs) {
      const touched = [];
      for (const r of runs) for (const v of r.ids) { const k = key[v]; if (last[k] < 0) touched.push(k); if (v > last[k]) last[k] = v; }
      const ids = Int32Array.from(touched).sort().map((k) => last[k]);      // the sort of a typed array is by number
      for (const k of touched) last[k] = -1;
      return ids;
    }
    // Leveled: level 0 has whole flushes, and the levels below are one run each, cut into tables of 100 keys.
    function leveled() {
      let level = [[], [], []], disk = 0, turn = -1;
      const lo = (t) => key[t.ids[0]], hi = (t) => key[t.ids[t.ids.length - 1]], size = (l) => level[l].reduce((s, t) => s + t.ids.length, 0);
      function down(l, upper, moves) {
        const a = Math.min(...upper.map(lo)), b = Math.max(...upper.map(hi)), under = level[l + 1].filter((t) => hi(t) >= a && lo(t) <= b), ids = union([...upper, ...under]), made = [];
        for (let i = 0; i < ids.length; i += MEM) made.push({ ids: ids.subarray(i, i + MEM) });
        disk += ids.length;
        moves.push({ l, a, b, n: under.length });
        level = level.map((ts, i) => (i === l ? ts.filter((t) => !upper.includes(t)) : i === l + 1 ? [...ts.filter((t) => !under.includes(t)), ...made].sort((p, q) => lo(p) - lo(q)) : ts));
      }
      return (ids) => {
        const moves = [];
        level = [[{ ids }, ...level[0]], level[1], level[2]];
        disk += ids.length;
        if (level[0].length >= L0) down(0, level[0], moves);
        while (size(1) > LIMIT) { const t = level[1].find((q) => lo(q) > turn) || level[1][0]; turn = hi(t); down(1, [t], moves); }
        return { rows: [...level[0].map((t, i) => ({ tables: [t], l: 0, i: level[0].length - 1 - i })), ...[1, 2].filter((l) => level[l].length).map((l) => ({ tables: level[l], l, i: 0 }))], disk, moves };
      };
    }
    // Tiered: four runs of one tier become one run of the next tier.
    function tiered() {
      let tier = [], disk = 0;
      return (ids) => {
        const moves = [];
        disk += ids.length;
        tier = [[...(tier[0] || []), { ids }], ...tier.slice(1)];
        for (let t = 0; t < tier.length; t++) if (tier[t].length >= RUNS) { const u = union(tier[t]); disk += u.length; moves.push({ l: t, n: RUNS }); tier = tier.map((r, i) => (i === t ? [] : r)); tier[t + 1] = [...(tier[t + 1] || []), { ids: u }]; }
        return { rows: tier.flatMap((rs, l) => rs.map((t, i) => ({ tables: [t], l, i }))), disk, moves };
      };
    }
    // The film: 300 flushes before it begins, and then one flush in each step.
    const sims = [leveled(), tiered()], seen = new Uint8Array(KEYS), film = [];
    let user = 0, live = 0;
    for (let i = 0; i < WARM + STEPS; i++) {
      const mem = fill();
      user += mem.n;
      for (const v of mem.ids) if (!seen[key[v]]) { seen[key[v]] = 1; live++; }
      const trees = sims.map((f) => f(mem.ids)), size = trees.map((t) => t.rows.reduce((s, r) => s + r.tables.reduce((n, q) => n + q.ids.length, 0), 0));
      if (i >= WARM - 1) film.push({ step: i - WARM + 1, mem: mem.ids, trees, user, wa: trees.map((t) => (user + t.disk) / user), ra: trees.map((t) => t.rows.length), sa: size.map((n) => n / live) });
    }
    /* The points: one for each version that is on the disk at some time in the film, and it stays the same point. */
    const each = (f, k, fn) => { for (const r of f.trees[k].rows) for (const q of r.tables) for (const v of q.ids) fn(v, r); };
    const slots = [0, 1].map((k) => { const at = new Int32Array(key.length).fill(-1), list = []; for (const f of film) each(f, k, (v) => { if (at[v] < 0) { at[v] = list.length; list.push(v); } }); return { at, list }; });
    const jitter = (() => { const r = rng(5); return Float32Array.from(range(16384, () => r())); })();
    const YL = [[0, 13], [66, 26], [104, 92]], place = (k, r) => {      // the top and the height of a row, from the top of the panel
      if (k === 0) return r.l === 0 ? [r.i * 15, 11] : YL[r.l];
      const hs = [9, 11, 14, 20, 26], tops = [0, 34, 74, 120, 180];
      return [tops[Math.min(r.l, 4)] + r.i * (hs[Math.min(r.l, 4)] + 1.5), hs[Math.min(r.l, 4)]];
    };
    const PH = 204;
    const ui = frame(fig, { title: "Leveled and tiered compaction" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 }), COLORS = 24, palette = [...range(COLORS, (i) => ramp(i / (COLORS - 1))), "var(--vz-bad)"];
    const clouds = [0, 1].map((k) => new Points(board, [PX[k], TOP, PW, PH], { palette, size: 2, arc: 0.05 }));
    const shown = [null, null];
    function points(k, f, instant) {
      const { at, list } = slots[k], n = list.length, x = new Float32Array(n), y = new Float32Array(n), c = new Uint8Array(n), size = new Float32Array(n), level = new Int8Array(n).fill(-1), old = shown[k], newest = f.mem[MEM - 1];
      const put = (q, v, [top, h]) => { x[q] = (key[v] + 0.5) / KEYS; y[q] = (top + 1 + jitter[v & 16383] * (h - 2)) / PH; }, dense = (r) => { const m = r.tables.reduce((s, q) => s + q.ids.length, 0); return m > 2500 ? 0.85 : m > 700 ? 1 : 1.35; };
      for (const r of f.trees[k].rows) { const box = place(k, r), s = dense(r); for (const q of r.tables) for (const v of q.ids) { const i = at[v]; put(i, v, box); level[i] = r.l; size[i] = s; c[i] = Math.max(0, Math.min(COLORS - 1, Math.round((COLORS - 1) * (1 - (newest - v) / 9000)))); } }
      // A version that this step has dropped still moves down with the others. In the next step it's gone.
      if (old && old.step === f.step - 1) for (let i = 0; i < n; i++) if (old.level[i] >= 0 && level[i] < 0) {
        const to = f.trees[k].moves.filter((m) => m.l <= old.level[i]).length ? f.trees[k].moves[f.trees[k].moves.length - 1].l + 1 : old.level[i], row = f.trees[k].rows.find((r) => r.l === to);
        put(i, list[i], row ? place(k, row) : [0, 10]); c[i] = COLORS; size[i] = 1;
      }
      // The versions that aren't written yet wait above the tree, in their columns. The next memtable can be seen.
      for (let i = 0; i < n; i++) if (list[i] > newest) { put(i, list[i], [-20, 8]); if (list[i] <= newest + MEM) { size[i] = 1.35; c[i] = COLORS - 1; } }
      shown[k] = { step: f.step, level };
      clouds[k].set({ x, y, c, size }, { time: 0.8, instant, lit: 0 });
    }
    const HUE = ["is-c5", "is-c0"];
    function draw(f, instant) {
      const L = [], two = f.trees;
      [["leveled", "each level is one sorted run"], ["tiered", "four runs of a tier become one run of the next"]].forEach(([a, b], k) => {
        const x = PX[k];
        L.push({ k: `n${k}`, t: "text", x, y: 14, a: "start", s: a, c: `is-strong ${HUE[k]}`, f: 15 }, { k: `m${k}`, t: "text", x: x + (k ? 48 : 58), y: 14, a: "start", s: b, f: 12.5 }, { k: `w${k}`, t: "text", x: x - 8, y: TOP - 15, a: "end", s: "memory", f: 12 });
        range(k ? 5 : 3).forEach((l) => { const [top, h] = place(k, { l, i: 0 }), many = k ? (l < 4 ? 3 : 1) : l ? 1 : 3; L.push({ k: `lv${k}${l}`, t: "text", x: x - 8, y: TOP + top + ((many - 1) * (place(k, { l, i: 1 })[0] - top) + h) / 2, a: "end", s: `${k ? "tier" : "level"} ${l}`, f: 12 }); });
        const rows = k ? range(5, (l) => range(3, (i) => ({ l, i }))).flat().filter((r) => r.l < 4 || r.i < 1) : [...range(3, (i) => ({ l: 0, i })), { l: 1, i: 0 }, { l: 2, i: 0 }];
        rows.forEach((r) => { const [top, h] = place(k, r); L.push({ k: `r${k}-${r.l}-${r.i}`, t: "area", x: x - 3, y: TOP + top - 1, w: PW + 6, h: h + 2, r: 4, c: "is-soft" }); });
      });
      // The part of the keys that the leveled tree has just merged.
      two[0].moves.filter((m) => m.l === 1).forEach((m, i) => L.push({ k: `mv${i}`, t: "area", x: PX[0] + (m.a / KEYS) * PW - 1, y: TOP + YL[1][0] - 2, w: ((m.b - m.a) / KEYS) * PW + 2, h: YL[2][0] + YL[2][1] - YL[1][0] + 4, r: 5, c: "is-c0", o: 0.8 }));
      const YM = TOP + PH + 34, groups = [["write amplification", f.wa, 1], ["read amplification", f.ra, 0], ["space amplification", f.sa, 2]];
      groups.forEach(([name, v, digits], g) => {
        const x = 10 + g * 290, bw = 196, max = [12, 14, 2.4][g];
        L.push({ k: `g${g}`, t: "text", x, y: YM, a: "start", s: name, c: "is-strong", f: 13.5 });
        v.forEach((n, k) => { const y = YM + 24 + 26 * k, w = Math.min(1, n / max) * bw; L.push({ k: `gt${g}${k}`, t: "cell", x: x + bw / 2, y, w: bw, h: 18, r: 5, c: "is-slot" }, { k: `gb${g}${k}`, t: "cell", x: x + w / 2, y, w, h: 18, r: 5, c: `${HUE[k]} is-f`, g: 0, time: 0.5, ease: "io" }, { k: `gv${g}${k}`, t: "text", x: x + bw + 9, y, a: "start", s: n.toFixed(digits), c: `is-num is-strong ${HUE[k]}`, f: 14 }); });
      });
      board.draw(L, instant);
      points(0, f, instant); points(1, f, instant);
      ui.setCaption(say(f));
    }
    const merged = film.findIndex((f) => f.step && f.trees[0].moves.some((m) => m.l === 1)), half = Math.round((merged + STEPS) / 2);      // the first merge into level 2 that can be seen
    function say(f) {
      if (f.step === 0) return `Both trees have received the same ${comma(f.user)} writes to ${comma(KEYS)} keys. Every point is a version, in the column of its key. **Yellow points are new, and blue ones are old.**`;
      if (f.step === STEPS) return "The leveled tree writes about twice as much. The tiered tree, on the other hand, has more runs to search and keeps more old versions. **Neither of them is better in all three respects.**";
      if (f.step < merged) return "The memtable is full, and a flush writes its 100 keys to both trees: to level 0 on the left, and to tier 0 on the right.";
      if (f.step === merged) { const deep = f.trees[0].moves.filter((m) => m.l === 1), under = deep.reduce((s, m) => s + m.n, 0); return `On the left, level 1 is too large. When ${deep.length === 1 ? "one of its tables moves" : `${deep.length} of its tables move`} down, ${under} tables of level 2 are in the way, and **${under + deep.length} tables must be written again**.`; }
      return f.step < half ? "This happens again and again. Since level 2 is ten times as large as level 1, even a few tables from above overlap many tables below." : `The tiered tree is in no hurry. It waits until a tier contains ${RUNS} runs, and then turns them into a single run of the next tier. The old versions, in red, disappear.`;
    }
    const player = new Player(fig, { frames: film, interval: 1300, say, apply: (f, i, instant) => draw(f, instant) });
    player.playWhenVisible();
  });
  /* ------------------------------------------------------- Bloom filters */
  // A 32-bit hash of a number. The upper and the lower half of a 64-bit hash have different seeds.
  const mix = (x, seed) => { let h = (Math.imul(x + 1, 0x9e3779b1) ^ seed) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
  const high = (x) => mix(x, 0xc4e4ed2b), low = (x) => mix(x, 0x52a10928);
  const SALT = [0x47b6137b, 0x44974d91, 0x8824ad5b, 0xa2b7289d, 0x705495c7, 0x2df1424b, 0x9efc4947, 0x5c6bfb31];
  // The split-block filter of cpp/week31/bloom.hpp, with keys 0 … n - 1 in it.
  const SPLIT = {
    block: (x, blocks) => Math.floor((high(x) * blocks) / 4294967296),
    bit: (x, i) => Math.imul(low(x), SALT[i]) >>> 27,
    insert(words, x) { const b = 8 * SPLIT.block(x, words.length / 8); for (let i = 0; i < 8; i++) words[b + i] |= 1 << SPLIT.bit(x, i); },
    test(words, x) { const b = 8 * SPLIT.block(x, words.length / 8); for (let i = 0; i < 8; i++) if (!((words[b + i] >>> SPLIT.bit(x, i)) & 1)) return false; return true; },
    make(n, bits) { const words = new Uint32Array(8 * Math.max(1, Math.round((n * bits) / 256))); for (let x = 0; x < n; x++) SPLIT.insert(words, x); return words; },
  };
  const ones = (words) => { let n = 0; for (let w of words) for (; w; w = (w & (w - 1)) >>> 0) n++; return n / (32 * words.length); };

  register("bloom-fpr", (fig) => {
    // Two real filters with 1,000 keys, and 10,000 other keys that we test. The k places of a key are h1 + i h2.
    const KEYS = 1000, TESTS = 10000, SIDE = 100, W = 866, H = 322, GW = 208, GX = [430, 652], GY = 50, best = (b) => Math.max(1, Math.round(b * Math.LN2));
    const classic = (b, k) => (1 - Math.exp(-k / b)) ** k;
    // A block has a Poisson number of keys, with 256 / b of them on average, and each key sets one of the 32 bits of a word.
    const split = (b) => { const mean = 256 / b; let p = Math.exp(-mean), sum = 0; for (let n = 0; n < 6 * mean + 40; n++) { sum += p * (1 - (31 / 32) ** n) ** 8; p *= mean / (n + 1); } return sum; };
    const memo = new Map();
    function filters(b, k) {
      const id = `${b}/${k}`;
      if (memo.has(id)) return memo.get(id);
      const m = b * KEYS, words = new Uint32Array(Math.ceil(m / 32)), place = (x, i) => (high(x) + i * (low(x) | 1 ? (low(x) | 1) >>> 0 : 1)) % m;
      for (let x = 0; x < KEYS; x++) for (let i = 0; i < k; i++) { const q = place(x, i); words[q >> 5] |= 1 << (q & 31); }
      const blocks = SPLIT.make(KEYS, b), maybe = [new Uint8Array(TESTS), new Uint8Array(TESTS)], n = [0, 0];
      for (let t = 0; t < TESTS; t++) {
        let all = 1;
        for (let i = 0; i < k && all; i++) { const q = place(KEYS + t, i); all = (words[q >> 5] >>> (q & 31)) & 1; }
        maybe[0][t] = all; maybe[1][t] = SPLIT.test(blocks, KEYS + t) ? 1 : 0;
        n[0] += maybe[0][t]; n[1] += maybe[1][t];
      }
      const out = { maybe, n, full: [(ones(words) * 32 * words.length) / m, ones(blocks)] };
      memo.set(id, out);
      return out;
    }
    const F = [], add = (b, k, say, ms = 2600) => F.push({ b, k, say, ms, x: say === fewer ? 200 : 640 }), at = (b, k) => filters(b, k).n;
    const fewer = "With more bits per key, false positives become rarer: 4.8 additional bits reduce them by a factor of **10**. On a logarithmic scale, the best filters therefore lie on a straight line.";
    add(2, 1, `This filter contains ${comma(KEYS)} keys, and we test **${comma(TESTS)} other keys**. Every light is a key for which the filter still says "maybe", and we'd read a block in vain.`, 3800);
    add(4, 3, fewer);
    add(6, 4, fewer);
    add(8, 6, fewer);
    add(10, 7, `With **10 bits per key** and 7 hash functions, the filter says "maybe" for only ${at(10, 7)[0]} of the ${comma(TESTS)} keys.`, 3400);
    add(10, 2, "The number of hash functions matters as well. With only 2 of them, 2 bits of other keys are enough for a false positive, which happens far too often.", 3600);
    add(10, 16, `With 16 hash functions, more bits must be set by chance. However, the inserted keys also set more of them, and ${Math.round(100 * filters(10, 16).full[0])} % of all bits are now 1.`, 3600);
    add(10, 7, `With 7 hash functions, half of the bits are 1, and **we can't do better with 10 bits per key**. The split-block filter of the next section has ${at(10, 7)[1]} false positives rather than ${at(10, 7)[0]}.`, 4200);
    const ui = frame(fig, { title: "The false positives of a Bloom filter" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage), HUE = ["is-c0", "is-c2"], tone = ["var(--vz-c0)", "var(--vz-c2)"];
    const cloud = [0, 1].map((g) => new Points(board, [GX[g], GY, GW, GW], { palette: ["color-mix(in srgb, var(--vz-c7) 55%, transparent)", tone[g]], size: 2 }));
    const px = Float32Array.from(range(TESTS, (i) => ((i % SIDE) + 0.5) / SIDE)), py = Float32Array.from(range(TESTS, (i) => (Math.floor(i / SIDE) + 0.5) / SIDE)), moment = Float32Array.from(range(TESTS, (i) => 0.02 + (0.93 * i) / TESTS));
    const A = chart({ x: 52, y: 40, w: 330, h: 226, xs: [2, 20], ys: [5e-5, 1], logy: true, xt: [2, 5, 10, 15, 20], yt: [1, 0.1, 0.01, 0.001, 0.0001], yf: (v) => `${+(100 * v).toPrecision(1)} %`, xname: "bits per key", yname: "false positives" }), bs = range(37, (i) => 2 + i / 2);
    const line = (f) => bs.map((b) => [A.X(b), A.Y(f(b))]), percent = (p) => `${p >= 0.0995 ? (100 * p).toFixed(0) : p >= 0.00995 ? (100 * p).toFixed(1) : p >= 0.000995 ? (100 * p).toFixed(2) : (100 * p).toFixed(3)} %`;
    let before = [null, null], sb = null, sk = null;
    function draw(f, instant) {
      const { b, k } = f, R = filters(b, k), L = [...A.shapes];
      const now = [classic(b, k), split(b)];
      L.push({ k: "at", t: "line", x: A.X(b), y: A.Y(Math.min(...now)), x2: A.X(b), y2: 266, c: "is-dash" });
      L.push(...curve("cb", line((q) => classic(q, q * Math.LN2)), "is-c5 is-thick"), ...curve("ck", line((q) => classic(q, k)), "is-c0 is-bold"), ...curve("cs", line(split), "is-c2 is-bold"));
      now.forEach((p, g) => L.push({ k: `dot${g}`, t: "dot", x: A.X(b), y: A.Y(p), r: 6, c: `${HUE[g]} is-f`, g: 0.3 }));
      [["the best classic filter", "is-c5"], [`classic, ${plural(k, "hash function")}`, "is-c0"], ["split-block", "is-c2"]].forEach(([s, c], i) => L.push({ k: `lg${i}`, t: "line", x: 224, y: 48 + 17 * i, x2: 242, y2: 48 + 17 * i, c: `${c} is-bold` }, { k: `lt${i}`, t: "text", x: 249, y: 48 + 17 * i, a: "start", s, f: 11.5 }));
      ["classic", "split-block"].forEach((s, g) => {
        L.push({ k: `gt${g}`, t: "text", x: GX[g], y: 16, a: "start", s, c: `is-strong ${HUE[g]}`, f: 14 }, { k: `gs${g}`, t: "text", x: GX[g], y: 34, a: "start", s: g ? "8 bits in one block" : plural(k, "hash function"), f: 12 });
        L.push({ k: `gb${g}`, t: "area", x: GX[g] - 5, y: GY - 5, w: GW + 10, h: GW + 10, r: 8, c: "is-soft" });
        L.push({ k: `gn${g}`, t: "text", x: GX[g], y: GY + GW + 22, a: "start", s: comma(R.n[g]), c: `is-num is-strong ${HUE[g]}`, f: 18 }, { k: `go${g}`, t: "text", x: GX[g] + 11.5 * comma(R.n[g]).length + 6, y: GY + GW + 23, a: "start", s: `of ${comma(TESTS)}`, f: 12.5 }, { k: `gp${g}`, t: "text", x: GX[g] + GW, y: GY + GW + 23, a: "end", s: `formula ${percent(now[g])}`, f: 12.5 });
      });
      board.draw(L, instant);
      board.clock(0, 0);
      R.maybe.forEach((m, g) => { const next = { c: m, size: Float32Array.from(m, (v) => (v ? 2.1 : 0.55)) }; cloud[g].set({ x: px, y: py, ...next, at: moment, was: before[g] || next }); before[g] = next; });
      board.clock(1, instant ? 0 : 1.1);
      if (f.x) board.follow(f.x, instant);
      show([["bits that are 1, classic", `${Math.round(100 * R.full[0])} %`], ["split-block", `${Math.round(100 * R.full[1])} %`]]);
      if (sb) { sb.set(b); sk.set(k); }
      ui.setCaption(f.say);
    }
    const player = story(fig, F, draw, 2600), T = tools(ui);
    function free(b, k) {
      player.touched = true; player.pause();
      const n = at(b, k), top = best(b);
      draw({ b, k, say: `With ${b} bits per key and ${plural(k, "hash function")}, the classic filter says "maybe" for **${comma(n[0])}** of the ${comma(TESTS)} keys, compared to **${comma(n[1])}** for the split-block filter. ${k === top ? "This is the best number of hash functions." : `The best number of hash functions would be ${top}.`}` }, false);
    }
    sb = T.slider("Bits per key", { min: 2, max: 20, value: F[player.i].b }, (v) => free(v, +sk.input.value));
    sk = T.slider("Hash functions", { min: 1, max: 16, value: F[player.i].k }, (v) => free(+sb.input.value, v));
    player.playWhenVisible();
  });
  /* -------------------------------------------- the same filter with AVX2 */
  register("sbbf-lanes", (fig) => {
    // The split-block filter of the last figure: 1,000 keys and 39 blocks. One lane is one column.
    const KEYS = 1000, W = 866, H = 350, X0 = 148, LW = (W - X0 - 4) / 8, X = (i) => X0 + (i + 0.5) * LW, P = 9, words = SPLIT.make(KEYS, 10), BLOCKS = words.length / 8, count = range(BLOCKS, () => 0);
    for (let x = 0; x < KEYS; x++) count[SPLIT.block(x, BLOCKS)]++;
    const YH = 20, YX = 70, YS = 108, YM = 146, YB = 184, YK = 230, YW = 284, YR = 327, inside = new Set(range(KEYS)), hex8 = (v) => (v >>> 0).toString(16).toUpperCase().padStart(8, "0");
    const bitsOf = (x) => range(8, (i) => SPLIT.bit(x, i)), has = (x) => { const b = 8 * SPLIT.block(x, BLOCKS); return bitsOf(x).map((q, i) => (words[b + i] >>> q) & 1); };
    // Three kinds of keys: one that is in the filter, one that isn't, and one that isn't but finds all of its bits.
    let turn = { in: 420, out: 1000, wrong: 1000 }, key = 0;
    const kinds = { in: (x) => inside.has(x), out: (x) => !inside.has(x) && has(x).includes(0), wrong: (x) => !inside.has(x) && !has(x).includes(0) };
    const next = (kind) => { let x = turn[kind]; do x = kind === "in" ? (x + 37) % KEYS : x + 1; while (!kinds[kind](x)); turn[kind] = x; return x; };
    const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
    function look(x) {
      const b = SPLIT.block(x, BLOCKS), miss = has(x).flatMap((v, i) => (v ? [] : [i])), at = { x, b, before: Uint32Array.from(words.subarray(8 * b, 8 * b + 8)) }, F = [], add = (step, say, ms = 2600) => F.push({ ...at, step, say, ms });
      add(0, `We test key **${comma(x)}**. Its block consists of 8 words of 32 bits, in which ${count[b]} keys have already set their bits.`, 4200);
      add(1, "`_mm256_set1_epi32` puts x, the lower half of the hash, into all 8 lanes.");
      add(2, "`_mm256_mullo_epi32` multiplies every lane by a salt of its own and keeps the low 32 bits of the product.", 3000);
      add(3, "`_mm256_srli_epi32` shifts all lanes to the right by 27. Only their top 5 bits remain, which form a number from 0 to 31.", 3000);
      add(4, "`_mm256_sllv_epi32` shifts a 1 to the left by this number. Every lane now contains a single bit, and together these bits are the mask.", 3000);
      add(5, miss.length ? `\`_mm256_testc_si256\` looks for the bits of the mask in the block. ${miss.length === 1 ? `Lane ${miss[0]} doesn't have its bit` : miss.length === 8 ? "None of the lanes has its bit" : `Lanes ${list(miss)} don't have their bits`}, which means that **this key was never inserted**.` : inside.has(x) ? "All 8 bits of the mask are set in the block, and `_mm256_testc_si256` returns 1. **The key may be in the table.**" : "All 8 bits of the mask are set in the block, although this key was never inserted. Other keys have set them, and the result is a **false positive**.", 4600);
      return F;
    }
    function insert(x) {
      const b = SPLIT.block(x, BLOCKS), before = Uint32Array.from(words.subarray(8 * b, 8 * b + 8)), fresh = has(x).filter((v) => !v).length;
      SPLIT.insert(words, x); if (!inside.has(x)) { inside.add(x); count[b]++; }
      return [{ x, b, before, step: 6, ms: 4200, say: `An insert computes the same mask, and \`_mm256_or_si256\` puts it into the block. ${fresh ? `${fresh === 1 ? "One of its 8 bits was" : `${fresh} of its 8 bits were`} still 0 before.` : "Since all of its 8 bits were already set, nothing changes."}` }, ...look(x).slice(-1)];
    }
    const ui = frame(fig, { title: "Eight bits at once" });
    const board = new Board(ui, W, H, { min: 800, grow: 1.1 });
    const show = facts(ui.stage);
    // The place of a bit in the drawing of a word: 4 rows of 8 bits, with bit 0 at the right end of the last row.
    const spot = (i, q, y) => [X(i) + (3.5 - (q % 8)) * P, y + (1.5 - Math.floor(q / 8)) * P];
    const NAMES = [["x", "set1_epi32", YX], ["salt", "setr_epi32", YS], ["x · salt", "mullo_epi32", YM], ["top 5 bits", "srli_epi32", YB], ["mask", "sllv_epi32", YK], ["block", "", YW]];
    function draw(f, instant) {
      const L = [], s = f.step, x = low(f.x), bits = bitsOf(f.x), q = f.before, after = s === 6, on = [1, 1, 2, 3, 4, after ? 6 : 5];
      for (let i = 0; i < 8; i++) L.push({ k: `lane${i}`, t: "area", x: X(i) - LW / 2 + 2.5, y: 50, w: LW - 5, h: H - 52, r: 9, c: "is-soft" });
      // The hash and its two halves.
      L.push({ k: "h0", t: "text", x: 8, y: YH, a: "start", s: `hash of ${comma(f.x)}`, c: "is-strong", f: 13 });
      L.push({ k: "hh", t: "cell", x: X0 + 46, y: YH, w: 88, h: 26, r: 7, s: hex8(high(f.x)), f: 12.5, c: "is-c1 is-mono", g: 0 }, { k: "hl", t: "cell", x: X0 + 138, y: YH, w: 88, h: 26, r: 7, s: hex8(x), f: 12.5, c: "is-c5 is-mono", g: s === 1 ? 0.3 : 0 });
      L.push({ k: "ha", t: "text", x: X0 + 196, y: YH, a: "start", s: `The upper half chooses block ${f.b} of ${BLOCKS}, and the lower half is x.`, f: 12.5 });
      NAMES.forEach(([a, b, y], i) => L.push({ k: `n${i}`, t: "text", x: 8, y: y - (b || i === 5 ? 7 : 0), a: "start", s: a, c: "is-strong", f: 13.5 }, { k: `c${i}`, t: "text", x: 8, y: y + 9, a: "start", s: i === 5 ? (after ? "or_si256" : "testc_si256") : b, c: `is-code ${s === on[i] ? "is-cur" : ""}`, f: 11.5 }));
      for (let i = 0; i < 8; i++) {
        const prod = Math.imul(x, SALT[i]) >>> 0, cell = (k, y, t, c, more) => L.push({ k: `${k}${i}`, t: "cell", x: X(i), y, w: LW - 12, h: 25, r: 7, s: t, f: 12.5, c: `is-mono ${c}`, g: 0, ...more });
        if (s >= 1) cell("x", YX, hex8(x), "is-c5", { start: [X0 + 138, YH], delay: 0.03 * i }); else cell("xs", YX, "", "is-slot");
        cell("s", YS, hex8(SALT[i]), "is-c7");
        if (s >= 2) cell("p", YM, hex8(prod), s === 2 ? "is-c0 is-f" : "is-c0", { start: [X(i), YS], g: s === 2 ? 0.25 : 0 }); else cell("ps", YM, "", "is-slot");
        if (s >= 3) cell("b", YB, String(bits[i]), s === 3 ? "is-c3 is-f" : "is-c3", { start: [X(i) - 18, YM], f: 14, g: s === 3 ? 0.25 : 0 }); else cell("bs", YB, "", "is-slot");
        for (const [k, y] of [["mk", YK], ["wd", YW]]) for (let b = 0; b < 32; b++) { const [px, py] = spot(i, b, y); L.push({ k: `${k}${i}-${b}`, t: "cell", x: px, y: py, w: P - 1.6, h: P - 1.6, r: 2, g: 0, c: k === "wd" && (q[i] >>> b) & 1 ? "is-c5 is-f" : "is-slot", o: k === "wd" ? (s >= 5 && b !== bits[i] ? 0.4 : 1) : s >= 4 ? 0.9 : 0.55 }); }
        const [mx, my] = spot(i, bits[i], YK), [wx, wy] = spot(i, bits[i], YW), hit = (q[i] >>> bits[i]) & 1;
        if (s >= 4) L.push({ k: `m${i}`, t: "cell", x: mx, y: my, w: P, h: P, r: 2.5, c: "is-c0 is-f", g: 0.5, start: [X(i), YB] });
        if (s >= 5) L.push({ k: `t${i}`, t: "cell", x: wx, y: wy, w: P + 3, h: P + 3, r: 3, c: after ? "is-c0 is-f" : hit ? "is-ok is-f" : "is-bad is-f", g: 0.7, start: [mx, my], delay: 0.03 * i });
        if (s === 5) L.push({ k: `r${i}`, t: "text", x: X(i), y: YR, s: hit ? "1" : "0", c: `is-num is-strong ${hit ? "is-ok" : "is-bad"}`, f: 17, delay: 0.35 });
      }
      const all = bits.every((b, i) => (q[i] >>> b) & 1);
      if (s === 5) L.push({ k: "res", t: "cell", x: 62, y: YR, w: 108, h: 28, r: 14, s: all ? "1: maybe" : "0: surely not", f: 13, c: all ? "is-ok is-f" : "is-bad is-f", g: 0.3, delay: 0.5 });
      board.draw(L, instant);
      board.follow(0, instant);
      show([["keys in this block", count[f.b]], ["bits that are 1", `${Math.round(100 * ones(after ? words.subarray(8 * f.b, 8 * f.b + 8) : q))} %`]]);
      ui.setCaption(f.say);
    }
    key = next("out");
    const player = story(fig, look(key), draw, 2600), T = tools(ui);
    const pick = (kind) => { key = next(kind); player.touched = true; const F = look(key); player.setFrames(F); player.go(F.length - 1, true); };
    T.button("A key in the filter", () => pick("in"));
    T.button("A key that isn't", () => pick("out"));
    T.button("A false positive", () => pick("wrong"));
    T.space();
    T.button("Insert this key", () => player.add(insert(key)));
    player.playWhenVisible();
  });
  /* ------------------------------------------------------ subcompactions */
  register("subcompactions", (fig) => {
    /* 8 tables with 192 data blocks. All blocks have the same number of bytes, so a block takes the same time in every
       thread. A block across a boundary is work for both threads, each of them with its part of the keys. */
    const SIZE = [24, 22, 27, 20, 25, 23, 28, 23], ALL = SIZE.reduce((a, b) => a + b), T = 4, W = 866, H = 372, X0 = 74, KW = W - X0 - 10, YT = 40, RH = 16, YI = YT + 8 * RH + 4, YB = 232, TH = 25, U = KW / ALL, KEYS = 1000;
    const hue = ["is-c5", "is-c0", "is-c1", "is-c3"], X = (v) => X0 + v * KW;
    // The keys are even, or two thirds of them are close to key 300. `tables` has the first and the last key of each block.
    function make(skewed) {
      const r = rng(31);
      return SIZE.map((n) => {
        const mid = 0.29 + 0.03 * r(), wide = 0.035 + 0.012 * r(), share = skewed ? 0.62 + 0.1 * r() : 0, M = 2000, sum = new Float64Array(M + 1);
        for (let i = 0; i < M; i++) { const x = (i + 0.5) / M, z = (x - mid) / wide; sum[i + 1] = sum[i] + (1 - share) + (share * Math.exp(-z * z / 2)) / (wide * Math.sqrt(2 * Math.PI)); }
        const cut = range(n + 1, (j) => { if (j === 0) return 0; if (j === n) return 1; const want = ((j + (r() - 0.5) * 0.5) / n) * sum[M]; let i = 0; while (sum[i + 1] < want) i++; return (i + (want - sum[i]) / (sum[i + 1] - sum[i])) / M; });
        return range(n, (j) => ({ j, lo: cut[j], hi: cut[j + 1] }));
      });
    }
    const jobs = { even: make(false), skewed: make(true) }, equal = [0.25, 0.5, 0.75];
    const lasts = (job) => job.flatMap((t) => t.map((b) => b.hi)).sort((a, b) => a - b), fromIndex = (job) => { const all = lasts(job); return [1, 2, 3].map((i) => all[Math.floor((i * all.length) / T) - 1]); };
    // The pieces of each part in the order of their keys, with the time at which its thread begins with them.
    function plan(job, bounds) {
      const b = [0, ...bounds, 1], parts = range(T, () => []);
      job.forEach((t, row) => t.forEach((q) => { for (let p = 0; p < T; p++) { const lo = Math.max(q.lo, b[p]), hi = Math.min(q.hi, b[p + 1]); if (hi > lo) parts[p].push({ row, j: q.j, p, lo, hi, work: (hi - lo) / (q.hi - q.lo) }); } }));
      const load = parts.map((list) => { let at = 0; for (const q of list.sort((a, c) => a.lo - c.lo || a.row - c.row)) { q.at = at; at += q.work; } return at; });
      return { parts, load, most: Math.max(...load) };
    }
    let keys = "skewed", cut = equal, way = "equal";
    const result = () => { const P = plan(jobs[keys], cut), slow = P.load.indexOf(P.most), x = ALL / P.most; return `Thread ${slow} has ${Math.round(P.most)} of the ${ALL} blocks, and the others ${x < 3 ? "must wait for it" : "have almost as many"}. **Four threads are ${x.toFixed(1)} times faster than one.**`; };
    const F = [], add = (stage, bounds, say, ms = 3400) => F.push({ job: "skewed", stage, bounds, way: bounds === equal ? "equal" : bounds ? "index" : null, say, ms }), first = plan(jobs.skewed, equal), good = fromIndex(jobs.skewed), second = plan(jobs.skewed, good);
    add("job", null, "This compaction has 8 tables. Every box is a data block of 4 KB, drawn at the position of its keys. The blocks are narrow where many keys are close together.", 4200);
    add("cut", equal, "Four threads share the work. We first try the obvious way and cut the keys into four ranges of equal length.", 2800);
    add("run", equal, `A block takes the same time wherever its keys are. Thread ${first.load.indexOf(first.most)} has **${Math.round(first.most)} of the ${ALL} blocks**, and the others must wait for it.`, 4600);
    add("index", good, `The index blocks contain the last key of every data block (the short lines). We sort these ${ALL} keys, and every ${ALL / T}th of them becomes a boundary.`, 4600);
    add("run", good, `Each thread now has about ${ALL / T} blocks, and all of them finish almost simultaneously. **This is ${(ALL / second.most).toFixed(1)} times faster than a single thread.**`, 4200);
    const ui = frame(fig, { title: "A compaction with four threads" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const show = facts(ui.stage);
    let setKeys = null, setWay = null;
    function draw(f, instant) {
      keys = f.job; way = f.way; cut = f.bounds || equal;
      if (setWay) { setKeys.set(keys); setWay.set(way); }
      const L = [], job = jobs[f.job], run = f.stage === "run", P = plan(job, f.bounds || []), colored = f.stage !== "job";
      job.forEach((t, row) => { L.push({ k: `tn${row}`, t: "text", x: 8, y: YT + row * RH + 6, a: "start", s: `table ${row}`, f: 11.5 }); });
      for (const part of P.parts) for (const q of part) {
        const x = X(q.lo), w = X(q.hi) - x;
        L.push({ k: `b${q.row}-${q.j}-${colored ? q.p : 0}`, t: "cell", x: x + w / 2, y: YT + q.row * RH + 6, w: Math.max(0.8, w - 1.4), h: 12, r: Math.min(3, w / 3), c: colored ? `${hue[q.p]} is-f` : "is-c7", g: 0, o: run ? 0.55 : 1 });
      }
      // The last keys of the blocks, as they stand in the index blocks.
      if (f.stage === "index") lasts(job).forEach((v, i) => { const mine = f.bounds.includes(v); L.push({ k: `i${i}`, t: "line", x: X(v), y: YI, x2: X(v), y2: YI + 9, c: mine ? "is-strong is-bold" : "is-thin" }); });
      L.push({ k: "k0", t: "text", x: X0, y: YI + 20, a: "start", s: "key 0", c: "is-tick" }, { k: "k1", t: "text", x: X(1), y: YI + 20, a: "end", s: comma(KEYS), c: "is-tick" });
      // The handles keep a distance from each other, also when the boundaries are close together.
      const hx = (f.bounds || []).map(X);
      if (hx.length) { hx[1] = Math.max(X0 + 72, Math.min(W - 82, hx[1])); hx[0] = Math.min(hx[0], hx[1] - 48); hx[2] = Math.max(hx[2], hx[1] + 48); }
      (f.bounds || []).forEach((v, i) => {
        L.push({ k: `f${i}`, t: "line", x: hx[i], y: 24, x2: X(v), y2: YT - 4, c: "is-strong is-thick" }, { k: `e${i}`, t: "line", x: X(v), y: YT - 4, x2: X(v), y2: YI + 10, c: "is-strong is-thick" });
        L.push({ k: `h${i}`, t: "cell", x: hx[i], y: 13, w: 44, h: 22, r: 11, s: String(Math.round(v * KEYS)), f: 12.5, c: "is-grab is-mono is-cur is-f", g: 0, say: `Boundary ${i + 1} at key ${Math.round(v * KEYS)}` });
      });
      // The threads. One unit of time is one block.
      for (let p = 0; p < T; p++) {
        const y = YB + p * TH;
        L.push({ k: `th${p}`, t: "text", x: 8, y, a: "start", s: `thread ${p}`, c: colored ? hue[p] : "", f: 12.5 }, { k: `tr${p}`, t: "area", x: X0 - 2, y: y - 10, w: KW + 4, h: 20, r: 5, c: "is-soft" });
        if (!run) continue;
        for (const q of P.parts[p]) L.push({ k: `r${q.row}-${q.j}-${p}`, t: "cell", x: X0 + (q.at + q.work / 2) * U, y, w: Math.max(0.7, q.work * U - 0.9), h: 15, r: 2, c: `${hue[p]} is-f`, g: 0, start: [(X(q.lo) + X(q.hi)) / 2, YT + q.row * RH + 6, Math.max(0.7, X(q.hi) - X(q.lo)), 12], delay: (q.at / ALL) * 3.4, time: 0.45 });
        const a = X0 + P.load[p] * U, b = X0 + P.most * U;
        if (b - a > 56) L.push({ k: `wt${p}`, t: "text", x: (a + b) / 2, y, s: "waits", f: 12, delay: (P.load[p] / ALL) * 3.4 + 0.3 });
      }
      if (run) L.push({ k: "end", t: "line", x: X0 + P.most * U, y: YB - 14, x2: X0 + P.most * U, y2: YB + 3 * TH + 14, c: "is-cur is-thick", delay: (P.most / ALL) * 3.4 });
      for (let v = 0; v <= ALL; v += ALL / T) L.push({ k: `t${v}`, t: "text", x: X0 + v * U, y: YB + 4 * TH + 1, a: v === ALL ? "end" : "middle", s: String(v), c: "is-tick" });
      L.push({ k: "tx", t: "text", x: W - 10, y: YB + 4 * TH + 17, a: "end", s: `time, in blocks (one thread needs ${ALL})`, f: 11.5 });
      board.draw(L, instant);
      board.follow(f.stage === "job" ? 0 : X(0.3), instant);
      show([["blocks of the slowest thread", run ? Math.round(P.most) : "–"], ["speedup", run ? (ALL / P.most).toFixed(1) : "–", run ? (ALL / P.most > 3 ? "is-ok" : "is-bad") : ""]]);
      ui.setCaption(f.say);
    }
    const player = story(fig, F, draw, 3400), K = tools(ui);
    const free = (instant) => { player.touched = true; player.pause(); draw({ job: keys, stage: "run", bounds: cut, way, say: result() }, instant); };
    setKeys = K.toggle("Keys", [["even", "even"], ["skewed", "skewed"]], keys, (v) => { keys = v; way = way || "equal"; if (way === "index") cut = fromIndex(jobs[keys]); free(false); });
    setWay = K.toggle("Cut", [["equal", "equal key ranges"], ["index", "from the index blocks"]], null, (v) => { way = v; cut = v === "equal" ? equal : fromIndex(jobs[keys]); free(false); });
    board.drag((k, x) => {
      const i = +k.slice(1), b = [...cut];
      b[i] = Math.max((i ? b[i - 1] : 0) + 0.01, Math.min((i < 2 ? b[i + 1] : 1) - 0.01, (x - X0) / KW));
      cut = b; way = null; free(true);
    });
    player.playWhenVisible();
  });
  /* -------------------------------------------------------- Merkle trees */
  register("merkle-diff", (fig) => {
    // Node 1 is the root, and node i has the children 2 i and 2 i + 1. The two trees face each other with their leaves.
    const W = 866, H = 420, SMALL = 4, BIG = 10, N = 1 << SMALL, M = 1 << BIG, YA = 24, STEP = 38, MID = H / 2;
    const build = (leaf) => { const n = leaf.length, t = new Uint32Array(2 * n); leaf.forEach((v, i) => { t[n + i] = mix(v, 0x7a1c); }); for (let i = n - 1; i; i--) t[i] = mix((Math.imul(t[2 * i], 31) + t[2 * i + 1]) >>> 0, 0x33); return t; };
    // diff of the chapter, level by level: for each level the nodes that it compares, and those that are different.
    function diff(a, b, n) {
      const levels = [];
      for (let now = [1]; now.length;) { const ne = now.filter((i) => a[i] !== b[i]); levels.push({ seen: now, ne }); now = ne.flatMap((i) => (i < n ? [2 * i, 2 * i + 1] : [])); }
      return levels;
    }
    const level = (i) => 31 - Math.clz32(i), X = (i) => { const l = level(i); return ((i - (1 << l) + 0.5) * W) / (1 << l); }, list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
    const A = range(N, (i) => 100 + i), B = [...A], hot = new Set();
    let writes = 1000;
    function film(first) {
      const a = build(A), b = build(B), F = [], look = new Map(), levels = diff(a, b, N);
      let n = 0;
      const add = (say, more) => F.push({ a, b, look: new Map(look), n, say, ms: 2800, ...more });
      if (first != null) { const up = new Set(); for (let i = N + first; i; i >>= 1) up.add(i); add(`Replica B receives a write in range ${first} that replica A has missed. This changes the hash of the leaf and of the ${SMALL} nodes above it.`, { up, ms: 4000 }); }
      levels.forEach(({ seen, ne }, l) => {
        const eq = seen.length - ne.length, under = eq * (N >> l);
        n += seen.length;
        for (const i of seen) look.set(i, ne.includes(i) ? "ne" : "eq");
        const pairs = `${eq === 1 ? "one" : eq} of ${seen.length} pairs ${eq === 1 ? "is" : "are"} equal, which rules out **${under} more ranges**`;
        if (l === 0) add(ne.length ? "`diff` starts with the two roots. Since they differ, the replicas don't contain the same data." : "`diff` compares the two roots. **Since they're equal, all of the data is equal**, and a single comparison is enough.", { ms: ne.length ? 2800 : 4000 });
        else if (l === 1) add(eq ? `One pair of children is equal, which means that **the ${under} ranges below it are equal as well**. There's no need to look at them.` : "Both pairs of children differ, and the comparison continues in both halves.");
        else if (l < SMALL) add(l > 2 ? `On the next level, ${eq ? pairs : `all of the ${seen.length} pairs differ`}.` : `The comparison only continues below the red nodes, where ${eq ? pairs : `all of the ${seen.length} pairs differ`}.`);
        else add(`${ne.length === 1 ? `Only range ${ne[0] - N} differs` : `The ranges ${list(ne.map((i) => i - N))} differ`}. **\`diff\` has compared ${n} pairs of hashes**, and the replicas merely exchange the versions of ${ne.length === 1 ? "this range" : "these ranges"}.`, { ms: 4600, paper: true });
      });
      return F;
    }
    // The large trees: 1,024 ranges, and some of them have changed.
    function large(d) {
      const a = build(range(M, (i) => i)), r = rng(12), pick = new Set();
      while (pick.size < d) pick.add(Math.floor(r() * M));
      const b = build(range(M, (i) => (pick.has(i) ? 5000 + i : i))), levels = diff(a, b, M), n = levels.reduce((s, l) => s + l.seen.length, 0);
      return { big: true, d, a, b, pick, levels, n, ms: 5200, say: d ? `These trees have ${comma(M)} leaves, and ${plural(d, "range")} ${d === 1 ? "differs" : "differ"}. **\`diff\` compares ${n} pairs of hashes**${n < 0.75 * M ? ` rather than ${comma(M)}.` : ", which no longer saves any work. A Merkle tree only helps when few ranges differ."}` : `These two trees with ${comma(M)} leaves are equal, and a single comparison shows it.` };
    }
    const ui = frame(fig, { title: "The Merkle trees of two replicas" });
    const board = new Board(ui, W, H, { min: 780, grow: 1.1 });
    const mesh = new Lines(board, [["color-mix(in srgb, var(--vz-c7) 30%, transparent)", 0.8], ["var(--vz-bad)", 2], ["var(--vz-ok)", 1.4]], { fade: 0.02, light: 0.35 });
    const show = facts(ui.stage);
    const YL = (l, top) => { const u = (1 - 0.8 ** l) / (1 - 0.8 ** BIG), y = 22 + u * (MID - 42); return top ? y : H - y; };
    function lines(f, instant) {
      if (!f.big) { mesh.set({ ends: new Float32Array(0), kind: new Uint8Array(0) }); return; }
      const ends = [], kind = [], from = [], to = [], state = new Map();
      f.levels.forEach(({ seen, ne }) => { const s = new Set(ne); for (const i of seen) state.set(i, s.has(i) ? 1 : 2); });
      // First all edges in grey, and then the ways of diff over them.
      for (const want of [0, 2, 1]) for (const top of [true, false]) for (let i = 2; i < 2 * M; i++) {
        const k = want && state.get(i);
        if (k !== want) continue;
        const l = level(i);
        ends.push(X(i >> 1), YL(l - 1, top), X(i), YL(l, top)); kind.push(k); from.push(k ? 0.08 + (l - 1) * 0.085 : -1); to.push(k ? 0.08 + l * 0.085 : -1);
      }
      board.clock(0, 0);
      mesh.set({ ends: Float32Array.from(ends), kind: Uint8Array.from(kind), from: Float32Array.from(from), to: Float32Array.from(to) });
      board.clock(1, instant ? 0 : 3);
    }
    let toggle = null, slider = null, was = null;
    function draw(f, instant) {
      const L = [], name = (y, s) => L.push({ k: `n${s}`, t: "text", x: 10, y, a: "start", s: `replica ${s}`, c: "is-strong", f: 14 });
      name(YA, "A"); name(H - YA, "B");
      if (f.big) {
        L.push({ k: "band", t: "area", x: 0, y: MID - 9, w: W, h: 18, r: 5, c: "is-soft" }, { k: "bt", t: "text", x: W - 10, y: YA, a: "end", s: `${comma(M)} key ranges in the middle`, f: 12 });
        for (const i of f.pick) L.push({ k: `p${i}`, t: "line", x: ((i + 0.5) * W) / M, y: MID - 8, x2: ((i + 0.5) * W) / M, y2: MID + 8, c: "is-bad is-bold", delay: 1.9 });
        [["A", true], ["B", false]].forEach(([s, top]) => L.push({ k: `root${s}`, t: "dot", x: W / 2, y: YL(0, top), r: 6, c: `${f.d ? "is-bad" : "is-ok"} is-f`, g: 0.3 }));
      } else {
        const y = (i, top) => { const v = YA + STEP * level(i); return top ? v : H - v; };
        for (let i = 2; i < 2 * N; i++) for (const top of [true, false]) { const s = f.look.get(i); L.push({ k: `l${top ? "a" : "b"}${i}`, t: "line", x: X(i >> 1), y: y(i >> 1, top), x2: X(i), y2: y(i, top), c: s === "ne" ? "is-bad is-bold" : s === "eq" ? "is-ok is-thick" : "is-hair" }); }
        for (let i = 1; i < 2 * N; i++) for (const top of [true, false]) {
          const s = f.look.get(i), up = f.up && !top && f.up.has(i), leaf = i >= N, dim = f.look.size && !s, id = `${top ? "a" : "b"}${i}`;
          L.push({ k: id, t: "cell", x: X(i), y: y(i, top), w: leaf ? 46 : 54, h: 26, r: 7, s: ((top ? f.a : f.b)[i] >>> 16).toString(16).padStart(4, "0"), f: 12, c: `is-mono ${s === "ne" ? "is-bad is-f" : s === "eq" ? "is-ok is-f" : up ? "is-cur is-f" : ""} ${leaf && !top ? "is-pick" : ""}`, g: s || up ? 0.25 : 0, o: dim ? 0.42 : 1, delay: up ? 0.18 * (SMALL - level(i)) : 0, say: leaf && !top ? `Write to range ${i - N} of replica B` : undefined });
        }
        for (let i = 0; i < N; i++) { const s = f.look.get(N + i); L.push({ k: `r${i}`, t: "text", x: X(N + i), y: MID, s: String(i), c: `is-strong ${s === "ne" ? "is-bad" : s === "eq" ? "is-ok" : ""}`, f: 13 }); }
        L.push({ k: "rn", t: "text", x: W - 10, y: YA, a: "end", s: "the key ranges are in the middle", f: 12 });
      }
      [["equal", "is-ok", 128], ["different", "is-bad", 68]].forEach(([s, c, dx]) => L.push({ k: `lg${s}`, t: "dot", x: W - dx, y: H - YA, r: 4.5, c: `${c} is-f`, g: 0 }, { k: `lt${s}`, t: "text", x: W - dx + 10, y: H - YA, a: "start", s, f: 12 }));
      board.draw(L, instant);
      if (f.big || (was && was.big)) lines(f, instant);
      was = f;
      const deep = f.big ? null : [...f.look].filter(([, s]) => s === "ne").pop();
      board.follow(deep ? X(deep[0]) : f.up ? X(Math.max(...f.up)) : W / 2, instant);
      show([["pairs of hashes compared", comma(f.n)], ["leaves", comma(f.big ? M : N)]]);
      if (toggle) { toggle.set(f.big ? "big" : "small"); slider.set(f.big ? f.d : 5); }
      ui.setCaption(f.say);
    }
    const a0 = build(A);
    B[11] = writes++; hot.add(11);
    const player = story(fig, [{ a: a0, b: a0, look: new Map(), n: 0, ms: 4200, say: "Two replicas of a store use the same 16 key ranges. A leaf is the hash of one range, and every other node is the hash of its two children. **The two trees are still equal.**" }, ...film(11), large(5)], draw, 2800), T = tools(ui);
    const small = (frames) => { if (was.big) { player.touched = true; player.setFrames(frames); player.go(0, true); if (frames.length > 1) player.play(); } else player.add(frames); };
    board.pick((k) => { const i = +k.slice(1) - N; B[i] = writes++; hot.add(i); small(film(i)); });
    toggle = T.toggle("", [["small", "16 ranges"], ["big", `${comma(M)} ranges`]], "small", (v) => { player.touched = true; player.pause(); if (v === "big") draw(large(+slider.input.value), false); else { const F = film(); player.setFrames(F); player.go(F.length - 1, true); } });
    T.button("Repair", () => { const n = hot.size; for (const i of hot) A[i] = B[i]; hot.clear(); const F = film(); small(n ? [{ ...F[0], look: new Map(), n: 0, ms: 3200, say: `Replica B sends the versions of ${plural(n, "range")} to replica A, which then computes the hashes of ${n === 1 ? "this leaf" : "these leaves"} and of the nodes above again.` }, ...F] : F); });
    slider = T.slider("Different ranges", { min: 0, max: 100, value: 5 }, (v) => { player.touched = true; player.pause(); draw(large(v), false); });
    player.playWhenVisible();
  });

})();
