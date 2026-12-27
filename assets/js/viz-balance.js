/* Figures for chapter 12: a hotel whose rooms are in order, binary search trees, AVL trees, trees that know their sizes,
   and treaps. One rule holds for all trees here: the horizontal place of a node is its place in the sorted order, and only
   the vertical one is its depth. So a rotation moves nodes up and down, but never to the side, and the row of numbers
   below a tree always has the same order. `bst` and `avl` are also on Finnish pages, with modes of their own. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame } = V;
  const { Board, Lines, Points, Program, t, inPython, tools, facts, film, story, swap, replay, pointer, range, rng, shuffle, ramp, plural, comma, fixed, num } = V.kit;

  const FI = V.lang === "fi";
  const narrow = (fig) => fig.clientWidth < 560;
  const LEFT = "is-c3", RIGHT = "is-c6";       // the colours of the left and of the right side of a node
  // Calls fn(key) for the shape under the mouse, but not while the film runs.
  const pointed = (board, player, fn) => board.hover((key, moved = true) => { if (moved && (!player.playing || !player.i)) fn(key); });

  /* -------------------------------------------------------------- trees */
  /* A node is { v, l, r }. These functions never change a tree. They build the nodes on their way anew and share the
     others, so each step of a film can have its own tree. */
  const leaf = (v, l = null, r = null) => ({ v, l, r });
  // A tree from a text like 5(3(2),8(7,9)). A place without a number is a child that doesn't exist.
  function tree(text) {
    let i = 0;
    const read = () => {
      const digits = /^\d*/.exec(text.slice(i))[0], q = digits ? leaf(+digits) : null;
      i += digits.length;
      if (text[i] !== "(") return q;
      i++; q.l = read();
      if (text[i] === ",") { i++; q.r = read(); }
      i++;
      return q;
    };
    return read();
  }
  const height = (q) => (q ? 1 + Math.max(height(q.l), height(q.r)) : -1);
  const size = (q) => (q ? 1 + size(q.l) + size(q.r) : 0);
  const items = (q) => (q ? [...items(q.l), q.v, ...items(q.r)] : []);
  const put = (q, v) => (!q ? leaf(v) : v < q.v ? leaf(q.v, put(q.l, v), q.r) : v > q.v ? leaf(q.v, q.l, put(q.r, v)) : q);
  const smallest = (q) => (q.l ? smallest(q.l) : q);
  function take(q, v) {
    if (!q) return null;
    if (v < q.v) return leaf(q.v, take(q.l, v), q.r);
    if (v > q.v) return leaf(q.v, q.l, take(q.r, v));
    if (!q.l || !q.r) return q.l || q.r;
    const s = smallest(q.r).v;
    return leaf(s, q.l, take(q.r, s));
  }
  // The nodes from the root to v. If the tree doesn't have v, the way ends above its free place.
  function way(q, v) { const out = []; while (q) { out.push(q); if (q.v === v) break; q = v < q.v ? q.l : q.r; } return out; }
  // All nodes with their depths and their parents, each one after its parent.
  function walk(root) { const out = [], go = (q, depth, up) => { if (q) { out.push({ q, v: q.v, depth, up }); go(q.l, depth + 1, q); go(q.r, depth + 1, q); } }; go(root, 0, null); return out; }
  // The part of a line between two circles with the radius r.
  function between(x, y, x2, y2, r) { const d = Math.hypot(x2 - x, y2 - y) || 1, a = ((x2 - x) / d) * (r + 1), b = ((y2 - y) / d) * (r + 1); return { x: x + a, y: y + b, x2: x2 - a, y2: y2 - b }; }

  /* ---------------------------------------------------------- the hotel */
  register("hotel", (fig) => {
    const small = narrow(fig), W = small ? 420 : 800, H = small ? 404 : 384, FLOOR = small ? 124 : 136, DOOR = small ? 72 : 78;
    const X0 = small ? 34 : 118, X1 = small ? 348 : 668, END = small ? 392 : 734, UNIT = (X1 - X0) / 8, X = (size) => X0 + (size - 1) * UNIT;
    const ui = frame(fig, { title: "The smallest room that is large enough", split: true, tabs: [["few", "A small hotel"], ["many", "40 rooms"]], tab: "few", onTab(key) { tab = key; view(); replay(player, film_()); } });
    const board = new Board(ui, W, H, { min: small ? 0 : 600 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
for (int group : groups) {  §group
    auto room = rooms.lower_bound(group);  §find
    if (room == rooms.end()) {  §none
        result.push_back(0);  §none
    } else {
        result.push_back(*room);  §take
        rooms.erase(room);  §take
    }
}`,
      python: `
for group in groups:  §group
    room = bisect.bisect_left(rooms, group)  §find
    if room == len(rooms):  §none
        result.append(0)  §none
    else:
        result.append(rooms.pop(room))  §take`,
    });
    let tab = "few", sizes = [2, 4, 4, 8], groups = [4, 6, 2, 5, 2], player = null, seed = 1, hotel = null;

    // The function of the chapter. `rooms` is always in order, and each room has a number, because two of them can have the same size.
    function find_rooms(sizes, groups) {
      const rooms = sizes.map((size, id) => ({ id, size })).sort((a, b) => a.size - b.size || a.id - b.id), all = rooms.slice(), result = [], stays = [], F = [];
      const snap = (p, more) => F.push({ p, all, rooms: rooms.slice(), result: result.slice(), stays: stays.slice(), ...more });
      snap("first");
      groups.forEach((group, g) => {
        snap("group", { g, group });
        const i = rooms.findIndex((q) => q.size >= group), room = i < 0 ? null : rooms[i];
        snap("find", { g, group, room, twin: !!room && rooms.filter((q) => q.size === room.size).length > 1 });
        result.push(room ? room.size : 0);
        stays.push(room);
        if (room) rooms.splice(i, 1);
        snap(room ? "take" : "none", { g, group, room, later: room ? rooms.length - i : 0 });
      });
      snap("end");
      return F;
    }
    // Rooms with the same size stand next to each other above their mark of the scale.
    function door(q, all) {
      const same = all.filter((o) => o.size === q.size), n = same.length, w = Math.min(small ? 27 : 36, UNIT / n - 4);
      return { x: X(q.size) + (same.indexOf(q) - (n - 1) / 2) * (w + 4), w };
    }
    // A group of n people around the middle (x, y).
    const crowd = (n, x, y, gap) => range(n, (i) => { const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), row = Math.floor(i / cols), here = row < rows - 1 ? cols : n - cols * (rows - 1); return [x + ((i % cols) - (here - 1) / 2) * gap, y + (row - (rows - 1) / 2) * gap]; });

    function draw(f, instant) {
      if (f.p === "many" || f.p === "night") { drawMany(f, instant); return; }
      const L = [], now = f.g ?? -1, end = f.p === "end", first = f.p === "first", python = inPython(), walk = FLOOR + (small ? 34 : 38), GX = (g) => W / 2 + (small ? 24 : 20) + (g - (groups.length - 1) / 2) * (small ? 40 : 62);
      const seen = f.p === "find" || f.p === "take", taken = f.p === "take" ? f.room : null;
      // The floor with its scale, and the end of the corridor.
      L.push({ k: "floor", t: "area", x: X0 - 26, y: FLOOR, w: END - X0 + 26, h: small ? 64 : 70, r: 8, c: "is-soft" });
      L.push({ k: "wall", t: "line", x: X0 - 26, y: FLOOR, x2: END, y2: FLOOR, c: "is-axis" });
      for (let s = 1; s <= 9; s++) L.push({ k: `s${s}`, t: "text", x: X(s), y: FLOOR + 12, s: String(s), f: 13, c: `is-num${s === f.group && !end ? " is-cur" : ""}` });
      const ends = f.p === "none" || (f.p === "find" && !f.room);
      L.push({ k: "end", t: "line", x: END, y: FLOOR - DOOR - 20, x2: END, y2: FLOOR + (small ? 64 : 70), c: `is-dash${ends ? " is-bad is-bold" : ""}`, g: 0 }, { k: "endt", t: "text", x: small ? W - 4 : END, y: FLOOR - DOOR - 33, a: small ? "end" : "middle", s: python ? "len(rooms)" : "rooms.end()", f: 12.5, c: `is-code${ends ? " is-bad" : ""}` });
      // The doors. The ones that are too small for the group are pale.
      f.all.forEach((q) => {
        const free = f.rooms.includes(q), here = q === f.room || (end && !free), { x, w } = door(q, f.all), pale = !end && !first && f.p !== "none" && q.size < f.group && !here, i = f.rooms.indexOf(q);
        if (!free && !end && !(here && taken)) { L.push({ k: `g${q.id}`, t: "line", x: x - w / 2 + 2, y: FLOOR - 1, x2: x + w / 2 - 2, y2: FLOOR - 1, c: "is-bold", o: 0.6, g: 0 }); return; }
        if (free) L.push({ k: `f${q.id}`, t: "path", d: `M${x - w / 2} ${FLOOR}L${x + w / 2} ${FLOOR}L${x + w / 2 + 9} ${FLOOR + 30}L${x - w / 2 - 9} ${FLOOR + 30}Z`, c: `is-fill ${here ? "is-ok" : "is-c3"}`, o: pale ? 0.3 : 1 });
        L.push({ k: `d${q.id}`, t: "cell", x, y: FLOOR - DOOR / 2, w, h: DOOR, r: 5, s: String(q.size), f: w > 24 ? 19 : 13, c: here ? (free ? "is-ok is-f" : "is-ok") : "is-c3 is-f", o: pale ? 0.32 : 1, g: end && here ? 0.03 : here ? 0.2 : pale ? 0 : 0.06, z: here ? 0.8 : 0.4 });
        if (w > 18 && !(taken && here) && (free || !end)) L.push({ k: `b${q.id}`, t: "dot", x: x + w / 2 - 6, y: FLOOR - DOOR / 2 + 17, r: 2.2, c: "is-c7", g: 0, o: pale ? 0.32 : 1 });
        if (python && free) L.push({ k: `i${q.id}`, t: "text", x, y: FLOOR - DOOR - 11, s: String(i), c: "is-tick" });
      });
      // The way of the search: from the size of the group to the right, until there is a door.
      const from = X(f.group || 1), to = f.room ? door(f.room, f.all).x : END;
      if ((seen || ends) && to > from + 4) L.push({ k: `r${now}`, t: "line", x: from, y: walk, x2: to - (f.room ? 0 : 4), y2: walk, c: `is-wide ${f.room ? "is-ok" : "is-bad"}`, head: 11, start: [from, walk], time: 0.5, ease: "io", g: 0.12, o: f.p === "find" ? 1 : 0.4 });
      // The groups, and the result below them.
      const y1 = small ? 288 : 278, y2 = small ? 344 : 332, w = small ? 36 : 46, h = small ? 34 : 36, dots = small ? 8.6 : 9.6;
      L.push({ k: "ng", t: "text", x: GX(0) - w / 2 - 12, y: y1, a: "end", s: "groups", f: 13, c: "is-code" }, { k: "nr", t: "text", x: GX(0) - w / 2 - 12, y: y2, a: "end", s: "result", f: 13, c: "is-code" });
      groups.forEach((n, g) => {
        const done = g < f.result.length, on = g === now, x = GX(g);
        L.push({ k: `n${g}`, t: "cell", x, y: y1, w, h, r: 8, s: String(n), f: 17, c: on ? "is-cur" : done ? "is-done" : "", g: on ? 0.1 : 0, z: 0.3 });
        L.push({ k: `q${g}`, t: "cell", x, y: y2, w, h, r: 8, c: "is-slot" });
        if (done) L.push({ k: `a${g}`, t: "cell", x, y: y2, w, h, r: 8, s: String(f.result[g]), f: 17, c: f.result[g] ? "is-ok" : "is-bad", start: f.result[g] ? [to, FLOOR - DOOR / 2] : [END, walk], time: 0.5, ease: "io", hop: 14, g: on ? 0.1 : 0, z: 0.4 });
        // The people wait above their number. Then they go to the mark with their size, and from there into the room or
        // to the place behind the last room. In the last step, we see all of them.
        const room = f.stays[g], inside = room && (on || end) ? door(room, f.all) : null, away = done && !room;
        const place = !on && !done ? [x, y1 - (small ? 38 : 40)] : inside ? [inside.x, FLOOR - 17] : away ? [END + (small ? 14 : 33), walk + 32 * f.stays.slice(0, g).filter((q) => !q).length] : on ? [from, walk] : null;
        const gap = inside ? Math.min(dots, (inside.w - 6) / Math.ceil(Math.sqrt(n))) : dots;
        if (place) crowd(n, ...place, gap).forEach(([a, b], i) => L.push({ k: `p${g}-${i}`, t: "dot", x: a, y: b, r: inside ? Math.min(2.9, gap * 0.42) : small ? 3.2 : 3.7, c: `is-f ${away ? "is-bad" : inside ? "is-ok" : on ? "is-cur" : "is-c7"}`, g: on ? 0.05 : 0, z: 0.5, delay: instant || !on ? 0 : 0.02 * i }));
      });
      board.draw(L, instant);
      program.set(f.p === "group" ? "group" : f.p === "find" ? "find" : f.p === "take" ? "take" : f.p === "none" ? "none" : "");
      if (now >= 0) board.follow(f.p === "group" ? from : to, instant);
      const beds = f.result.reduce((sum, size, g) => sum + (size ? size - groups[g] : 0), 0);
      show([["groups with a room", f.result.filter((r) => r).length], ["without a room", f.result.filter((r) => !r).length], ["empty beds in these rooms", beds]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.p === "many" || f.p === "night") return !f.rows.length ? `This hotel has 40 rooms, the largest of which has ${f.all[f.all.length - 1]} places. 40 groups arrive one after the other.`
        : f.last ? "Every row is a group, and its line goes from the size of the group to the size of its room. Long lines are **empty beds**, and the red groups don't get a room. A click sends one more group."
        : "Every group gets the first free room on its right. For the later groups the way is longer, since many rooms are already taken.";
      if (f.p === "first") return `The doors are the rooms, sorted by size. ${groups.length === 1 ? "One group is" : `${["Two", "Three", "Four", "Five", "Six", "Seven", "Eight"][groups.length - 2]} groups are`} waiting.`;
      if (f.p === "end") return `The result is ${f.result.join(", ")}. You can choose other rooms and other groups.`;
      const all = f.rooms.length, too = f.rooms.filter((q) => q.size < f.group).length, size = f.room && f.room.size, places = plural(f.group, "place"), empty = size > f.group ? `, leaving ${plural(size - f.group, "bed")} empty` : "";
      if (f.p === "group") return `The ${f.g ? "next" : "first"} group has ${plural(f.group, "person", "people")}. ${too === all ? (all ? "All of the free rooms are too small." : "There are no free rooms any more.") : too ? `The ${too === 1 ? "room" : "rooms"} on the left ${too === 1 ? "is" : "are"} too small.` : "All of the free rooms are large enough."}`;
      if (!f.room) return `No free room has at least ${places}, so the search ends behind the last room, at ${inPython() ? "`len(rooms)`" : "`rooms.end()`"}. The group doesn't get a room, and the result is **0**.`;
      if (f.g) return `The group gets the first room with at least ${places}. This room has the size ${size}${empty}.`;
      if (f.p === "find") return `The search finds the first room with **at least ${places}**.${f.twin ? ` There are several rooms with the size ${size}, and this is the first of them.` : ""}`;
      return `The group gets this room${empty}. Since the room is no longer free, we remove it.${inPython() && f.later ? ` ${f.later === 1 ? "The later room gets" : "All later rooms get"} a smaller index.` : ""}`;
    }

    /* 40 rooms with sizes from 1 to 100. Each group gets a row: a point at its size, and a line to the size of its room. */
    const MX = (s) => (small ? 14 : 34) + (s - 1) * ((small ? 392 : 726) / 99), TOP = small ? 82 : 78, ROWS = small ? 104 : 102, GAP = () => ((small ? 392 : 372) - ROWS) / 40;
    function build() {
      const rand = rng(seed), pool = range(100, (i) => i + 1), rooms = [];
      while (rooms.length < 40) rooms.push(...pool.splice(Math.floor(rand() * pool.length), 1));
      hotel = { sizes: rooms, groups: range(40, () => 1 + Math.floor(rand() * 100)) };
    }
    function night() {
      const all = [...hotel.sizes].sort((a, b) => a - b), rooms = all.slice(), rows = [], F = [{ p: "night", all, rooms: all, rows: [], hold: 4 }];
      hotel.groups.forEach((group, g) => {
        const i = rooms.findIndex((size) => size >= group);
        rows.push({ group, room: i < 0 ? 0 : rooms.splice(i, 1)[0] });
        F.push({ p: "many", all, rooms: rooms.slice(), rows: rows.slice(), hold: g < 3 ? 2 : 0.55 });
      });
      F[F.length - 1].last = true;
      return F;
    }
    function drawMany(f, instant) {
      const L = [], now = f.rows[f.rows.length - 1], n = f.rows.length - 1, w = small ? 3.4 : 5.4, right = MX(100) + (small ? 9 : 18), y = (i) => ROWS + 12 + i * GAP();
      for (const s of [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) L.push({ k: `t${s}`, t: "text", x: MX(s), y: TOP + 12, s: String(s), c: "is-tick" }, { k: `v${s}`, t: "line", x: MX(s), y: TOP + 22, x2: MX(s), y2: H - 4, c: "is-hair is-grid" });
      L.push({ k: "wall2", t: "line", x: MX(1) - 8, y: TOP, x2: right, y2: TOP, c: "is-axis" });
      f.all.forEach((size) => {
        const free = f.rooms.includes(size), here = now && !f.last && now.room === size;
        L.push({ k: `m${size}`, t: "cell", x: MX(size), y: free || here ? TOP - 27 : TOP - 2, w, h: free || here ? 50 : 3, r: 2, c: here ? "is-ok is-f" : free ? "is-c3 is-f" : "is-c7 is-f", o: free || here ? 1 : 0.5, g: here ? 0.3 : 0, z: here ? 0.7 : 0.3 });
      });
      f.rows.forEach((q, i) => {
        const on = i === n && !f.last, x2 = q.room ? MX(q.room) : right;
        if (x2 - MX(q.group) > 5) L.push({ k: `l${i}`, t: "line", x: MX(q.group), y: y(i), x2, y2: y(i), c: `${q.room ? "is-c3" : "is-bad"}${on ? " is-bold" : ""}`, start: [MX(q.group), y(i)], time: 0.3, g: on ? 0.1 : 0, o: on || f.last ? 1 : 0.75 });
        L.push({ k: `o${i}`, t: "dot", x: MX(q.group), y: y(i), r: on ? 4 : 2.6, c: `${q.room ? "is-cur" : "is-bad"} is-f`, start: [MX(q.group), TOP - 6], time: 0.25, g: on ? 0.2 : 0, z: 0.4 });
      });
      for (let s = 1; s <= 100; s++) L.push({ k: `h${s}`, t: "area", x: MX(s) - MX(2) / 2 + MX(1) / 2, y: 18, w: MX(2) - MX(1), h: H - 24, r: 0, c: "is-soft is-pick", o: 0.01, say: `a group with ${plural(s, "person", "people")}` });
      board.draw(L, instant);
      program.set("");
      const got = f.rows.filter((q) => q.room);
      show([["groups with a room", got.length], ["without a room", f.rows.length - got.length], ["empty beds in these rooms", comma(got.reduce((sum, q) => sum + q.room - q.group, 0))]]);
      ui.setCaption(say(f));
    }

    const film_ = () => (tab === "few" ? find_rooms(sizes, groups).map((f) => ({ ...f, hold: { first: 2.4, group: 1.3, find: 1.6, take: 1.6, none: 1.8 }[f.p] || 1 })) : night());
    const T = tools(ui), clean = (v) => v.replace(/[^1-9 ]/g, ""), numbers = (v) => [...v.replace(/ /g, "")].slice(0, 8).map(Number);
    build();
    player = film(fig, film_(), 900, draw, say);
    const change = () => swap(player, film_());
    const rooms_ = T.text("Rooms", { value: "2 4 4 8", max: 15, width: 8, clean }, (v) => { const q = numbers(v); if (q.length) { sizes = q; change(); } });
    const groups_ = T.text("Groups", { value: "4 6 2 5 2", max: 15, width: 8, clean }, (v) => { const q = numbers(v); if (q.length) { groups = q; change(); } });
    T.button("Random numbers", () => {
      seed++;
      if (tab === "many") { build(); replay(player, film_()); return; }
      const rand = rng(100 + seed), some = (n) => range(n, () => 1 + Math.floor(rand() * 9));
      do sizes = some(4 + Math.floor(rand() * 3)).sort((a, b) => a - b); while (sizes.some((size, i) => size === sizes[i + 2]));      // at most two rooms with the same size
      groups = some(6);
      rooms_.set(sizes.join(" ")); groups_.set(groups.join(" "));
      replay(player, film_());
    });
    function view() { rooms_.el.hidden = groups_.el.hidden = tab === "many"; ui.side.style.display = tab === "many" ? "none" : ""; const sw = ui.head.querySelector(".code-switch"); if (sw) sw.style.display = tab === "many" ? "none" : ""; }
    board.pick((key) => {      // the reader sends a group after the ones that have arrived so far
      const come = player.frames[player.i].rows || [];
      hotel.groups = [...come.map((q) => q.group), +key.slice(1)].slice(-40);
      swap(player, film_());
    });
    inPython(() => { if (tab === "few") draw(player.frames[player.i], true); });
    player.playWhenVisible();
  });

  /* --------------------------------------------- a search tree above a number line */
  /* The board of `explore`, `delete` and the Finnish figures. Each number from lo to hi has its own column, and its cell on
     the line has the same column as its node in the tree. A frame says which node is looked at (`at`), where the number
     can still be (between `low` and `high`), and which elements have a look of their own. */
  function column(fig, ui, lo, hi) {
    const small = narrow(fig), W = small ? 420 : 800, R = small ? 14.5 : 21, CELL = small ? 26 : 38, TOP = small ? 34 : 42, LINE = small ? 288 : 334, H = LINE + (small ? 60 : 66);
    const PAD = small ? 24 : 66, STEP = (W - 2 * PAD) / (hi - lo), X = (v) => PAD + (v - lo) * STEP, board = new Board(ui, W, H, { min: small ? 0 : 600 });
    // A part of the number line, with what is true for the numbers in it.
    function band(k, low, high, c, open = "", s = null) {
      const a = Math.max(lo, low + 1), b = Math.min(hi, high - (open ? 0 : 1));
      if (a > b) return [];
      const x1 = low === -Infinity ? 3 : X(a) - STEP / 2 + 3, x2 = high === Infinity ? W - 3 : X(b) + STEP / 2 - 3;
      const text = s ?? (low === -Infinity && high === Infinity ? "" : low === -Infinity ? `x ${open ? "≤" : "<"} ${high}` : high === Infinity ? `x > ${low}` : `${low} < x ${open ? "≤" : "<"} ${high}`);
      return [{ k: `${k}a`, t: "area", x: x1, y: LINE - CELL / 2 - 8, w: x2 - x1, h: CELL + 16, r: 13, c }, text && { k: `${k}t`, t: "text", x: (x1 + x2) / 2, y: LINE + CELL / 2 + 22, s: text, f: small ? 12.5 : 14, c: `is-num ${c}` }].filter(Boolean);
    }
    /* tone(v): the class of an element. pale(v): it's ruled out. place: other columns for some elements. A node with `old`
       is an empty place that will go away. free: a place without a node, { v, up, depth }. */
    function scene(root, { tone = () => "", link = () => "", pale = () => false, place = {}, at = null, tag = null, free = null, bands = [], glow = () => 0, start = {} } = {}) {
      const L = [], all = walk(root), DY = Math.min(small ? 60 : 74, (LINE - TOP - CELL / 2 - R - (small ? 26 : 30)) / Math.max(1, ...all.map((q) => q.depth), free ? free.depth : 0));
      const Y = (d) => TOP + d * DY, x = (q) => (q.old ? X(q.v) : place[q.v] ?? X(q.v)), set = new Set(all.filter((q) => !q.q.old).map((q) => q.v)), depth = new Map(all.map((q) => [q.q, q.depth]));
      L.push({ k: "line", t: "line", x: 2, y: LINE, x2: W - 2, y2: LINE, c: "is-axis" }, ...bands);
      for (const { q, v, depth: d } of all) if (!q.old) L.push({ k: `h${v}`, t: "line", x: x(q), y: Y(d) + R + 2, x2: X(v), y2: LINE - CELL / 2 - 2, c: `is-hair ${pale(v) ? "is-grid" : ""}`, o: pale(v) ? 0.5 : 0.75 });
      for (let v = lo; v <= hi; v++) {
        if (set.has(v)) L.push({ k: `c${v}`, t: "cell", x: X(v), y: LINE, w: CELL, h: CELL, r: 8, s: String(v), f: small ? 14 : 17, c: tone(v), o: pale(v) ? 0.3 : 1, g: 0, z: 0.3 });
        else if (free && free.v === v) L.push({ k: `c${v}`, t: "cell", x: X(v), y: LINE, w: CELL, h: CELL, r: 8, s: String(v), f: small ? 14 : 17, c: "is-ghost" });
        else L.push({ k: `t${v}`, t: "cell", x: X(v), y: LINE, w: small ? 17 : 22, h: small ? 17 : 22, r: 5, s: String(v), f: 12, c: "is-slot is-thin", o: pale(v) ? 0.35 : 0.9 });
      }
      for (const { q, v, depth: d, up } of all) if (up) L.push({ k: q.old ? "lold" : `l${v}`, t: "line", ...between(x(up), Y(d - 1), x(q), Y(d), R), g: 0, ...(q.old ? { c: "is-dash" } : typeof link(v) === "string" ? { c: link(v) } : link(v)), o: pale(v) || pale(up.v) ? 0.3 : 1 });
      if (free) L.push({ k: "lfree", t: "line", ...between(X(free.up), Y(free.depth - 1), X(free.v), Y(free.depth), R), c: "is-dash" }, { k: "free", t: "dot", x: X(free.v), y: Y(free.depth), r: R, s: String(free.v), f: small ? 15 : 19, c: "is-ghost" });
      for (const { q, v, depth: d } of all) L.push({ k: q.old ? "old" : `n${v}`, t: "dot", x: x(q), y: Y(d), r: R, f: small ? 15 : 19, z: 0.4, ...(q.old ? { c: "is-ghost" } : { s: String(v), c: `is-pick ${tone(v)}`, o: pale(v) ? 0.3 : 1, g: glow(v), say: t(`node ${v}`, `solmu ${v}`) }), ...(start[v] && !q.old ? start[v] : {}) });
      // The search is here. The comparison stands on the side where there's no line.
      const now = all.find((q) => q.v === at && !q.q.old);
      if (now) {
        const px = x(now.q), py = Y(now.depth), side = now.up && now.v < now.up.v ? -1 : 1, w = tag ? (small ? 9 : 10.5) * tag.length + 14 : 0;
        L.push({ k: "ring", t: "dot", x: px, y: py, r: R + 5, c: `is-ring ${tone(at) || "is-cur"}`, g: 0.24, time: 0.5, ease: "io" });
        if (tag) L.push({ k: "tag", t: "cell", x: Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, small ? px + side * (R + 8) : px + side * (R + 13 + w / 2))), y: small ? py - R - 16 : py - 4, w, h: small ? 22 : 27, r: 8, s: tag, f: small ? 13 : 15.5, c: `is-f ${tone(at) || "is-cur"}`, g: 0.05, z: 0.6, time: 0.5, ease: "io" });
      }
      return { L, Y, depth };
    }
    return { board, small, W, H, X, LINE, CELL, R, STEP, band, scene };
  }

  // Where the elements below a node have to be: between the nearest smaller and the nearest larger node above it.
  function limits(root, v) { let low = -Infinity, high = Infinity; for (const q of way(root, v)) if (q.v < v) low = q.v; else if (q.v > v) high = q.v; return [low, high]; }
  const CONTAINS = {
    cpp: `
bool contains(int x) const {
    const Node* node = root_.get();
    while (node != nullptr && node->value != x) {
        if (x < node->value) {  §left
            node = node->left.get();  §left
        } else {
            node = node->right.get();  §right
        }
    }
    return node != nullptr;  §end
}`,
    python: `
def contains(self, x):
    node = self._root
    while node is not None and node.value != x:
        if x < node.value:  §left
            node = node.left  §left
        else:
            node = node.right  §right
    return node is not None  §end`,
  }, NEXT = {
    cpp: `
std::optional<int> next(int x) const {
    std::optional<int> result;
    const Node* node = root_.get();
    while (node != nullptr) {
        if (node->value > x) {  §left
            result = node->value;  §left
            node = node->left.get();  §left
        } else {
            node = node->right.get();  §right
        }
    }
    return result;  §end
}`,
    python: `
def next(self, x):
    result = None
    node = self._root
    while node is not None:
        if node.value > x:  §left
            result = node.value  §left
            node = node.left  §left
        else:
            node = node.right  §right
    return result  §end`,
  }, ADD = {
    cpp: `
void add(std::unique_ptr<Node>& node, int x) {
    if (node == nullptr) {  §free
        node = std::make_unique<Node>(x);  §new
    } else if (x < node->value) {  §left
        add(node->left, x);  §left
    } else if (x > node->value) {  §right
        add(node->right, x);  §right
    }
}`,
    python: `
def _add(self, node, x):
    if node is None:  §free
        return Node(x)  §new
    if x < node.value:  §left
        node.left = self._add(node.left, x)  §left
    elif x > node.value:  §right
        node.right = self._add(node.right, x)  §right
    return node`,
  };

  // The steps of contains, next or add, as in the class of the chapter.
  function search(root, x, job) {
    const F = [], seen = [];
    let q = root, low = -Infinity, high = Infinity, keep = null, up = null;
    while (q && (job === "next" || q.v !== x)) {
      const left = job === "next" ? q.v > x : x < q.v;
      seen.push(q.v);
      if (left) high = q.v; else low = q.v;
      if (left && job === "next") keep = q.v;
      F.push({ p: "go", job, root, x, at: q.v, seen: seen.slice(), low, high, keep, left, stop: !(left ? q.l : q.r) });
      up = q.v; q = left ? q.l : q.r;
    }
    if (q) seen.push(x);
    const last = { job, root, x, seen: seen.slice(), low, high, keep, up, left: up != null && (job === "next" ? up > x : x < up), depth: seen.length };
    if (job === "next") F.push({ p: "answer", ...last });
    else if (q) F.push({ p: job === "add" ? "same" : "hit", ...last, at: x });
    else F.push({ p: "miss", ...last });
    if (job === "add" && !q) F.push({ p: "new", ...last, root: put(root, x), at: x });
    F[F.length - 1].hold = 1.7;
    return F;
  }

  function explore(fig, mode) {
    const lo = 1, hi = FI ? 10 : 12, START = tree("5(3(2),8(7,9))"), only = { search: "contains", insert: "add" }[mode] || null;
    const ui = frame(fig, { title: t("The way to a number", { set: "Joukko binäärihakupuuna", search: "Alkion etsiminen", insert: "Alkion lisääminen" }[mode]), split: !FI });
    const B = column(fig, ui, lo, hi), { board, band, X, LINE, CELL } = B, show = mode === "set" ? () => {} : facts(ui.stage);
    const program = FI ? { show() {}, set() {} } : new Program(ui, { cpp: { contains: CONTAINS.cpp, next: NEXT.cpp, add: ADD.cpp }, python: { contains: CONTAINS.python, next: NEXT.python, add: ADD.python } });
    let player = null, x = mode === "insert" ? 4 : 7;

    function draw(f, instant) {
      const n = size(f.root), path = new Set(f.seen || []);
      let scene, code = "";
      if (f.p === "rest") {
        const v = f.spot, [low, high] = limits(f.root, v), below = new Set(items(way(f.root, v).pop())), tone = (u) => (u === v ? "is-cur" : !below.has(u) ? "" : u < v ? LEFT : RIGHT);
        scene = B.scene(f.root, { tone, link: (u) => (u !== v && below.has(u) ? `${tone(u)} is-bold` : ""), glow: (u) => (u === v ? 0.2 : 0), pale: (u) => !(u > low && u < high), bands: [...band("L", low, v, LEFT), ...band("R", v, high, RIGHT)] });
      } else {
        const { p, low, high, job } = f, next = job === "next", done = p !== "go", good = p === "hit" || p === "new" || p === "same", answer = p === "answer" ? f.keep : null;
        const tone = (v) => (v === f.keep ? (answer != null ? "is-ok" : "is-done") : good && v === f.x ? "is-ok" : v === f.at || (path.has(v) && done) ? "is-cur" : "");
        const pale = (v) => !(v === f.at || v === f.keep || (good && v === f.x) || (v > low && v < high) || (done && path.has(v)));
        const tag = p !== "go" ? (p === "hit" || p === "same" ? `${f.x} = ${f.x}` : null) : next ? `${f.at} ${f.left ? ">" : f.at === f.x ? "=" : "<"} ${f.x}` : `${f.x} ${f.left ? "<" : ">"} ${f.at}`;
        const bands = good ? band("B", f.x - 1, f.x + 1, "is-ok", "", "") : answer != null ? band("B", answer - 1, answer, "is-ok", "≤", "") : p === "answer" ? [] : band("B", low, high, "is-cur", next && high < Infinity ? "≤" : "", next ? "" : null);
        const link = (v) => { const i = f.seen.indexOf(v); return i > 0 || (p === "new" && v === f.x) ? { c: `is-bold ${p === "new" && v === f.x ? "is-ok" : "is-cur"}`, g: 0.1 } : ""; };
        scene = B.scene(f.root, { tone, link, pale, tag, bands, at: p === "miss" || p === "answer" ? null : f.at, free: p === "miss" ? { v: f.x, up: f.up, depth: f.depth } : null, glow: (v) => (v === answer || (good && v === f.x) ? 0.28 : v === f.keep ? 0.12 : 0) });
        if (next && f.keep != null) scene.L.push(...pointer("result", X(f.keep), LINE + CELL / 2 + 6, answer != null ? "is-ok" : "is-done", { g: 0 }));
        code = p === "go" ? (f.left ? "left" : "right") : p === "new" ? "new" : p === "miss" && job === "add" ? "free" : p === "same" ? "" : "end";
      }
      board.draw(scene.L, instant);
      program.show(f.job || "contains");
      program.set(code);
      show([[t("elements", "alkioita"), n], [t("height", "korkeus"), height(f.root)], [t("nodes on the way", "solmuja reitillä"), path.size || "–"]]);
      ui.setCaption(say(f));
    }
    function sides(root, v) {
      const [low, high] = limits(root, v), q = way(root, v).pop(), right = t(high === Infinity ? `larger than ${v}` : `between ${v} and ${high}`, high === Infinity ? `suurempia kuin ${v}` : `lukujen ${v} ja ${high} välissä`), left = t(low === -Infinity ? `smaller than ${v}` : `between ${low} and ${v}`, low === -Infinity ? `pienempiä kuin ${v}` : `lukujen ${low} ja ${v} välissä`);
      if (q.l && q.r) return t(`The **left subtree** of ${v} contains only elements ${left}, and the **right subtree** only elements ${right}.`, `Solmun ${v} **vasemman alipuun** alkiot ovat ${left}, ja **oikean alipuun** alkiot ovat ${right}.`);
      const places = [!q.l && Math.max(lo - 1, low) + 1 < v && t(`on its left side, there's a free place for elements ${left}`, "vasen"), !q.r && v + 1 < Math.min(hi + 1, high) && t(`on its right side, there's a free place for elements ${right}`, "oikea")].filter(Boolean);
      if (FI) return q.l ? `Solmun ${v} **vasemman alipuun** alkiot ovat ${left}. Oikeaa lasta ei ole.` : q.r ? `Solmun ${v} **oikean alipuun** alkiot ovat ${right}. Vasenta lasta ei ole.` : `Solmulla ${v} ei ole lapsia, joten se on lehti.`;
      if (q.l) return `The **left subtree** of ${v} contains only elements ${left}. There's no right child${places.length ? `: ${places[0]}` : ""}.`;
      if (q.r) return `The **right subtree** of ${v} contains only elements ${right}. There's no left child${places.length ? `: ${places[0]}` : ""}.`;
      return `The ${v} has no children${places.length > 1 ? `. Its left side is a free place for elements ${left}, and its right side for elements ${right}` : places.length ? `: ${places[0]}` : ""}.`;
    }
    function say(f) {
      const { x: v, at, job } = f, n = size(f.root), side = f.left ? t("left", "vasempaan") : t("right", "oikeaan");
      if (f.p === "rest") return f.why ? `${sides(f.root, f.spot)} ${f.why}` : sides(f.root, f.spot);
      if (f.p === "go" && FI) return `Alkio ${at} on ${f.left ? "suurempi" : "pienempi"} kuin ${v}${f.stop ? `, mutta solmulla ei ole ${f.left ? "vasenta" : "oikeaa"} lasta.` : `, joten siirrytään ${side} lapseen.`}`;
      if (f.p === "go" && job === "next") return f.left ? `Since ${at} is larger than ${v}, it may be the answer, and we **remember** it. ${f.stop ? "There's no left child." : "There could still be a smaller one on the left."}` : `${at} isn't larger than ${v}, so we go to the right.${f.stop ? " But there's no right child." : ""}`;
      if (f.p === "go") return `${v} is ${f.left ? "smaller" : "larger"} than ${at}, ${f.stop ? `but there's no ${side} child` : job === "add" ? `so its place is in the ${side} subtree` : `so it can only be in the ${side} subtree`}.`;
      if (f.p === "hit") return t(`The search has found the ${v} after looking at **${f.seen.length} of the ${n} elements**.`, `Alkio ${v} löytyi. Haku kävi läpi ${plural(f.seen.length, "solmun", "solmua")}.`);
      if (f.p === "same") return t(`The set already contains the ${v}, so nothing changes.`, `Alkio ${v} on jo joukossa, joten sitä ei lisätä.`);
      if (f.p === "miss") return job === "add" ? t(`The search for ${v} ends at a **free place**.`, `Haku päättyy **vapaaseen paikkaan**, joten alkiota ${v} ei ole vielä puussa.`) : t(`The search ends at a free place, which means that the set **doesn't contain the ${v}**.`, `Haku päättyy, joten alkiota ${v} **ei ole joukossa**.`);
      if (f.p === "new") return t(`This is exactly the place where the new node belongs: **${v} becomes the ${side} child of ${f.up}**.`, `Alkio ${v} lisätään solmun ${f.up} **${f.left ? "vasemmaksi" : "oikeaksi"} lapseksi**.`);
      return f.keep == null ? `None of the elements on the way was larger than ${v}, so the result is ${inPython() ? "`None`" : "empty"}.` : `The search is over. The last element that we remembered was **${f.keep}**, which makes it the next larger one.`;
    }

    const rest = (root, spot, why, hold = 2.6) => ({ p: "rest", root, spot, why, hold });
    function opening() {
      if (mode === "set") return [rest(START, 5)];
      if (only) return [{ ...rest(START, 5), hold: 1.8 }, ...search(START, x, only)];
      return [rest(START, 5, "You can point at any other node."), rest(START, 8, "After all, this whole subtree is on the right side of 5."), ...search(START, 7, "contains"), ...search(START, 4, "contains"), ...search(START, 4, "add")];
    }
    player = story(fig, opening(), draw, 1500, say);
    const root = () => player.frames[player.i].root, spot = (key) => { if (key[0] === "n") draw({ p: "rest", root: root(), spot: +key.slice(1) }, false); };
    pointed(board, player, spot);
    board.pick((key) => { player.touched = true; player.pause(); spot(key); });
    if (mode !== "set") {
      const T = tools(ui), run = (job) => () => { if (x) player.add(search(root(), x, job)); };
      T.text(t("Number", "Alkio"), { value: String(x), max: 2, width: 3.4, clean: (v) => { const q = v.replace(/\D/g, ""); return q && +q > hi ? String(hi) : q; } }, (v) => { x = +v; });
      if (!only || only === "contains") T.button(t("Find", "Etsi"), run("contains"));
      if (!only) T.button("Next larger", run("next"));
      if (!only || only === "add") T.button(t("Add", "Lisää"), run("add"));
      T.space();
      T.button(t("Start again", "Aloita alusta"), () => { replay(player, opening()); });
    }
    inPython(() => draw(player.frames[player.i], true));
    player.playWhenVisible();
  }

  /* Removing an element. In a Finnish figure, the two elements change their places first, as the text says there. */
  function removing(fig) {
    const ui = frame(fig, { title: t("Three ways to remove a node", "Alkion poistaminen") });
    const START = tree(FI ? "5(3(2),8(7,9))" : "5(3(2,4),8(7,9))"), B = column(fig, ui, 1, 10), { board, X } = B, show = facts(ui.stage);
    let player = null;

    function removal(root, x) {
      const q = way(root, x).pop(), two = !!(q.l && q.r), next = take(root, x), F = [];
      F.push({ p: "pick", root, x, kids: (q.l ? 1 : 0) + (q.r ? 1 : 0) });
      if (!two) { F.push({ p: "gone", root: next, x, child: (q.l || q.r || {}).v ?? null, hold: 1.5 }); return F; }
      let s = q.r;
      F.push({ p: "seek", root, x, at: s.v, first: true, last: !s.l });
      while (s.l) { s = s.l; F.push({ p: "seek", root, x, at: s.v, last: !s.l }); }
      // The tree with the element s in the node of x. Its old node is still there.
      const edit = (n) => (!n ? n : n === q ? { ...n, v: s.v, r: edit(n.r) } : n === s ? { ...n, old: true } : { ...n, l: edit(n.l), r: edit(n.r) });
      const trade = (n) => (!n ? n : { ...n, v: n === q ? s.v : n === s ? x : n.v, l: trade(n.l), r: trade(n.r) });
      if (FI) F.push({ p: "trade", root: trade(root), x, by: s.v, place: { [x]: X(s.v), [s.v]: X(x) } });
      else F.push({ p: "move", root: edit(root), x, by: s.v });
      F.push({ p: "clean", root: next, x, by: s.v, child: s.r ? s.r.v : null, hold: 1.6 });
      return F;
    }
    function draw(f, instant) {
      const { p, root, x } = f, by = f.by ?? null;
      const tone = (v) => (v === x ? "is-bad" : v === f.at ? "is-cur" : v === by || (p === "gone" && v === f.child) ? "is-ok" : "");
      const q = p === "seek" ? way(root, x).pop() : null, side = q ? new Set(items(q.r)) : new Set();
      const { L } = B.scene(root, { tone, place: f.place, at: p === "pick" ? x : f.at ?? null, link: (v) => (side.has(v) && way(q.r, f.at).some((n) => n.v === v) ? { c: "is-cur is-bold", g: 0.1 } : ""), glow: (v) => (v === by || (p === "pick" && v === x) ? 0.25 : 0), pale: (v) => p === "seek" && !side.has(v) && v !== x });
      board.draw(L, instant);
      show([[t("elements", "alkioita"), items(root).length - (p === "move" ? 1 : 0)], [t("height", "korkeus"), Math.max(0, height(root))]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const { p, x, by, child } = f;
      if (p === "rest") return f.root ? t("A click on an element removes it from the tree.", "Voit poistaa puusta alkion klikkaamalla sitä.") : t("The set is now empty.", "Joukko on nyt tyhjä.");
      if (p === "pick" && f.kids === 0) return t(`The **${x} has no children**, so its node can simply be taken away.`, `Alkion ${x} solmulla **ei ole lapsia**, joten sen voi poistaa suoraan.`);
      if (p === "pick" && f.kids === 1) return t(`The **${x} has one child**, which takes its place together with everything below it.`, `Alkion ${x} solmulla on **yksi lapsi**, joka siirretään solmun tilalle.`);
      if (p === "pick") return t(`The **${x} has two children**, but there's only one place for them. We therefore look for the next larger element.`, `Alkion ${x} solmulla on **kaksi lasta**, joten etsitään pienin alkiota ${x} suurempi alkio.`);
      if (p === "gone") return child == null ? t(`The ${x} is gone, and the rest of the tree is unchanged.`, `Alkio ${x} on poistettu, eikä muu puu muuttunut.`) : t(`The ${child} has moved up. None of the nodes has moved to the side, since the order of the other elements is still the same.`, `Alkio ${child} on nyt alkion ${x} paikalla.`);
      if (p === "seek" && FI) return f.last ? `Pienin alkiota ${x} suurempi alkio on **${f.at}**, koska solmulla ei ole vasenta lasta.` : "Siirrytään kerran oikeaan lapseen ja sitten vasempaan lapseen niin kauan kuin mahdollista.";
      if (p === "seek") return f.first && !f.last ? "The next larger element is the smallest one in the right subtree. To find it, we go to the right once, and then to the left for as long as there's a left child." : `${f.first ? "We go to the right once. " : ""}The ${f.at} has no left child, which makes it the **smallest element** of the right subtree.`;
      if (p === "trade") return `Vaihdetaan keskenään alkiot ${x} ja ${by}.`;
      if (p === "move") return `The ${by} is written into the node of the ${x}. It's larger than everything on the left side and smaller than everything else on the right side.`;
      if (FI) return child == null ? `Nyt alkion ${x} solmulla ei ole lapsia, joten sen voi poistaa.` : `Nyt alkion ${x} solmulla on vain yksi lapsi, joten sen voi poistaa, ja ${child} siirtyy sen tilalle.`;
      return child == null ? `The old node of the ${by} can now be removed. It had no children, so this is easy.` : `The old node of the ${by} can now be removed. Its only child, the ${child}, takes its place.`;
    }
    const opening = () => {
      const F = [{ p: "rest", root: START, hold: 1.5 }];
      for (const x of FI ? [5] : [2, 3, 5]) F.push(...removal(F[F.length - 1].root, x));
      return F;
    };
    player = story(fig, opening(), draw, 1700, say);
    board.pick((key) => {
      const f = player.frames[player.i], x = +key.slice(1), root = f.p === "move" || f.p === "trade" ? take(player.frames[player.i - (f.p === "move" || f.p === "trade" ? 1 : 0)].root, f.x) : f.root;
      if (key[0] === "n" && items(root).includes(x)) player.add([...removal(root, x), ...(size(root) === 1 ? [{ p: "rest", root: null }] : [])]);
    });
    tools(ui).button(t("Start again", "Aloita alusta"), () => replay(player, opening()));
    player.playWhenVisible();
  }

  // The same set as two different trees (Finnish page). There are 42 trees with 5 nodes.
  function shapes(fig) {
    const small = narrow(fig), W = small ? 420 : 760, R = small ? 15 : 20, CELL = small ? 27 : 36, DY = small ? 42 : 50, TOP = 34, LINE = TOP + 4 * DY + (small ? 52 : 62), H = LINE + CELL / 2 + 8, STEP = small ? 38 : 62;
    const ui = frame(fig, { title: "Sama joukko kahtena puuna" }), board = new Board(ui, W, H, { min: 0 });
    const all = (lo, hi) => (lo > hi ? [null] : range(hi - lo + 1, (i) => lo + i).flatMap((v) => all(lo, v - 1).flatMap((l) => all(v + 1, hi).map((r) => leaf(v, l, r)))));
    const TREES = all(1, 5), chain = 0, other = (n) => TREES[(chain + n) % TREES.length];
    let now = 0;
    function draw(instant) {
      const L = [];
      [tree("4(2(1,3),5)"), other(now)].forEach((root, side) => {
        const X = (v) => W * (side ? 0.75 : 0.25) + (v - 3) * STEP, k = side ? "b" : "a", c = side ? RIGHT : "is-cur";
        for (const { v, depth: d, up } of walk(root)) {
          L.push({ k: `${k}h${v}`, t: "line", x: X(v), y: TOP + d * DY + R + 2, x2: X(v), y2: LINE - CELL / 2 - 2, c: "is-hair", o: 0.75 });
          if (up) L.push({ k: `${k}l${v}`, t: "line", ...between(X(up.v), TOP + (d - 1) * DY, X(v), TOP + d * DY, R), c, g: 0 });
          L.push({ k: `${k}n${v}`, t: "dot", x: X(v), y: TOP + d * DY, r: R, s: String(v), f: small ? 15 : 18, c, g: 0, z: 0.4 }, { k: `${k}c${v}`, t: "cell", x: X(v), y: LINE, w: CELL, h: CELL, r: 8, s: String(v), f: small ? 14 : 16, g: 0, z: 0.3 });
        }
      });
      board.draw(L, instant);
      ui.setCaption(now ? `Oikealla on nyt toinen puu, jonka korkeus on **${height(other(now))}**. Alkiot ovat alarivillä samassa järjestyksessä.` : "Molemmissa puissa on samat alkiot samassa järjestyksessä, mutta puiden korkeudet ovat **2** ja **4**. Joukolla {1, 2, 3, 4, 5} on yhteensä 42 erilaista binäärihakupuuta.");
    }
    draw(true);
    tools(ui).button("Toinen puu", () => { now = (now + 17) % TREES.length; draw(false); });
  }

  /* --------------------------------------------- the same numbers in another order */
  /* The height of a search tree depends on the order in which the numbers arrive. The colour of a node is its depth, on
     the same scale for all orders. */
  function orders(fig) {
    const small = narrow(fig), W = small ? 420 : 800, H = small ? 366 : 408, XL = small ? 29 : 46, XR = small ? 326 : 668, MOST = 40, LOW = H - (small ? 24 : 26);
    const SIZES = [7, 15, 31, 63, 100, 200, 500, 1000], full = (n) => Math.floor(Math.log2(n));
    const ui = frame(fig, { title: t("The same numbers in a different order", "Kuinka korkea puusta tulee?"), tabs: [["one", t("One tree", "Yksi puu")], ["many", t("Many trees", "Monta puuta")]], tab: "one", onTab(key) { tab = key; view(); } });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), TONES = range(32, (i) => ramp(i / 31));
    const lines = new Lines(board, TONES.map((c) => [`color-mix(in srgb, ${c} 62%, var(--fig))`, 1.3]), { fade: 0.02 }), points = new Points(board, [XL, 0, XR - XL, H], { palette: TONES, size: 1 });
    const shade = new Lines(board, [["color-mix(in srgb, var(--vz-c7) 22%, var(--fig))", 1]]);       // the whole tree, before its numbers arrive
    let tab = "one", kind = "random", n = 31, seed = 8, x = 16, player = null, count = null, thick = false;
    const warm = (depth, of) => Math.min(1, depth / (4 * Math.log2(Math.max(4, of))));

    const numbers = () => (kind === "random" ? shuffle(range(n, (i) => i + 1), rng(seed)) : kind === "sorted" ? range(n, (i) => i + 1) : range(n, (i) => (i % 2 ? n - (i - 1) / 2 : 1 + i / 2)));
    // The tree without nodes as objects: the depth and the parent of each number, in the order in which they arrive.
    function grow(list) {
      const left = new Map(), right = new Map(), depth = new Map(), up = new Map();
      list.forEach((v, i) => {
        let at = i ? list[0] : null, d = 0;
        for (; at != null; d++) { const side = v < at ? left : right; if (!side.has(at)) { side.set(at, v); up.set(v, at); d++; break; } at = side.get(at); }
        depth.set(v, d);
      });
      return { depth, up };
    }
    const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);

    // The steps for one order. A large tree grows in 20 steps, and the clock of the board shows the numbers in between.
    function arrive() {
      const order = numbers(), { depth, up } = grow(order), deep = Math.max(...depth.values());
      if (n > MOST) {
        const all = order.map((v) => depth.get(v)), step = (i) => { const come = Math.round((n * i) / 20), part = all.slice(0, come); return { p: "large", kind, n, order, depth, up, deep, i, come, height: Math.max(0, ...part), mean: mean(part), hold: i ? 0.8 : 2.4 }; };
        return range(21, step);
      }
      const F = [{ p: "grow", kind, n, root: null, order, come: 0, deep, hold: 6 }];
      order.forEach((v, i) => F.push({ ...F[i], root: put(F[i].root, v), come: i + 1, hold: 1 }));
      F[n].p = "full";
      return F.map((f) => ({ ...f, last: F[n].root }));
    }
    function edit(job) {
      const f = player.frames[player.i];
      if (!x || f.p === "large" || !f.root) return;
      const root = f.root, has = items(root).includes(x), base = { kind: f.kind, order: f.order, come: f.order.length, n: size(root), x, path: way(root, x).map((q) => q.v) }, F = [];
      const deep = (q) => Math.max(8, height(q));
      if (job === "find") F.push({ ...base, p: has ? "hit" : "miss", root, deep: deep(root), hold: 2 });
      else if (job === "add" && has) F.push({ ...base, p: "same", root, deep: deep(root), hold: 2 });
      else if (job === "add" && base.n >= MOST) F.push({ ...base, p: "crowd", root, deep: deep(root), path: [], hold: 2 });
      else if (job === "add") {
        const next = put(root, x), order = [...f.order, x].slice(-MOST);
        F.push({ ...base, p: "way", root, order, come: order.length - 1, deep: deep(next), hold: 2 }, { ...base, p: "placed", n: base.n + 1, root: next, order, come: order.length, deep: deep(next), hold: 2 });
      } else if (!has) F.push({ ...base, p: "miss", root, deep: deep(root), hold: 2 });
      else {
        const q = way(root, x).pop(), by = q.l && q.r ? smallest(q.r).v : (q.l || q.r || { v: null }).v;
        F.push({ ...base, p: "out", root, by, two: !!(q.l && q.r), deep: deep(root), hold: 2 }, { ...base, p: "gone", n: base.n - 1, root: take(root, x), by, path: [], deep: deep(root), hold: 2 });
      }
      player.add(F);
    }

    // The scale of the depth, and the two bars on the right.
    function measure(L, TOP, DY, deep, now, of) {
      const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => s * DY >= 26) || 1000, bars = [["a", small ? 351 : 712, now, "is-cur", t("height", "korkeus")], ["b", small ? 397 : 764, of ? full(of) : 0, "is-ok", t("lowest", "pienin")]];
      L.push({ k: "depth", t: "text", x: 6, y: TOP - 14, a: "start", s: t("depth", "syvyys"), f: small ? 11 : 12.5 });
      for (let d = 0; d <= deep; d += step) L.push({ k: `g${d}`, t: "line", x: XL, y: TOP + d * DY, x2: XR, y2: TOP + d * DY, c: "is-hair is-grid" }, { k: `d${d}`, t: "text", x: XL - 9, y: TOP + d * DY, s: String(d), a: "end", c: "is-tick" });
      for (const [k, px, h, c, name] of bars) L.push({ k: `${k}bar`, t: "cell", x: px, y: TOP + (h * DY) / 2, w: small ? 15 : 19, h: Math.max(2, h * DY), r: 4, c: `${c} is-f`, g: 0.05, z: 0.3 }, { k: `${k}n`, t: "text", x: px, y: TOP + h * DY + 15, s: comma(h), f: 16, c: `is-num ${c}` }, { k: `${k}t`, t: "text", x: px, y: TOP - 14, s: name, f: small ? 11 : 12.5 });
    }
    function draw(f, instant) {
      const L = [], { deep } = f;
      if (f.p === "many") { histogram(f, instant); return; }
      if (f.p === "large") {
        const TOP = 46, DY = (LOW - TOP) / Math.max(8, deep), X = (v) => (v - 0.5) / f.n, look = f.order.map((v) => Math.round(31 * warm(f.depth.get(v), f.n))), at = f.order.map((_, i) => (i + 1) / f.n), dot = Math.max(small ? 2.2 : 2.8, Math.min(8, (0.8 * (XR - XL)) / f.n)), rest = f.order.slice(1);
        measure(L, TOP, DY, deep, f.height, f.come);
        board.draw(L, instant);
        const px = (v) => XL + X(v) * (XR - XL), py = (v) => TOP + f.depth.get(v) * DY;
        if (thick !== f.order) {
          thick = f.order;
          board.clock(0);
          const ends = rest.flatMap((v) => [px(f.up.get(v)), py(f.up.get(v)), px(v), py(v)]);
          shade.set({ ends: ends.slice(), kind: rest.map(() => 0) });
          lines.set({ ends, kind: look.slice(1), from: at.slice(0, -1), to: at.slice(1) });
          points.set({ x: f.order.map(X), y: f.order.map((v) => py(v) / H), c: look, size: f.order.map(() => dot), at }, { instant: true });
        }
        board.clock(f.come / f.n, instant ? 0 : 0.7);
        show([[t("elements", "alkioita"), comma(f.come)], [t("height", "korkeus"), comma(f.height)], [t("average depth", "syvyys keskimäärin"), fixed(f.mean, 1)]]);
        ui.setCaption(say(f));
        return;
      }
      clear();
      const { root, order, come, path = [] } = f, all = walk(root), cols = [...new Set([...order, ...items(root)])].filter((v) => !(f.p === "gone" && v === f.x) && (order.indexOf(v, come) >= 0 || all.some((q) => q.v === v))).sort((a, b) => a - b);
      const STEP = (XR - XL) / cols.length, X = (v) => XL + (cols.indexOf(v) + 0.5) * STEP, TOP = small ? 66 : 74, DY = Math.min(small ? 30 : 36, (LOW - TOP) / Math.max(1, deep)), Y = (d) => TOP + d * DY, R = Math.min(small ? 9 : 12, Math.max(4, STEP / 2 - 0.6)), F = R > 8 ? Math.min(13, R + 1.8) : 0;
      const SLOT = (W - 16) / Math.max(order.length, 12), on = new Set(path), done = f.p === "placed" || f.p === "hit" || f.p === "same";
      if (f.p === "grow") for (const { v, depth: d, up } of walk(f.last)) if (order.indexOf(v) >= come) { if (up) L.push({ k: `u${v}`, t: "line", ...between(X(up.v), Y(d - 1), X(v), Y(d), 3), c: "is-hair", o: 0.55 }); L.push({ k: `z${v}`, t: "dot", x: X(v), y: Y(d), r: 3, c: "is-c7 is-thin", o: 0.35, g: 0 }); }
      measure(L, TOP, DY, Math.max(deep, height(root)), Math.max(0, height(root)), all.length);
      order.forEach((v, i) => {
        const px = 8 + (i + 0.5) * SLOT;
        if (i >= come) L.push({ k: `n${v}`, t: "dot", x: px, y: 22, r: R, s: F ? String(v) : "", f: F, c: f.p === "way" ? "is-cur is-f" : "is-c7", g: 0, z: 0.4 });
        else if (F) L.push({ k: `s${i}`, t: "text", x: px, y: 22, s: String(v), f: 11, c: "is-tick", o: 0.6 });
      });
      for (const { v, depth: d, up } of all) if (up) L.push({ k: `l${v}`, t: "line", ...between(X(up.v), Y(d - 1), X(v), Y(d), R - 1), g: on.has(v) && on.has(up.v) ? 0.1 : 0, c: on.has(v) && on.has(up.v) ? "is-cur is-bold" : "" });
      for (const { v, depth: d } of all) {
        const c = v === f.x && done ? "is-ok is-f" : v === f.x && f.p === "out" ? "is-bad is-f" : v === f.by ? "is-ok" : on.has(v) ? "is-cur" : "";
        L.push({ k: `n${v}`, t: "dot", x: X(v), y: Y(d), r: R, s: F ? String(v) : "", f: F, z: 0.4, g: c.includes("is-f") ? 0.2 : 0, time: 0.4, ...(c ? { c } : { v: warm(d, all.length), c: "" }) });
      }
      board.draw(L, instant);
      const depths = all.map((q) => q.depth);
      show([[t("elements", "alkioita"), all.length], [t("height", "korkeus"), Math.max(0, height(root))], [t("average depth", "syvyys keskimäärin"), fixed(mean(depths), 1)]]);
      ui.setCaption(say(f));
    }
    function clear() { if (!thick) return; thick = false; for (const q of [lines, shade]) q.set({ ends: [], kind: [] }); points.clear(); }
    function say(f) {
      if (f.p === "many") return !f.end ? t(`Every tree gets the numbers from 1 to ${comma(f.n)} in another random order.`, `Jokaiseen puuhun lisätään luvut 1–${comma(f.n)} eri satunnaisessa järjestyksessä.`)
        : t(`The highest of these ${comma(f.trees)} trees has the height **${f.most}**. In sorted order, the height would be ${comma(f.n - 1)}, ${f.n - 1 > Math.max(full(f.n) + (small ? 9 : 14), f.deep + 1) ? "which is far outside of the picture" : "at the right end of the scale"}.`, `Korkeimman puun korkeus on **${f.most}**. Jos alkiot lisättäisiin järjestyksessä, korkeus olisi ${comma(f.n - 1)}.`);
      const m = comma(f.n), low = full(Math.max(1, f.n)), { x: v, by } = f, h = f.p === "large" ? f.deep : height(f.root);
      if (f.p === "grow" || (f.p === "large" && f.come < f.n)) return { random: t(`${m} numbers arrive in random order. Each of them goes down from the root to its free place, and the colour shows its depth.`, `${m} alkiota lisätään satunnaisessa järjestyksessä. Väri kertoo solmun syvyyden.`), sorted: t(`The same numbers arrive in sorted order. Since every number is larger than all of the earlier ones, it goes to the right every time.`, `Samat alkiot lisätään järjestyksessä 1, 2, …, ${m}. Jokainen on suurempi kuin kaikki aiemmat, joten se menee aina oikealle.`), zigzag: t(`The numbers arrive from both ends: 1, ${m}, 2, ${comma(f.n - 1)} and so on. Every number lies between the two before it.`, `Alkiot lisätään vuorotellen molemmista päistä: 1, ${m}, 2, ${comma(f.n - 1)} ja niin edelleen.`) }[f.kind];
      if (f.p === "full" || f.p === "large") return f.kind === "random" ? t(`In random order, the height is only **${comma(h)}**, compared to ${comma(f.n - 1)} for a chain. The lowest possible height for ${m} numbers is ${low}.`, `Satunnaisessa järjestyksessä korkeus on vain **${comma(h)}**. Pienin mahdollinen korkeus on ${low}, ja ketjun korkeus olisi ${comma(f.n - 1)}.`) : t(`The numbers are the same, but this time the tree is a **chain** with the height ${comma(h)}. A search may have to go through all of them.`, `Puusta tuli **ketju**, jonka korkeus on ${comma(h)}, vaikka alkiot ovat samat. Haku voi joutua käymään läpi ne kaikki.`);
      if (f.p === "way") return t(`On its way down, the ${v} is compared with ${plural(f.path.length, "element")}.`, `Alkiota ${v} verrataan matkalla ${plural(f.path.length, "alkioon", "alkioon")}.`);
      if (f.p === "placed") return t(`The ${v} is now at the depth ${f.path.length}, and the height of the tree is ${h}.`, `Alkio ${v} on nyt syvyydellä ${f.path.length}, ja puun korkeus on ${h}.`);
      if (f.p === "same") return t(`The tree already contains the ${v}, so nothing changes.`, `Alkio ${v} on jo puussa, joten sitä ei lisätä.`);
      if (f.p === "crowd") return t(`There's only room for ${MOST} numbers in this figure.`, `Kuvaan mahtuu vain ${MOST} alkiota.`);
      if (f.p === "hit") return t(`The ${v} is at the depth ${f.path.length - 1}.`, `Alkio ${v} löytyi syvyydeltä ${f.path.length - 1}. Haku kävi läpi ${plural(f.path.length, "solmun", "solmua")}.`);
      if (f.p === "miss") return t(`The tree doesn't contain the ${v}.`, `Alkiota ${v} ei ole puussa. Haku kävi läpi ${plural(f.path.length, "solmun", "solmua")}.`);
      if (f.p === "out") return by == null ? t(`The ${v} has no children, so its node can simply be taken away.`, `Alkion ${v} solmulla ei ole lapsia, joten sen voi poistaa suoraan.`) : f.two ? t(`The ${v} has two children, so its place is taken by the next larger element, the ${by}.`, `Alkion ${v} solmulla on kaksi lasta, joten sen tilalle siirretään pienin suurempi alkio ${by}.`) : t(`The ${v} has only one child, the ${by}, which takes its place together with everything below it.`, `Alkion ${v} solmulla on yksi lapsi, joten ${by} siirtyy sen tilalle.`);
      return t(`The ${v} is gone, and the height of the tree is ${Math.max(0, h)}.`, `Alkio ${v} on poistettu, ja puun korkeus on ${Math.max(0, h)}.`);
    }

    /* Many trees with n numbers in random order: how often does each height come up? */
    function many(more) {
      if (!more || !count) count = { n, trees: 0, by: new Map(), sum: 0, most: 0 };
      const F = [{ p: "many", ...count, by: new Map(count.by) }], list = range(n, (i) => i + 1), rand = rng(1000 * n + count.trees + 7);
      for (let i = 0; i < 100; i++) {
        const h = Math.max(...grow(shuffle(list.slice(), rand)).depth.values());
        count.by.set(h, (count.by.get(h) || 0) + 1); count.trees++; count.sum += h; count.most = Math.max(count.most, h);
        if (i % 5 === 4) F.push({ p: "many", ...count, by: new Map(count.by) });
      }
      const last = F[F.length - 1];
      return F.map((f) => ({ ...f, deep: last.most, tall: Math.max(...last.by.values()), end: f === last }));
    }
    function histogram(f, instant) {
      clear();
      const lo = full(f.n), hi = Math.min(f.n - 1, Math.max(lo + (small ? 9 : 14), f.deep + 1)), L = [], base = H - (small ? 58 : 62), x0 = small ? 20 : 60, x1 = W - (small ? 14 : 60), STEP = (x1 - x0) / (hi - lo + 1), X = (h) => x0 + (h - lo + 0.5) * STEP, tall = base - 56;
      L.push({ k: "base", t: "line", x: x0, y: base, x2: x1, y2: base, c: "is-axis" }, { k: "xn", t: "text", x: x1, y: base + 42, a: "end", s: t("height of the tree", "puun korkeus"), f: 12.5 });
      for (let h = lo; h <= hi; h++) {
        const c = f.by.get(h) || 0, tallness = (tall * c) / f.tall;
        if (STEP > 21 || (h - lo) % 2 === 0) L.push({ k: `x${h}`, t: "text", x: X(h), y: base + 17, s: String(h), f: 13, c: h === lo ? "is-num is-ok" : "is-num" });
        L.push({ k: `b${h}`, t: "cell", x: X(h), y: base - Math.max(1, tallness / 2) - 1, w: Math.min(40, STEP - 5), h: Math.max(2, tallness), r: 5, v: warm(h, f.n), o: c ? 1 : 0, g: 0, z: 0.3, time: 0.3 });
        if (c) L.push({ k: `c${h}`, t: "text", x: X(h), y: base - tallness - 14, s: String(c), f: 13, c: "is-num", time: 0.3 });
      }
      const least = f.by.get(lo) || 0, foot = base - 6 - (least ? (tall * least) / f.tall + 20 : 0);
      L.push({ k: "low", t: "line", x: X(lo), y: foot, x2: X(lo), y2: Math.min(base - 74, foot - 8), c: "is-ok is-dash", g: 0 }, ...[t("lowest", "pienin"), t("possible", "mahdollinen")].map((s, i) => ({ k: `low${i}`, t: "text", x: X(lo), y: base - 100 + 15 * i, s, f: small ? 11 : 12.5, c: "is-ok" })));
      board.draw(L, instant);
      show([[t("trees", "puita"), comma(f.trees)], [t("numbers in each", "alkioita puussa"), comma(f.n)], [t("average height", "korkeus keskimäärin"), f.trees ? fixed(f.sum / f.trees, 1) : "–"]]);
      ui.setCaption(say(f));
    }

    const T = tools(ui), order = T.toggle(t("Order", "Järjestys"), [["random", t("Random", "Satunnainen")], ["sorted", t("Sorted", "Suuruusjärjestys")], ["zigzag", t("From both ends", "Molemmista päistä")]], kind, (key) => { kind = key; again.hidden = key !== "random"; replay(player, arrive()); });
    const again = T.button(t("Another random order", "Uusi järjestys"), () => { seed++; replay(player, arrive()); });
    const more = T.button(t("100 more trees", "100 puuta lisää"), () => replay(player, many(true)));
    T.slider(t("Numbers", "Alkioita"), { min: 0, max: SIZES.length - 1, value: 2, format: (i) => comma(SIZES[i]) }, (i) => { n = SIZES[i]; count = null; view(true); });
    const field = T.text(t("Number", "Alkio"), { value: String(x), max: 2, width: 3.4, clean: (v) => v.replace(/\D/g, "") }, (v) => { x = +v; });
    const edits = [["add", t("Add", "Lisää")], ...(FI ? [["find", "Etsi"]] : []), ["remove", t("Remove", "Poista")]].map(([job, text]) => T.button(text, () => edit(job)));
    function view(changed) {
      const one = tab === "one", little = one && n <= MOST;
      order.el.hidden = !one; again.hidden = !one || kind !== "random"; more.hidden = one;
      for (const el of [field.el, ...edits]) el.hidden = !little;
      if (player) (changed ? swap : replay)(player, one ? arrive() : many());
    }
    player = story(fig, arrive(), draw, 260, say);
    order.el.hidden = false; more.hidden = true;
    player.playWhenVisible();
  }

  register("bst", (fig, { mode }) => {
    if (mode === "delete") removing(fig);
    else if (mode === "shapes") shapes(fig);
    else if (mode === "playground") orders(fig);
    else explore(fig, mode);
  });

  /* --------------------------------------------------------- AVL trees */
  /* The balance of a node: the heights a and b of its two sides, and a beam that goes down at the higher side. Where they
     differ by more than 1, it's red. With `bare`, there's only the beam. */
  function scales(k, x, y, a, b, { small = false, bare = false, o = 1 } = {}) {
    const d = Math.max(-2, Math.min(2, b - a)), c = Math.abs(b - a) > 1 ? "is-bad" : "", w = small ? 44 : 60, arm = bare ? (small ? 6 : 9) : small ? 8 : 12, dip = d * (bare ? 2 : small ? 2.4 : 3.4), far = small ? 14 : 20;
    const pin = [{ k: `${k}b`, t: "line", x: x - arm, y: y - dip, x2: x + arm, y2: y + dip, c: `is-bold ${c || "is-strong"}`, o, g: c ? 0.12 : 0 }, { k: `${k}p`, t: "dot", x, y, r: small ? 2 : 2.6, c: `is-f ${c || "is-c7"}`, o, g: 0 }];
    if (bare) return pin;
    const wide = small ? 7 : 9, L = a < 0 ? wide : 0, R = b < 0 ? wide : 0, text = (s, dx, key) => ({ k: `${k}${key}`, t: "text", x: x + dx, y: y + 0.5, s: num(s), f: small ? 12.5 : 14.5, c: `is-num${c ? " is-bad" : ""}`, o });
    return [{ k: `${k}s`, t: "cell", x: x + (R - L) / 2, y, w: w + L + R, h: small ? 18 : 22, r: 11, c: c ? "is-bad" : "is-thin", o, g: c ? 0.12 : 0, z: 0.15 }, ...pin, text(a, -far - L / 2, "l"), text(b, far + R / 2, "r")];
  }

  /* A tree whose subtrees are triangles: { id, l, r } is a node, and { id, tri: 2 } is a subtree with the height 2.
     Each part has its own column, and all columns stay where they are. */
  const part = (id, tri, c) => ({ id, tri, c }), knot = (id, l, r) => ({ id, l, r }), deep = (q) => (!q ? -1 : q.tri != null ? q.tri : 1 + Math.max(deep(q.l), deep(q.r)));
  // The rotation at the node `id`: "left" lifts its right child, "right" lifts its left child.
  function turn(q, id, way) {
    if (!q || q.tri != null) return q;
    if (q.id !== id) return knot(q.id, turn(q.l, id, way), turn(q.r, id, way));
    const c = way === "left" ? q.r : q.l;
    return way === "left" ? knot(c.id, knot(q.id, q.l, c.l), c.r) : knot(c.id, c.l, knot(q.id, c.r, q.r));
  }
  function plan(root) { const at = new Map(), links = [], go = (q, d) => { if (!q) return; at.set(q.id, { q, d }); for (const c of [q.l, q.r]) if (c) { links.push([q.id, c.id]); go(c, d + 1); } }; go(root, 0); return { at, links }; }

  const TURN = {
    cpp: {
      left: `
void rotate_left(std::unique_ptr<Node>& node) {
    std::unique_ptr<Node> child = std::move(node->right);  §child
    node->right = std::move(child->left);  §inner
    update(*node);  §turn
    child->left = std::move(node);  §turn
    node = std::move(child);  §turn
    update(*node);  §turn
}`,
      right: `
void rotate_right(std::unique_ptr<Node>& node) {
    std::unique_ptr<Node> child = std::move(node->left);  §child
    node->left = std::move(child->right);  §inner
    update(*node);  §turn
    child->right = std::move(node);  §turn
    node = std::move(child);  §turn
    update(*node);  §turn
}`,
    },
    python: {
      left: `
def rotate_left(node):
    child = node.right  §child
    node.right = child.left  §inner
    update(node)  §turn
    child.left = node  §turn
    update(child)  §turn
    return child  §turn`,
      right: `
def rotate_right(node):
    child = node.left  §child
    node.left = child.right  §inner
    update(node)  §turn
    child.right = node  §turn
    update(child)  §turn
    return child  §turn`,
    },
  };

  function rotation(fig, mode) {
    const small = narrow(fig), W = small ? 420 : 800, TOP = small ? 52 : 60, LEVELS = { case1: 4, case2: 4 }[mode] || 6, DY = small ? 36 : mode === "rotation" ? 45 : 56, R = small ? 15 : 22, ROW = TOP + LEVELS * DY + (small ? 44 : 52), H = ROW + (small ? 18 : 22);
    const COLUMN = mode === "case1" ? { A: 0, x: 1, B: 2, y: 3, C: 4, z: 5, D: 6 } : mode === "case2" ? { A: 0, x: 1, B: 2, z: 3, C: 4, y: 5, D: 6 } : { A: 0, x: 1, B: 3, "B₁": 2, z: 3, "B₂": 4, y: 5, C: 6 };
    const X = (id) => (small ? 48 : 139) + COLUMN[id] * (small ? 54 : 87), Y = (d) => TOP + d * DY, KIND = { A: "is-c0", B: "is-c3", "B₁": "is-c3", "B₂": "is-c3", C: mode === "rotation" ? "is-c6" : "is-c1", D: "is-c6" };
    const ui = frame(fig, { title: { rotation: t("The parts that move in a rotation", "Kierto"), case1: "Tapaus 1: yksi kierto", case2: "Tapaus 2: kaksi kiertoa" }[mode], split: !FI });
    const board = new Board(ui, W, H, { min: small ? 0 : 600 }), show = facts(ui.stage), program = FI ? { show() {}, set() {} } : new Program(ui, TURN);
    const high = { A: 1, B: 1, C: 2 };
    let player = null, form = "left";

    function draw(f, instant) {
      const L = [], { root, was, loose, names } = f, now = plan(root), old = was ? plan(was) : null, links = loose || now.links, all = [...now.at.values()], order = all.map(({ q }) => q.id).sort((a, b) => COLUMN[a] - COLUMN[b]);
      const tall = (q) => q.tri * DY + (small ? 26 : 36), wide = (id) => (id === "B" && mode === "rotation" ? 1.35 : 1) * (small ? 44 : 78), mid = (q, d) => Y(d) + (q.tri * DY) / 2;
      const top = (q, d) => (q.tri != null ? [X(q.id), Y(d) - tall(q) / 2 + (q.tri * DY) / 2] : [X(q.id), Y(d)]);
      for (let d = 0; d <= LEVELS; d++) L.push({ k: `g${d}`, t: "line", x: small ? 18 : 62, y: Y(d), x2: W - (small ? 4 : 62), y2: Y(d), c: "is-hair is-grid" }, { k: `d${d}`, t: "text", x: small ? 9 : 48, y: Y(d), s: String(d), c: "is-tick" });
      for (const { q, d } of all) L.push({ k: `h${q.id}`, t: "line", x: X(q.id), y: q.tri != null ? mid(q, d) + tall(q) / 2 + 2 : Y(d) + R + 2, x2: X(q.id), y2: ROW - (small ? 15 : 19), c: "is-hair", o: 0.7 });
      // The places before the rotation.
      if (old) for (const { q, d } of old.at.values()) { const q2 = now.at.get(q.id); if (q2 && q2.d !== d) L.push(q.tri != null ? { k: `o${q.id}`, t: "tri", x: X(q.id), y: mid(q, d), w: wide(q.id), h: tall(q), c: "is-ghost", o: 0.65 } : { k: `o${q.id}`, t: "dot", x: X(q.id), y: Y(d), r: R, c: "is-ghost", o: 0.65 }); }
      for (const [a, b] of links) {
        const p = now.at.get(a), q = now.at.get(b), [x2, y2] = top(q.q, q.d), l = between(X(a), Y(p.d), x2, y2, R), new_ = f.moved === b;
        L.push({ k: `l${[a, b].sort().join("").replace(/[xyz]?(A|B₁|B₂|B|C|D)[xyz]?/, "$1")}`, t: "line", x: l.x, y: l.y, x2: q.q.tri != null ? x2 : l.x2, y2: q.q.tri != null ? y2 : l.y2, c: new_ ? "is-ok is-bold" : "is-strong", g: new_ ? 0.15 : 0 });
      }
      for (const { q, d } of all) if (q.tri != null) L.push({ k: `n${q.id}`, t: "tri", x: X(q.id), y: mid(q, d), w: wide(q.id), h: tall(q), s: q.id, f: (small ? 15 : 20) - (q.tri ? 0 : 3), c: KIND[q.id], g: 0, z: 0.3 });
      for (const { q, d } of all) if (q.tri == null && !f.plain) L.push(...scales(`s${q.id}`, X(q.id), Y(d) - R - (small ? 13 : 16), deep(q.l), deep(q.r), { small }));
      for (const { q, d } of all) if (q.tri == null) {
        const bad = Math.abs(deep(q.l) - deep(q.r)) > 1 && !f.plain;
        L.push({ k: `n${q.id}`, t: "dot", x: X(q.id), y: Y(d), r: R, s: q.id, f: small ? 17 : 22, c: bad ? "is-bad" : "is-cur", g: f.up === q.id ? 0.25 : 0, z: 0.5 });
        if (names && names[q.id]) { const left = (q.id === names.at) === (f.code === "left"); L.push({ k: `v${q.id}`, t: "text", x: X(q.id) + (left ? -1 : 1) * (R + 9), y: Y(d) - (small ? 8 : 10), a: left ? "end" : "start", s: names[q.id], f: small ? 13 : 15, c: "is-code is-cur" }); }
      }
      order.forEach((id) => L.push({ k: `r${id}`, t: "cell", x: X(id), y: ROW, w: small ? 32 : 40, h: small ? 28 : 34, r: 8, s: id, f: small ? 14 : 17, c: KIND[id] || "is-cur", g: 0, z: 0.3 }));
      board.draw(L, instant);
      const rule = (id) => { const q = now.at.get(id).q, ok = Math.abs(deep(q.l) - deep(q.r)) < 2; return f.plain ? [t(`rule at ${id}`, `ehto solmussa ${id}`), "–"] : [t(`rule at ${id}`, `ehto solmussa ${id}`), ok ? t("holds", "voimassa") : t("broken", "ei voimassa"), ok ? "is-ok" : "is-bad"]; };
      show([[t("height", "korkeus"), f.plain ? "–" : was ? `${deep(was)} → ${deep(root)}` : deep(root)], ...["x", "y", "z"].filter((id) => now.at.has(id)).map(rule)]);
      program.show(f.code || "left");
      program.set(f.mark || "");
      ui.setCaption(f.cap);
    }

    // What the heights at a node say about the rule.
    function rule(root, id) {
      const q = plan(root).at.get(id).q, a = deep(q.l), b = deep(q.r), gap = Math.abs(a - b);
      return gap > 1 ? t(`The two sides of ${id} have the heights ${a} and ${b}. Since they differ by ${gap}, the rule is **broken** at ${id}.`, `Solmun ${id} alipuiden korkeudet ovat ${a} ja ${b}. Ero on ${gap}, joten ehto **ei ole voimassa**.`) : t(`The two sides of ${id} have the heights ${a} and ${b}, so the rule holds at ${id}.`, `Solmun ${id} alipuiden korkeudet ovat ${a} ja ${b}, joten ehto on voimassa.`);
    }
    const all = (root) => ["x", "y", "z"].every((id) => { const p = plan(root).at.get(id); return !p || Math.abs(deep(p.q.l) - deep(p.q.r)) < 2; });

    // The steps of one rotation: node p, its child c, and the subtree between them.
    function simple(way) {
      const left = way === "left", A = part("A", high.A), B = part("B", high.B), C = part("C", high.C), before = left ? knot("x", A, knot("y", B, C)) : knot("y", knot("x", A, B), C), after = turn(before, left ? "x" : "y", way);
      const [p, c, up, down] = left ? ["x", "y", "C", "A"] : ["y", "x", "A", "C"], to = t(way, left ? "vasemmalle" : "oikealle"), side = left ? t("right", "oikea") : t("left", "vasen");
      const F = [{ root: before, cap: rule(before, p), code: way, hold: 2 }];
      if (!FI) F.push({ root: before, names: { [p]: "node", [c]: "child", at: p }, cap: `With a rotation to the ${to} at ${p}, the ${side} child ${c} will take the place of ${p}.`, code: way, mark: "child", up: c, hold: 1.6 });
      F.push({ root: before, loose: [[p, left ? "A" : "C"], [p, "B"], [c, left ? "C" : "A"]], moved: "B", names: FI ? null : { [p]: "node", [c]: "child", at: p }, plain: true, code: way, mark: "inner", hold: 1.8, cap: t(`The subtree B moves from ${c} to ${p}. Its elements lie between x and y, so it also fits on the ${side} side of ${p}.`, `Alipuu B siirtyy solmulta ${c} solmulle ${p}. Sen alkiot ovat solmujen x ja y välissä.`) });
      F.push({ root: after, was: before, code: way, mark: "turn", up: c, hold: 2, cap: t(`Now ${p} is below ${c}. ${up} has moved up and ${down} has moved down, while **B is still at the same depth**. None of the parts has moved to the side, so the order hasn't changed.`, `Nyt ${c} on ylempänä. Alipuu ${up} nousi, ${down} laski, ja **B pysyi samalla syvyydellä**. Mikään ei siirtynyt sivusuunnassa, joten järjestys on sama.`) });
      if (!all(before) || !all(after)) F.push({ ...F[F.length - 1], mark: "", hold: 1.6, cap: all(after) ? t("The heights now differ by at most 1, so the rule **holds again**.", "Korkeuksien ero on nyt kaikkialla enintään 1, joten ehto on **jälleen voimassa**.") : ["x", "y"].map((id) => [id, plan(after).at.get(id).q]).filter(([, q]) => Math.abs(deep(q.l) - deep(q.r)) > 1).map(([id]) => rule(after, id)).slice(0, 1)[0] });
      return F;
    }
    // The case in which B is the higher one.
    function other() {
      const A = part("A", 1), C = part("C", 1), T0 = knot("x", A, knot("y", part("B", 2), C)), T1 = turn(T0, "x", "left"), T2 = knot("x", A, knot("y", knot("z", part("B₁", 1), part("B₂", 0)), C)), T3 = turn(T2, "y", "right"), T4 = turn(T3, "x", "left");
      return [
        { root: T0, code: "left", hold: 2.2, cap: "The right side of x is too high again, but this time B is higher than C." },
        { root: T1, was: T0, up: "y", code: "left", mark: "turn", hold: 2.4, cap: "Since B stays at its depth, one rotation to the left **doesn't help**: the rule is now broken at y." },
        { root: T2, code: "right", hold: 2.4, cap: "We therefore go back and look into B. Its root is z, and one of its two sides is the higher one." },
        { root: T3, was: T2, up: "z", code: "right", mark: "turn", hold: 2.4, cap: "First, a rotation to the **right at y** lifts z. After this, the outer side is the higher one." },
        { root: T4, was: T3, up: "z", code: "left", mark: "turn", hold: 2, cap: "Now a rotation to the **left at x** works: z becomes the root, and the rule holds everywhere." },
      ];
    }
    function cases() {
      const A = part("A", 1), one = mode === "case1", T0 = one ? knot("x", A, knot("y", part("B", 1), knot("z", part("C", 0), part("D", 1)))) : knot("x", A, knot("y", knot("z", part("B", 1), part("C", 0)), part("D", 1)));
      const T1 = one ? turn(T0, "x", "left") : turn(T0, "y", "right"), T2 = turn(T1, "x", "left");
      const F = [{ root: T0, hold: 2.4, cap: `${rule(T0, "x")} ${one ? "Solmut y ja z ovat molemmat oikeita lapsia." : "Solmu y on oikea lapsi ja z vasen lapsi."}` }];
      if (one) F.push({ root: T1, was: T0, up: "y", hold: 2, cap: "Solmu **y nostetaan** solmun x yli. Solmun y vasen lapsi on nyt x ja oikea lapsi z, ja ehto on jälleen voimassa." });
      else F.push({ root: T1, was: T0, up: "z", hold: 2.2, cap: "Ensin solmu **z nostetaan solmun y yli**. Tämän jälkeen korkeampi puoli on ulompana." }, { root: T2, was: T1, up: "z", hold: 2, cap: "Sitten solmu **z nostetaan solmun x yli**. Solmun z vasen lapsi on nyt x ja oikea lapsi y, ja ehto on jälleen voimassa." });
      return F;
    }
    const steps = () => (mode !== "rotation" ? cases() : form === "other" ? other() : simple(form));
    player = film(fig, steps(), 1700, draw);
    if (mode === "rotation") {
      const T = tools(ui), go = (key) => () => { form = key; for (const q of sliders) q.el.hidden = key === "other"; replay(player, steps()); };
      T.button(t("Rotate left", "Kierto vasemmalle"), go("left"));
      T.button(t("Rotate right", "Kierto oikealle"), go("right"));
      if (!FI) T.button("The other case", go("other"));
      const sliders = ["A", "B", "C"].map((id) => T.slider(t(`Height of ${id}`, `${id}:n korkeus`), { min: 0, max: 4, value: high[id] }, (v) => { high[id] = v; swap(player, steps(), player.i); }));
    }
    player.playWhenVisible();
  }

  /* An AVL tree with numbers. As in the program, each node has the height h and the size n of its subtree. It also has the
     heights a and b of its two sides at the last visit, so a beam moves only when the light comes to its node. */
  const H = (q) => (q ? q.h : -1), N = (q) => (q ? q.n : 0), note = (q) => { q.a = H(q.l); q.b = H(q.r); q.h = Math.max(q.a, q.b) + 1; q.n = N(q.l) + N(q.r) + 1; return q; };
  const grown = (q) => (q ? note({ v: q.v, l: grown(q.l), r: grown(q.r) }) : null), copy = (q) => (q ? { ...q, l: copy(q.l), r: copy(q.r) } : null);
  function lift(q, way) {      // rotate_left or rotate_right of the chapter: it returns the new root
    const c = way === "left" ? q.r : q.l;
    if (way === "left") { q.r = c.l; note(q); c.l = q; } else { q.l = c.r; note(q); c.r = q; }
    return note(c);
  }
  // The steps in which v joins the tree, or leaves it (`out`), and the tree is repaired on the way back to the root.
  function visit(start, v, out = false) {
    const F = [], top = { q: copy(start) }, path = way(top.q, v), last = path[path.length - 1] || null, found = !!last && last.v === v, seen = [];
    let turns = 0;
    const snap = (p, more) => F.push({ p, root: copy(top.q), v, seen: seen.slice(), turns, ...more });
    if (out && !found) { snap("none"); return F; }
    if (!out) for (const q of path) { seen.push(q.v); snap(q.v === v ? "same" : "down", { at: q.v }); }
    if (!out && found) return F;
    const link = (up, old, q) => { if (!up) top.q = q; else if (up.l === old) up.l = q; else up.r = q; };
    if (!out) {
      const q = note({ v, l: null, r: null });
      if (!last) top.q = q; else if (v < last.v) last.l = q; else last.r = q;
      snap("new", { at: v });
    } else {
      snap("out", { at: v });
      let gone = last;
      if (last.l && last.r) { for (gone = last.r, path.push(gone); gone.l; path.push(gone)) gone = gone.l; last.v = gone.v; }
      link(path[path.length - 2], gone, gone.l || gone.r);
      path.pop();
      snap("gone", { by: gone === last ? null : gone.v });
    }
    for (let i = path.length - 1; i >= 0; i--) {
      const x = note(path[i]), gap = x.b - x.a;
      if (Math.abs(gap) < 2) { snap("up", { at: x.v, a: x.a, b: x.b }); continue; }
      const right = gap > 0, y = right ? x.r : x.l, inner = right ? H(y.l) > H(y.r) : H(y.r) > H(y.l), z = right === inner ? y.l : y.r, more = { names: { x: x.v, y: y.v, z: z.v }, right, inner, a: x.a, b: x.b };
      snap("broken", { at: x.v, ...more });
      if (inner) { const was = copy(top.q); if (right) x.r = lift(y, "right"); else x.l = lift(y, "left"); turns++; snap("first", { at: z.v, was, ...more }); }
      const was = copy(top.q), up = path[i - 1], root = lift(copy1(x), right ? "left" : "right");
      link(up, x, root); turns++;
      snap(inner ? "second" : "single", { at: root.v, was, ...more });
    }
    snap("done");
    return F;
  }
  const copy1 = (q) => ({ ...q });

  /* The shapes of an AVL tree: `at` gives the place of a node by its number and its depth. */
  function crowned(root, { at, R, f = 0, small, bare, tone = () => "", names = null, was = null, ring = null, seen = [], pale = () => 1 }) {
    const L = [], all = walk(root), depth = new Map(all.map((q) => [q.v, q.depth])), on = new Set(seen);
    if (was) for (const { v, depth: d } of walk(was)) if (depth.has(v) && depth.get(v) !== d) { const [x, y] = at(v, d); L.push({ k: `o${v}`, t: "dot", x, y, r: R, c: "is-ghost", o: 0.65 }); }
    for (const { v, depth: d, up } of all) if (up) L.push({ k: `l${v}`, t: "line", ...between(...at(up.v, d - 1), ...at(v, d), R), c: on.has(v) && on.has(up.v) ? "is-cur is-bold" : tone(v).includes("is-c") ? `${tone(v)}` : "", g: on.has(v) && on.has(up.v) ? 0.1 : 0 });
    for (const { q, v, depth: d } of all) { const [x, y] = at(v, d); if ((q.l || q.r) && pale(v) === 1) L.push(...scales(`s${v}`, x, y - R - (bare ? 7 : small ? 13 : 16), q.a, q.b, { small, bare })); }
    for (const { v, depth: d } of all) { const [x, y] = at(v, d); L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: f ? String(v) : "", f, c: tone(v), o: pale(v), g: v === ring ? 0.22 : 0, z: 0.45 }); }
    if (ring != null && depth.has(ring)) { const [x, y] = at(ring, depth.get(ring)); L.push({ k: "ring", t: "dot", x, y, r: R + 4, c: `is-ring ${tone(ring) || "is-cur"}`, g: 0.24, time: 0.45, ease: "io" }); }
    const steep = (x, y, q, d) => { if (!q) return Infinity; const [x2, y2] = at(q.v, d); return Math.abs((y2 - y) / (x2 - x || 1)); };
    const clear = (v, d, up) => { const [x, y] = at(v, d), { l, r } = way(root, v).pop(), up1 = steep(x, y, up, d - 1); return Math.min(steep(x, y, l, d + 1), up && up.v < v ? up1 : Infinity) > Math.min(steep(x, y, r, d + 1), up && up.v > v ? up1 : Infinity) ? -1 : 1; };
    if (names) for (const { v, depth: d, up } of all) for (const [name, w] of Object.entries(names)) if (w === v) { const [x, y] = at(v, d), side = clear(v, d, up); L.push({ k: `x${name}`, t: "text", x: x + side * (R + (small ? 12 : 15)), y: y + 1, s: name, f: small ? 15 : 18, c: "is-strong", o: 1 }); }
    return L;
  }
  const FEWEST = [1, 2];
  while (FEWEST.length < 30) FEWEST.push(FEWEST[FEWEST.length - 1] + FEWEST[FEWEST.length - 2] + 1);
  const highest = (n) => { let h = -1; while (FEWEST[h + 1] <= n) h++; return h; };       // for n nodes, from f(h)

  // What the steps of visit() say, in both languages.
  function tell(f) {
    const { p, v, at, names: n, right, inner, seen } = f, [a, b] = [f.a, f.b].map((x) => num(x)), h = Math.max(0, H(f.root)), up = seen[seen.length - 1];
    if (p === "down") return t(`The ${v} goes down to its free place, as in every search tree.`, `Alkio ${v} on ${v < at ? "pienempi" : "suurempi"} kuin ${at}, joten siirrytään ${v < at ? "vasempaan" : "oikeaan"} lapseen.`);
    if (p === "same") return t(`The tree already contains the ${v}, so nothing changes.`, `Alkio ${v} on jo puussa, joten sitä ei lisätä.`);
    if (p === "none") return `The tree doesn't contain the ${v}.`;
    if (p === "new") return up == null ? t(`The tree is empty, so the ${v} becomes the root.`, `Puu on tyhjä, joten alkiosta ${v} tulee juuri.`) : t(`The ${v} takes the free place on the ${v < up ? "left" : "right"} side of ${up}. On the way back to the root, we now check the two heights at every node.`, `Alkio ${v} on nyt solmun ${up} ${v < up ? "vasempana" : "oikeana"} lapsena. Seuraavaksi kuljetaan ylöspäin juureen ja päivitetään korkeudet.`);
    if (p === "out") return `The ${v} is removed in the same way as from a simple search tree.`;
    if (p === "gone") return `${f.by == null ? "Its node is gone." : `The next larger element ${f.by} has taken its place.`} On the way back to the root, we now check the two heights at every node.`;
    if (p === "up") return t("The two heights at this node differ by at most 1, so the rule holds here.", `Solmussa ${at} alipuiden korkeudet ovat ${a} ja ${b}, joten ehto on voimassa.`);
    if (p === "broken") return t(`At ${n.x}, the heights are ${a} and ${b}, so the rule is **broken**. The ${inner ? "inner" : "outer"} side of the ${right ? "right" : "left"} subtree is the higher one, which means that ${inner ? "we need **two rotations**" : "**one rotation** is enough"}.`, `Solmussa ${n.x} alipuiden korkeudet ovat ${a} ja ${b}, joten ehto **ei ole voimassa**. Tässä x=${n.x}, y=${n.y} ja z=${n.z}.`);
    if (p === "first") return t(`The first rotation, to the ${right ? "right" : "left"} at ${n.y}, lifts the ${n.z}. After this, the outer side is the higher one.`, `Ensin tehdään kierto, jossa solmu **${n.z} nostetaan solmun ${n.y} yli**.`);
    if (p === "single") return t(`A rotation to the ${right ? "left" : "right"} at ${n.x} lifts the ${n.y}, and the rule **holds again**.`, `Kierto **nostaa solmun ${n.y} solmun ${n.x} yli**, ja ehto on jälleen voimassa.`);
    if (p === "second") return t(`The second rotation, to the ${right ? "left" : "right"} at ${n.x}, puts the ${n.z} above both of them. The rule **holds again**.`, `Sitten tehdään kierto, jossa solmu **${n.z} nostetaan solmun ${n.x} yli**. Ehto on jälleen voimassa.`);
    return t(`The rule holds everywhere, and the height of the tree is **${h}**.${f.turns ? ` This took ${plural(f.turns, "rotation")}.` : ""}`, `Ehto on voimassa kaikissa solmuissa, ja puun korkeus on **${h}**.`);
  }
  const mood = (f) => (v) => {      // the colour of a node in a step
    const n = f.names;
    if (f.p === "broken") return v === n.x ? "is-bad" : v === n.y || v === n.z ? "is-cur" : "";
    if (f.p === "single" || f.p === "second") return v === f.at ? "is-ok" : "";
    if (f.p === "first") return v === n.x ? "is-bad" : v === n.z ? "is-cur" : "";
    if (f.p === "out") return v === f.v ? "is-bad" : "";
    return v === f.v && f.p !== "done" && f.p !== "gone" ? "is-ok" : v === f.at || (f.p === "down" && f.seen.includes(v)) ? "is-cur" : "";
  };
  const START = "3(2,7(5,8))";

  // The six states of the two examples on the Finnish page. Each figure begins at the state before it.
  function example(fig, mode) {
    const ui = frame(fig, { title: { e1: "AVL-puu ennen lisäystä", e2: "Alkion 9 lisääminen", e3: "Kierto", e4: "Alkion 6 lisääminen", e5: "Ensimmäinen kierto", e6: "Toinen kierto" }[mode] });
    const small = narrow(fig), W = small ? 420 : 800, R = small ? 15 : 21, STEP = small ? 40 : 74, TOP = small ? 54 : 60, DY = small ? 58 : 68, ROW = TOP + 3 * DY + (small ? 46 : 54), CELL = small ? 28 : 38, board = new Board(ui, W, ROW + CELL / 2 + 6, { min: 0 }), X = (v) => W / 2 + (v - 5.5) * STEP;
    const six = mode > "e3", all = visit(grown(tree(START)), six ? 6 : 9), at = (p) => all.findIndex((f) => f.p === p), [from, to] = { e2: [0, at("broken")], e3: [at("broken"), at("single")], e4: [0, at("broken")], e5: [at("broken"), at("first")], e6: [at("first"), at("second")] }[mode] || [0, 0];
    const words = (f) => (f.p === "rest" ? "Tasapainoehto on voimassa kaikissa solmuissa. Solmun yläpuolella ovat vasemman ja oikean alipuun korkeudet, ja tyhjän alipuun korkeus on −1." : tell(f));
    const frames = mode === "e1" ? [{ p: "rest", root: grown(tree(START)) }] : all.slice(from, to + 1);
    const player = film(fig, frames.map((f) => ({ ...f, hold: { broken: 1.8, new: 1.5, down: 0.8 }[f.p] || 1 })), 1200, (f, instant) => {
      const L = [], tone = mood(f), has = new Map(walk(f.root).map((q) => [q.v, q.depth])), Y = (d) => TOP + d * DY;
      for (const [v, d] of has) L.push({ k: `h${v}`, t: "line", x: X(v), y: Y(d) + R + 2, x2: X(v), y2: ROW - CELL / 2 - 2, c: "is-hair", o: 0.75 });
      for (let v = 1; v <= 10; v++) L.push(has.has(v) ? { k: `c${v}`, t: "cell", x: X(v), y: ROW, w: CELL, h: CELL, r: 8, s: String(v), f: small ? 14 : 17, c: tone(v), g: 0, z: 0.3 } : { k: `t${v}`, t: "cell", x: X(v), y: ROW, w: small ? 18 : 22, h: small ? 18 : 22, r: 5, s: String(v), f: 12, c: "is-slot is-thin", o: 0.9 });
      L.push(...crowned(f.root, { at: (v, d) => [X(v), Y(d)], R, f: small ? 15 : 19, small, tone, names: ["broken", "first", "single", "second"].includes(f.p) ? f.names : null, was: f.was, ring: f.p === "rest" ? null : f.p === "broken" ? f.names.x : f.at, seen: f.p === "down" ? f.seen : [] }));
      board.draw(L, instant);
      ui.setCaption(words(f));
    }, words);
    player.playWhenVisible();
  }

  // One tree in which the rule holds, and one in which it doesn't (Finnish page).
  function balance(fig) {
    const small = narrow(fig), W = small ? 420 : 800, R = small ? 13.5 : 20, STEP = small ? 34 : 58, TOP = small ? 76 : 86, DY = small ? 56 : 64, ROW = TOP + 3 * DY + (small ? 40 : 48), CELL = small ? 26 : 36;
    const ui = frame(fig, { title: "AVL-puun tasapainoehto" }), board = new Board(ui, W, ROW + CELL / 2 + 6, { min: 0 }), TREES = [grown(tree(START)), grown(tree("3(2,7(5,8(,9)))"))];
    let spot = null;
    function draw(instant) {
      const L = [];
      TREES.forEach((root, side) => {
        const list = items(root), X = (v) => W * (side ? 0.75 : 0.25) + (list.indexOf(v) - (list.length - 1) / 2) * STEP, Y = (d) => TOP + d * DY, k = side ? "b" : "a", here = spot && spot[0] === side ? spot[1] : null, below = here == null ? new Set() : new Set(items(way(root, here).pop()));
        const tone = (v) => (v === here ? "is-cur" : below.has(v) ? (v < here ? LEFT : RIGHT) : here == null && side && v === 3 ? "is-bad" : "");
        L.push({ k: `${k}t`, t: "text", x: W * (side ? 0.75 : 0.25), y: small ? 14 : 16, s: side ? "ehto ei ole voimassa" : "ehto on voimassa", f: small ? 13 : 15, c: side ? "is-bad" : "is-ok" });
        const S = crowned(root, { at: (v, d) => [X(v), Y(d)], R, f: small ? 14 : 18, small, tone });
        for (const { v, depth: d } of walk(root)) S.push({ k: `h${v}`, t: "line", x: X(v), y: Y(d) + R + 2, x2: X(v), y2: ROW - CELL / 2 - 2, c: "is-hair", o: 0.75 }, { k: `c${v}`, t: "cell", x: X(v), y: ROW, w: CELL, h: CELL, r: 8, s: String(v), f: small ? 14 : 16, c: tone(v), g: 0, z: 0.3 });
        L.push(...S.map((q) => ({ ...q, k: `${k}${q.k}`, ...(q.k[0] === "n" ? { c: `is-pick ${q.c}`, say: `solmu ${q.s}` } : {}) })));
      });
      board.draw(L, instant);
      const q = spot && way(TREES[spot[0]], spot[1]).pop();
      ui.setCaption(!q ? "Solmun yläpuolella ovat vasemman ja oikean alipuun korkeudet. Oikeanpuoleisessa puussa solmun 3 alipuiden korkeudet ovat **0 ja 2**, joten ehto ei ole voimassa."
        : `Solmun ${q.v} vasemman alipuun korkeus on ${num(q.a)} ja oikean alipuun korkeus on ${num(q.b)}${q.a < 0 || q.b < 0 ? " (tyhjän alipuun korkeus on −1)" : ""}. ${Math.abs(q.a - q.b) > 1 ? "Ero on liian suuri, joten ehto **ei ole voimassa**." : "Ehto on voimassa tässä solmussa."}`);
    }
    const choose = (key) => { if (key[1] === "n") { spot = [key[0] === "b" ? 1 : 0, +key.slice(2)]; draw(false); } };
    draw(true);
    board.hover((key, moved = true) => { if (moved) choose(key); });
    board.pick(choose);
  }

  const REPAIR = {
    cpp: {
      add: `
void add(std::unique_ptr<Node>& node, int x) {
    if (node == nullptr) {  §new
        node = std::make_unique<Node>(x);  §new
        return;  §new
    }
    if (x < node->value) {  §left
        add(node->left, x);  §left
    } else if (x > node->value) {  §right
        add(node->right, x);  §right
    }
    rebalance(node);  §back
}`,
      rebalance: `
void rebalance(std::unique_ptr<Node>& node) {
    update(*node);  §up
    if (height(node->right) > height(node->left) + 1) {  §R
        if (height(node->right->left) > height(node->right->right)) {  §R
            rotate_right(node->right);  §Ri
        }
        rotate_left(node);  §Ro
    } else if (height(node->left) > height(node->right) + 1) {  §L
        if (height(node->left->right) > height(node->left->left)) {  §L
            rotate_left(node->left);  §Li
        }
        rotate_right(node);  §Lo
    }
}`,
    },
    python: {
      add: `
def add(node, x):
    if node is None:  §new
        return Node(x)  §new
    if x < node.value:  §left
        node.left = add(node.left, x)  §left
    elif x > node.value:  §right
        node.right = add(node.right, x)  §right
    return rebalance(node)  §back`,
      rebalance: `
def rebalance(node):
    update(node)  §up
    if height(node.right) > height(node.left) + 1:  §R
        if height(node.right.left) > height(node.right.right):  §R
            node.right = rotate_right(node.right)  §Ri
        return rotate_left(node)  §Ro
    if height(node.left) > height(node.right) + 1:  §L
        if height(node.left.right) > height(node.left.left):  §L
            node.left = rotate_left(node.left)  §Li
        return rotate_right(node)  §Lo
    return node  §up`,
    },
  };

  /* An AVL tree that the reader can change. When a number is on its way, all numbers of the film have their columns
     already, so the rotations are the only thing that moves a node, and they move it only up and down. */
  function playground(fig) {
    const small = narrow(fig), W = small ? 420 : 800, PAD = small ? 8 : 34, ROW = small ? 322 : 372, H1 = ROW + (small ? 26 : 30), MOST = 40, ALL = 31;
    const ui = frame(fig, { title: t("An AVL tree after every change", "AVL-puu pysyy matalana"), split: !FI, tabs: [["tree", t("One tree", "Yksi puu")], ["least", t("The fewest nodes", "Vähiten solmuja")]], tab: "tree", onTab(key) { tab = key; view(); } });
    const board = new Board(ui, W, H1, { min: 0 }), show = facts(ui.stage), program = FI ? { show() {}, set() {} } : new Program(ui, REPAIR);
    let tab = "tree", player = null, x = 10, seed = 4;

    const sorted = (list) => [...new Set(list)].sort((a, b) => a - b), begin = () => grown(tree(START));
    // The steps in which v joins the tree of the frame `f` (or leaves it).
    function change(f, v, out = false) {
      const root = f.settled, all = visit(root, v, out), last = all[all.length - 1], cols = sorted([...items(root), v]), n = cols.length;
      return all.map((q) => ({ ...q, out, cols: ["gone", "up", "broken", "first", "second", "single", "done"].includes(q.p) && out ? items(root).filter((u) => u !== v) : cols, turned: f.turned + q.turns, settled: last.root, ms: (n > 9 ? 760 : 1150) * ({ broken: 1.7, new: 1.4, first: 1.5, single: 1.6, second: 1.6, out: 1.3, gone: 1.5, done: 1.4 }[q.p] || 1) }));
    }
    const rest = (root) => ({ p: "rest", root, settled: root, turned: 0, cols: items(root), ms: 1300 });
    const example = (v) => [rest(begin()), ...change(rest(begin()), v)];
    // Many numbers, one after the other. Only the repairs and their results are steps of this film.
    function many(kind) {
      const list = range(ALL, (i) => i + 1), F = [{ p: "none yet", kind, root: null, settled: null, turned: 0, cols: list, ms: 700 }];
      let root = null, turned = 0;
      (kind === "random" ? shuffle(list.slice(), rng(seed)) : list).forEach((v, i) => {
        const all = visit(root, v), last = all[all.length - 1];
        for (const q of all) if (q.p === "broken" || q.p === "done") F.push({ ...q, fast: true, kind, by: v, cols: list, turned: turned + q.turns, settled: last.root, ms: i < 7 ? 620 : i < 15 ? 420 : 300 });
        root = last.root; turned += last.turns;
      });
      F.push({ ...F[F.length - 1], p: "all", ms: 1500 });
      return F;
    }

    function draw(f, instant) {
      if (f.p === "least") { least(f, instant); return; }
      const L = [], { root, cols } = f, all = walk(root), has = new Set(all.map((q) => q.v)), n = cols.length, STEP = Math.min(small ? 42 : 74, (W - 2 * PAD) / Math.max(n, 1)), X = (v) => W / 2 + (cols.indexOf(v) - (n - 1) / 2) * STEP;
      const bare = STEP < (small ? 25 : 30), size = small || STEP < 46, R = Math.min(small ? 14.5 : size ? 16 : 20, STEP / 2 - (bare ? 0.8 : -3)), F = R > 8 ? (R < 13 ? Math.min(12.5, R + 2) : small ? 15 : size ? 16 : 19) : 0, CELL = Math.min(small ? 28 : 38, STEP - (STEP < 24 ? 2.5 : 5)), TOP = bare ? R + 16 : R + (size ? 26 : 32);
      const deep = Math.max(3, f.fast || f.p === "all" || f.p === "none yet" ? 5 : 0, height(root), height(f.settled)), DY = Math.min(small ? 66 : 84, (ROW - CELL / 2 - 20 - R - TOP) / deep), Y = (d) => TOP + d * DY, state = mood(f), warm = (d) => Math.min(1, d / (4 * Math.log2(Math.max(4, n))));
      const tone = (v) => (f.fast && f.p !== "broken" ? (v === f.by ? "is-ok" : "") : state(v));
      for (const { v, depth: d } of all) L.push({ k: `h${v}`, t: "line", x: X(v), y: Y(d) + R + 2, x2: X(v), y2: ROW - CELL / 2 - 2, c: "is-hair", o: bare ? 0.5 : 0.75 });
      cols.forEach((v, i) => {
        const label = CELL > 15 || i === 0 || (i + 1) % 5 === 0, on = has.has(v);
        if (CELL > 15) L.push({ k: `c${v}`, t: "cell", x: X(v), y: ROW, w: on ? CELL : CELL * 0.8, h: on ? CELL : CELL * 0.8, r: Math.min(8, CELL / 4), s: String(v), f: CELL > 24 ? (small ? 14 : 17) : 11.5, c: on ? tone(v) : f.v === v && !f.fast ? "is-ghost" : "is-slot is-thin", g: 0, z: on ? 0.3 : 0 });
        else L.push({ k: `c${v}`, t: "cell", x: X(v), y: ROW - 4, w: CELL, h: on ? CELL : 4, r: 3, c: on ? tone(v) : "is-slot is-thin", g: 0, z: on ? 0.3 : 0 });
        if (CELL <= 15 && label) L.push({ k: `i${v}`, t: "text", x: X(v), y: ROW + 14, s: String(v), f: 11.5, c: "is-tick" });
      });
      const at = (v, d) => [X(v), Y(d)], look = { at, R, f: F, small: size, bare, tone, names: !f.fast && ["broken", "first", "single", "second"].includes(f.p) ? f.names : null, was: f.fast ? null : f.was, ring: ["down", "same", "new", "up", "broken", "first", "single", "second"].includes(f.p) && !f.fast ? (f.p === "broken" ? f.names.x : f.at) : null, seen: f.turns || f.fast ? [] : f.seen || [] };
      const S = root ? crowned(root, look) : [];
      for (const q of S) {
        if (q.k[0] !== "n" || q.t !== "dot") continue;
        const v = +q.k.slice(1), d = all.find((u) => u.v === v).depth;
        if (!q.c && bare) q.v = warm(d);
        if ((f.p === "new" && v === f.v) || (f.fast && v === f.by)) q.start = f.p === "new" && f.seen.length ? [X(f.seen[f.seen.length - 1]), Y(d - 1)] : [X(v), ROW];
      }
      L.push(...S);
      if (f.p === "down" && !bare) {
        const d = all.find((q) => q.v === f.at).depth, up = way(root, f.at).slice(-2)[0], side = f.at < (up ? up.v : 0) ? -1 : 1, s = `${f.v} ${f.v < f.at ? "<" : ">"} ${f.at}`, w = (small ? 9 : 10.5) * s.length + (small ? 10 : 14);
        L.push({ k: "tag", t: "cell", x: Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, X(f.at) + side * (R + (small ? 7 : 13) + w / 2))), y: Y(d) - (size ? 8 : 4), w, h: size ? 21 : 27, r: 8, s, f: small ? 13 : 15.5, c: "is-f is-cur", g: 0.05, z: 0.6, time: 0.45, ease: "io" });
      }
      board.draw(L, instant);
      const now = Math.max(0, height(root)), count = has.size;
      program.show(["down", "new", "same", "rest"].includes(f.p) ? "add" : "rebalance");
      program.set(f.p === "down" ? (f.v < f.at ? "left" : "right") : f.p === "new" ? "new" : f.p === "up" || (f.fast && f.p === "done" && !f.turns) ? "up" : f.p === "broken" ? (f.right ? "R" : "L") : f.p === "first" ? (f.right ? "Ri" : "Li") : f.p === "single" || f.p === "second" ? (f.right ? "Ro" : "Lo") : "");
      show([[t("elements", "alkioita"), count], [t("height", "korkeus"), count ? now : "–"], [t("highest possible", "suurin mahdollinen"), count ? highest(count) : "–"], [t("rotations", "kiertoja"), f.turned]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      if (f.p === "least") return few(f.h);
      const n = size(f.root), h = Math.max(0, height(f.root));
      if (f.p === "rest") return t("The beam above a node shows the heights of its two subtrees, and goes down on the higher side. An empty subtree has the height −1.", "Solmun yläpuolella ovat sen alipuiden korkeudet, ja vaaka kallistuu korkeamman alipuun puolelle. Tyhjän alipuun korkeus on −1.");
      if (f.p === "all") {
        const low = Math.floor(Math.log2(n));
        return f.kind === "random" ? t(`After ${plural(f.turned, "rotation")}, the height is **${h}**. The lowest possible height for these numbers is ${low}.`, `Alkiot lisättiin satunnaisessa järjestyksessä. Korkeus on **${h}**, ja kiertoja tehtiin ${f.turned}. Pienin mahdollinen korkeus on ${low}.`)
          : t(`After ${plural(f.turned, "rotation")}, the height is only **${h}**, although the numbers arrived in sorted order. Without the rotations, the tree would be a chain with the height ${n - 1}.`, `Alkiot lisättiin suuruusjärjestyksessä, mutta korkeus on vain **${h}**. Kiertoja tehtiin ${f.turned}. Ilman kiertoja puu olisi ketju, jonka korkeus on ${n - 1}.`);
      }
      if (f.fast || f.p === "none yet") return f.kind === "random" ? t(`The numbers from 1 to ${ALL} arrive in random order. Wherever the rule is broken, the beam turns red, and a rotation repairs the tree.`, `Luvut 1–${ALL} lisätään satunnaisessa järjestyksessä. Kun ehto ei ole voimassa, vaaka muuttuu punaiseksi ja kierto korjaa puun.`)
        : t(`The numbers from 1 to ${ALL} arrive in sorted order, the worst case for a simple search tree. The right side becomes too high again and again, and is repaired by a rotation to the left.`, `Luvut 1–${ALL} lisätään suuruusjärjestyksessä, mikä on pahin tapaus tavalliselle binäärihakupuulle. Oikea alipuu kasvaa aina uudelleen liian korkeaksi, ja kierto korjaa puun.`);
      if (f.p === "crowd") return t(`There's only room for ${MOST} numbers in this figure.`, `Kuvaan mahtuu vain ${MOST} alkiota.`);
      return tell(f);
    }

    const T = tools(ui), field = T.text(t("Number", "Alkio"), { value: String(x), max: 2, width: 3.4, clean: (v) => v.replace(/\D/g, "") }, (v) => { x = +v; });
    function edit(out) {
      const f = player.frames[player.i], n = size(f.settled);
      if (!x) return;
      if (!out && n >= MOST) player.add([{ ...f, p: "crowd", root: f.settled, fast: false, was: null, names: null }]);
      else player.add(change(f, x, out));
    }
    T.button(t("Add", "Lisää"), () => edit(false));
    if (!FI) T.button("Remove", () => edit(true));
    T.space();
    for (const v of [9, 6]) T.button(t(`Example: add ${v}`, `Esimerkki: lisää ${v}`), () => replay(player, example(v)));
    T.button("1, 2, 3, …", () => replay(player, many("sorted")));
    T.button(t("Random order", "Satunnainen järjestys"), () => { seed++; replay(player, many("random")); });
    function view() {
      const one = tab === "tree", code = ui.head.querySelector(".code-switch");
      for (const el of [field.el.parentElement, ui.side, code]) if (el) el.style.display = one ? "" : "none";
      if (!player) return;
      replay(player, one ? example(9) : fewest());
    }

    /* The leanest trees. The tree with the height h has the one before it on its left side, and a copy of the one before
       that on its right side. The copy starts at the place where the reader has just seen it. */
    const LEAN = [{ id: "0" }, { id: "1", l: { id: "0" } }];
    const twin = (q, to) => (q ? { id: `${to}:${q.id}`, of: q.id, l: twin(q.l, to), r: twin(q.r, to) } : null);
    for (let i = 2; i < 8; i++) LEAN.push({ id: String(i), l: LEAN[i - 1], r: twin(LEAN[i - 2], i) });
    const fewest = () => LEAN.map((_, i) => ({ p: "least", h: i, turned: 0, settled: begin(), root: begin(), cols: items(begin()), ms: i < 2 ? 1700 : 2600 }));
    const BASE = small ? 208 : 258;
    // The nodes of the tree with the height i, with their places and with the side of the root on which they are.
    function lean(i) {
      const n = FEWEST[i], STEP = Math.min(small ? 38 : 62, (W - 2 * PAD) / n), R = Math.max(2.8, Math.min(small ? 12 : 17, STEP / 2 - 0.8)), top = small ? 40 : 48, DY = Math.min(small ? 46 : 58, (BASE - top) / Math.max(i, 1)), at = new Map(), links = [];
      let col = 0;
      const go = (q, d, side) => { if (!q) return; go(q.l, d + 1, d ? side : LEFT); at.set(q.id, { q, x: W / 2 + (col++ - (n - 1) / 2) * STEP, y: top + d * DY, side, high: i - d }); go(q.r, d + 1, d ? side : RIGHT); for (const c of [q.l, q.r]) if (c) links.push([q.id, c.id]); };
      go(LEAN[i], 0, "is-cur");
      return { at, links, R };
    }
    function least(f, instant) {
      const L = [], i = f.h, { at, links, R } = lean(i), old = i ? lean(i - 1).at : null, start = (id) => { const q = at.get(id).q, o = old && q.of != null ? old.get(q.of) : null; return o ? { start: [o.x, o.y] } : {}; }, bare = R > 7, slow = { time: 0.7, ease: "io" };
      for (const [a, b] of links) { const p = at.get(a), q = at.get(b); L.push({ k: `l${b}`, t: "line", ...between(p.x, p.y, q.x, q.y, R), c: q.side, ...slow, ...start(b) }); }
      for (const [id, { q, x, y }] of at) if (q.l && (bare || q.id === LEAN[i].id)) { const high = (c) => (c ? 1 + Math.max(high(c.l), high(c.r)) : -1), a = high(q.l), b = high(q.r); L.push(...(q.id === LEAN[i].id ? scales(`s${id}`, x, y - R - (small ? 13 : 16), a, b, { small }) : scales(`s${id}`, x, y - R - 7, a, b, { small, bare: true })).map((d) => ({ ...d, ...slow }))); }
      for (const [id, { x, y, side }] of at) L.push({ k: `n${id}`, t: "dot", x, y, r: R, c: `${side} ${R < 6 ? "is-f" : ""}`, g: 0, z: 0.4, ...slow, ...start(id) });
      // The numbers so far, and the sum for the new one.
      const CW = small ? 42 : 58, TX = (j) => W / 2 + (small ? 22 : 40) + (j - 3.5) * (CW + (small ? 4 : 10)), ty = H1 - (small ? 44 : 50), sy = BASE + (small ? 48 : 52);
      L.push({ k: "th", t: "text", x: TX(0) - CW / 2 - 12, y: ty + (small ? 28 : 34), a: "end", s: t("height", "korkeus"), f: small ? 11 : 13 }, { k: "tn", t: "text", x: TX(0) - CW / 2 - 12, y: ty, a: "end", s: t("nodes", "solmuja"), f: small ? 11 : 13 });
      for (let j = 0; j < LEAN.length; j++) {
        const c = j === i ? "is-ok" : i > 1 && j === i - 1 ? LEFT : i > 1 && j === i - 2 ? RIGHT : "";
        L.push({ k: `t${j}`, t: "cell", x: TX(j), y: ty, w: CW, h: small ? 28 : 34, r: 8, s: j <= i ? String(FEWEST[j]) : "", f: small ? 14 : 17, c: `is-pick ${j <= i ? c : "is-slot"}`, g: j === i ? 0.15 : 0, z: j <= i ? 0.3 : 0, say: t(`height ${j}`, `korkeus ${j}`) }, { k: `h${j}`, t: "text", x: TX(j), y: ty + (small ? 28 : 34), s: String(j), f: 12.5, c: j === i ? "is-num is-ok" : "is-num" });
      }
      if (i > 1) {
        const gap = small ? 30 : 42, parts = [["a", FEWEST[i - 1], LEFT, TX(i - 1)], ["p", "+"], ["b", FEWEST[i - 2], RIGHT, TX(i - 2)], ["q", "+"], ["c", 1, "is-cur"], ["e", "="], ["d", FEWEST[i], "is-ok"]];
        parts.forEach(([k, s, c = "", from], j) => L.push({ k: `s${k}${from ? i : ""}`, t: "text", x: W / 2 + (j - 3) * gap, y: sy, s: String(s), f: small ? 18 : 23, c: `is-num ${c || "is-strong"}`, ...(from ? { start: [from, ty], ...slow } : {}) }));
      }
      board.draw(L, instant);
      show([[t("height", "korkeus"), i], [t("fewest nodes", "vähiten solmuja"), FEWEST[i]], [t("nodes of a full tree", "täydessä puussa"), 2 ** (i + 1) - 1]]);
      ui.setCaption(few(i));
    }
    function few(i) {
      const [n, a, b] = [FEWEST[i], FEWEST[i - 1], FEWEST[i - 2]];
      return !i ? t("A tree with the height 0 is a single node, so f(0) = **1**.", "Puussa, jonka korkeus on 0, on yksi solmu, joten f(0) = **1**.")
        : i === 1 ? t("The height 1 takes one more node. Since the other side can stay empty, f(1) = **2**.", "Kun korkeus on 1, tarvitaan vähintään kaksi solmua. Toinen alipuu voi olla tyhjä, joten f(1) = **2**.")
          : i < LEAN.length - 1 ? t(`For the height ${i}, one side must have the height ${i - 1}. By the rule, the other side then has at least the height ${i - 2}. Together with the root, this makes ${a} + ${b} + 1 = **${n}** nodes.`, `Kun korkeus on ${i}, toisen alipuun korkeus on ${i - 1}, ja ehdon vuoksi toisen korkeus on ainakin ${i - 2}. Juuren kanssa solmuja on ${a} + ${b} + 1 = **${n}**.`)
            : t(`The height ${i - 2} takes at least ${b} nodes, and the height ${i} at least **${n}**. Whenever the height grows by 2, this number more than doubles, so a tree with n nodes has at most the height 2 log₂ n.`, `Kun korkeus on ${i - 2}, solmuja on vähintään ${b}, ja kun korkeus on ${i}, niitä on vähintään **${n}**. Määrä yli kaksinkertaistuu aina, kun korkeus kasvaa kahdella, joten korkeus on enintään 2 log₂ n.`);
    }
    board.pick((key) => { if (tab === "least" && /^t\d$/.test(key)) swap(player, fewest(), +key.slice(1)); });
    player = story(fig, example(9), draw, 1100, say);
    player.playWhenVisible();
  }

  register("avl", (fig, { mode }) => {
    if (mode === "balance") balance(fig);
    else if (mode === "playground") playground(fig);
    else if (/^e\d$/.test(mode)) example(fig, mode);
    else rotation(fig, mode);
  });

  /* ------------------------------------------- trees that know their sizes */
  /* The way of find_by_index through a tree, and the same way for the opposite question. The nodes and the cells that are
     ruled out become pale together, and the index then counts from the first cell that is left. */
  const BY_INDEX = {
    cpp: {
      find: `
int find_by_index(const Node* node, int k) {
    int smaller = size(node->left);  §look
    if (k < smaller) {  §left
        return find_by_index(node->left.get(), k);  §left
    }
    if (k > smaller) {  §right
        return find_by_index(node->right.get(), k - smaller - 1);  §cut
    }
    return node->value;  §hit
}`,
      update: `
void update(Node& node) {
    node.height = std::max(height(node.left), height(node.right)) + 1;
    node.size = size(node.left) + size(node.right) + 1;  §size
}`,
    },
    python: {
      find: `
def find_by_index(node, k):
    smaller = size(node.left)  §look
    if k < smaller:  §left
        return find_by_index(node.left, k)  §left
    if k > smaller:  §right
        return find_by_index(node.right, k - smaller - 1)  §cut
    return node.value  §hit`,
      update: `
def update(node):
    node.height = max(height(node.left), height(node.right)) + 1
    node.size = size(node.left) + size(node.right) + 1  §size`,
    },
  };

  register("tree-sizes", (fig) => {
    const small = narrow(fig), W = small ? 420 : 800, PAD = small ? 6 : 26, ROW = small ? 262 : 316, MOST = 20, LIST = [17, 23, 28, 31, 36, 40, 44, 49, 53, 57, 62, 68, 71, 75, 80];
    const ui = frame(fig, { title: "The element at the index k", split: true }), board = new Board(ui, W, ROW + (small ? 94 : 106), { min: 0 }), show = facts(ui.stage), program = new Program(ui, BY_INDEX);
    const full = (list) => { if (!list.length) return null; const m = list.length >> 1; return note({ v: list[m], l: full(list.slice(0, m)), r: full(list.slice(m + 1)) }); };
    let player = null, k = 9, x = 50;

    // The steps of find_by_index. The rest of the list goes from `lo` to `hi`, and k counts from `lo`.
    function find(root, start) {
      const base = { job: "find", root, start, settled: root }, F = [{ ...base, p: "rest", k: start, lo: 0, hi: root.n - 1, seen: [], hold: 1.8 }];
      for (let q = root, k = start, lo = 0, hi = root.n - 1, seen = []; ;) {
        const smaller = N(q.l), f = { ...base, at: q.v, k, smaller, lo, hi, seen: (seen = [...seen, [q.v, `k = ${k}`]]) };
        F.push({ ...f, p: k < smaller ? "left" : k > smaller ? "right" : "hit" });
        if (k === smaller) return F;
        if (k < smaller) { hi = lo + smaller - 1; q = q.l; continue; }
        k -= smaller + 1; lo += smaller + 1;
        F.push({ ...f, p: "cut", k, lo });
        q = q.r;
      }
    }
    // The other direction: how many elements are smaller than v? `sum` has the numbers that are added.
    function rank(root, v) {
      const base = { job: "rank", root, v, settled: root, lo: 0, hi: root.n - 1 }, F = [];
      let sum = [], seen = [];
      for (const q of way(root, v)) {
        const smaller = N(q.l), plus = q.v < v ? [smaller, 1] : q.v === v ? [smaller] : [];
        sum = [...sum, ...plus]; seen = [...seen, [q.v, plus.length ? `+ ${plus.join(" + ")}` : "+ 0"]];
        F.push({ ...base, p: q.v < v ? "more" : q.v > v ? "none" : "sum", at: q.v, smaller, sum, seen, count: sum.reduce((a, b) => a + b, 0) });
      }
      return F;
    }
    // A new number. Only the nodes on its way get a new size.
    function add(root, v) {
      const all = visit(root, v), last = all[all.length - 1];
      let changed = 0;
      return all.map((f) => ({ ...f, changed: (changed += f.p === "up" || f.p === "broken" ? 1 : 0), job: "add", settled: last.root, lo: 0, hi: last.root.n - 1, x: v, ms: { down: 650, up: 1000, new: 1500, done: 1200 }[f.p] || 1500 }));
    }

    function draw(f, instant) {
      const L = [], { root, job, p, lo, hi } = f, all = walk(root), list = items(root), cols = job === "add" ? [...new Set([...list, f.x])].sort((a, b) => a - b) : list, n = cols.length, i = (v) => cols.indexOf(v);
      const STEP = Math.min(small ? 27 : 50, (W - 2 * PAD) / n), X = (j) => W / 2 + (j - (n - 1) / 2) * STEP, R = Math.min(small ? 12.2 : 17.5, STEP / 2 - (small ? 0.8 : 3)), CELL = Math.min(small ? 24 : 38, STEP - (small ? 3 : 6)), F = small ? (R < 11 ? 11 : 12.5) : R < 16 ? 14 : 16, UP = small ? 11 : 14;
      const TOP = R + UP + (small ? 14 : 16), DY = Math.min(small ? 56 : 64, (ROW - CELL / 2 - (small ? 34 : 42) - R - TOP) / Math.max(3, height(root), height(f.settled))), Y = (d) => TOP + d * DY, seen = new Map(f.seen && job !== "add" ? f.seen : []);
      const now = all.find((q) => q.v === f.at), looking = job === "find" && ["left", "right", "hit"].includes(p), side = looking && now.q.l ? new Set(items(now.q.l)) : new Set();
      // In the opposite direction: the elements that are counted already.
      const counted = (v) => job === "rank" && (v < f.at ? v < f.v || p === "sum" : v === f.at && p === "more") && (p !== "none" || !items(now.q).includes(v));
      const pale = (v) => job === "find" ? !(i(v) >= lo && i(v) <= hi) && !seen.has(v) : false;
      const tone = (v) => (job === "add" ? (v === f.x && p !== "down" ? "is-ok" : p === "broken" && v === f.names.x ? "is-bad" : v === f.at ? "is-cur" : "") : p === "hit" && v === f.at ? "is-ok" : job === "rank" && v === f.v ? "is-ok" : v === f.at && p !== "rest" ? "is-cur" : side.has(v) || counted(v) ? LEFT : seen.has(v) ? "is-cur" : "");
      const on = (a, b) => (job === "add" ? !f.turns && f.seen.includes(a) && (f.seen.includes(b) || b === f.x) : seen.has(a) && seen.has(b));
      for (const { v, depth: d } of all) L.push({ k: `h${v}`, t: "line", x: X(i(v)), y: Y(d) + R + 2, x2: X(i(v)), y2: ROW - CELL / 2 - 2, c: "is-hair", o: pale(v) || (job === "find" && !(i(v) >= lo && i(v) <= hi)) ? 0.25 : 0.7 });
      for (const { v, depth: d, up } of all) if (up) L.push({ k: `l${v}`, t: "line", ...between(X(i(up.v)), Y(d - 1), X(i(v)), Y(d), R), c: on(up.v, v) ? "is-cur is-bold" : side.has(v) && side.has(up.v) ? LEFT : "", g: on(up.v, v) ? 0.1 : 0, o: pale(v) ? 0.25 : 1 });
      for (const { q, v, depth: d, up } of all) {
        const px = X(i(v)), y = Y(d) - R - UP, c = tone(v), lit = looking && now.q.l === q, was = job === "add" && p === "up" && v === f.at, w = small ? 19 : 25;
        L.push({ k: `n${v}`, t: "dot", x: px, y: Y(d), r: R, s: String(v), f: F, c: `is-pick ${c}`, o: pale(v) ? 0.28 : 1, g: v === f.at && p !== "rest" ? 0.2 : 0, z: 0.4, say: `node ${v}`, ...(p === "new" && v === f.x ? { start: [X(i(up ? up.v : v)), Y(d - 1)] } : {}) });
        L.push({ k: `s${v}`, t: "cell", x: px, y, w, h: small ? 16 : 20, r: 6, s: String(q.n), f: small ? 12 : 13.5, c: `is-num ${lit ? `${LEFT} is-f` : was ? "is-ok is-f" : "is-thin"}`, o: pale(v) ? 0.28 : 1, g: lit || was ? 0.2 : 0, z: 0.2 });
        if (seen.has(v)) {      // beside the size, or below the node if there is no room at the edge of the board
          const left = up && v < up.v, text = seen.get(v), tw = text.length * (small ? 7 : 8) + 12, kx = px + (left ? -1 : 1) * (w / 2 + tw / 2 + 3), out = kx - tw / 2 < 2 || kx + tw / 2 > W - 2;
          L.push({ k: `k${v}`, t: "cell", x: out ? Math.max(tw / 2 + 2, Math.min(W - tw / 2 - 2, px)) : kx, y: out ? Y(d) + R + UP : y, w: tw, h: small ? 16 : 20, r: 6, s: text, f: small ? 11.5 : 13, c: `is-num is-f ${p === "hit" && v === f.at ? "is-ok" : "is-cur"}`, g: 0, z: 0.4 }); }
      }
      if (job !== "add" && p !== "rest" && now) L.push({ k: "ring", t: "dot", x: X(i(f.at)), y: Y(now.depth), r: R + 4, c: `is-ring ${tone(f.at) || "is-cur"}`, g: 0.24, time: 0.5, ease: "io" });
      // The list, and the part of it that is the left subtree.
      if (side.size) {
        const a = X(lo) - CELL / 2, b = X(lo + side.size - 1) + CELL / 2, s = plural(side.size, "element"), tw = s.length * (small ? 6.4 : 7.4) + 14, y = ROW - CELL / 2 - 7, mid = Math.max(tw / 2 + 2, (a + b) / 2);
        L.push({ k: "b1", t: "line", x: a, y, x2: b, y2: y, c: `${LEFT} is-bold` }, { k: "b2", t: "line", x: a, y, x2: a, y2: y + 5, c: `${LEFT} is-bold` }, { k: "b3", t: "line", x: b, y, x2: b, y2: y + 5, c: `${LEFT} is-bold` }, { k: "bt", t: "cell", x: mid, y: y - (small ? 12 : 14), w: tw, h: small ? 17 : 20, r: 6, s, f: small ? 11.5 : 13, c: `${LEFT} is-thin`, g: 0, z: 0.2 });
      }
      cols.forEach((v, j) => {
        const there = list.includes(v), out = job === "find" && !(j >= lo && j <= hi);
        L.push({ k: `c${v}`, t: "cell", x: X(j), y: ROW, w: CELL, h: small ? 26 : 34, r: small ? 6 : 8, s: String(v), f: F, c: there ? `is-pick ${tone(v)}` : "is-ghost", o: out ? 0.3 : 1, g: 0, z: 0.3, say: `index ${j}` }, { k: `i${j}`, t: "text", x: X(j), y: ROW + (small ? 23 : 29), s: String(j), f: 12, c: "is-tick", o: out ? 0.6 : 1 });
      });
      const y2 = ROW + (small ? 43 : 53), y3 = y2 + (small ? 34 : 38), goal = lo + f.k;
      if (job === "find") {
        // The indexes of the rest. They come from the row above and begin at the first cell that is left.
        if (lo) for (let j = 0; j <= hi - lo; j++) L.push({ k: `j${j}`, t: "text", x: X(lo + j), y: y2, s: String(j), f: 12.5, c: `is-num ${j === f.k ? (p === "hit" ? "is-ok" : "is-cur") : ""}`, start: [X(j), ROW + 29], time: 0.7, ease: "io" });
        const from = lo ? y2 + 10 : ROW + (small ? 33 : 39);
        L.push({ k: "pa", t: "line", x: X(goal), y: from + 18, x2: X(goal), y2: from, head: 8, c: p === "hit" ? "is-ok" : "is-cur" }, { k: "pn", t: "text", x: X(goal), y: from + 29, s: `k = ${f.k}`, f: 14, c: `is-num ${p === "hit" ? "is-ok" : "is-cur"}` });
      }
      if (job === "rank") L.push({ k: "sum", t: "text", x: W / 2, y: y3 - 6, s: `${f.sum.length ? f.sum.join(" + ") : "0"}${f.sum.length > 1 ? ` = ${f.count}` : ""}`, f: small ? 17 : 21, c: `is-num ${p === "sum" ? "is-ok" : "is-strong"}` });
      board.draw(L, instant);
      program.show(job === "add" ? "update" : "find");
      program.set(job === "find" ? { rest: "", left: "left", right: "right", cut: "cut", hit: "hit" }[p] : job === "add" && p !== "down" && p !== "same" && p !== "new" && p !== "broken" ? "size" : "");
      show(job === "find" ? [["elements left", hi - lo + 1], ["k", f.k], ["nodes visited", seen.size]] : job === "rank" ? [["elements", n], [`smaller than ${f.v}`, p === "sum" ? f.count : `${f.count} so far`], ["nodes visited", seen.size]] : [["elements", list.length], ["height", H(root)], ["sizes that changed", f.changed || 0]]);
      ui.setCaption(say(f));
    }
    function say(f) {
      const { p, at, smaller: s, k, lo } = f, els = (m) => plural(m, "element");
      if (f.job === "find") {
        if (p === "rest") return `The small number above a node is the size of its subtree. We're looking for the element at the index **${f.start}**.`;
        const left = s ? `The left subtree of ${at} has ${els(s)}` : `${at} has no left subtree`;
        if (p === "right") return `${left}. Since ${k} > ${s}, the answer is on the right side.`;
        if (p === "left") return `${left}. Since ${k} < ${s}, the answer is one of them, and the index stays the same.`;
        if (p === "cut") return `Without ${s ? `${s === 1 ? "this element" : `these ${s} elements`} and ${at} itself` : `the ${at}`}, the answer has the index ${k + s + 1} − ${s} − 1 = **${k}**.`;
        return `${left}, and k is also ${k}. This makes **${at}** the answer.${lo ? ` In the whole list, its index is ${f.start}.` : ""}`;
      }
      if (f.job === "rank") {
        if (p === "more") return `Since ${f.v} is larger than ${at}, the ${at} and its left subtree come before it. We add ${s} + 1.`;
        if (p === "none") return `${f.v} is smaller than ${at}, so we go to the left without adding anything.`;
        return `${s ? `We also add the ${s === 1 ? "one element" : `${s} elements`} in the left subtree of ${at}` : `${at} has no left subtree`}. In total, **${els(f.count)}** ${f.count === 1 ? "is" : "are"} smaller than ${at}, and this number is its index.`;
      }
      if (p === "same") return `The tree already contains the ${f.x}, so nothing changes.`;
      if (p === "full") return `There's only room for ${MOST} numbers in this figure.`;
      if (p === "down") return `The ${f.x} goes down to its free place, as in every search tree.`;
      if (p === "new") return `The ${f.x} is a subtree with the size 1. On the way back to the root, the sizes above it are calculated again.`;
      if (p === "up") return `The size of a node is the sum of the sizes on its two sides, plus 1 for the node itself.`;
      if (p === "broken") return `At ${at}, the heights of the two sides differ by 2, so a rotation follows.`;
      if (p === "done") return "Only the sizes on this path have changed, and all of the others are still right.";
      return "A rotation also has to calculate the sizes of the nodes whose children have changed.";
    }

    const T = tools(ui), slider = T.slider("Index k", { min: 0, max: LIST.length - 1, value: k }, (v) => { k = v; swap(player, find(player.frames[player.i].settled, k)); });
    T.text("Number", { value: String(x), max: 2, width: 3.4, clean: (v) => v.replace(/\D/g, "") }, (v) => { x = +v; });
    T.button("Add", () => {
      const f = player.frames[player.i], root = f.settled;
      if (!x) return;
      if (root.n >= MOST && !items(root).includes(x)) { player.add([{ ...f, job: "add", p: "full", root, x: items(root)[0], seen: [], at: null, hold: 2 }]); return; }
      const F = add(root, x);
      slider.input.max = N(F[F.length - 1].settled) - 1;
      player.add(F);
    });
    T.button("Start again", () => { k = 9; slider.input.max = LIST.length - 1; slider.set(k); replay(player, find(full(LIST), k)); });
    player = story(fig, find(full(LIST), k), draw, 1900, say);
    board.pick((key) => {
      const root = player.frames[player.i].settled, v = +key.slice(1);
      if (key[0] === "c") { k = items(root).indexOf(v); slider.set(k); replay(player, find(root, k)); }
      if (key[0] === "n") replay(player, rank(root, v));
    });
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ treaps */
  /* A letter is a point: its horizontal place is its place in the text, and its height is its random priority. The tree is
     only a picture of the points, so `cut` and `join` never move a point up or down. They are split and merge of the
     chapter. A node is { i, p, l, r, n } with the number i of its letter in the first text, and `path` gets the visited nodes. */
  const knit = (q, l, r) => ({ i: q.i, p: q.p, l, r, n: N(l) + N(r) + 1 });
  function cut(q, k, path) {
    if (!q) return [null, null];
    path.push(q);
    const s = N(q.l);
    if (k <= s) { const [a, b] = cut(q.l, k, path); return [a, knit(q, b, q.r)]; }
    const [a, b] = cut(q.r, k - s - 1, path);
    return [knit(q, q.l, a), b];
  }
  function join(a, b, path) {
    if (!a || !b) return a || b;
    if (a.p > b.p) { path.push(a); return knit(a, a.l, join(a.r, b, path)); }
    path.push(b);
    return knit(b, join(a, b.l, path), b.r);
  }
  // The nodes from the left to the right, with their depths and parents.
  function flat(root) { const out = [], go = (q, depth, up) => { if (q) { go(q.l, depth + 1, q); out.push({ q, i: q.i, depth, up }); go(q.r, depth + 1, q); } }; go(root, 0, null); return out; }
  const sown = (n, seed) => { const r = rng(seed); let root = null; for (let i = 0; i < n; i++) root = join(root, { i, p: r(), l: null, r: null, n: 1 }, []); return root; };

  const CUT_JOIN = {
    cpp: {
      split: `
std::pair<Tree, Tree> split(Tree node, int k) {
    if (node == nullptr) {
        return {nullptr, nullptr};
    }
    if (k <= size(node->left)) {  §left
        auto [first, second] = split(std::move(node->left), k);  §left
        node->left = std::move(second);  §back
        update(*node);  §back
        return {std::move(first), std::move(node)};  §back
    } else {  §right
        auto [first, second] = split(std::move(node->right), k - size(node->left) - 1);  §right
        node->right = std::move(first);  §back
        update(*node);  §back
        return {std::move(node), std::move(second)};  §back
    }
}`,
      merge: `
Tree merge(Tree a, Tree b) {
    if (a == nullptr) {
        return b;
    }
    if (b == nullptr) {
        return a;
    }
    if (a->priority > b->priority) {  §a
        a->right = merge(std::move(a->right), std::move(b));  §a,back
        update(*a);  §back
        return a;  §back
    } else {  §b
        b->left = merge(std::move(a), std::move(b->left));  §b,back
        update(*b);  §back
        return b;  §back
    }
}`,
    },
    python: {
      split: `
def split(node, k):
    if node is None:
        return None, None
    if k <= size(node.left):  §left
        first, second = split(node.left, k)  §left
        node.left = second  §back
        update(node)  §back
        return first, node  §back
    else:  §right
        first, second = split(node.right, k - size(node.left) - 1)  §right
        node.right = first  §back
        update(node)  §back
        return node, second  §back`,
      merge: `
def merge(a, b):
    if a is None:
        return b
    if b is None:
        return a
    if a.priority > b.priority:  §a
        a.right = merge(a.right, b)  §a,back
        update(a)  §back
        return a  §back
    else:  §b
        b.left = merge(a, b.left)  §b,back
        update(b)  §back
        return b  §back`,
    },
  };

  register("treap", (fig) => {
    const small = narrow(fig), W = small ? 420 : 800, TOP = small ? 32 : 36, BASE = small ? 226 : 272, ROW = BASE + (small ? 42 : 50), H1 = ROW + (small ? 48 : 54), TEXT = "dogs chase cats", BIG = 2000;
    const WORD = (i) => (i < 4 ? "is-c0" : i < 11 ? "is-c3" : "is-c6"), SPACE = "␣", GAP = 0.8;
    const ui = frame(fig, { title: "Moving a part of a text", split: true, tabs: [["text", "15 letters"], ["big", "2,000 letters"]], tab: "text", onTab(key) { tab = key; view(); } });
    const board = new Board(ui, W, H1, { min: 0 }), show = facts(ui.stage), program = new Program(ui, CUT_JOIN);
    const TONES = range(32, (i) => ramp(i / 31)), X0 = small ? 13 : 30, X1 = W - X0;
    const lines = new Lines(board, TONES.map((c) => [`color-mix(in srgb, ${c} 48%, var(--fig))`, 1.1]), { fade: 0.02 }), points = new Points(board, [X0, TOP, X1 - X0, BASE - TOP], { palette: TONES, size: 1, arc: 0 });
    let tab = "text", player = null, part = [11, 15], wide = [800, 1100], drawn = null;
    const letters = (root) => flat(root).map((q) => (q.i < TEXT.length ? TEXT[q.i] : "")).join("");

    /* The steps that take the part from a to b out of the text and put the three parts together in a new order. Each step
       has the trees that exist at this moment (`parts`), from the left to the right. */
    function move(root, a, b, order, before = 0) {
      const F = [], n = root.n;
      let seen = before, parts = [root];
      function split(j, k, name) {
        const tree = parts[j], path = [], [x, y] = cut(tree, k, path), off = parts.slice(0, j).reduce((s, q) => s + q.n, 0);
        const left = new Set(flat(x).map((q) => q.i));
        path.forEach((q, s) => { seen++; F.push({ p: "cut", parts, k: off + k, name, path: path.slice(0, s + 1).map((u) => u.i), left, at: q.i, seen, code: "split", mark: left.has(q.i) ? "right" : "left", ms: s ? 620 : 1300 }); });
        const old = parts;
        parts = [...parts.slice(0, j), x, y, ...parts.slice(j + 1)];
        F.push({ p: "apart", parts, old, path: path.map((u) => u.i), k: off + k, seen, code: "split", mark: "back", ms: 1700 });
      }
      if (b < n) split(0, b, a > 0 ? "first" : "only");
      if (a > 0) split(0, a, b < n ? "second" : "only");
      const all = b < n && a > 0 ? parts : a > 0 ? [parts[0], parts[1], null] : [null, parts[0], parts[1] || null];
      parts = order.map((j) => all[j]).filter(Boolean);
      F.push({ p: "order", parts, path: [], seen, code: "merge", mark: "", ms: 1500 });
      while (parts.length > 1) {
        const path = [], one = join(parts[0], parts[1], path), first = new Set(flat(parts[0]).map((q) => q.i));
        path.forEach((q, s) => { seen++; F.push({ p: "touch", parts, path: path.slice(0, s + 1).map((u) => u.i), at: q.i, seen, code: "merge", mark: first.has(q.i) ? "a" : "b", ms: s ? 620 : 1300 }); });
        const old = parts;
        parts = [one, ...parts.slice(2)];
        F.push({ p: "joined", parts, old, path: path.map((u) => u.i), seen, code: "merge", mark: "back", ms: 1500 });
      }
      F.push({ p: "done", parts, path: [], seen, visited: seen - before, code: "merge", mark: "", ms: 1800 });
      return F.map((f) => ({ ...f, settled: parts[0] }));
    }
    // The first film: the points, the tree that grows from the highest one, and the example of the chapter.
    function example() {
      const root = sown(TEXT.length, 18396), h = height(root), base = { parts: [root], path: [], seen: 0, code: "split", mark: "", settled: root };
      return [{ ...base, p: "points", upto: -1, ms: 2600 }, ...range(h + 1, (d) => ({ ...base, p: "grow", upto: d, ms: d ? 900 : 1700 })), { ...base, p: "tree", ms: 2200 }, ...move(root, 4, 11, [2, 1, 0])];
    }

    function draw(f, instant) {
      if (f.view === "big") { large(f, instant); return; }
      if (drawn) { drawn = null; lines.set({ ends: [], kind: [] }); points.clear(); }
      const L = [], { parts, p, path } = f, n = parts.reduce((s, q) => s + q.n, 0), STEP = Math.min(50, (X1 - X0) / (n + 2 * GAP)), R = Math.min(small ? 12 : 17, STEP / 2 - 0.6), wideAll = n + (parts.length - 1) * GAP, at = new Map(), all = [];
      let col = 0;
      for (const root of parts) { for (const q of flat(root)) { at.set(q.i, [W / 2 + (col++ - (wideAll - 1) / 2) * STEP, TOP + (1 - q.q.p) * (BASE - TOP)]); all.push(q); } col += GAP; }
      const on = new Set(path), ups = (list) => new Map(list.flatMap((root) => flat(root).map((q) => [q.i, q.up ? q.up.i : null]))), old = f.old ? ups(f.old) : null, upto = f.upto ?? Infinity, hot = p === "cut" || p === "touch";
      if (!small) L.push({ k: "hi", t: "text", x: 6, y: 13, a: "start", s: "higher priority ↑", f: 12.5 }); else L.push({ k: "hi", t: "text", x: 4, y: 11, a: "start", s: "priority ↑", f: 11 });
      for (const { i, depth } of all) L.push({ k: `h${i}`, t: "line", x: at.get(i)[0], y: at.get(i)[1] + R + 2, x2: at.get(i)[0], y2: ROW - (small ? 15 : 19), c: p === "grow" && depth < upto ? "is-dash" : "is-hair", o: p === "grow" && depth < upto ? 0.8 : 0.6 });
      for (const { i, up, depth } of all) {
        if (!up || depth > upto) continue;
        const [x, y] = at.get(up.i), [x2, y2] = at.get(i), both = on.has(i) && on.has(up.i), cross = p === "cut" && both && f.left.has(i) !== f.left.has(up.i), fresh = old && old.get(i) !== up.i;
        L.push({ k: `l${i}`, t: "line", ...between(x, y, x2, y2, R), c: fresh ? "is-ok is-bold" : cross ? "is-bad is-bold is-dash" : hot && both && p === "cut" ? "is-cur is-bold" : "", g: fresh ? 0.12 : 0, time: 0.7, ease: "io" });
      }
      for (const { i, depth } of all) {
        const [x, y] = at.get(i), s = TEXT[i] === " " ? SPACE : TEXT[i];
        L.push({ k: `n${i}`, t: "dot", x, y, r: R, s, f: small ? 13.5 : 17, c: `${WORD(i)} ${on.has(i) ? "is-f" : ""}`, g: f.at === i && hot ? 0.28 : 0, z: 0.4, o: p === "grow" && depth > upto + 1 ? 0.55 : 1, time: 0.7, ease: "io" });
        L.push({ k: `c${i}`, t: "cell", x, y: ROW, w: Math.min(small ? 24 : 38, STEP - 3), h: small ? 26 : 34, r: small ? 6 : 8, s, f: small ? 13.5 : 17, c: WORD(i), g: 0, z: 0.3, time: 0.7, ease: "io" });
      }
      if (f.at != null && hot) L.push({ k: "ring", t: "dot", x: at.get(f.at)[0], y: at.get(f.at)[1], r: R + 4, c: "is-ring is-cur", g: 0.24, time: 0.4, ease: "io" });
      if (p === "cut") {      // the line of the cut, between two letters
        const row = all.map((q) => at.get(q.i)[0]), x = (row[f.k - 1] + row[f.k]) / 2;
        L.push({ k: "cut", t: "line", x, y: 4, x2: x, y2: ROW + 24, c: "is-cur is-bold is-hl", g: 0.25, start: [x, 4] });
      }
      if (parts.length === 1 && !hot && (p === "done" || p === "tree")) L.push(...handles(part, (j) => W / 2 + (j - n / 2) * STEP));
      board.draw(L, instant);
      program.show(f.code);
      program.set(f.mark);
      show([["letters", n], ["trees", parts.length], ["nodes visited", f.seen], ["height", Math.max(...parts.map(height))]]);
      ui.setCaption(say(f));
    }
    // The part that the reader has chosen, with a handle at each end.
    function handles([a, b], X) {
      const y = ROW + (small ? 32 : 37), one = (k, j, name) => [{ k: `${k}l`, t: "line", x: X(j), y: ROW - (small ? 17 : 22), x2: X(j), y2: y - 8, c: "is-cur is-bold" }, { k, t: "cell", x: X(j), y, w: small ? 20 : 18, h: small ? 22 : 20, r: 7, s: "", c: "is-grab is-cur is-f", g: 0.1, z: 0.6, say: `${name} of the part, at ${j}` }];
      return [{ k: "band", t: "area", x: X(a), y: ROW - (small ? 17 : 22), w: X(b) - X(a), h: small ? 34 : 44, r: 8, c: "is-cur" }, { k: "hold", t: "line", x: X(a) + 9, y, x2: X(b) - 9, y2: y, c: "is-cur" }, ...one("ha", a, "start"), ...one("hb", b, "end")];
    }
    function say(f) {
      const { p } = f;
      if (f.view === "big") return p === "points" ? "These are 2,000 letters with their random priorities, and the colour shows the place in the original text. At the top, where the links are long, the scale is stretched."
        : p === "cut" ? "Two cuts take the part out of the tree. `split` only visits the nodes on the two paths."
        : p === "fly" ? "The parts change places, while every letter stays at the same height."
        : f.moves ? `This move visited **${f.count}** of the 2,000 nodes. All of the other links are the same as before, and with the height ${look(f.root).tall}, the tree is still low.`
        : `The tree has the height **${look(f.root).tall}**. Choose a part with the two handles, and move it to another place.`;
      if (p === "points") return "Every letter has a random **priority**, which is its height in the picture. From left to right, the letters are in the order of the text.";
      if (p === "grow") return "The highest letter is the root, and divides the others into a left and a right side. On each side, the highest letter is a child of the root, and the same thing happens again below it.";
      if (p === "tree") return "There's only **one tree** that fits these letters and priorities. We can now move parts of the text to other places.";
      if (p === "cut") return f.name === "second" ? `The second cut is after ${plural(f.k, "letter")}, and \`split\` goes down along it in the same way.` : `The ${f.name === "first" ? "first " : ""}cut is after ${plural(f.k, "letter")}. \`split\` goes down along it, and at every node, one of the two sides can stay as it is.`;
      if (p === "apart") return "Only the links that crossed the cut have changed. Since all letters **stay at the same height**, both parts are still treaps.";
      if (p === "order") return "The parts move to their new places, but none of the letters goes up or down.";
      if (p === "touch") return "`merge` goes down between the two trees. At every step, the higher one of the two roots becomes the next node.";
      if (p === "joined") return "The two trees are one treap again, and only the links between the visited nodes could change.";
      if (p === "same") return "The part is already there, so nothing changes.";
      return `The text is now “**${letters(f.settled)}**”. All of the cuts and joins together visited ${plural(f.visited, "node")}.`;
    }

    /* The same with 2,000 letters. The points fly, and then the lines of the new tree grow from the top. */
    const SLICES = small ? 42 : 80;
    // The highest letters have the longest links, so they get more room. The order from the top to the bottom is still the one of the priorities.
    const high = (p) => (1 - p) ** 0.32;
    function scan(root) {
      const n = root.n, x = new Array(n), y = new Array(n), tone = new Array(n), row = flat(root), place = new Map(row.map((q, j) => [q.i, j])), px = (i) => X0 + ((place.get(i) + 0.5) / n) * (X1 - X0), py = (p) => TOP + high(p) * (BASE - TOP);
      const ends = [], kind = [], from = [], to = [], tall = Math.max(...row.map((q) => q.depth));
      row.forEach(({ q, i, depth, up }, j) => {
        x[i] = (j + 0.5) / n; y[i] = high(q.p); tone[i] = Math.round((31 * i) / (n - 1));
        if (up) { ends.push(px(up.i), py(up.p), px(i), py(q.p)); kind.push(tone[i]); from.push((depth - 1) / tall); to.push(depth / tall); }
      });
      const slices = range(SLICES, (s) => { const part = row.slice(Math.floor((s * n) / SLICES), Math.floor(((s + 1) * n) / SLICES)); return part.reduce((m, q) => m + q.i, 0) / part.length / (n - 1); });
      return { n, x, y, tone, ends, kind, from, to, tall, slices, px, py };
    }
    const seenAt = new WeakMap(), look = (root) => { if (!seenAt.has(root)) seenAt.set(root, scan(root)); return seenAt.get(root); };
    function shift(root, a, b, order, moves) {
      const n = root.n, one = [], two = [], down = [], [l, c] = cut(root, b, one), [x, m] = cut(l, a, two), parts = order.map((j) => [x, m, c][j]).filter(Boolean);
      let to = parts[0];
      for (const q of parts.slice(1)) to = join(to, q, down);
      const visits = one.length + two.length, count = visits + down.length, base = { view: "big", settled: to, moves, count: visits };
      return [{ ...base, p: "cut", root, a, b, path: [...new Set([...one, ...two].map((q) => q.i))], ms: 1300 }, { ...base, p: "fly", root: to, path: [], ms: 1250 }, { ...base, p: "join", root: to, count, path: [...new Set(down.map((q) => q.i))], ms: 1600 }].filter((f) => f.p !== "cut" || a > 0 || b < n);
    }
    const sea = () => { const root = sown(BIG, 5), base = { view: "big", root, settled: root, moves: 0, path: [], count: 0 }; return [{ ...base, p: "points", ms: 1500 }, { ...base, p: "join", ms: 2000 }]; };
    function large(f, instant) {
      const L = [], q = look(f.root), lit = new Set(f.path), bare = f.p === "points" || f.p === "fly";
      if (small) L.push({ k: "hi", t: "text", x: 4, y: 11, a: "start", s: "priority ↑", f: 11 }); else L.push({ k: "hi", t: "text", x: 6, y: 13, a: "start", s: "higher priority ↑", f: 12.5 });
      q.slices.forEach((v, j) => { const w = (X1 - X0) / SLICES; L.push({ k: `s${j}`, t: "cell", x: X0 + (j + 0.5) * w, y: ROW, w: w - 1, h: small ? 26 : 34, r: 2, c: "", v, g: 0, z: 0 }); });
      if (f.path.length) for (const { i, q: u, up } of flat(f.root)) if (lit.has(i)) { if (up && lit.has(up.i)) L.push({ k: `l${i}`, t: "line", x: q.px(up.i), y: q.py(up.p), x2: q.px(i), y2: q.py(u.p), c: f.p === "cut" ? "is-cur is-bold" : "is-ok is-bold", g: 0.1 }); L.push({ k: `n${i}`, t: "dot", x: q.px(i), y: q.py(u.p), r: small ? 3.2 : 4, c: `${f.p === "cut" ? "is-cur" : "is-ok"} is-f`, g: 0.1 }); }
      const X = (j) => X0 + (j / q.n) * (X1 - X0);
      if (f.p === "cut") for (const [k, j] of [["ca", f.a], ["cb", f.b]]) if (j > 0 && j < q.n) L.push({ k, t: "line", x: X(j), y: 4, x2: X(j), y2: ROW + 22, c: "is-cur is-bold is-hl", g: 0.25, start: [X(j), 4] });
      if (f.p === "join") L.push(...handles(wide, X));
      board.draw(L, instant);
      if (drawn !== f.root) points.set({ x: q.x, y: q.y, c: q.tone, size: q.x.map(() => (small ? 2.6 : 3.2)) }, { time: 1.1, instant: instant || !drawn });
      board.clock(bare ? 0 : 1);
      if (bare) lines.set({ ends: [], kind: [] });
      else if (!drawn || drawn !== f.root || drawn.bare) { board.clock(0); lines.set({ ends: q.ends.slice(), kind: q.kind.slice(), from: q.from.slice(), to: q.to.slice() }); board.clock(1, instant ? 0 : 1.2); }
      drawn = f.root; drawn.bare = bare;
      show([["letters", comma(q.n)], ["nodes visited", f.count], ["height", q.tall], ["moves", f.moves]]);
      ui.setCaption(say(f));
    }

    // The two handles, for both views.
    function pull(key, x, y, phase) {
      const f = player.frames[player.i], big = tab === "big", n = f.settled.n, STEP = big ? (X1 - X0) / n : Math.min(50, (X1 - X0) / (n + 2 * GAP)), sel = big ? wide : part, at = Math.round((x - W / 2) / STEP + n / 2), few = big ? 20 : 1;
      if (key === "ha") sel[0] = Math.max(0, Math.min(sel[1] - few, at)); else sel[1] = Math.min(n, Math.max(sel[0] + few, at));
      if (phase !== "end") player.pause();
      draw(f, true);
    }
    function send(front) {
      const f = player.frames[player.i], root = f.settled, big = tab === "big", [a, b] = big ? wide : part, n = root.n, size = b - a, moves = (f.moves || 0) + 1;
      if (front ? a === 0 : b === n) { player.add([{ ...f, p: big ? "join" : "same", root, parts: [root], path: [], old: null, at: null, mark: "" }]); return; }
      const order = front ? [1, 0, 2] : [0, 2, 1], F = big ? shift(root, a, b, order, moves) : move(root, a, b, order, f.seen);
      const next = front ? [0, size] : [n - size, n];
      if (big) wide = next; else part = next;
      player.add(F);
    }
    const T = tools(ui);
    T.button("Move to the front", () => send(true));
    T.button("Move to the end", () => send(false));
    const mix = T.button("10 random moves", () => {
      if (tab !== "big") return;
      const f = player.frames[player.i], r = rng(77 + f.moves), F = [];
      let root = f.settled;
      for (let i = 0; i < 10; i++) {
        const a = Math.floor(r() * 0.8 * BIG), b = Math.min(BIG, a + 60 + Math.floor(r() * 0.35 * BIG)), all = shift(root, a, b, r() < 0.5 && a ? [1, 0, 2] : b < BIG ? [0, 2, 1] : [1, 0, 2], f.moves + i + 1);
        F.push(...(i < 9 ? all.filter((q) => q.p === "fly").map((q) => ({ ...q, ms: 560 })) : all));
        root = all[0].settled;
      }
      player.add(F);
    });
    const again = T.button("Example", () => { part = [11, 15]; replay(player, example()); });
    function view() {
      const text = tab === "text", code = ui.head.querySelector(".code-switch");
      for (const el of [ui.side, code]) if (el) el.style.display = text ? "" : "none";
      mix.hidden = text; again.hidden = !text;
      if (player) replay(player, text ? example() : sea());
    }
    player = story(fig, example(), draw, 1000, say);
    mix.hidden = true;
    board.drag(pull);
    player.playWhenVisible();
  });
})();
