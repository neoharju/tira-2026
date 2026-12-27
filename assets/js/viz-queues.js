/* Figures for chapter 11 (more data structures): a list in a ring of places, houses that look to the left, the heap as a
   tree and as a list, two ways to build a heap, the smallest number of a window, and the median of a stream. Each of them
   runs the code of the chapter. `heap` is also on the Finnish page about heaps (fi/keko.md). */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { Board, Lines, Points, Pool, Program, inPython, t, tools, facts, chart, crown, film, swap, replay, story, plural, comma, fixed, num, nb, range, rng, ramp, workerStage } = V.kit;
  const SKYLINE_WORKER = new URL("skyline-worker.js?v=04bcdfa1c5", document.currentScript.src).href;

  const list = (xs, word) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${word} ${xs[xs.length - 1]}`), and = (xs) => list(xs, t("and", "ja"));
  // The mouse shows a part when it moves there. A mouse that rests, or that only crosses the stage during the film, changes nothing.
  const pointed = (board, player, fn) => board.hover((key, moved = true) => { if (moved && (!player.playing || !player.i)) fn(key); });

  /* ------------------------------------------------------------------------------- ring
     The memory is a ring, and first_ is the hand of a clock. The same places stand on the right as a row, and below it is
     the list of the user. The colour of an element says where it is in the list: a new one at the back gets the next
     colour of the scale, and a new one at the front gets the colour before the first one. */
  V.register("ring", (fig) => {
    const ui = V.frame(fig, { title: t("A list that can begin anywhere", "Mistä lista alkaa?"), split: true });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = phone ? 516 : 372;
    const board = new Board(ui, W, H, { min: phone ? 340 : 660 }), tubes = [58, 44].map((width) => new Pool(board, ["var(--vz-cur)"], { width: phone ? width * 0.8 : width, edge: 34, tint: 11 })), show = facts(ui.stage);
    const FIRST = () => (inPython() ? "_first" : "first_"), PLACES = () => (inPython() ? "_places" : "places_");
    const program = new Program(ui, {
      cpp: { index: `
int& operator[](int index) {
    return places_[(first_ + index) % places_.size()];  §index
}`, back: `
void push_back(int x) {
    make_room();  §room
    size_ += 1;  §add
    (*this)[size_ - 1] = x;  §add
}`, front: `
void push_front(int x) {
    make_room();  §room
    first_ = (first_ + places_.size() - 1) % places_.size();  §add
    size_ += 1;  §add
    (*this)[0] = x;  §add
}`, popback: `
void pop_back() {
    size_ -= 1;  §less
}`, popfront: `
void pop_front() {
    first_ = (first_ + 1) % places_.size();  §less
    size_ -= 1;  §less
}`, room: `
std::vector<int> larger(2 * size_);  §new
for (int i = 0; i < size_; i++) {  §copy
    larger[i] = (*this)[i];  §copy
}
places_ = larger;  §take
first_ = 0;  §take` },
      python: { index: `
def __getitem__(self, index):
    return self._places[(self._first + index) % len(self._places)]  §index`, back: `
def append(self, x):
    self._make_room()  §room
    self._places[(self._first + self._size) % len(self._places)] = x  §add
    self._size += 1  §add`, front: `
def appendleft(self, x):
    self._make_room()  §room
    self._first = (self._first - 1) % len(self._places)  §add
    self._places[self._first] = x  §add
    self._size += 1  §add`, popback: `
def pop(self):
    self._size -= 1  §less`, popfront: `
def popleft(self):
    self._first = (self._first + 1) % len(self._places)  §less
    self._size -= 1  §less`, room: `
larger = [None] * (2 * self._size)  §new
for i in range(self._size):  §copy
    larger[i] = self[i]  §copy
self._places = larger  §take
self._first = 0  §take` },
    });

    /* The class of the chapter, but with 8 places at the beginning. A state is never changed: each method makes a new one.
       An element that has been removed stays in its place until another one is written there. */
    const EMPTY = { places: Array(8).fill(null), first: 0, size: 0, copied: 0 }, MOST = 16;
    const at = (s, i) => (s.first + i) % s.places.length, items = (s) => range(s.size, (i) => s.places[at(s, i)]);
    const put = (s, place, item) => s.places.map((q, i) => (i === place ? item : q));
    const larger = (s) => ({ places: [...items(s), ...Array(s.size).fill(null)], first: 0, size: s.size, copied: s.copied + s.size });
    const back = (s, x) => { const size = s.size + 1, i = (s.first + s.size) % s.places.length, last = s.size && s.places[at(s, s.size - 1)]; return { ...s, size, places: put(s, i, { x, c: last ? last.c + 1 : 0 }) }; };
    const front = (s, x) => { const first = (s.first + s.places.length - 1) % s.places.length, old = s.size && s.places[s.first]; return { ...s, first, size: s.size + 1, places: put(s, first, { x, c: old ? old.c - 1 : 0 }) }; };
    const popBack = (s) => ({ ...s, size: s.size - 1 }), popFront = (s) => ({ ...s, first: (s.first + 1) % s.places.length, size: s.size - 1 });
    const fresh = (s) => { let x = 1; while (s.places.some((q) => q && q.x === x)) x++; return x; };
    // The colours go up and down again, so there's always a next one.
    const tone = (c) => { const u = (((0.42 + 0.115 * c) % 2) + 2) % 2; return u < 1 ? u : 2 - u; };

    // The steps of the four methods.
    const formula = (s, i) => nb(`(${s.first} + ${i}) % ${s.places.length}`);
    function pushed(s, atBack, x, cap, ms) {
      const F = [], step = (more) => F.push({ code: [atBack ? "back" : "front", "add"], ms: ms || 2600, x, ...more });
      if (s.size === s.places.length) {
        const n = s.size;
        F.push({ s, p: "room", code: ["room", "new"], ms: 4200, cap: t(`All ${n} places are in use. To make room for one more element, the class takes a new block with **${2 * n} places**.`, `Kaikki ${n} paikkaa ovat käytössä, ja listalle pitäisi lisätä vielä yksi alkio. Siksi luokka varaa uuden lohkon, jossa on **${2 * n} paikkaa**.`) });
        F.push({ s, p: "copy", code: ["room", "copy"], ms: 3800, cap: t("The elements are copied in the order of the list, so the first one goes to the place 0.", "Luokka kopioi alkiot listan järjestyksessä, joten ensimmäinen alkio saa paikan 0.") });
        s = larger(s);
        F.push({ s, code: ["room", "take"], ms: 2600, cap: t("The list now begins at the place 0 again, with room for more elements.", "Nyt lista alkaa taas paikasta 0, ja uusille alkioille on tilaa.") });
      }
      const next = atBack ? back(s, x) : front(s, x), { first } = next, i = next.size - 1;
      step({ s: next, cap: cap || (atBack
        ? t(`The ${x} gets the index ${i}, which means that it goes to the place ${formula(next, i)} = **${at(next, i)}**.`, `Luvun ${x} indeksi on ${i}, joten se tulee paikkaan ${formula(next, i)} = **${at(next, i)}**.`)
        : () => (s.first ? t(`At the front, \`${FIRST()}\` moves back by one place, from ${s.first} to **${first}**. This is where the ${x} goes.`, `Alussa \`${FIRST()}\` siirtyy yhden paikan taaksepäin, paikasta ${s.first} paikkaan **${first}**, ja luku ${x} tulee siihen.`)
          : t(`At the front, \`${FIRST()}\` moves back by one place. Since the places form a ring, the one before 0 is **${first}**, and the ${x} goes there.`, `Alussa \`${FIRST()}\` siirtyy yhden paikan taaksepäin. Ennen paikkaa 0 tulee paikka **${first}**, ja luku ${x} tulee siihen.`))) });
      return F;
    }
    function popped(s, atBack, ms) {
      const { x } = s.places[atBack ? at(s, s.size - 1) : s.first], next = atBack ? popBack(s) : popFront(s);
      return [{ s: next, code: [atBack ? "popback" : "popfront", "less"], ms: ms || 2400, cap: atBack
        ? t(`Removing the last element only makes the list shorter by one. The ${x} stays in the memory until something else is written there.`, `Kun viimeinen alkio poistetaan, lista vain lyhenee yhdellä. Luku ${x} jää muistiin, kunnes sen päälle kirjoitetaan jotain muuta.`)
        : () => t(`To remove the first element, \`${FIRST()}\` only has to move forward by one place${next.first ? "" : ", which takes it from the last one to the place 0"}. None of the other elements moves.`, `Kun ensimmäinen alkio poistetaan, \`${FIRST()}\` vain siirtyy yhden paikan eteenpäin${next.first ? "" : ", ja viimeisen paikan jälkeen tulee paikka 0"}. Muut alkiot eivät liiku.`) }];
    }
    const find = (s, i) => () => t(`The element \`items[${i}]\` is ${i ? plural(i, "place", "places") : "right"} ${i ? "after" : "at"} \`${FIRST()}\`. In the memory, this is the place ${formula(s, i)} = **${at(s, i)}**.`, `Alkio \`items[${i}]\` on ${i ? `${plural(i, "paikan", "paikkaa")} kohdan \`${FIRST()}\` jälkeen` : `kohdassa \`${FIRST()}\``}, joten sen paikka on ${formula(s, i)} = **${at(s, i)}**.`);

    function opening() {
      const F = [], now = () => F[F.length - 1].s, add = (more) => F.push(...more);
      let s = EMPTY;
      for (const [atBack, x] of [[1, 1], [1, 2], [0, 3], [1, 4], [0, 5]]) s = atBack ? back(s, x) : front(s, x);
      F.push({ s, own: 3, paper: true, code: ["index", "index"], ms: 5600, cap: find(s, 3) });
      F.push({ s: EMPTY, code: ["back"], ms: 2400, cap: t("The eight places of the memory form a ring. At first, the list is empty.", "Muistin kahdeksan paikkaa muodostavat renkaan. Aluksi lista on tyhjä.") });
      add(pushed(now(), 1, 1, t("We add a 1 at the back. As the first element, it gets the place 0.", "Lisätään listan loppuun luku 1. Se on ensimmäinen alkio ja saa paikan 0."), 2600));
      add(pushed(now(), 1, 2, null, 3000));
      add(pushed(now(), 0, 3, null, 4600));
      add(pushed(now(), 1, 4, null, 2800));
      add(pushed(now(), 0, 5, null, 3400));
      F.push({ s: now(), own: 3, code: ["index", "index"], ms: 5600, cap: find(now(), 3) });
      add(popped(now(), 0, 4000));
      add(popped(now(), 1, 4400));
      for (const [atBack, x, ms] of [[1, 6, 1500], [1, 7, 1000], [0, 8, 1000], [1, 9, 800], [0, 10, 800]]) add(pushed(now(), atBack, x, t("More elements are added at both ends, until all of the places are in use.", "Sitten molempiin päihin lisätään alkioita, kunnes kaikki paikat ovat käytössä."), ms));
      add(pushed(now(), 1, 11, null, 3600));
      F.push({ s: now(), code: [], ms: 3000, cap: t("The elements only have to be copied again once all **16 places** are in use. You can add or remove elements at both ends.", "Alkiot täytyy kopioida uudestaan vasta, kun kaikki **16 paikkaa** ovat käytössä. Voit lisätä ja poistaa alkioita molemmissa päissä.") });
      return F;
    }

    /* The ring and the two rows. `G` has the radius of the ring, the size of its cells and the distance of the numbers. */
    const [CX, CY] = phone ? [215, 130] : [184, 186], RING = phone ? { 8: [90, 38, 33], 16: [98, 27, 25], in: [56, 23] } : { 8: [120, 48, 41], 16: [138, 37, 32], in: [78, 32] };
    const [X0, X1, YM, YN, YL] = phone ? [32, 398, 324, 395, 456] : [434, 834, 106, 200, 292];
    let player = null, own = null, buttons = [];
    const angle = (i, n) => (2 * Math.PI * i) / n - Math.PI / 2, spot = (i, n, r) => [CX + r * Math.cos(angle(i, n)), CY + r * Math.sin(angle(i, n))];

    function draw(f, instant) {
      const { s, p } = f, n = s.places.length, L = [], grown = p === "room" || p === "copy", N = 2 * n;
      const cell = (n) => { const pitch = (X1 - X0) / n; return { pitch, w: pitch - (n > 8 ? 3 : 6), h: n > 8 ? (phone ? 30 : 34) : phone ? 38 : 44, f: n > 8 ? (phone ? 11.5 : 12.5) : phone ? 16 : 19 }; }, C = cell(n), X = (i, n) => X0 + ((X1 - X0) / n) * (i + 0.5);
      const index = own != null ? items(s).findIndex((q) => q.x === own) : f.own ?? -1, chosen = index >= 0 && !grown ? s.places[at(s, index)] : null, target = chosen ? at(s, index) : -1;
      const [R, size, far] = grown ? [...RING.in, 0] : RING[n], live = items(s), mark = (q) => (q === chosen ? { g: 0.35, z: 1 } : { o: own != null && chosen ? 0.5 : 1, g: chosen ? 0.03 : 0.08, z: 0.5 });

      // The empty places, and the numbers of the places. A number in grey was removed, but it's still there.
      const slots = (n, R, size, far, y, key) => range(n, (i) => {
        const [x, yy] = spot(i, n, R), q = cell(n), old = key === "a" && !grown && s.places[i] && !live.includes(s.places[i]) ? String(s.places[i].x) : "", c = i === target ? "is-num is-ok" : !grown && i === s.first ? "is-num is-cur" : "is-code";
        L.push({ k: `${key}s${n}-${i}`, t: "cell", x, y: yy, w: size, h: size, r: size * 0.32, s: old, f: size * 0.36, c: "is-slot", g: 0, z: 0 });
        L.push({ k: `${key}m${n}-${i}`, t: "cell", x: X(i, n), y, w: q.w, h: q.h, r: q.w > 30 ? 10 : 6, s: old, f: q.f * 0.8, c: "is-slot", g: 0, z: 0 });
        if (far) { const [a, b] = spot(i, n, R + far); L.push({ k: `${key}i${n}-${i}`, t: "text", x: a, y: b, s: String(i), f: n > 8 ? 12 : 14, c }); }
        L.push({ k: `${key}j${n}-${i}`, t: "text", x: X(i, n), y: y + q.h / 2 + 11, s: String(i), f: n > 8 ? 10.5 : 12.5, c });
      });
      const name = n === 8 ? "a" : "b";
      slots(n, R, size, far, YM, "a");
      if (grown) slots(N, ...RING[N], YN, "a");
      // The way from the end of the memory back to its beginning.
      const top = YM - (phone ? 60 : 66), a = X1 + 1, b = X0 - 1, mid = YM;
      L.push({ k: "loop", t: "path", d: `M${a} ${mid}H${a + 6}Q${a + 15} ${mid} ${a + 15} ${mid - 9}V${top + 9}Q${a + 15} ${top} ${a + 6} ${top}H${b - 6}Q${b - 15} ${top} ${b - 15} ${top + 9}V${mid - 9}Q${b - 15} ${mid} ${b - 6} ${mid}H${b}`, c: "is-c7", head: 8, o: grown ? 0.25 : 0.7, g: 0 });
      L.push({ k: `name-${name}`, t: "text", x: phone ? 17 : X0 - 16, y: top - 14, a: "start", s: PLACES(), f: 14, c: "is-code" });
      if (grown) L.push({ k: "name-new", t: "text", x: phone ? 17 : X0 - 8, y: phone ? YN - 25 : YN, a: phone ? "start" : "end", s: "larger", f: 13, c: "is-code" });

      // The list lies in the ring as one piece, and in the row it can have two parts.
      const ends = [];
      if (!grown) range(Math.max(1, live.length - 1), (i) => {
        if (!live.length) return;
        const [p1, p2] = [at(s, i), at(s, Math.min(live.length - 1, i + 1))], joined = p2 >= p1;
        const steps = p1 === p2 ? 1 : 32 / n;
        range(steps, (j) => ends.push([...spot(p1 + (p1 === p2 ? 0 : j / steps), n, R), ...spot(p1 + (p1 === p2 ? 0 : (j + 1) / steps), n, R), 0]));
        if (joined) ends.push([X(p1, n), YM, X(p2, n), YM, 0]); else ends.push([X(p1, n), YM, X(p1, n), YM, 0], [X(p2, n), YM, X(p2, n), YM, 0]);
      });
      tubes.forEach((q, i) => q.set(i === +(n > 8) ? ends : []));

      // The elements: in the ring, in the row, and in the list of the user.
      live.forEach((q, i) => {
        const v = tone(q.c), k = q.x, j = at(s, i), copy = p === "copy", now = f.x === q.x, wait = copy ? 0.2 + 0.24 * i : 0;
        const [x, y] = copy ? spot(i, N, RING[N][0]) : spot(j, n, R), z = copy ? RING[N][1] : size, D = copy ? cell(N) : C, mx = copy ? X(i, N) : X(j, n), my = copy ? YN : YM, lx = X(i, n);
        const fly = copy ? { delay: wait, time: 0.5, ease: "io" } : {}, m = mark(q);
        if (!grown) L.push({ k: `c${k}`, t: "line", x: lx, y: YL - C.h / 2 - 2, x2: mx, y2: YM + C.h / 2 + 21, c: "is-v", tone: ramp(v), o: chosen ? (q === chosen ? 1 : 0.35) : 0.6, g: 0, ...(q === chosen ? { c: "is-v is-bold" } : {}), start: [lx, YL - C.h / 2 - 2] });
        L.push({ k: `r${k}`, t: "cell", x, y, w: z, h: z, r: z * 0.32, s: String(k), f: z * 0.42, v, c: "is-pick", ...m, ...(now ? { start: [x, y, 6, 6], delay: 0.35 } : {}), ...fly, say: `items[${i}]: ${k}` });
        L.push({ k: `m${k}`, t: "cell", x: mx, y: my, w: D.w, h: D.h, r: D.w > 30 ? 10 : 6, s: String(k), f: D.f, v, c: "is-pick", ...m, ...(now ? { start: [lx, YL], delay: 0.15 } : {}), ...fly });
        L.push({ k: `l${k}`, t: "cell", x: lx, y: YL, w: C.w, h: C.h, r: C.w > 30 ? 10 : 6, s: String(k), f: C.f, v, c: "is-pick", ...m, ...(now ? { start: [lx + (i ? 34 : -34), YL] } : {}) });
        L.push({ k: `n${i}`, t: "text", x: lx, y: YL + C.h / 2 + 11, s: String(i), f: n > 8 ? 10.5 : 12.5, c: q === chosen ? "is-num is-ok" : "is-code" });
      });
      L.push({ k: "name-items", t: "text", x: phone ? 17 : X0 - 16, y: YL + C.h / 2 + 32, a: "start", s: "items", f: 14, c: "is-code" });
      if (!live.length) L.push({ k: "none", t: "text", x: (X0 + X1) / 2, y: YL, s: t("the list is empty", "lista on tyhjä"), f: 14 });

      // The hand of the clock, and the same arrow above the row.
      const hub = phone ? 30 : 38, [hx, hy] = spot(s.first, n, hub), [ex, ey] = spot(s.first, n, R - size / 2 - 5), fx = X(s.first, n);
      L.push({ k: "hub", t: "dot", x: CX, y: CY, r: hub - 3, c: "is-cur is-thin", o: 0.35, g: 0, z: 0 });
      L.push({ k: "h-name", t: "text", x: CX, y: CY - (phone ? 9 : 12), s: FIRST(), f: phone ? 11.5 : 13, c: "is-code is-cur" }, { k: "h-num", t: "text", x: CX, y: CY + (phone ? 8 : 11), s: String(s.first), f: phone ? 17 : 22, c: "is-num is-cur" });
      L.push({ k: "hand", t: "line", x: hx, y: hy, x2: ex, y2: ey, c: "is-cur is-bold", head: 10, g: 0.2 });
      L.push({ k: "p-line", t: "line", x: fx, y: YM - C.h / 2 - 20, x2: fx, y2: YM - C.h / 2 - 3, c: "is-cur is-bold", head: 8, g: 0 }, { k: "p-name", t: "text", x: Math.max(fx, X0 + 18), y: YM - C.h / 2 - 29, s: FIRST(), f: 13.5, c: "is-code is-cur" });
      // The way from first_ to the chosen element.
      if (chosen && index) {
        const r = hub + (R - size / 2 - hub) * 0.62, [ax, ay] = spot(s.first + 0.12 * (n / 8), n, r), [bx, by] = spot(s.first + index - 0.06 * (n / 8), n, r), [cx, cy] = spot(s.first + index, n, r + (phone ? -10 : -15));
        L.push({ k: `way${s.first}-${index}-${n}`, t: "path", d: `M${ax.toFixed(1)} ${ay.toFixed(1)}A${r} ${r} 0 ${index > n / 2 ? 1 : 0} 1 ${bx.toFixed(1)} ${by.toFixed(1)}`, c: "is-ok is-bold", head: 9, g: 0.2 });
        L.push({ k: "plus", t: "text", x: cx, y: cy, s: `+${index}`, f: phone ? 11.5 : 14, c: "is-num is-ok" });
      }
      board.draw(L, instant);
      program.show(f.code[0] || "index");
      program.set(...f.code.slice(1));
      show([[t("size", "koko"), s.size], [t("places", "paikkoja"), grown ? `${n} → ${N}` : n], [t("elements copied", "kopioituja alkioita"), s.copied + (p === "copy" ? s.size : 0)]]);
      ui.setCaption(chosen && own != null ? find(s, index)() : typeof f.cap === "function" ? f.cap() : f.cap);
      names(s);
    }
    // The buttons have the names of the methods, and the next number that isn't in the memory yet.
    function names(s) {
      const x = fresh(s), calls = inPython() ? [`appendleft(${x})`, "popleft()", `append(${x})`, "pop()"] : [`push_front(${x})`, "pop_front()", `push_back(${x})`, "pop_back()"];
      buttons.forEach((b, i) => { b.textContent = calls[i]; b.disabled = i % 2 ? !s.size : s.size === MOST; });
    }

    const T = tools(ui), go = (f, instant) => { own = null; draw(f, instant); };
    player = story(fig, opening(), go, 2400);
    const now = () => player.frames[player.i].s;
    buttons = [() => pushed(now(), 0, fresh(now()), null, 1600), () => popped(now(), 0), () => pushed(now(), 1, fresh(now()), null, 1600), () => popped(now(), 1)].map((fn) => T.button("", () => player.add(fn()), "is-call"));
    T.button(t("Start again", "Aloita alusta"), () => player.add([{ s: EMPTY, code: [], cap: t("The list is empty, and the memory has 8 places.", "Lista on tyhjä, ja muistissa on 8 paikkaa.") }]));
    names(now());
    const look = (key) => { const x = +key.slice(1); if (items(now()).some((q) => q.x === x)) { own = x; draw(player.frames[player.i], false); } };
    pointed(board, player, look);
    board.pick(look);
    inPython(() => draw(player.frames[player.i], true));
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------------- skyline
     The houses on the stack have light in their windows, and their roofs form stairs. The new house switches off the
     light of all houses at the end of the stairs that aren't higher. On each roof somebody looks to the left. The stack
     on the right is a pyramid, because the width of a block is the height of its house. */
  V.register("skyline", (fig) => {
    const TITLE = { few: t("The first higher house to the left", "Mikä talo on näköalan edessä?"), many: t("The lights of 60 houses", "Kuinka usein valot vaihtuvat?") };
    let view = "few";
    const ui = V.frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("Seven houses", "Seitsemän taloa")], ["many", t("60 houses", "60 taloa")]], tab: view, onTab: (key) => { view = key; see(); own = null; replay(player, make()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, GROUND = phone ? 252 : 292, H0 = phone ? 326 : 372;
    const board = new Board(ui, W, H0, { min: phone ? 340 : 640 }), skyBar = V.h("div", { class: "sky-result" }), show = facts(ui.stage);
    ui.stage.insertBefore(skyBar, ui.stage.lastChild);
    let forPaper = false, dragTower = -1;
    const gpu = workerStage(fig, board.wrap, SKYLINE_WORKER, {
      id: "skyline", plain: true,
      label: t("3D twilight skyline and monotonic stack. Drag a roof vertically to resize a building, or drag the sky to orbit.", "3D-kaupunkisiluetti ja pino. Vedä talon kattoa muuttaaksesi korkeutta tai pyöritä näkymää."),
      onMessage(m) {
        if (m.type === "probed" && m.hit) {
          const { j, hVal } = m.hit;
          if (m.tag === "down" && view === "few") {
            dragTower = j;
            if (player.playing) player.pause();
          } else if (m.tag === "drag" && dragTower >= 0 && view === "few") {
            if (hVal !== SETS.few[dragTower]) {
              SETS.few = SETS.few.map((q, i) => (i === dragTower ? hVal : q));
              swap(player, make());
            }
          } else if (m.tag === "hover") {
            const f = player.frames[player.i];
            if (f && f.end && !player.playing && own !== j) { own = j; draw(f, false); }
          }
        }
      },
      onFail() { skyBar.hidden = true; if (player) draw(player.frames[player.i], true); },
    });
    if (gpu) {
      gpu.own.style.setProperty("--w", W);
      gpu.own.style.setProperty("--h", H0);
      gpu.resize();
      let orb = null;
      gpu.hit.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        try { gpu.hit.setPointerCapture(e.pointerId); } catch {}
        const rect = gpu.own.getBoundingClientRect();
        dragTower = -1;
        orb = { x: e.clientX, y: e.clientY };
        if (view === "few") gpu.tell({ type: "probe", at: [e.clientX - rect.left, e.clientY - rect.top], tag: "down" });
        gpu.hit.classList.add("is-held");
      });
      gpu.hit.addEventListener("pointermove", (e) => {
        const rect = gpu.own.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
        if (orb) {
          if (dragTower >= 0 && view === "few") {
            gpu.tell({ type: "probe", at: [px, py], tag: "drag" });
          } else {
            const dx = e.clientX - orb.x, dy = e.clientY - orb.y;
            orb = { x: e.clientX, y: e.clientY };
            gpu.tell({ type: "turn", by: [-dx / 240, dy / 240] });
          }
        } else if (e.pointerType === "mouse") {
          const f = player && player.frames[player.i];
          if (f && f.end && !player.playing) gpu.tell({ type: "probe", at: [px, py], tag: "hover" });
        }
      });
      const drop = () => { orb = null; dragTower = -1; gpu.hit.classList.remove("is-held"); };
      gpu.hit.addEventListener("pointerup", drop); gpu.hit.addEventListener("pointercancel", drop);
      gpu.hit.addEventListener("dblclick", () => gpu.tell({ type: "home" }));
      gpu.hit.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [0.14, 0], ArrowRight: [-0.14, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
        if (!d && e.key !== "Escape") return;
        if (!d && document.fullscreenElement) return;
        e.preventDefault(); e.stopPropagation();
        gpu.tell(d ? { type: "turn", by: d } : { type: "home" });
      });
      V.onPaper(() => { forPaper = true; skyBar.hidden = true; if (player) draw(player.frames[player.i], true); }, true);
      addEventListener("afterprint", () => { forPaper = false; if (player) draw(player.frames[player.i], true); });
    } else skyBar.hidden = true;
    const use3D = () => !!(gpu && gpu.alive && !forPaper);
    const program = new Program(ui, {
      cpp: `
while (!candidates.empty() && heights[candidates.top()] <= heights[i]) {  §pop
    candidates.pop();  §pop
}
if (candidates.empty()) {  §none
    result.push_back(-1);  §none
} else {  §found
    result.push_back(candidates.top());  §found
}
candidates.push(i);  §push`,
      python: `
while candidates and heights[candidates[-1]] <= heights[i]:  §pop
    candidates.pop()  §pop
if candidates:  §found
    result.append(candidates[-1])  §found
else:  §none
    result.append(-1)  §none
candidates.append(i)  §push`,
    });
    const FIRST = [3, 5, 2, 4, 1, 4, 6], SETS = { few: FIRST, many: [] }, random = rng(7), TOP = { few: 7, many: 15 };
    // A town. The houses in the centre are high, and towards both ends they get lower.
    const town = () => { const centre = 12 + 16 * random(), size = 12 + 6 * random(); return range(60, (j) => Math.max(1, Math.min(15, Math.round(2.6 + 8 * Math.exp(-(((j - centre) / size) ** 2)) + 5.4 * random() ** 1.4)))); };
    SETS.many = town();
    let player = null, own = null, again = null;

    /* The function of the chapter. Each step has the stack and the results at this moment. */
    function run(H) {
      const result = [], candidates = [], steps = [];
      let added = 0, removed = 0;
      const now = (more) => steps.push({ stack: [...candidates], result: [...result], added, removed, ...more });
      H.forEach((h, i) => {
        while (candidates.length && H[candidates[candidates.length - 1]] <= h) { const out = candidates.pop(); removed++; now({ i, out }); }
        const top = candidates.length ? candidates[candidates.length - 1] : -1;
        result.push(top);
        candidates.push(i);
        added++;
        now({ i, top });
      });
      return steps;
    }
    const minus1 = "\u22121";
    function make(opening = true) {
      const H = SETS[view], steps = run(H), last = steps[steps.length - 1], F = [], told = new Set(), once = (k, cap) => (told.has(k) ? null : told.add(k) && cap), step = (f) => F.push({ H, ...f });
      const end = { ...last, i: null, end: true, code: [] };
      if (view === "many") {
        if (opening) step({ ...end, hold: 5, paper: true, cap: t("These are 60 houses with a ray from every roof. The houses with light are the ones on the stack at the end.", "Tässä on 60 taloa ja säde jokaisen talon katolta. Talot, joissa on valot, ovat lopuksi pinossa.") });
        const each = steps.filter((q) => q.top != null);
        each.forEach((q, j) => step({ ...q, out: null, code: ["pop", q.top < 0 ? "none" : "found", "push"], hold: j < 3 ? 0.6 : 0.16, cap: t("The light of every new house goes on, while the lower houses at the end of the stairs go dark.", "Kun uusi talo tulee, sen valot syttyvät, ja portaiden lopussa olevien matalampien talojen valot sammuvat.") }));
        step({ ...end, hold: 5, cap: t(`The light went on **${last.added} times** and off **${last.removed} times**. Since a house never gets its light back, there are at most ${nb("2 · 60 = 120")} changes.`, `Valot syttyivät **${last.added} kertaa** ja sammuivat **${last.removed} kertaa**. Talo ei saa valojaan takaisin, joten muutoksia on enintään ${nb("2 · 60 = 120")}.`) });
        return F;
      }
      if (opening) step({ ...end, hold: 5.2, paper: true, cap: t("From every roof, somebody looks to the left. The ray ends at the first **higher house**, and the position of this house goes into the row `result`.", "Jokaisella katolla joku katsoo vasemmalle. Säde pysähtyy ensimmäiseen **korkeampaan taloon**, ja rivillä `result` on tämän talon kohta.") });
      step({ stack: [], result: [], added: 0, removed: 0, i: null, code: [], hold: 3.6, cap: t("We go through the houses from left to right. When a house is put onto the stack, the light in its windows goes on.", "Käydään talot läpi vasemmalta oikealle. Talon ikkunoihin syttyy valo, kun talo lisätään pinoon.") });
      const rest = t(`In the same way, every new house removes the lower ones from the stack. The answer is the house that is then at the top, or ${minus1} if the stack is empty.`, `Samalla tavalla jokainen uusi talo poistaa matalammat talot pinosta. Vastaus on sen jälkeen pinon ylin talo, tai ${minus1}, jos pino on tyhjä.`);
      for (const q of steps) {
        const { i, out, top } = q, h = H[i];
        if (out != null) {
          const same = H[out] === h;
          step({ ...q, code: ["pop"], hold: told.has("pop") ? 1.6 : 5, cap: once("pop", t(`The house ${out} isn't higher than the new one in front of it, so it **can't be an answer** any more. It's removed from the stack.`, `Talo ${out} ei ole uutta taloa korkeampi. Uusi talo on sen edessä, joten se **ei voi enää olla vastaus**. Se poistetaan pinosta.`))
            || (same && once("same", t(`The house ${out} is just as high as the new one, so it can't be an answer any more either.`, `Talo ${out} on yhtä korkea kuin uusi, joten sekään ei voi enää olla vastaus.`))) || rest });
        } else step({ ...q, code: [top < 0 ? "none" : "found", "push"], hold: told.has(top < 0 ? "none" : "found") ? 1.6 : 4.2, cap: (top < 0
          ? once("none", t(`The stack is empty, which means that there's no higher house. The result is ${minus1}, and the house ${i} goes onto the stack.`, `Pino on tyhjä, joten korkeampaa taloa ei ole ja tulos on ${minus1}. Sitten talo ${i} lisätään pinoon.`)) || (!told.has("found") && once("empty", t(`The stack is empty again, so the result for the house ${i} is also **${minus1}**.`, `Pino on taas tyhjä, joten myös talon ${i} tulos on **${minus1}**.`)))
          : once("found", t(`The house ${top} at the top of the stack is higher, so this is the answer for the house ${i}. The house ${i} then goes onto the stack.`, `Pinon ylin talo ${top} on korkeampi, joten se on talon ${i} vastaus. Sitten talo ${i} lisätään pinoon.`))) || rest });
      }
      step({ ...end, hold: 5, cap: t(`Every house was put onto the stack once, and ${last.removed} of the ${H.length} houses were removed again. You can drag the roofs up and down.`, `Jokainen talo lisättiin pinoon kerran, ja taloista ${last.removed} poistettiin. Voit vetää kattoja ylös ja alas.`) });
      return F;
    }

    const GEO = () => { const n = SETS[view].length, few = view === "few", x0 = phone ? 12 : 64, room = phone ? (few ? 312 : 322) : 588, pitch = room / n; return { few, n, x0, pitch, wide: pitch * (few ? 0.78 : 0.84), unit: (GROUND - (phone ? 40 : 46)) / TOP[view], sx: phone ? 383 : 762, sw: phone ? 80 : 160, sh: phone ? (few ? 26 : 15) : few ? 31 : 18 }; };
    let G = GEO();
    function draw(f, instant) {
      const { H, stack, result, i, out, top, end } = f, L = [], { few, x0, pitch, wide, unit, sx, sw, sh } = G, X = (j) => x0 + pitch * (j + 0.5), Y = (h) => GROUND - unit * h, lit = new Set(stack), eye = few ? 9 : 4, most = TOP[view];
      const cur = i != null ? i : own, target = i != null ? (top >= 0 ? top : null) : own != null && result[own] >= 0 ? result[own] : null;
      if (use3D()) {
        gpu.tell({ type: "scene", scene: { H, stack, result, cur, target, out, end: !!end, top: most, few }, instant });
        board.draw([], true);
        skyBar.hidden = !few;
        if (few) {
          skyBar.textContent = "";
          skyBar.append(V.h("span", { class: "sky-label", text: "result" }));
          H.forEach((_, j) => {
            const has = j < result.length, val = has ? (result[j] < 0 ? minus1 : String(result[j])) : "·";
            const cls = `sky-cell${j === cur ? " is-cur" : j === target ? " is-hit" : has && result[j] >= 0 ? " is-ok" : ""}`;
            const cell = V.h("button", { type: "button", class: cls }, V.h("em", { text: String(j) }), V.h("strong", { text: val }));
            cell.addEventListener("click", () => { if (end) { own = j; draw(f, false); } });
            skyBar.append(cell);
          });
          skyBar.append(V.h("span", { class: "sky-stack-tag", text: `candidates [${stack.join(", ")}]` }));
        }
        program.set(...f.code);
        show([[t("added to the stack", "lisätty pinoon"), f.added], [t("removed", "poistettu"), f.removed]]);
        ui.setCaption(own != null && end ? about(own, H, result) : f.cap);
        return;
      }
      skyBar.hidden = true;

      // The light below the stairs of the roofs.
      if (stack.length) {
        const key = stack.map((j) => `${j}:${H[j]}`).join(), d = `${stack.map((j, q) => `V${Y(H[j]) - 3}H${q < stack.length - 1 ? X(stack[q + 1]) - wide / 2 - 3 : X(j) + wide / 2 + 3}`).join("")}`;
        L.push({ k: `stairs${key}`, t: "path", d: `M${X(stack[0]) - wide / 2 - 3} ${GROUND}${d}V${GROUND}Z`, c: "is-fill is-c3" }, { k: `edge${key}`, t: "path", d: `M${X(stack[0]) - wide / 2 - 3} ${GROUND}${d}`, c: "is-c3", o: 0.75, g: 0.05 });
      }
      L.push({ k: "ground", t: "line", x: phone ? 6 : 24, y: GROUND + 1, x2: x0 + pitch * H.length + (phone ? 6 : 24), y2: GROUND + 1, c: "is-axis" });

      // The houses. Each floor has some windows.
      const cols = few ? (phone ? 2 : 3) : 1, ww = few ? wide / (cols * 2 + 0.6) : wide * 0.44, wh = few ? unit * 0.42 : unit * 0.4;
      H.forEach((h, j) => {
        const now = j === cur, hit = j === target;
        L.push({ k: `h${j}`, t: "cell", x: X(j), y: Y(h / 2), w: wide, h: unit * h, r: few ? 5 : 2, c: `is-wall ${now ? "is-new" : hit ? "is-hit" : ""}`, g: now ? 0.12 : 0, z: now ? 0.7 : 0.3, start: [X(j), GROUND - 1, wide, 2] });
        range(h, (a) => range(cols, (b) => L.push({ k: `w${j}-${a}-${b}`, t: "area", x: X(j) + (b - (cols - 1) / 2) * (wide / cols) * 0.88 - ww / 2, y: Y(a + 0.5) - wh / 2, w: ww, h: wh, r: few ? 2 : 1, c: "bd-solid", tone: lit.has(j) ? "var(--vz-c3)" : "var(--vz-window)", o: 1, ...(j === i && top != null && !instant ? { delay: few ? 0.7 + 0.03 * a : 0 } : {}) })));
      });

      // Somebody on each roof, and the rays. The eyes are above the roof, so a house with the same height isn't in the way.
      const person = (j, c, o = 1) => L.push({ k: `b${j}`, t: "cell", x: X(j), y: Y(H[j]) - 6, w: phone ? 7 : 9, h: 12, r: 4, c: `${c} is-f is-thin`, o, g: 0, z: 0.5 }, { k: `a${j}`, t: "dot", x: X(j), y: Y(H[j]) - 16, r: phone ? 3.8 : 4.8, c: `${c} is-f is-thin`, o, g: 0, z: 0.6 });
      if (few) H.forEach((_, j) => person(j, j === cur ? "is-cur" : "is-c7", j === cur || end ? 1 : 0.55)); else if (cur != null) person(cur, "is-cur");
      const ray = (j, to, more) => { const y = Y(H[j]) - (few ? 16 : 16), x = X(j) - (few ? 8 : 6), x2 = to >= 0 ? X(to) + wide / 2 + 2 : phone ? 3 : 10; L.push({ k: `r${j}`, t: "line", x, y: end && cur == null && !few ? Y(H[j]) - eye : y, x2, y2: end && cur == null && !few ? Y(H[j]) - eye : y, start: [x, y], ...more }); };
      if (end) H.forEach((_, j) => ray(j, result[j], j === cur ? { c: "is-cur is-bold", g: 0.3, head: few ? 9 : 7, z: 1 } : { c: `is-cur${few ? " is-dash" : " is-hair"}`, o: cur != null ? 0.15 : few ? 0.75 : 0.6, g: 0, head: few ? 7 : 0 }));
      else if (i != null && out == null) ray(i, top, { c: "is-cur is-bold", g: 0.3, head: few ? 9 : 7, time: few ? 0.6 : 0.12, ease: "io" });

      // The positions, and the results below them.
      if (few) {
        const RY = GROUND + (phone ? 48 : 52), cw = Math.min(46, pitch - 8), cy = phone ? 26 : 30;
        H.forEach((_, j) => {
          L.push({ k: `i${j}`, t: "text", x: X(j), y: GROUND + 15, s: String(j), f: phone ? 12 : 13.5, c: j === cur ? "is-num is-cur" : j === target ? "is-num is-ok" : "is-code" });
          L.push({ k: `s${j}`, t: "area", x: X(j) - cw / 2, y: RY - cy / 2, w: cw, h: cy, r: 7 });
          if (j < result.length) L.push({ k: `v${j}`, t: "cell", x: X(j), y: RY, w: cw, h: cy, r: 7, s: result[j] < 0 ? minus1 : String(result[j]), f: phone ? 14 : 17, c: `is-mono ${j === cur || (end && cur == null && result[j] >= 0) ? "is-ok" : result[j] < 0 ? "is-c7" : ""} ${j === cur ? "is-f" : ""}`, g: j === cur ? 0.2 : 0, z: 0.4, ...(j === i ? { delay: 0.45, start: [top >= 0 ? X(top) : X(j), top >= 0 ? GROUND + 15 : RY - 20], time: 0.45, ease: "io" } : {}) });
        });
        if (!phone) L.push({ k: "name-r", t: "text", x: x0 - 2, y: RY, a: "end", s: "result", f: 13, c: "is-code" });
      } else if (cur != null && !phone) L.push({ k: "icur", t: "text", x: X(cur), y: GROUND + 15, s: String(cur), f: 13, c: "is-num is-cur" }, ...(target != null ? [{ k: "itop", t: "text", x: Math.min(X(target), X(cur) - 20), y: GROUND + 15, s: String(target), f: 13, c: "is-num is-ok" }] : []));

      // The stack. Its blocks are as wide as the houses are high.
      const pw = (j) => 22 + ((sw - 22) * H[j]) / most, SY = (q) => GROUND - sh * (q + 0.5);
      L.push({ k: "floor", t: "line", x: sx - sw / 2 - (phone ? 0 : 8), y: GROUND + 1, x2: sx + sw / 2 + (phone ? 0 : 8), y2: GROUND + 1, c: "is-axis" }, { k: "name-c", t: "text", x: sx, y: GROUND + 16, s: "candidates", f: phone ? 11.5 : 13, c: "is-code" });
      stack.forEach((j, q) => L.push({ k: `c${j}`, t: "cell", x: sx, y: SY(q), w: pw(j), h: sh - 3, r: Math.min(7, sh / 3), s: sh > 16 || q === stack.length - 1 ? String(j) : "", f: sh > 22 ? (phone ? 13 : 15) : 11.5, c: "is-c3 is-f", g: 0.06, z: 0.4, ...(j === i ? { delay: few ? 0.75 : 0, start: [X(j), Y(H[j] / 2), wide, Math.min(26, unit * H[j])], time: few ? 0.55 : 0.12, ease: "io" } : {}) }));
      if (out != null) L.push({ k: `c${out}`, t: "cell", x: sx + sw * 0.25, y: SY(stack.length) - 18, w: pw(out), h: sh - 3, r: Math.min(7, sh / 3), s: String(out), f: phone ? 13 : 15, c: "is-c7", o: 0, g: 0 });
      if (!stack.length && !end) L.push({ k: "none", t: "text", x: sx, y: SY(0), s: t("empty", "tyhjä"), f: 13 });

      // The columns that the reader can drag or point at.
      H.forEach((h, j) => L.push({ k: `z${j}`, t: "area", x: X(j) - pitch / 2, y: 0, w: pitch, h: GROUND, r: 0, grip: [X(j), GROUND - h * G.unit], c: `is-pick is-line is-soft ${few ? "is-grab" : ""}`, say: t(`house ${j} with the height ${h}`, `talo ${j}, korkeus ${h}`) }));
      board.draw(L, instant);
      program.set(...f.code);
      show([[t("added to the stack", "lisätty pinoon"), f.added], [t("removed", "poistettu"), f.removed]]);
      ui.setCaption(own != null && end ? about(own, H, result) : f.cap);
    }
    const about = (j, H, result) => (result[j] < 0 ? t(`The house ${j} has the height ${H[j]}, and none of the houses to its left is higher. The result is therefore **${minus1}**.`, `Talon ${j} korkeus on ${H[j]}, eikä sen vasemmalla puolella ole korkeampaa taloa. Siksi tulos on **${minus1}**.`)
      : t(`The house ${j} has the height ${H[j]}. The first higher house to its left is the house **${result[j]}** with the height ${H[result[j]]}.`, `Talon ${j} korkeus on ${H[j]}. Ensimmäinen korkeampi talo sen vasemmalla puolella on talo **${result[j]}**, jonka korkeus on ${H[result[j]]}.`));

    const T = tools(ui), see = () => { G = GEO(); ui.head.querySelector(".viz-title").textContent = TITLE[view]; if (again) again.hidden = view === "many"; };
    player = film(fig, make(), 1000, (f, instant) => { own = null; draw(f, instant); });
    T.button(t("Other houses", "Toiset talot"), () => { SETS[view] = view === "many" ? town() : range(7, () => 1 + Math.floor(random() * 6)); replay(player, make()); }, "is-primary");
    again = T.button(t("The first houses", "Ensimmäiset talot"), () => { SETS.few = FIRST; swap(player, make()); });
    const look = (key) => { const f = player.frames[player.i]; if (key[0] === "z" && f.end) { own = +key.slice(1); draw(f, false); } };
    pointed(board, player, look);
    board.drag((key, x, y, phase) => {
      const j = +key.slice(1), h = Math.max(1, Math.min(TOP.few, Math.round((GROUND - y) / G.unit)));
      if (phase === "start") { if (player.playing) player.pause(); return; }
      if (h === SETS.few[j]) return;
      SETS.few = SETS.few.map((q, i) => (i === j ? h : q));
      swap(player, make());
    });
    see();
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------------------------- heap
     The tree and the list are the same thing, so each element is there twice, as a node and as a cell, and both move at
     the same moment. A level of the tree has the same soft colour as its part of the list. Modes: `structure` (the levels
     become the list, and where the children are), `playground` (the reader adds and removes elements), and `push` and
     `pop`, which are only the two films, for the Finnish page. */
  const HEAP = [1, 3, 5, 4, 5, 8, 9, 7, 8, 5], SHADE = [1, 0.75, 0.5, 0.25, 0];      // the colours of the levels
  const up = (k) => Math.floor((k - 1) / 2), level = (k) => Math.floor(Math.log2(k + 1)), firstOf = (L) => 2 ** L - 1;
  const spots = (x, y, w, dy) => (k) => { const L = level(k); return [x + (w * (k - firstOf(L) + 0.5)) / 2 ** L, y + L * dy]; };
  /* Two nodes change places on two curves: first they go to two points beside the line between them (`via`), and from
     there to the end. */
  function passing(board) {
    let timer = 0;
    return (L, via, instant) => {
      clearTimeout(timer);
      if (!via || instant || V.reduced.matches) { board.draw(L, instant); return; }
      board.draw(L.map((q) => (via[q.k] ? { ...q, ...via[q.k] } : q)));
      timer = setTimeout(() => board.draw(L), 210);
    };
  }

  V.register("heap", (fig, { mode }) => {
    const m = mode || "structure", play = m === "playground", phone = fig.clientWidth < 560, W = phone ? 430 : 860;
    const ui = V.frame(fig, { split: play, title: { structure: t("A heap as a tree and as a list", "Miten puusta tulee lista?"), playground: t("The way to the right place", "Miten alkio löytää paikkansa?"), push: t("The way up for a new element", "Miten uusi alkio löytää paikkansa?"), pop: t("The way down for the last element", "Mikä alkio tulee pienimmän tilalle?") }[m] });
    const board = new Board(ui, W, phone ? 348 : 402, { min: phone ? 340 : 660 }), pass = passing(board), show = facts(ui.stage);
    const program = play && new Program(ui, {
      cpp: { push: `
void move_up(std::vector<int>& heap, int k) {
    while (k > 0 && heap[k] < heap[(k - 1) / 2]) {  §compare
        std::swap(heap[k], heap[(k - 1) / 2]);  §swap
        k = (k - 1) / 2;  §swap
    }
}

void push(std::vector<int>& heap, int x) {
    heap.push_back(x);  §add
    move_up(heap, heap.size() - 1);  §add
}`, pop: `
int pop(std::vector<int>& heap) {
    int smallest = heap[0];  §smallest
    heap[0] = heap.back();  §last
    heap.pop_back();  §last
    move_down(heap, 0, heap.size());
    return smallest;
}`, down: `
while (2 * k + 1 < n) {  §more
    int child = 2 * k + 1;  §child
    if (child + 1 < n && heap[child + 1] < heap[child]) {  §child
        child += 1;  §child
    }
    if (heap[k] <= heap[child]) {  §stop
        return;  §stop
    }
    std::swap(heap[k], heap[child]);  §swap
    k = child;  §swap
}` },
      python: { push: `
def move_up(heap, k):
    while k > 0 and heap[k] < heap[(k - 1) // 2]:  §compare
        heap[k], heap[(k - 1) // 2] = heap[(k - 1) // 2], heap[k]  §swap
        k = (k - 1) // 2  §swap

def push(heap, x):
    heap.append(x)  §add
    move_up(heap, len(heap) - 1)  §add`, pop: `
def pop(heap):
    smallest = heap[0]  §smallest
    heap[0] = heap[-1]  §last
    heap.pop()  §last
    move_down(heap, 0, len(heap))
    return smallest`, down: `
while 2 * k + 1 < n:  §more
    child = 2 * k + 1  §child
    if child + 1 < n and heap[child + 1] < heap[child]:  §child
        child += 1  §child
    if heap[k] <= heap[child]:  §stop
        return  §stop
    heap[k], heap[child] = heap[child], heap[k]  §swap
    k = child  §swap` },
    });

    /* A state has the elements { id, v } of the heap, the removed ones, and the number of the next id. A step of a film
       shows a state in the middle of an operation, and `after` is the state at the end of the operation. */
    const FIRST = { els: HEAP.map((v, id) => ({ id, v })), out: [], next: HEAP.length }, MOST = 31;
    const swapped = (els, a, b) => els.map((q, i) => (i === a ? els[b] : i === b ? els[a] : q)), sign = (a, b) => `${a} ${a < b ? "<" : a > b ? ">" : "="} ${b}`;
    const bound = (F, after) => F.map((f) => ({ ...f, after }));

    function adding(s, v, slow) {
      const F = [], x = { id: s.next, v }, next = s.next + 1;
      let els = [...s.els, x], k = els.length - 1, steps = 0;
      const step = (more) => F.push({ els, out: s.out, next, k, steps, code: ["push", "compare"], ...more });
      step({ fresh: true, code: ["push", "add"], ms: slow ? 3000 : 1500, cap: k ? t(`The ${v} goes to the end of the list, which makes it the last node of the tree.`, `Alkio ${v} lisätään listan loppuun, joten se on puun viimeinen solmu.`) : t(`The ${v} is the first element, so it becomes the root.`, `Alkio ${v} on ensimmäinen, joten se on juuressa.`) });
      if (!k) return bound(F, { els, out: s.out, next });
      while (k > 0 && els[k].v < els[up(k)].v) {
        const p = up(k), w = els[p].v;
        step({ vs: p, ms: slow ? 3000 : 1300, cap: steps ? t(`The next parent is the ${w}. The ${v} is smaller again, so it moves up once more.`, `Nyt vanhempi on ${w}. Alkio ${v} on taas pienempi, joten se nousee vielä yhden tason.`) : t(`Its parent is the ${w}. Since the ${v} is smaller, the two **change places**.`, `Sen vanhempi on ${w}. Alkio ${v} on pienempi, joten alkiot **vaihdetaan keskenään**.`) });
        els = swapped(els, k, p); steps++;
        const from = k; k = p;
        step({ swap: [from, p], code: ["push", "swap"], ms: slow ? 1500 : 900 });
      }
      step({ vs: k ? up(k) : null, good: true, ms: slow ? 3600 : 1500, cap: k && els[up(k)].v === v ? t(`The parent is also a ${v}, so the new element is in the **right place**.`, `Myös vanhempi on ${v}, joten uusi alkio on **oikealla paikalla**.`) : k ? t(`The parent is now the ${els[up(k)].v}, which isn't larger than the ${v}. This means that the ${v} is in the **right place**.`, `Vanhempi on ${els[up(k)].v}, eikä se ole suurempi kuin ${v}. Alkio ${v} on siis **oikealla paikalla**.`) : t(`The ${v} is now at the root, and no element of the heap is smaller.`, `Alkio ${v} on nyt juuressa, eikä keossa ole pienempää alkiota.`) });
      return bound(F, { els, out: s.out, next });
    }
    function removing(s, slow) {
      const F = [], [root] = s.els, x = s.els[s.els.length - 1], n = s.els.length - 1, out = [...s.out, root], { next } = s;
      F.push({ ...s, k: 0, root: true, steps: 0, code: ["pop", "smallest"], ms: slow ? 3000 : 1300, cap: t(`The smallest element is always at the root. Here it's the ${root.v}, which we're now going to remove.`, `Pienin alkio on aina juuressa. Tässä se on ${root.v}, ja se poistetaan.`) });
      if (!n) { F.push({ els: [], out, next, k: null, steps: 0, code: ["pop", "last"], cap: t("The heap is now empty.", "Nyt keko on tyhjä.") }); return bound(F, { els: [], out, next }); }
      let els = [x, ...s.els.slice(1, n)], k = 0, steps = 0;
      const step = (more) => F.push({ els, out, next, k, steps, code: ["down", "child"], ...more });
      step({ jump: true, code: ["pop", "last"], ms: slow ? 3200 : 1500, cap: t(`The last element of the list, the ${x.v}, takes the place at the root, where it may be **too large**.`, `Juureen siirretään listan viimeinen alkio, joka on ${x.v}. Nyt se voi olla **liian suuri** tähän paikkaan.`) });
      for (;;) {
        const l = 2 * k + 1;
        if (l >= n) { step({ good: true, code: ["down", "more"], ms: slow ? 3400 : 1500, cap: t(`The ${x.v} has no children here, so it's in the **right place**.`, `Alkiolla ${x.v} ei ole tässä lapsia, joten se on **oikealla paikalla**.`) }); break; }
        const two = l + 1 < n, child = two && els[l + 1].v < els[l].v ? l + 1 : l, a = els[l].v, b = two && els[l + 1].v, w = els[child].v;
        if (slow) step({ kids: two ? [l, l + 1] : [l], child, ms: steps ? 2400 : 3400, cap: !two ? t(`The ${x.v} has only one child here, the ${a}.`, `Alkiolla ${x.v} on tässä vain yksi lapsi, joka on ${a}.`) : a === b ? t(`Both children of the ${x.v} are ${a}, so we take the left one.`, `Alkion ${x.v} molemmat lapset ovat ${a}, joten valitaan vasen.`) : t(`The children of the ${x.v} are ${a} and ${b}, and the **smaller one** is the ${w}.`, `Alkion ${x.v} lapset ovat ${a} ja ${b}. Niistä **pienempi** on ${w}.`) });
        if (x.v <= w) { step({ vs: child, good: true, code: ["down", "stop"], ms: slow ? 3400 : 1500, cap: x.v === w && !two ? t("The child isn't smaller, so the element from the end is in the **right place**.", "Lapsi ei ole pienempi, joten listan lopusta siirretty alkio on **oikealla paikalla**.") : x.v === w ? t(`The smaller child is also a ${w}, so the element from the end is in the **right place**.`, `Myös pienempi lapsi on ${w}, joten listan lopusta siirretty alkio on **oikealla paikalla**.`) : t(`The ${w} isn't smaller than the ${x.v}, so the ${x.v} is in the **right place**.`, `Alkio ${w} ei ole pienempi kuin ${x.v}, joten ${x.v} on **oikealla paikalla**.`) }); break; }
        step({ vs: child, ms: slow ? 2200 : 1300, code: slow ? ["down", "swap"] : ["down", "child", "swap"], cap: slow ? t(`Since the ${w} is smaller than the ${x.v}, the two **change places**.`, `Alkio ${w} on pienempi kuin ${x.v}, joten alkiot **vaihdetaan keskenään**.`) : t(`The ${two ? "smaller" : "only"} child is the ${w}. Since it's smaller than the ${x.v}, the two **change places**.`, `${two ? "Pienempi" : "Ainoa"} lapsi on ${w}, ja se on pienempi kuin ${x.v}. Siksi alkiot **vaihdetaan keskenään**.`) });
        els = swapped(els, k, child); steps++;
        const from = k; k = child;
        step({ swap: [from, child], code: ["down", "swap"], ms: slow ? 1500 : 900 });
      }
      return bound(F, { els, out, next });
    }

    // The films. Each of them begins with its result: the way of an element, or the relatives of one node.
    const last = (F) => F[F.length - 1];
    function opening() {
      if (m === "structure") {
        const s = { ...FIRST, after: FIRST, code: [] }, kin = (k) => (2 * k + 2 < HEAP.length ? [2 * k + 1, 2 * k + 2] : [2 * k + 1]);
        return [
          { ...s, own: 1, paper: true, ms: 6400, cap: relatives(FIRST.els, 1) },
          { ...s, list: 0, ms: 3600, cap: t("A heap is a tree that is filled **level by level**, from left to right.", "Keko on puu, joka täytetään **taso kerrallaan** vasemmalta oikealle.") },
          ...range(4, (L) => ({ ...s, list: L + 1, ms: L ? 1700 : 2200, cap: t("The list contains the elements of the tree, one level after the other.", "Kirjoitetaan alkiot listaan yksi taso toisensa jälkeen.") })),
          ...range(5, (k) => ({ ...s, own: k, only: true, arcs: range(k), ms: k ? 2600 : 3600, cap: !k ? t("The root is at the index 0, and its children are at the indexes **1 and 2**.", "Juuri on kohdassa 0, ja sen lapset ovat kohdissa **1 ja 2**.")
            : kin(k).length < 2 ? t(`The last of these nodes has only one child, at the index **${2 * k + 1}**.`, `Kohdassa ${k} olevalla solmulla on vain yksi lapsi, kohdassa **${2 * k + 1}**.`)
            : t(`The next two places belong to the children of the next node, and so on.`, `Kohdassa ${k} oleva solmu saa seuraavat kaksi paikkaa, **${2 * k + 1} ja ${2 * k + 2}**.`) })),
          { ...s, arcs: range(5), ms: 4000, cap: t("Every node uses the next two places, which puts the children of the index k at **2k + 1** and **2k + 2**. You can point at any node.", "Jokainen solmu saa seuraavat kaksi paikkaa, joten kohdan k lapset ovat kohdissa **2k + 1** ja **2k + 2**. Voit osoittaa mitä tahansa solmua.") },
        ];
      }
      const plus = adding(FIRST, 2, true), minus = removing(m === "pop" ? FIRST : last(plus).after, true), start = { ...FIRST, after: FIRST, steps: 0, code: ["push"] };
      const added = { ...last(plus), k: 1, vs: null, way: [10, 4, 1], paper: true, ms: 5600, cap: t("The 2 was added at the end of the list. Since it's smaller than the 5 and the 3, it moved up by **two levels**.", "Alkio 2 lisättiin listan loppuun. Se on pienempi kuin 5 ja 3, joten se nousi **kaksi tasoa** ylöspäin.") };
      const removed = { ...last(minus), k: 3, vs: null, way: [0, 1, 3], gone: 9, paper: true, ms: 5600, cap: t("The 1 was removed, and the last element, a 5, took its place at the root. From there, it moved down by **two levels**.", "Alkio 1 poistettiin, ja juureen siirrettiin viimeinen alkio 5. Sieltä se laskeutui **kaksi tasoa** alaspäin.") };
      if (m === "push") return [added, { ...start, ms: 2600, cap: t("This is the heap without the 2.", "Tässä on keko ennen alkion 2 lisäämistä.") }, ...plus];
      if (m === "pop") return [removed, { ...start, ms: 2600, cap: t("This is the heap with the 1.", "Tässä on keko ennen alkion 1 poistamista.") }, ...minus];
      return [added, { ...start, ms: 2600, cap: t("This is the heap without the 2, which we're now going to add.", "Tässä on keko ilman alkiota 2. Lisätään se nyt.") }, ...plus, ...minus,
        { ...last(minus), k: null, vs: null, good: false, ms: 4000, cap: t("The smallest element is at the root again, although the list isn't sorted. You can add numbers or remove the smallest one again.", "Pienin alkio on taas juuressa, mutta lista ei ole järjestyksessä. Voit lisätä lukuja tai poistaa taas pienimmän.") }];
    }
    function relatives(els, k) {
      const n = els.length, l = 2 * k + 1, p = up(k), half = (k - 1) / 2, f = (text) => nb(text);
      const kids = l + 1 < n ? t(`Its children are at ${f(`2 · ${k} + 1 = `)}**${l}** and ${f(`2 · ${k} + 2 = `)}**${l + 1}**`, `Sen vasen lapsi on kohdassa ${f(`2 · ${k} + 1 = `)}**${l}** ja oikea lapsi kohdassa ${f(`2 · ${k} + 2 = `)}**${l + 1}**`)
        : l < n ? t(`Its only child is at ${f(`2 · ${k} + 1 = `)}**${l}**`, `Sen ainoa lapsi on kohdassa ${f(`2 · ${k} + 1 = `)}**${l}**`) : t("It has no children", "Sillä ei ole lapsia");
      const above = !k ? t("As the root, it has no parent.", "Se on juuri, joten sillä ei ole vanhempaa.") : Number.isInteger(half) ? t(`its parent is at ${f(`(${k} \u2212 1)/2 = `)}**${p}**.`, `sen vanhempi on kohdassa ${f(`(${k} \u2212 1)/2 = `)}**${p}**.`)
        : t(`its parent is at ${f(`(${k} \u2212 1)/2 = ${fixed(half, 1)}`)}, rounded down to **${p}**.`, `sen vanhempi on kohdassa ${f(`(${k} \u2212 1)/2 = ${fixed(half, 1)}`)} eli alaspäin pyöristettynä **${p}**.`);
      return `${t(`The element ${els[k].v} is at the index ${k}.`, `Alkio ${els[k].v} on kohdassa ${k}.`)} ${kids}${k ? t(", and ", ", ja ") : ". "}${above}`;
    }

    /* The geometry. Four levels have large nodes, and five have small ones. On a phone, the fifth level is a second row
       of the list. */
    const GEO = phone ? [{ r: 19, f: 15, dy: 53, top: 26, w: 408, pitch: 27.6, cw: 25.4, ch: 33, cf: 13.5, y: 258, idx: 11 }, { r: 12, f: 11.5, dy: 42, top: 20, w: 416, pitch: 26, cw: 24, ch: 28, cf: 11.5, y: 236, idx: 10.5, second: 62 }]
      : [{ r: 22, f: 17.5, dy: 62, top: 33, w: 656, pitch: 52, cw: 46, ch: 40, cf: 17.5, y: 302, idx: 12.5 }, { r: 17, f: 13.5, dy: 49, top: 28, w: 760, pitch: 26.8, cw: 24.8, ch: 34, cf: 13, y: 296, idx: 10.5 }];
    let player = null, own = null, controls = null;

    function draw(f, instant) {
      const { els, out, k, vs, kids, child, good, way, arcs, gone } = f, n = els.length, levels = n ? level(n - 1) + 1 : 0, g = GEO[+(levels > 4)], L = [], { r, y, ch, pitch } = g;
      const spot = spots((W - g.w) / 2, g.top, g.w, g.dy), size = levels > 4 ? 31 : 15, wrap = levels > 4 && g.second;
      const slot = (i) => (!wrap ? [(W - size * pitch) / 2 + pitch * (i + 0.5), y] : i < 15 ? [(W - 15 * pitch) / 2 + pitch * (i + 0.5), y] : [(W - 16 * pitch) / 2 + pitch * (i - 14.5), y + g.second]);
      const it = own ?? f.own ?? -1, listed = f.list == null ? n : Math.min(n, firstOf(f.list)), parent = it > 0 && !f.only ? up(it) : -1, children = it >= 0 ? [2 * it + 1, 2 * it + 2].filter((q) => q < n) : [];
      const role = (i) => (i === it ? "is-cur is-f" : children.includes(i) ? "is-c2" : i === parent ? "is-c0" : it >= 0 ? "" : i === k ? (f.root ? "is-c3 is-f" : good ? "is-ok is-f" : "is-cur is-f") : i === vs || i === child ? (good ? "is-ok" : "is-c0") : "");
      const bright = (i) => (i === it || i === k ? { g: 0.28, z: 1 } : { g: 0, z: 0.4 });

      // The levels: a band in the tree, and the same colour below the cells of the list.
      range(levels, (q) => {
        const a = firstOf(q), b = firstOf(q + 1) - 1, [x1, y1] = spot(a), [x2] = spot(b), [c1, c2] = slot(a), [d1] = slot(b), look = { t: "area", c: "bd-solid", tone: ramp(SHADE[q]) };
        const tree = { x: x1 - r - 9, y: y1 - r - 5, w: x2 - x1 + 2 * r + 18, h: 2 * r + 10 };
        L.push({ k: `bt${q}`, ...look, ...tree, r: r + 5, o: 0.22 });
        if (listed > a) L.push({ k: `bl${q}`, ...look, x: c1 - pitch / 2 + 1, y: c2 - ch / 2 - 5, w: d1 - c1 + pitch - 2, h: ch + 10, r: 9, o: 0.38, ...(f.list ? { start: [tree.x, tree.y, tree.w, tree.h], time: 0.8, ease: "io" } : {}) });
      });

      // The lines of the tree. A line on the way of an element is blue, and its arrow points to the next node.
      const cut = (a, b, more = 0) => { const [x, y1] = spot(a), [x2, y2] = spot(b), d = Math.hypot(x2 - x, y2 - y1), u = (x2 - x) / d, v = (y2 - y1) / d; return { x: x + u * (r + 1), y: y1 + v * (r + 1), x2: x2 - u * (r + 1 + more), y2: y2 - v * (r + 1 + more) }; };
      const on = (i, p) => (i === it && p === parent ? "is-c0 is-bold" : p === it ? "is-c2 is-bold" : (i === k && p === vs) || (p === k && (i === vs || (kids || []).includes(i))) ? `is-bold ${good ? "is-ok" : i === vs || i === child || p === vs ? "is-c0" : ""}` : "");
      for (let i = 1; i < n; i++) L.push({ k: `e${i}`, t: "line", ...cut(up(i), i), c: on(i, up(i)), g: 0 });
      if (way) way.slice(1).forEach((b, i) => L.push({ k: `w${i}`, t: "line", ...cut(way[i], b, 3), c: "is-cur is-bold", head: 11, g: 0.25 }));
      if (gone != null) { const [x, y1] = spot(gone), [c, d] = slot(gone); L.push({ k: "gone-t", t: "dot", x, y: y1, r, c: "is-ghost" }, { k: "gone-l", t: "cell", x: c, y: d, w: g.cw, h: ch, r: 8, c: "is-ghost" }); }

      // The arrows below the list.
      const under = (i) => slot(i)[1] + ch / 2 + 28, arrow = (key, a, b, c, more = {}) => {
        const [xa, ya] = slot(a), [xb, yb] = slot(b), d = Math.sign(xb - xa) || 1;
        if (ya !== yb) { const down = yb > ya; L.push({ k: key, t: "line", x: xa, y: down ? under(a) - 5 : ya - ch / 2 - 7, x2: xb, y2: down ? yb - ch / 2 - 7 : under(b) - 5, c, head: 8, g: 0, ...more }); return; }
        const deep = Math.min(phone ? 26 : 34, 13 + 0.085 * Math.abs(xb - xa)), x = xa + 5 * d, x2 = xb - 2 * d;
        L.push({ k: key, t: "line", x, y: under(a), x2, y2: under(b), q: [(x + x2) / 2, under(a) + 2 * deep], c, head: phone ? 7 : 9, g: 0, start: [x, under(a)], ...more });
      };
      if (listed === n) {
        for (const p of arcs || []) for (const q of [2 * p + 1, 2 * p + 2]) if (q < n && p !== it) arrow(`a${p}-${q}`, p, q, "is-c2", { o: it >= 0 ? 0.3 : 0.85 });
        for (const q of children) arrow(`a${it}-${q}`, it, q, "is-c2 is-bold");
        if (parent >= 0) arrow(`a${it}-${parent}`, it, parent, "is-c0 is-bold");
        if (it < 0 && vs != null) arrow("vs", k, vs, `is-bold ${good ? "is-ok" : "is-c0"}`);
        if (it < 0 && kids) kids.forEach((q) => arrow(`kid${q % 2}`, k, q, q === child ? "is-c0 is-bold" : ""));
        if (way) { if (gone != null) arrow("way-j", gone, 0, "is-cur is-dash"); way.slice(1).forEach((b, i) => arrow(`way${i}`, way[i], b, "is-cur is-bold")); }
      }

      // The elements as nodes and as cells. The number below a cell is its index.
      const via = {}, pair = f.swap;
      if (pair) {
        const [[xa, ya], [xb, yb]] = pair.map(spot), d = Math.hypot(xb - xa, yb - ya), u = (Math.abs(yb - ya) / d) * (Math.max(...pair) % 2 ? -1 : 1), v = -Math.abs(xb - xa) / d;
        // els[pair[1]] is the element that moves, and it comes from pair[0]. It goes past the other one on the outer side.
        via[`n${els[pair[1]].id}`] = { x: (xa + xb) / 2 + u * (r + 7), y: (ya + yb) / 2 + v * (r + 7) };
        via[`n${els[pair[0]].id}`] = { x: (xa + xb) / 2 - u * (r - 1), y: (ya + yb) / 2 - v * (r - 1) };
      }
      els.forEach((q, i) => {
        const [x, y1] = spot(i), [cx, cy] = slot(i), c = role(i), last = i === n - 1, jump = f.jump && !i, moves = pair && pair.includes(i), low = pair && i === pair[0], say = t(`${q.v}, index ${i}`, `${q.v}, kohta ${i}`);
        L.push({ k: `n${q.id}`, t: "dot", x, y: y1, r, s: String(q.v), f: g.f, c: `is-pick ${c}`, ...bright(i), ...(f.fresh && last ? { start: [x, y1 + 52] } : {}), ...(jump ? { delay: 0.3, time: 0.75, ease: "io", z: 2 } : {}), say });
        if (i < listed) L.push({ k: `c${q.id}`, t: "cell", x: cx, y: cy, w: g.cw, h: ch, r: 8, s: String(q.v), f: g.cf, c: `is-pick ${c}`, ...bright(i), ...(f.fresh && last ? { start: [cx, cy + 52] } : {}), ...(jump ? { delay: 0.3, time: 0.75, ease: "io", hop: ch + 6, z: 2 } : {}), ...(moves ? { time: 0.6, ease: "io", hop: low ? -ch * 0.6 : ch * 0.9 } : {}), ...(f.list ? { start: [x, y1], delay: 0.08 * (i - firstOf(level(i))), time: 0.8, ease: "io" } : {}), say });
        if (i < listed) L.push({ k: `i${i}`, t: "text", x: cx, y: cy + ch / 2 + 16, s: String(i), f: g.idx, c: `is-code ${c.replace("is-f", "")}` });
      });
      if (!n) L.push({ k: "none", t: "text", x: W / 2, y: g.top + g.dy, s: t("the heap is empty", "keko on tyhjä"), f: 15 });

      // The comparison stands beside the line between the two nodes.
      if (vs != null && it < 0) {
        const [xa, ya] = spot(k), [xb, yb] = spot(vs), d = Math.hypot(xb - xa, yb - ya), low = ya > yb ? k : vs, side = low % 2 ? -1 : 1, u = (Math.abs(yb - ya) / d) * side, v = -Math.abs(xb - xa) / d, s = sign(els[k].v, els[vs].v), far = (phone ? 20 : 23) + (phone ? 13 : 16) * Math.abs(u), w = 8.4 * s.length + 14;
        const tight = phone && levels > 4;      // here the nodes have no room between them, so it stands at the left end of the first level
        L.push({ k: "sign", t: "cell", x: tight ? 62 : Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, (xa + xb) / 2 + u * far)), y: tight ? g.top : (ya + yb) / 2 + v * far, w, h: 25, r: 12.5, s, f: 14, c: `is-mono ${good ? "is-ok" : "is-cur"}`, g: 0.08, z: 0.9 });
      }

      // The removed elements at the right end of the first level.
      if (out.length) {
        const rr = phone ? (levels > 4 ? 9.5 : 12) : levels > 4 ? 13 : 14.5, room = Math.floor((W / 2 - r - (phone ? 26 : 90)) / (2 * rr + 4)), x0 = W - (phone ? 4 : 24) - room * (2 * rr + 4), seen = out.slice(-room), y0 = g.top + (phone ? 9 : 10);
        L.push({ k: "out-n", t: "text", x: x0 + 2, y: y0 - rr - 10, a: "start", s: t("removed", "poistettu"), f: phone ? 11.5 : 12.5 });
        seen.forEach((q, i) => L.push({ k: `n${q.id}`, t: "dot", x: x0 + (2 * rr + 4) * (i + 0.5), y: y0, r: rr, s: String(q.v), f: rr > 12 ? 13 : 11, c: "is-c3", g: 0, z: 0.3, time: 0.7, ease: "io" }));
      }
      pass(L, pair && via, instant);
      if (program) { program.show(f.code[0] || "push"); program.set(...f.code.slice(1)); }
      if (m === "structure") show([[t("elements", "alkioita"), n], [t("levels", "tasoja"), levels]]); else show([[t("elements", "alkioita"), n], [t("levels", "tasoja"), levels], [t("steps", "askelia"), f.steps || 0]]);
      ui.setCaption(own != null ? relatives(els, own) : f.cap);
      if (controls) controls(f.after);
    }

    let cap = "";
    const spoken = (F) => F.map((f) => ({ ...f, cap: (cap = f.cap || cap) }));
    const go = (f, instant) => { own = null; draw(f, instant); };
    if (play) {
      const T = tools(ui), random = rng(11), now = () => player.frames[player.i].after;
      player = story(fig, spoken(opening()), go, 1800);
      const field = T.text(t("Number", "Luku"), { value: "6", max: 2, width: 4, clean: (v) => v.replace(/\D/g, "") }, () => controls(now()));
      const add = T.button(t("Add", "Lisää"), () => { const v = +field.input.value; field.set(String(1 + Math.floor(20 * random()))); player.add(spoken(adding(now(), v))); }, "is-primary");
      const less = T.button(t("Remove the smallest", "Poista pienin"), () => player.add(spoken(removing(now()))));
      T.button(t("Start again", "Aloita alusta"), () => player.add([{ ...FIRST, after: FIRST, code: ["push"], steps: 0, cap: t("This is the first heap again.", "Tässä on taas ensimmäinen keko.") }]));
      field.input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !add.disabled) add.click(); });
      controls = (s) => { add.disabled = s.els.length === MOST || !field.input.value; less.disabled = !s.els.length; };
      controls(now());
    } else player = story(fig, spoken(opening()), go, 1800);
    const look = (key) => {
      const f = player.frames[player.i], i = f.els.findIndex((q) => q.id === +key.slice(1));
      if (i >= 0 && /^[nc]\d/.test(key)) { own = i; draw(f.list == null ? f : { ...f, list: null }, false); }
    };
    pointed(board, player, look);
    board.pick(look);
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------------- heapify
     Two ways to build a heap from the same numbers, side by side and with the same speed: each step of the film is one
     swap on both sides. The colour of a place shows by how many levels a number moved from there in its turn. So the long
     ways begin at the wide bottom of the left tree, and at the narrow top of the right one. */
  V.register("heapify", (fig) => {
    const TITLE = { trees: t("Two ways to build a heap", "Kuinka pitkälle luvut joutuvat siirtymään?"), chart: t("The swaps for each number", "Montako vaihtoa lukua kohti?") };
    let view = "trees";
    const ui = V.frame(fig, { title: TITLE.trees, split: true, tabs: [["trees", t("Two trees", "Kaksi puuta")], ["chart", t("Up to a million", "Miljoonaan asti")]], tab: view, onTab(key) { view = key; see(); replay(player, make()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = { trees: phone ? 508 : 384, chart: phone ? 330 : 384 };
    const board = new Board(ui, W, H.trees, { min: phone ? 340 : 660 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: `
void build_heap(std::vector<int>& items) {
    int n = items.size();
    for (int k = n / 2 - 1; k >= 0; k--) {  §next
        move_down(items, k, n);  §next
    }
}`,
      python: `
def build_heap(items):
    n = len(items)
    for k in range(n // 2 - 1, -1, -1):  §next
        move_down(items, k, n)  §next`,
    });
    const SIDE = phone ? [[10, 0], [10, 257]] : [[12, 0], [444, 0]], SW = phone ? 410 : 404, TREE = phone ? { top: 38, tall: 112, most: 38, base: 219, col: 38 } : { top: 56, tall: 160, most: 50, base: 336, col: 70 };
    const random = rng(5);
    let scale = null, size = 5, order = "falling", items = [], ways = [], end = 0, most = 1, player = null, own = null;      // 2 ** size - 1 numbers
    const skeleton = new Lines(board, [["var(--border-strong)", 1], ["color-mix(in srgb, var(--border-strong) 30%, transparent)", 1]]), curves = new Lines(board, [["var(--vz-c0)", 3.2], ["var(--vz-c2)", 3.2]]);
    const GREY = "var(--vz-node-stroke)", shade = (s) => 0.2 + (0.8 * (s - 1)) / Math.max(1, size - 2);
    const palette = () => [GREY, ...range(size - 1, (i) => ramp(shade(i + 1))), "var(--border)"], clouds = SIDE.map(([x, y]) => new Points(board, [x, y + TREE.top, SW, TREE.tall], { palette: palette(), size: 9 }));

    /* The two ways, with the code of the chapter. A turn has the place where a number begins, and its first and its last
       swap. A swap [k, j] brings this number from k to j. */
    function build(numbers, together) {
      const heap = together ? [...numbers] : [], swaps = [], turns = [], n = numbers.length;
      const go = (k, j) => { swaps.push([k, j]); [heap[k], heap[j]] = [heap[j], heap[k]]; return j; };
      if (together) for (let first = Math.floor(n / 2) - 1; first >= 0; first--) {
        const a = swaps.length;
        for (let k = first; 2 * k + 1 < n;) {
          let child = 2 * k + 1;
          if (child + 1 < n && heap[child + 1] < heap[child]) child += 1;
          if (heap[k] <= heap[child]) break;
          k = go(k, child);
        }
        turns.push({ k: first, a, b: swaps.length });
      } else numbers.forEach((x, i) => {
        const a = swaps.length;
        heap.push(x);
        for (let k = i; k > 0 && heap[k] < heap[up(k)];) k = go(k, up(k));
        turns.push({ k: i, a, b: swaps.length });
      });
      return { swaps, turns, together };
    }
    // After `time` swaps: the number at each place, the way that began at each place, and the turn that is running.
    function after({ swaps, turns, together }, time) {
      const at = together ? range(items.length) : [], gone = new Uint8Array(items.length), had = new Uint8Array(items.length).fill(+together, Math.floor(items.length / 2));
      let run = null;
      for (const q of turns) {
        if (q.a > time) break;
        if (!together) at.push(q.k);
        const b = Math.min(q.b, time);
        for (let i = q.a; i < b; i++) { const [k, j] = swaps[i]; [at[k], at[j]] = [at[j], at[k]]; }
        gone[q.k] = b - q.a;
        had[q.k] = !together || q.a < time || q.b === q.a;
        if (q.a < time && time <= q.b) run = { from: q.k, now: swaps[time - 1][1] };
      }
      return { at, gone, had, run, done: time >= swaps.length };
    }
    const columns = ({ at, gone, had }) => { const c = Array(size).fill(0); at.forEach((_, k) => { c[gone[k]] += +had[k]; }); return c; };      // without the nodes whose turn hasn't come yet
    function prepare() {
      const n = 2 ** size - 1;
      items = order === "falling" ? range(n, (i) => n - i) : range(n, (i) => i + 1);
      if (order === "random") V.kit.shuffle(items, random);
      ways = [build(items, false), build(items, true)];
      end = Math.max(...ways.map((w) => w.swaps.length));
      most = Math.max(...ways.flatMap((w) => columns(after(w, end))));      // the highest column
    }
    // Falling order: each new number goes up to the root. This is the sum of the depths of the first n places.
    const oneByOne = (n) => { const L = Math.floor(Math.log2(n)); return (n + 1) * L - 2 ** (L + 1) + 2; };
    const counted = new Map();
    function together(n) {      // the swaps of build_heap with n numbers in falling order
      if (!counted.has(n)) {
        const heap = Int32Array.from({ length: n }, (_, i) => n - i);
        let swaps = 0;
        for (let first = (n >> 1) - 1; first >= 0; first--) for (let k = first; 2 * k + 1 < n;) {
          let child = 2 * k + 1;
          if (child + 1 < n && heap[child + 1] < heap[child]) child += 1;
          if (heap[k] <= heap[child]) break;
          const x = heap[k]; heap[k] = heap[child]; heap[child] = x; k = child; swaps++;
        }
        counted.set(n, swaps);
      }
      return counted.get(n);
    }

    function make() {
      if (view === "chart") return [
        { n: 1e6, clock: 1.2, paper: true, hold: 5.6, cap: () => t(`For a million numbers in falling order, adding them one by one takes about **${fixed(oneByOne(1e6) / 1e6)} swaps** for each number, compared to only **one** with \`build_heap\`.`, `Kun laskevassa järjestyksessä on miljoona lukua, ensimmäinen tapa tekee noin **${fixed(oneByOne(1e6) / 1e6)} vaihtoa** lukua kohti ja \`build_heap\` **yhden**.`) },
        ...[10, 100, 1e3, 1e4, 1e5, 1e6].slice(+phone).map((n, i) => ({ n, clock: n < 1e6 ? Math.log10(n) / 6 : 1.2, hold: i ? 1.6 : 3, cap: () => t(`With ten times as many numbers, the tree has about three more levels, since ${nb("log₂ 10")} is about ${fixed(Math.log2(10), 1)}. If the numbers are added one by one, each of them moves up through these levels too.`, `Kun lukuja on kymmenen kertaa enemmän, ensimmäisellä tavalla yhtä lukua kohti tulee noin kolme vaihtoa lisää, koska ${nb("log₂ 10")} on noin ${fixed(Math.log2(10), 1)}.`) })),
      ];
      const [A, B] = ways, n = items.length, T = Math.max(A.swaps.length, B.swaps.length), first = Math.min(A.swaps.length, B.swaps.length), quick = B.swaps.length <= A.swaps.length, F = [], book = n === 31 && order === "falling";
      const place = t("The colours show how far the number from each place had to move.", "Väri kertoo, kuinka pitkälle luku siirtyi tästä paikasta.");
      F.push({ time: T, paper: true, hold: 6, cap: order === "falling" ? `${place} ${t("On the left, the long ways begin at the **wide bottom**, on the right at the **narrow top**.", "Vasemmalla pitkät matkat alkavat **leveältä alatasolta** ja oikealla **kapealta huipulta**.")}`
        : order === "random" ? `${place} ${t("With the numbers in a random order, most of the ways are short on both sides.", "Satunnaisessa järjestyksessä useimmat matkat ovat lyhyitä molemmilla puolilla.")}` : t("These numbers are already a heap, so none of them has to move on either side.", "Nämä luvut ovat jo valmiiksi keko, joten kummallakaan puolella mikään luku ei siirry.") });
      if (!T) return F;
      F.push({ time: 0, hold: 4, cap: t("On the left, the tree contains only the first number. On the right, all of the numbers are already there, in the order of the list.", "Vasemmalla puussa on ensimmäinen luku. Oikealla kaikki luvut ovat jo puussa listan järjestyksessä.") });
      const jump = n <= 31 ? 1 : Math.ceil(T / 90), times = new Set([...range(Math.floor((T - 1) / jump), (i) => jump * (i + 1)), first]);
      const early = !book ? () => [0.1, t("Every step is one swap on both sides.", "Joka askeleella kummallakin puolella tehdään yksi vaihto.")]
        : (q) => (q < 4 ? [q < 3 ? 2 : 1.4, t("On the left, a new number comes to the end of the tree. It's the smallest one so far, so it moves all the way up to the **root**.", "Vasemmalla puun loppuun tulee uusi luku. Se on tähän asti pienin, joten se nousee **juureen**.")]
          : q < 9 ? [q < 6 ? 1.5 : 0.8, t("On the right, we start with the last node that has children. From this level, a number can move down by **one level** at most.", "Oikealla aloitetaan viimeisestä solmusta, jolla on lapsia. Täällä solmut voivat laskeutua enintään **yhden tason**.")]
          : q < 17 ? [0.5, t("The next four nodes on the right are one level higher, so their numbers can move down by **two levels**.", "Seuraavat neljä solmua oikealla ovat yhtä tasoa ylempänä, joten ne voivat laskeutua **kaksi tasoa**.")]
          : [0.5, t("Only the numbers of the last three nodes on the right have a longer way.", "Vain oikean puun kolmella viimeisellä solmulla on pidempi matka.")]);
      for (const q of [...times].sort((a, b) => a - b)) {
        const count = after(A, q).at.length;
        if (q === first && first < T) F.push({ time: q, hold: 4.2, cap: quick ? t(`On the right, the heap is finished after **${plural(first, "swap", "swaps")}**. By then, ${count} of the ${comma(n)} numbers are in the tree on the left.`, `Oikealla keko on valmis **${plural(first, "vaihdon", "vaihdon")}** jälkeen. Vasemmalla puussa on nyt ${count} lukua, kun kaikkiaan lukuja on ${comma(n)}.`)
          : t(`On the left, all numbers are in the heap after **${plural(first, "swap", "swaps")}**, whereas the right side isn't finished yet.`, `Vasemmalla kaikki luvut ovat keossa **${plural(first, "vaihdon", "vaihdon")}** jälkeen. Oikea puoli ei ole vielä valmis.`) });
        else if (q < first) { const [hold, cap] = early(q); F.push({ time: q, hold, cap }); }
        else F.push({ time: q, hold: 0.1, cap: quick && order === "falling" ? t("On the left, half of the numbers come to the lowest level, and all of them go up to the root.", "Vasemmalla puolet luvuista tulee alimmalle tasolle, ja jokainen niistä nousee ylös asti.") : null });
      }
      const [a, b] = ways.map((w) => w.swaps.length);
      F.push({ time: T, hold: 5, cap: order === "falling" ? t(`There were **${plural(a, "swap", "swaps")}** on the left and **${comma(b)}** on the right. For the many numbers at the bottom, the way up is long and the way down is short.`, `Vasemmalla tehtiin **${plural(a, "vaihto", "vaihtoa")}** ja oikealla **${comma(b)}**. Suurin osa luvuista on alhaalla, ja sieltä on pitkä matka ylös mutta lyhyt matka alas.`)
        : t(`There were **${plural(a, "swap", "swaps")}** on the left and **${comma(b)}** on the right. The left way only needs many more swaps if the new numbers often have to go far up.`, `Vasemmalla tehtiin **${plural(a, "vaihto", "vaihtoa")}** ja oikealla **${comma(b)}**. Vasemmalla vaihtoja on paljon enemmän vain silloin, kun uudet luvut joutuvat usein nousemaan pitkälle.`) });
      let cap = "";
      return F.map((f) => ({ ...f, cap: (cap = f.cap || cap) }));
    }

    function draw(f, instant) {
      if (view === "chart") { graph(f, instant); return; }
      const L = [], n = items.length, dots = n <= 31, dy = Math.min(TREE.most - (size < 5 ? 4 : 0), TREE.tall / (size - 1)), r = [0, 0, 0, 18, phone ? 13 : 15, 11][Math.min(5, size)], top = TREE.top + (size < 5 ? 5 : 0), pitch = Math.min(phone ? 44 : 52, (SW - 60) / size), bar = Math.min(34, pitch - 8);
      const ends = [];
      SIDE.forEach(([x0, y0], side) => {
        const way = ways[side], s = after(way, f.time), { at, gone } = s, run = f.time < end ? s.run : null, spot = spots(x0, y0 + top, SW, dy), key = "ab"[side], lit = own && own.side === side ? own.steps : null;
        const swaps = Math.min(f.time, way.swaps.length), C = columns(s), cx = x0 + SW / 2 - (pitch * size) / 2, base = y0 + TREE.base;
        // The name of the way and its counter.
        L.push({ k: `${key}name`, t: "text", x: x0 + 2, y: y0 + (phone ? 15 : 22), a: "start", s: side ? "build_heap" : t("one by one", "yksi kerrallaan"), f: phone ? 14 : 15.5, c: side ? "is-code is-strong" : "is-strong" });
        L.push({ k: `${key}count`, t: "text", x: x0 + SW - (phone ? 52 : 56), y: y0 + (phone ? 15 : 22), a: "end", s: comma(swaps), f: phone ? 21 : 25, c: `is-num ${s.done ? "is-ok" : ""}` }, { k: `${key}word`, t: "text", x: x0 + SW - (phone ? 46 : 49), y: y0 + (phone ? 17 : 25), a: "start", s: t("swaps", "vaihtoa"), f: 13 });

        if (dots) {
          const [low, high] = run ? [Math.max(run.from, run.now), Math.min(run.from, run.now)] : [0, 0], trail = new Set();
          for (let k = low; k > high; k = up(k)) trail.add(k);
          for (let k = 1; k < n; k++) { const [x, y] = spot(up(k)), [x2, y2] = spot(k), d = Math.hypot(x2 - x, y2 - y), u = ((x2 - x) / d) * r, v = ((y2 - y) / d) * r, a = +(up(k) < at.length), b = +(k < at.length); L.push({ k: `${key}e${k}`, t: "line", x: x + a * u, y: y + a * v, x2: x2 - b * u, y2: y2 - b * v, c: trail.has(k) ? "is-cur is-bold" : "", g: trail.has(k) ? 0.15 : 0, o: trail.has(k) ? 1 : b ? 0.8 : 0.3 }); }
          at.forEach((id, k) => { const [x, y] = spot(k), now = run && k === run.now, steps = gone[k]; L.push({ k: `${key}n${id}`, t: "dot", x, y, r, s: String(items[id]), f: r > 14 ? 14 : 11, ...(now ? { c: "is-cur is-f", g: 0.3, z: 1 } : steps ? { v: shade(steps), g: 0.06, z: 0.4 } : { g: 0, z: 0.4 }), o: lit == null || steps === lit ? 1 : 0.18, start: [x, y + 16] }); });
        } else for (let k = 1; k < n; k++) ends.push(...spot(up(k)), ...spot(k));

        // How many numbers moved by 0, 1, 2, … levels.
        L.push({ k: `${key}base`, t: "line", x: cx - 6, y: base + 1, x2: cx + pitch * size + 6, y2: base + 1, c: "is-axis" });
        C.forEach((count, i) => {
          const x = cx + pitch * (i + 0.5), h = Math.max(count ? 2 : 0, (TREE.col * count) / most), dim = lit != null && lit !== i;
          L.push({ k: `${key}c${i}`, t: "area", x: x - bar / 2, y: base - h, w: bar, h, r: Math.min(5, h / 2), c: "bd-solid", tone: i ? ramp(shade(i)) : GREY, o: dim ? 0.25 : 1, start: [x - bar / 2, base - 1, bar, 1] });
          L.push({ k: `${key}h${i}`, t: "text", x, y: base - h - 10, s: comma(count), f: phone ? 11.5 : 13, c: "is-num", o: count ? (dim ? 0.35 : 1) : 0 });
          L.push({ k: `${key}i${i}`, t: "text", x, y: base + 14, s: String(i), f: phone ? 11.5 : 12.5, c: "is-code" });
        });
        L.push({ k: `${key}axis`, t: "text", x: x0 + SW / 2, y: base + (phone ? 28 : 32), s: side ? t("levels down", "tasoa alas") : t("levels up", "tasoa ylös"), f: 12 });
        C.forEach((count, i) => L.push({ k: `${key}z${i}`, t: "area", x: cx + pitch * i, y: base - TREE.col - 18, w: pitch, h: TREE.col + 34, r: 6, c: "is-pick is-line is-soft", say: `${plural(count, t("number", "luku"), t("numbers", "lukua"))}, ${plural(i, t("level", "taso"), t("levels", "tasoa"))} ${side ? t("down", "alas") : t("up", "ylös")}` }));

        const cloud = clouds[side];
        if (dots) { if (cloud.n) cloud.clear(); } else {
          const X = [], Y = [], c = [], big = [];
          for (let k = 0; k < n; k++) { const [x, y] = spot(k), room = SW / 2 ** level(k); X.push((x - x0) / SW); Y.push((y - y0 - TREE.top) / TREE.tall); c.push(k >= at.length ? 0 : lit != null && gone[k] !== lit ? size : gone[k]); big.push(k >= at.length ? 0 : Math.min(1, Math.max(0.2, (0.85 * room) / 9))); }
          cloud.palette = palette();
          cloud.set({ x: X, y: Y, c, size: big }, { time: 0.25, instant });
        }
      });
      skeleton.set({ ends, kind: range(ends.length / 4, (i) => +(level(1 + (i % (n - 1))) > 6)) });      // the lowest levels of a large tree are fainter
      curves.set({ ends: [], kind: [] });
      board.draw(L, instant);
      program.set(...(f.time && !f.paper && f.time <= ways[1].swaps.length ? ["next"] : []));
      show([]);
      ui.setCaption(own ? about(own, after(ways[own.side], f.time)) : f.cap);
    }
    function about({ side, steps }, s) {
      const count = columns(s)[steps], sum = nb(`${comma(count)} · ${steps} = `), all = comma(count * steps);
      if (!steps) return side ? t(`On the right, **${plural(count, "number", "numbers")}** didn't have to move down.`, `Oikealla **${plural(count, "luku", "lukua")}** ei joutunut laskeutumaan.`) : t(`On the left, **${plural(count, "number", "numbers")}** stayed at the end of the tree.`, `Vasemmalla **${plural(count, "luku", "lukua")}** jäi puun loppuun.`);
      return side ? t(`On the right, **${plural(count, "number", "numbers")}** moved down by ${plural(steps, "level", "levels")}. This makes ${sum}**${all} swaps**.`, `Oikealla **${plural(count, "luku", "lukua")}** laskeutui ${plural(steps, "tason", "tasoa")}. Vaihtoja on siis ${sum}**${all}**.`)
        : t(`On the left, **${plural(count, "number", "numbers")}** moved up by ${plural(steps, "level", "levels")}. This makes ${sum}**${all} swaps**.`, `Vasemmalla **${plural(count, "luku", "lukua")}** nousi ${plural(steps, "tason", "tasoa")}. Vaihtoja on siis ${sum}**${all}**.`);
    }

    // The second view. Between the sizes 1, 3, 7, 15, … the curves are straight.
    function graph(f, instant) {
      const ch = chart({ x: phone ? 34 : 64, y: phone ? 40 : 44, w: phone ? 364 : 730, h: phone ? 230 : 276, xs: [1, 1e6], ys: [0, 20], logx: true, xt: phone ? [1, 100, 1e4, 1e6] : range(7, (i) => 10 ** i), yt: [0, 5, 10, 15, 20], xf: comma, yf: String, xname: t("numbers", "lukuja"), yname: t("swaps for each number", "vaihtoja lukua kohti") }), { X, Y } = ch, L = [...ch.shapes];
      const ends = [], kind = [], from = [], to = [], sizes = [...range(19, (i) => 2 ** (i + 1) - 1), 1e6];
      for (const [q, of] of [[0, oneByOne], [1, (n) => n - Math.round(Math.log2(n + 1))]]) sizes.slice(1).forEach((b, i) => { const a = sizes[i]; ends.push(X(a), Y(of(a) / a), X(b), Y(of(b) / b)); kind.push(q); from.push(Math.log10(a) / 6); to.push(Math.log10(b) / 6); });
      curves.set({ ends, kind, from, to });
      board.clock(f.clock, instant ? 0 : 0.7);
      skeleton.set({ ends: [], kind: [] });
      clouds.forEach((c) => c.n && c.clear());
      // The marker, and its values in the corner above the curves. The names of the curves are there when the whole curves are.
      const { n } = f, a = oneByOne(n), b = together(n), x = X(n), move = { time: 0.7, ease: "io" }, x0 = X(1) + (phone ? 10 : 22), y0 = Y(20) + (phone ? 20 : 24), big = phone ? 19 : 22, far = phone ? 158 : 178;
      L.push({ k: "mark", t: "line", x, y: Y(0), x2: x, y2: Y(a / n) + 7, c: "is-hair is-strong", o: 0.6, ...move });
      L.push({ k: "pa", t: "dot", x, y: Y(a / n), r: 7, c: "is-c0 is-f", g: 0.25, ...move }, { k: "pb", t: "dot", x, y: Y(b / n), r: 7, c: "is-c2 is-f", g: 0.25, ...move });
      L.push({ k: "vn", t: "text", x: x0, y: y0, a: "start", s: t(`${comma(n)} numbers`, `${comma(n)} lukua`), f: phone ? 13.5 : 15, c: "is-strong" });
      [["a", t("one by one", "yksi kerrallaan"), a / n, "is-c0"], ["b", "build_heap", b / n, "is-c2"]].forEach(([k, name, v, c], q) => L.push({ k: `r${k}`, t: "text", x: x0, y: y0 + (phone ? 25 : 29) * (q + 1), a: "start", s: name, f: phone ? 13.5 : 15, c: q ? `is-code ${c}` : c }, { k: `v${k}`, t: "text", x: x0 + far, y: y0 + (phone ? 25 : 29) * (q + 1), a: "end", s: fixed(v, 1), f: big, c: `is-num ${c}` }));
      if (f.clock > 1) L.push({ k: "la", t: "text", x: X(phone ? 1e4 : 3e4) + (phone ? 12 : -8), y: Y(oneByOne(3e4) / 3e4) + (phone ? 38 : -17), a: phone ? "start" : "end", s: t("one by one", "yksi kerrallaan"), f: phone ? 13 : 15, c: "is-c0" }, { k: "lb", t: "text", x: X(n > 3e4 ? 2e3 : 2.5e5), y: Y(1) - 17, s: "build_heap", f: phone ? 13 : 15, c: "is-code is-c2" });
      board.draw(L, instant);
      program.set();
      show(phone ? [[t("one by one", "yksi kerrallaan"), comma(a)], ["build_heap", comma(b)]] : [[t("swaps one by one", "vaihtoja yksi kerrallaan"), comma(a)], [t("swaps with build_heap", "vaihtoja funktiolla build_heap"), comma(b)]]);
      scale?.set(Math.max(0, STEPS.indexOf(n)));      // the control shows the size that is on the stage
      ui.setCaption(typeof f.cap === "function" ? f.cap() : f.cap);
    }

    const T = tools(ui), STEPS = range(16, (i) => [10, 20, 50][i % 3] * 10 ** Math.floor(i / 3)).slice(phone ? 3 : 0);
    prepare();
    player = film(fig, make(), 1000, (f, instant) => { own = null; draw(f, instant); });
    const orders = T.toggle(t("Order", "Järjestys"), [["falling", t("falling", "laskeva")], ["random", t("random", "satunnainen")], ["heap", t("already a heap", "valmis keko")]], order, (key) => { order = key; prepare(); swap(player, make()); });
    const many = T.slider(t("Numbers", "Lukuja"), { min: 3, max: 10, value: size, format: (v) => comma(2 ** v - 1) }, (v) => { size = v; prepare(); swap(player, make()); });
    scale = T.slider(t("Numbers", "Lukuja"), { min: 0, max: STEPS.length - 1, value: STEPS.length - 1, format: (v) => comma(STEPS[v]) }, (v) => { const n = STEPS[v]; swap(player, [...make(), { n, clock: 1.2, cap: t(`For ${comma(n)} numbers in falling order, adding them one by one takes **${comma(oneByOne(n))} swaps**, compared to **${comma(together(n))}** with \`build_heap\`.`, `Kun laskevassa järjestyksessä on ${comma(n)} lukua, vaihtoja on **${comma(oneByOne(n))}**, jos luvut lisätään yksi kerrallaan, ja **${comma(together(n))}** funktiolla \`build_heap\`.`) }]); });
    const see = () => { ui.head.querySelector(".viz-title").textContent = TITLE[view]; board.size(W, H[view]); orders.el.hidden = many.el.hidden = view === "chart"; scale.el.hidden = view === "trees"; };
    const look = (key) => { const m = /^([ab])z(\d+)$/.exec(key); if (m && view === "trees") { own = { side: +(m[1] === "b"), steps: +m[2] }; draw(player.frames[player.i], false); } };
    pointed(board, player, look);
    board.pick(look);
    see();
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------------- window-minima
     A window moves over the numbers. The bright columns can still become the smallest number of a window, and the line
     that joins their tops rises from the left to the right. Below them, the deque has their positions. With a heap the
     old numbers stay in this row, although the window has gone on. The second view has 200 numbers. */
  V.register("window-minima", (fig) => {
    const TITLE = { few: t("The candidates for the smallest number", "Mitkä luvut voivat vielä olla pienimpiä?"), many: t("The steps for 200 numbers", "Montako askelta 200 lukuun kuluu?") };
    let view = "few", kind = "deque";
    const ui = V.frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("Eight numbers", "Kahdeksan lukua")], ["many", t("200 numbers", "200 lukua")]], tab: view, onTab(key) { view = key; see(); replay(player, make()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = { few: phone ? 338 : 372, many: phone ? 300 : 356 };
    const board = new Board(ui, W, H.few, { min: phone ? 340 : 640 }), show = facts(ui.stage);
    const program = new Program(ui, {
      cpp: { deque: `
while (!candidates.empty() && numbers[candidates.back()] >= numbers[i]) {  §back
    candidates.pop_back();  §back
}
candidates.push_back(i);  §push
if (candidates.front() == i - k) {  §front
    candidates.pop_front();  §front
}
if (i >= k - 1) {  §result
    result.push_back(numbers[candidates.front()]);  §result
}`, heap: `
heap.push({numbers[i], i});  §push
while (heap.top().second <= i - k) {  §old
    heap.pop();  §old
}
if (i >= k - 1) {  §result
    result.push_back(heap.top().first);  §result
}` },
      python: { deque: `
while candidates and numbers[candidates[-1]] >= numbers[i]:  §back
    candidates.pop()  §back
candidates.append(i)  §push
if candidates[0] == i - k:  §front
    candidates.popleft()  §front
if i >= k - 1:  §result
    result.append(numbers[candidates[0]])  §result`, heap: `
heapq.heappush(heap, (numbers[i], i))  §push
while heap[0][1] <= i - k:  §old
    heapq.heappop(heap)  §old
if i >= k - 1:  §result
    result.append(heap[0][0])  §result` },
    });
    const FIRST = [1, 2, 3, 5, 4, 4, 1, 2], random = rng(11), MOST = 7, N = 200;
    const walk = () => { const xs = []; let x = 46 + 20 * random(), v = 0; for (let j = 0; j < N; j++) { v = 0.72 * v + 7.4 * (random() - 0.5) + 0.018 * (52 - x); x = Math.max(4, Math.min(97, x + v)); xs.push(x); } const a = Math.min(...xs), b = Math.max(...xs); return xs.map((y) => 6 + (90 * (y - a)) / (b - a)); };
    const SETS = { few: FIRST, many: walk() }, size = { few: 3, many: 20 };
    const veil = new Lines(board, [["color-mix(in srgb, var(--vz-c1) 24%, var(--fig))", phone ? 2.6 : 4.6]], { light: 0 }), curve = new Lines(board, [["var(--fg)", phone ? 1.4 : 1.7], ["var(--vz-ok)", phone ? 2.4 : 3]]);
    let player = null, again = null, own = null;

    /* The two functions of the chapter. Each step has the positions in the deque or in the heap, and the results. */
    function run(xs, k, way) {
      const steps = [], ends = [], result = [];
      let inside = [], added = 0, removed = 0;
      const smaller = (a, b) => xs[a] < xs[b] || (xs[a] === xs[b] && a < b), top = () => (way === "deque" ? inside[0] : inside.reduce((a, b) => (smaller(b, a) ? b : a), inside[0]));
      const now = (more) => steps.push({ inside: [...inside], result: [...result], top: top(), added, removed, way, k, ...more });
      xs.forEach((x, i) => {
        let old = null;
        if (way === "deque") {
          if (inside.length && xs[inside[inside.length - 1]] >= x) now({ i, act: "come" });
          while (inside.length && xs[inside[inside.length - 1]] >= x) { const out = inside.pop(); removed++; now({ i, act: "back", out }); }
          inside.push(i); added++;
          if (inside[0] === i - k) { old = inside.shift(); removed++; }
          now({ i, act: "push", old });
        } else {
          inside.push(i); added++;
          now({ i, act: "push" });
          while (top() <= i - k) { const out = top(); inside = inside.filter((j) => j !== out); removed++; now({ i, act: "old", out }); }
        }
        if (i >= k - 1) { result.push(xs[top()]); now({ i, act: "result" }); }
        ends.push(steps[steps.length - 1]);
      });
      return { steps, ends };
    }
    // A window that shows the idea well: it has two candidates or more, and a number that is out already.
    const best = (ends, xs, k, a, b) => { let i = a, most = -1; for (let j = a; j <= b; j++) { const c = ends[j].inside.filter((q) => q > j - k).length, score = view === "many" ? c : (c > 1 ? 2 : 0) + (c < k ? 2 : 0) + c / 10; if (score > most) { most = score; i = j; } } return i; };

    function make(last = null) {
      const xs = SETS[view], k = size[view], way = view === "few" ? kind : "deque", { steps, ends } = run(xs, k, way), end = ends[ends.length - 1], F = [], told = new Set(), once = (key, cap) => (told.has(key) ? null : told.add(key) && cap), step = (f) => F.push({ xs, k, way, ends, ...f });
      const full = (i, more) => step({ ...ends[i], all: end, clock: 1.1, ...more });
      if (view === "many") {
        const each = (N - k + 1) * k, cost = t(`Every position goes into the deque once and leaves it at most once. There are therefore never more than ${nb(`2 · ${N} = ${2 * N}`)} steps, however long the window is.`, `Jokainen paikka lisätään pakkaan kerran ja poistetaan enintään kerran. Askelia on siis aina enintään ${nb(`2 · ${N} = ${2 * N}`)}, vaikka ikkuna olisi kuinka pitkä.`);
        full(best(ends, xs, k, 70, 170), { hold: 5.6, paper: true, cap: t(`The green line shows the smallest of the last ${k} numbers. ${end.added + end.removed < each ? `The deque finds it with **${end.added + end.removed} steps** in total, compared to **${comma(each)}** if we look at all of the windows as a whole.` : `For such a short window, the deque saves nothing: both methods take **${comma(each)} steps**.`}`, `Vihreä viiva näyttää ${k} viimeisen luvun pienimmän. Pakan kanssa askelia on **${end.added + end.removed}**, ja kaikkien ikkunoiden läpikäynti veisi **${comma(each)}**.`) });
        const stride = 2;
        for (let i = k - 1; i < N; i += stride) step({ ...ends[Math.min(N - 1, i)], clock: (i + 1) / N, hold: i === k - 1 ? 2.4 : 0.09, cap: t("The points are the candidates of the window. When a low number comes in, the higher candidates before it are removed.", "Pisteet ovat ikkunan ehdokkaita. Kun ikkunaan tulee pieni luku, se poistaa sitä ennen olevat suuremmat ehdokkaat.") });
        full(last ?? N - 1, { hold: 5, cap: cost });
        return F;
      }
      full(best(ends, xs, k, k - 1, xs.length - 1), { hold: 5.4, paper: true });
      const rest = way === "deque" ? t("The next windows work in the same way: larger candidates are removed at the back, and old ones at the front.", "Seuraavat ikkunat toimivat samalla tavalla: suuremmat ehdokkaat poistetaan lopusta ja vanhat alusta.")
        : t("Every new number goes into the heap, and an old one is removed when it comes to the top.", "Jokainen uusi luku lisätään kekoon, ja vanha luku poistetaan, kun se tulee huipulle.");
      // The number at the back that a new number x removes. The step in which the x comes in has this caption, too.
      const leaves = (y, x) => (y > x ? once("back", t(`A ${x} comes into the window. The ${y} is larger and leaves the window earlier, so it can never be the smallest number again. It's removed at the **back**.`, `Ikkunaan tulee luku ${x}. Luku ${y} on suurempi ja poistuu ikkunasta aikaisemmin, joten se ei voi enää olla pienin. Se poistetaan **lopusta**.`))
        : once("same", t(`Another ${x} comes into the window. Since the older one leaves the window earlier, it's no longer needed and is removed at the back.`, `Ikkunaan tulee toinen ${x}. Vanhempi poistuu ikkunasta aikaisemmin, joten sitä ei enää tarvita ja se poistetaan lopusta.`)));
      let coming = null;
      steps.forEach((q, z) => {
        const { i, act, out, old, top } = q, x = xs[i];
        if (way === "deque") {
          if (act === "come") { const next = steps[z + 1]; coming = (next.act === "back" && leaves(xs[next.out], x)) || rest; step({ ...q, code: ["back"], hold: 1.2, cap: coming }); }
          if (act === "back") { step({ ...q, code: ["back"], hold: 1.8, cap: coming || leaves(xs[out], x) || rest }); coming = null; }
          if (act === "push") step({ ...q, code: old != null ? ["push", "front"] : ["push"], hold: i < 2 ? 3.4 : old != null && !told.has("front") ? 3.8 : 1.6, cap: i === 0 ? t("The window moves over the numbers. Since the first number is a candidate, its position goes into the deque.", "Ikkuna kulkee lukujen yli. Ensimmäinen luku on ehdokas, joten sen paikka lisätään pakkaan.")
            : (old != null ? once("front", t(`The position of the ${x} goes in at the back. The ${xs[old]} is no longer in the window, so its position leaves the deque at the **front**.`, `Luvun ${x} paikka lisätään loppuun. Luku ${xs[old]} ei ole enää ikkunassa, joten sen paikka poistetaan pakan **alusta**.`))
            : q.inside.length > 1 ? once("larger", t(`The ${x} is larger than the ${xs[q.inside[q.inside.length - 2]]}, but it will stay in the window for longer. This makes it a candidate as well.`, `Luku ${x} on suurempi kuin ${xs[q.inside[q.inside.length - 2]]}, mutta se pysyy ikkunassa pidempään. Siksi sekin on ehdokas.`)) || (!told.has("result") && t(`For the same reason, the ${x} is a candidate too.`, `Samasta syystä myös luku ${x} on ehdokas.`)) : null) || rest });
        } else {
          if (act === "push") step({ ...q, code: ["push"], hold: i < 1 ? 3 : 1.4, cap: told.has("result") ? rest : t("With a heap, every number goes in, together with its position.", "Kekoon lisätään jokainen luku ja sen paikka.") });
          if (act === "old") step({ ...q, code: ["old"], hold: told.has("old") ? 1.6 : 4, cap: once("old", t(`The ${xs[out]} is at the top of the heap, although it's no longer in the window. It's therefore removed.`, `Luku ${xs[out]} on keon huipulla, mutta se ei ole enää ikkunassa. Siksi se poistetaan.`)) || rest });
        }
        if (act === "result") {
          const late = q.inside.filter((j) => j <= i - k);
          step({ ...q, code: ["result"], hold: told.has("result") && (!late.length || told.has("late")) ? 1.5 : 3.6, cap: once("result", way === "deque" ? t(`The window is full. Its smallest number is the first candidate, so a **${xs[top]}** goes into \`result\`.`, `Ikkuna on täynnä. Sen pienin luku on ensimmäinen ehdokas, joten tulokseen \`result\` lisätään **${xs[top]}**.`) : t(`The window is full, with its smallest number at the top of the heap. A **${xs[top]}** therefore goes into \`result\`.`, `Ikkuna on täynnä, ja sen pienin luku on keon huipulla. Siksi tulokseen \`result\` lisätään **${xs[top]}**.`))
            || (late.length && once("late", t(`The result is **${xs[top]}**. The ${xs[late[0]]} is no longer in the window, but since it isn't at the top either, it **stays in the heap**.`, `Tulos on **${xs[top]}**. Luku ${xs[late[0]]} ei ole enää ikkunassa, mutta se ei ole huipullakaan, joten se **jää kekoon**.`)))
            || (told.has("back") || way === "heap" ? rest : t(`The smallest number of this window is the **${xs[top]}**.`, `Tämän ikkunan pienin luku on **${xs[top]}**.`)) });
        }
      });
      const i = last ?? xs.length - 1, late = end.inside.filter((j) => j <= xs.length - 1 - k).length;
      full(i, { hold: 5, cap: last != null ? null : way === "deque" ? t(`Every position goes into the deque once and leaves it at most once. With ${xs.length} numbers, there are at most ${nb(`2 · ${xs.length} = ${2 * xs.length}`)} of these steps.`, `Jokainen paikka lisätään pakkaan kerran ja poistetaan enintään kerran, joten näitä askelia on enintään ${nb(`2 · ${xs.length} = ${2 * xs.length}`)}.`)
        : late ? t(`There ${late > 1 ? "are" : "is"} still **${plural(late, "old number", "old numbers")}** in the heap, since an old number is only removed when it comes to the top.`, `Keossa on vielä **${plural(late, "vanha luku", "vanhaa lukua")}**. Vanha luku poistetaan vasta, kun se tulee huipulle.`) : t("At the end, there are no old numbers in the heap, since all of them came to the top.", "Lopuksi keossa ei ole vanhoja lukuja, koska ne kaikki tulivat huipulle.") });
      return F;
    }
    // What the reader sees when the window ends at the position i.
    function about({ xs, k, ends, way }, i) {
      const { inside, top } = ends[i], from = Math.max(0, i - k + 1), m = xs[top], first = t(`The smallest number of this window is the **${m}**.`, `Tämän ikkunan pienin luku on **${m}**.`);
      if (way === "heap") { const late = inside.filter((j) => j < from); return late.length ? t(`${first} The ${and(late.map((j) => xs[j]))} ${late.length > 1 ? "are" : "is"} still in the heap, although the window has moved on.`, `${first} ${late.length > 1 ? "Luvut" : "Luku"} ${and(late.map((j) => xs[j]))} ${late.length > 1 ? "ovat" : "on"} yhä keossa, vaikka ikkuna on jo siirtynyt eteenpäin.`) : t(`${first} There are no old numbers in the heap.`, `${first} Keossa ei ole vanhoja lukuja.`); }
      const dark = range(i - from + 1, (q) => from + q).filter((j) => !inside.includes(j));
      if (!dark.length) return t(`${first} All of its numbers are candidates, since they get larger from left to right.`, `${first} Kaikki sen luvut ovat ehdokkaita, koska ne kasvavat vasemmalta oikealle.`);
      const d = dark[dark.length - 1], by = range(i - d, (q) => d + 1 + q).find((j) => xs[j] <= xs[d]);
      return xs[by] < xs[d] ? t(`${first} The ${xs[d]} is no longer a candidate, since the **${xs[by]}** is smaller and stays in the window for longer.`, `${first} Luku ${xs[d]} ei ole enää ehdokas, koska **${xs[by]}** on pienempi ja pysyy ikkunassa pidempään.`) : t(`${first} The older ${xs[d]} is no longer a candidate, since the newer one stays in the window for longer.`, `${first} Vanhempi ${xs[d]} ei ole enää ehdokas, koska uudempi pysyy ikkunassa pidempään.`);
    }

    const S = phone ? { x0: 15, pitch: 50, w: 37, base: 194, unit: 23, top: 14, band: 62, chip: 28, result: 112 } : { x0: 134, pitch: 78, w: 54, base: 212, unit: 26, top: 12, band: 56, chip: 34, result: 118 };
    function few(f, instant) {
      const { xs, k, way } = f, q = own != null && f.all ? { ...f, ...f.ends[own] } : f, { i, act, out, old, inside, top } = q, result = f.all ? f.all.result : q.result, deque = way === "deque", L = [], X = (j) => S.x0 + S.pitch * (j + 0.5), Y = (x) => S.base - S.unit * x, CY = S.base + S.band, RY = S.base + S.result, from = Math.max(0, i - k + 1), n = xs.length;
      const done = f.all || act === "result", m = xs[top];
      // The window reaches from the columns down to the deque.
      const wx = X(from) - S.pitch / 2 + 2, ww = S.pitch * (i - from + 1) - 4;
      L.push({ k: "band", t: "area", x: S.x0 - 4, y: CY - S.chip / 2 - 5, w: S.pitch * n + 8, h: S.chip + 10, r: 12, c: "is-soft", o: 0.55 });
      for (const [key, c] of [["glass", "is-soft"], ["window", "is-line"]]) L.push({ k: key, t: "area", x: wx, y: S.top, w: ww, h: CY + S.chip / 2 + 13 - S.top, r: 14, c: `is-cur ${c}`, o: 0.9 });
      L.push({ k: "ground", t: "line", x: S.x0 - 4, y: S.base + 1, x2: X(n - 1) + S.pitch / 2 + 4, y2: S.base + 1, c: "is-axis" });
      xs.forEach((x, j) => {
        const inWindow = j >= from && j <= i, held = inside.includes(j), now = j === i && (act === "come" || act === "back"), bad = j === out, first = j === top && !now && (done || held);
        const c = bad ? "is-bad is-f" : now ? "is-cur is-f" : !held ? "" : !inWindow ? "is-c7" : first && done ? "is-ok is-f" : "is-done is-f", o = held || now || bad || j > i ? 1 : inWindow ? 0.5 : 0.3;
        L.push({ k: `n${j}`, t: "cell", x: X(j), y: Y(x / 2), w: S.w, h: S.unit * x, r: 6, c, o, g: now || (first && done) ? 0.22 : bad ? 0.15 : held && inWindow ? 0.06 : 0, z: held || now ? 0.6 : 0.3, start: [X(j), S.base - 1, S.w, 2] });
        L.push({ k: `t${j}`, t: "text", x: X(j), y: S.base - S.unit / 2, s: String(x), f: phone ? 13.5 : 15.5, c: `is-num ${bad || now || (held && inWindow) ? "is-on-fill" : ""}`, o: Math.max(o, 0.6) });
        L.push({ k: `i${j}`, t: "text", x: X(j), y: S.base + (phone ? 14 : 15), s: String(j), f: phone ? 11.5 : 13, c: `is-code${j === i ? " is-cur" : ""}` });
      });

      // The new number and the larger one that it removes.
      if (act === "back") L.push({ k: "level", t: "line", x: X(i) - S.w / 2, y: Y(xs[i]), x2: X(out) - S.w / 2 - 4, y2: Y(xs[i]), c: "is-cur is-dash", start: [X(i) - S.w / 2, Y(xs[i])], time: 0.4, ease: "io" });
      // The smallest number of the window.
      if (done) L.push({ k: "least", t: "line", x: wx + 2, y: Y(m), x2: wx + ww - 2, y2: Y(m), c: "is-ok is-dash", time: 0.45, ease: "io" });
      // The tops of the candidates rise from the left to the right.
      if (deque) inside.forEach((j, q) => {
        if (q) { const a = inside[q - 1]; L.push({ k: `s${j}`, t: "line", x: X(a), y: Y(xs[a]), x2: X(j), y2: Y(xs[j]), c: "is-c3 is-bold", g: 0.1, start: [X(a), Y(xs[a])] }, { k: `l${j}`, t: "line", x: X(a) + S.chip / 2 + 2, y: CY, x2: X(j) - S.chip / 2 - 2, y2: CY, c: "is-done is-bold", g: 0 }); }
        L.push({ k: `d${j}`, t: "dot", x: X(j), y: Y(xs[j]), r: phone ? 4 : 5, c: "is-c3 is-f", g: 0.12, z: 0.8 });
      });

      // The deque has positions, and the heap has the numbers.
      const text = (j) => (deque ? String(j) : String(xs[j])), chip = { t: "cell", w: phone ? 32 : 40, h: S.chip, r: 9, f: phone ? 14 : 16.5 };
      inside.forEach((j) => { const late = j < from, first = j === top && done; L.push({ k: `c${j}`, ...chip, x: X(j), y: CY, s: text(j), c: `${deque ? "is-mono" : ""} ${late ? "is-c7 is-ghost" : first ? "is-ok is-f" : "is-done is-f"}`, g: late ? 0 : first ? 0.2 : 0.05, z: late ? 0.2 : 0.5, start: [X(j), deque ? S.base + 15 : S.base - S.unit / 2, 16, 14], ...(j === i && act === "push" ? { delay: 0.15 } : {}) }); });
      if (out != null) L.push({ k: `c${out}`, ...chip, x: X(out), y: CY, s: text(out), c: `${deque ? "is-mono" : ""} is-bad is-f`, g: 0.12, z: 0.5 });
      if (old != null) L.push({ k: `c${old}`, ...chip, x: X(old) - S.pitch * 0.5, y: CY, s: text(old), c: "is-mono is-c7", g: 0, o: 0, time: 0.6 });

      // The results stand below the last column of their windows.
      result.forEach((r, j) => { const e = j + k - 1, now = done && e === i; L.push({ k: `r${j}`, ...chip, x: X(e), y: RY, s: String(r), c: `is-ok ${now ? "is-f" : ""}`, g: now ? 0.2 : 0, z: 0.4, ...(act === "result" && e === i && !f.all ? { start: [X(top), S.base - S.unit / 2, 18, 16], time: 0.6, ease: "io" } : {}) }); });
      if (phone) L.push({ k: "name-c", t: "text", x: ww > 90 ? wx + 9 : wx + ww + 8, y: CY - S.chip / 2 - 14, a: "start", s: deque ? "candidates" : "heap", f: 12, c: "is-code" }, { k: "name-r", t: "text", x: S.x0 - 2, y: RY, a: "start", s: "result", f: 12, c: "is-code" });
      else [["n", "numbers", S.base - S.unit / 2], ["c", deque ? "candidates" : "heap", CY], ["r", "result", RY]].forEach(([key, s, y]) => L.push({ k: `name-${key}`, t: "text", x: S.x0 - 16, y, a: "end", s, f: 13.5, c: "is-code" }));

      xs.forEach((x, j) => L.push({ k: `z${j}`, t: "area", x: X(j) - S.pitch / 2, y: 0, w: S.pitch, h: S.base + 24, r: 0, grip: [X(j), S.base - x * S.unit], c: "is-pick is-line is-soft is-grab", say: t(`the number ${x} at the position ${j}`, `luku ${x} paikassa ${j}`) }));
      veil.set({ ends: [], kind: [] });
      curve.set({ ends: [], kind: [] });
      board.draw(L, instant);
      program.show(way);
      program.set(...(f.code || []));
      show([[t("in the window", "ikkunassa"), i - from + 1], [deque ? t("in the deque", "pakassa") : t("in the heap", "keossa"), inside.length]]);
      ui.setCaption(f.all && (own != null || !f.cap) ? about(f, own ?? f.i) : f.cap);
    }

    /* The second view. The curve is there from the beginning, and the line of the smallest numbers grows behind the
       window. */
    const M = phone ? { x0: 12, w: 406, top: 18, low: 268 } : { x0: 26, w: 808, top: 20, low: 326 };
    function many(f, instant) {
      const { xs, k, ends } = f, q = own != null && f.all ? { ...f, ...ends[own] } : f, { i, inside, top } = q, L = [], pitch = M.w / N, X = (j) => M.x0 + pitch * (j + 0.5), Y = (x) => M.low - ((M.low - M.top) * x) / 100, from = i - k + 1;
      const E = [], kindOf = [], a = [], b = [], VE = [], va = [];
      const line = (x, y, x2, y2, c, s, e) => { E.push(x, y, x2, y2); kindOf.push(c); a.push(s); b.push(e); };
      for (let j = 1; j < N; j++) line(X(j - 1), Y(xs[j - 1]), X(j), Y(xs[j]), 0, 0, 0);
      for (let j = k - 1; j < N; j++) {
        const y = Y(xs[ends[j].top]), before = j > k - 1 ? Y(xs[ends[j - 1].top]) : y, s = j / N;
        if (Math.abs(before - y) > 0.5) line(X(j) - pitch / 2, before, X(j) - pitch / 2, y, 1, s, s);
        line(X(j) - pitch / 2, y, X(j) + pitch / 2, y, 1, s, (j + 1) / N);
        if (y - Y(xs[j]) > 5) { VE.push(X(j), Y(xs[j]) + 2.5, X(j), y - 2.5); va.push(s); }
      }
      curve.set({ ends: E, kind: kindOf, from: a, to: b });
      veil.set({ ends: VE, kind: va.map(() => 0), from: va, to: va });
      board.clock(f.clock, instant ? 0 : 0.09);
      const quick = f.all ? { time: 0.3, ease: "io" } : { time: 0.09, ease: "lin" }, wx = X(from) - pitch / 2, ww = pitch * k;
      for (const [key, c] of [["glass", "is-soft"], ["window", "is-line"]]) L.push({ k: key, t: "area", x: wx - 2, y: M.top - 8, w: ww + 4, h: M.low - M.top + 14, r: 10, c: `is-cur ${c}`, o: 0.9, ...quick });
      L.push({ k: "least", t: "line", x: X(top), y: Y(xs[top]), x2: wx + ww, y2: Y(xs[top]), c: "is-ok is-dash", ...quick });
      inside.forEach((j, z) => {
        if (z) { const p = inside[z - 1]; L.push({ k: `s${j}`, t: "line", x: X(p), y: Y(xs[p]), x2: X(j), y2: Y(xs[j]), c: "is-c3", g: 0.08, time: 0.09 }); }
        L.push({ k: `d${j}`, t: "dot", x: X(j), y: Y(xs[j]), r: z ? (phone ? 3.6 : 4.6) : phone ? 5 : 6.4, c: z ? "is-c3 is-f" : "is-ok is-f", g: z ? 0.08 : 0.25, z: 0.8 });
      });
      L.push({ k: "ground", t: "line", x: M.x0 - 6, y: M.low + 6, x2: M.x0 + M.w + 6, y2: M.low + 6, c: "is-axis" });
      range(N / 4, (z) => L.push({ k: `z${4 * z + 2}`, t: "area", x: M.x0 + 4 * z * pitch, y: 0, w: 4 * pitch, h: M.low + 8, r: 0, c: "is-pick is-line is-soft", say: t(`the window around the position ${4 * z + 2}`, `ikkuna paikan ${4 * z + 2} ympärillä`) }));
      board.draw(L, instant);
      program.show("deque");
      program.set();
      const each = f.all ? (N - k + 1) * k : (i - k + 2) * k, steps = f.all ? f.all.added + f.all.removed : q.added + q.removed;
      show([[phone ? t("deque", "pakka") : t("steps with the deque", "askelia pakan kanssa"), comma(steps)], [phone ? t("whole windows", "kokonaiset ikkunat") : t("steps when we look at whole windows", "askelia, kun ikkunat käydään läpi kokonaan"), comma(each)]]);
      ui.setCaption(own != null && f.all ? t(`**${inside.length}** of the ${k} numbers in this window ${inside.length === 1 ? "is a candidate" : "are candidates"}. The green point is the smallest one.`, `Ikkunan ${k} luvusta ehdokkaita on **${inside.length}**. Vihreä piste on pienin.`) : f.cap);
    }
    const draw = (f, instant) => (view === "few" ? few : many)(f, instant);

    const T = tools(ui), see = () => { ui.head.querySelector(".viz-title").textContent = TITLE[view]; board.size(W, H[view]); structure.el.hidden = again.hidden = view === "many"; for (const key of ["few", "many"]) K[key].el.hidden = key !== view; };
    player = film(fig, make(), 1000, (f, instant) => { own = null; draw(f, instant); });
    const structure = T.toggle(t("Positions in a", "Paikat"), [["deque", t("deque", "pakassa")], ["heap", t("heap", "keossa")]], kind, (key) => { kind = key; swap(player, make()); });
    const K = { few: T.slider(t("Window", "Ikkuna"), { min: 2, max: 6, value: size.few }, (v) => { size.few = v; swap(player, make()); }), many: T.slider(t("Window", "Ikkuna"), { min: 2, max: 60, value: size.many }, (v) => { size.many = v; swap(player, make()); }) };
    T.button(t("Other numbers", "Toiset luvut"), () => { SETS[view] = view === "many" ? walk() : range(8, () => 1 + Math.floor(random() * MOST)); replay(player, make()); }, "is-primary");
    again = T.button(t("The first numbers", "Ensimmäiset luvut"), () => { SETS.few = FIRST; swap(player, make()); });
    // The window goes to the column at which the reader points, or which the reader moves.
    const around = (j) => { const k = size[view]; return Math.max(k - 1, Math.min(SETS[view].length - 1, j + Math.floor(k / 2))); };
    const look = (key) => { const f = player.frames[player.i]; if (key[0] === "z" && f.all) { own = around(+key.slice(1)); draw(f, false); } };
    pointed(board, player, look);
    board.pick(look);
    board.drag((key, x, y, phase) => {
      const j = +key.slice(1), v = Math.max(1, Math.min(MOST, Math.round((S.base - y) / S.unit)));
      if (phase === "start") { if (player.playing) player.pause(); return; }
      if (view !== "few" || v === SETS.few[j]) return;
      SETS.few = SETS.few.map((q, z) => (z === j ? v : q));
      swap(player, make(around(j)));
    });
    see();
    player.playWhenVisible();
  });

  /* ---------------------------------------------------------------------------- median
     Two heaps lie on their sides, top to top, like a sand clock that has fallen over. From the left to the right the
     numbers get larger, so the place where the tops touch is the median. Below them is the same story in time: the
     numbers as points, and the lines of the median and of the average. In the second view, the colour of a point says in
     which heap it is, so the line of the median is the border between the two colours. */
  V.register("median", (fig) => {
    const TITLE = { few: t("The median between two heaps", "Missä puolikkaat koskettavat toisiaan?"), many: t("The times of 2,000 requests", "Kuinka kauan pyyntö kestää?") };
    let view = "few";
    const ui = V.frame(fig, { title: TITLE.few, split: true, tabs: [["few", t("Seven numbers", "Seitsemän lukua")], ["many", t("2,000 requests", "2 000 pyyntöä")]], tab: view, onTab(key) { view = key; see(); replay(player, view === "few" ? opening() : flood()); } });
    const phone = fig.clientWidth < 560, W = phone ? 430 : 860, H = { few: phone ? 366 : 404, many: phone ? 362 : 410 };
    const board = new Board(ui, W, H.few, { min: phone ? 340 : 640 });
    const LOWER = () => (inPython() ? "_lower" : "lower_"), UPPER = () => (inPython() ? "_upper" : "upper_");
    const program = new Program(ui, {
      cpp: `
void add(int x) {
    if (lower_.empty() || x <= lower_.top()) {  §low
        lower_.push(x);  §low
    } else {  §high
        upper_.push(x);  §high
    }
    if (lower_.size() > upper_.size() + 1) {  §right
        upper_.push(lower_.top());  §right
        lower_.pop();  §right
    } else if (upper_.size() > lower_.size()) {  §left
        lower_.push(upper_.top());  §left
        upper_.pop();  §left
    }
}`,
      python: `
def add(self, x):
    if not self._lower or x <= -self._lower[0]:  §low
        heapq.heappush(self._lower, -x)  §low
    else:  §high
        heapq.heappush(self._upper, x)  §high
    if len(self._lower) > len(self._upper) + 1:  §right
        heapq.heappush(self._upper, -heapq.heappop(self._lower))  §right
    elif len(self._upper) > len(self._lower):  §left
        heapq.heappush(self._lower, -heapq.heappop(self._upper))  §left`,
    });
    const NUMBERS = [20, 31, 18, 25, 60000, 22, 19], NEXT = [17, 5000, 28, 12, 900, 24, 35], EMPTY = { xs: [], lower: [], upper: [], meds: [] }, MOST = phone ? 12 : 14, LOW = 1, HIGH = 1e5;
    const some = (x) => (x < 1000 ? fixed(x, Number.isInteger(x) ? 0 : 1) : comma(x)), means = (xs) => { let sum = 0; return xs.map((x, j) => (sum += x) / (j + 1)); }, last = (xs) => xs[xs.length - 1];
    let player = null, own = null, controls = null, told = new Set();
    const once = (key, cap) => (told.has(key) ? null : told.add(key) && cap);

    /* The method `add` of the chapter. A step shows the two heaps in the middle of it, and `after` is the state at the
       end. In a heap, `above(a, b)` says whether the number a belongs closer to the top than b. */
    function adding(s, v, slow) {
      const F = [], id = s.xs.length, xs = [...s.xs, v], half = { lower: [...s.lower], upper: [...s.upper] }, above = { lower: (a, b) => xs[a] > xs[b], upper: (a, b) => xs[a] < xs[b] };
      const step = (more) => F.push({ xs, lower: [...half.lower], upper: [...half.upper], meds: s.meds, mover: id, ...more });
      const tip = s.lower.length ? xs[s.lower[0]] : null, side = tip == null || v <= tip ? "lower" : "upper", code = [side === "lower" ? "low" : "high"];
      const change = (h, a, b) => { [h[a], h[b]] = [h[b], h[a]]; return [h[a], h[b]]; };
      const rise = (q, k) => { const h = half[q]; if (k > 0 && above[q](h[k], h[up(k)])) { const pair = change(h, k, up(k)); return [up(k), pair]; } return null; };
      const sink = (q, k) => { const h = half[q], l = 2 * k + 1; if (l >= h.length) return null; const c = l + 1 < h.length && above[q](h[l + 1], h[l]) ? l + 1 : l; return above[q](h[c], h[k]) ? [c, change(h, k, c)] : null; };
      step({ wait: true, sign: tip == null ? null : `${some(v)} ${v < tip ? "<" : v > tip ? ">" : "="} ${some(tip)}`, code, ms: slow ? 3200 : 1700, cap: tip == null ? t("The two heaps lie on their sides, with their tops in the middle. The first number goes into the **lower half**.", "Keot ovat kyljellään, ja niiden huiput ovat keskellä. Ensimmäinen luku lisätään **alempaan puolikkaaseen**.")
        : side === "lower" ? once("low", t(`The ${some(v)} isn't larger than the ${some(tip)} at the top of the lower half, so it belongs to the **lower half** as well.`, `Luku ${some(v)} ei ole suurempi kuin alemman puolikkaan huipulla oleva ${some(tip)}, joten se kuuluu **alempaan puolikkaaseen**.`)) || t(`The ${some(v)} goes into the **lower half**, since it isn't larger than the ${some(tip)}.`, `Luku ${some(v)} lisätään **alempaan puolikkaaseen**, koska se ei ole suurempi kuin ${some(tip)}.`)
        : once("high", t(`The ${some(v)} is larger than the ${some(tip)} at the top of the lower half, so it belongs to the **upper half**.`, `Luku ${some(v)} on suurempi kuin alemman puolikkaan huipulla oleva ${some(tip)}, joten se kuuluu **ylempään puolikkaaseen**.`)) || t(`The ${some(v)} goes into the **upper half**, since it's larger than the ${some(tip)}.`, `Luku ${some(v)} lisätään **ylempään puolikkaaseen**, koska se on suurempi kuin ${some(tip)}.`) });
      half[side].push(id);
      step({ code, ms: slow ? 1100 : 800 });
      for (let k = half[side].length - 1, up1; (up1 = rise(side, k)); ) { k = up1[0]; step({ pairs: [up1[1]], code, ms: told.has(side) ? 1100 : 3000, cap: once(side, side === "lower" ? t(`The lower half is a heap with the **largest** number at the top. The ${some(xs[up1[1][0]])} and the ${some(xs[up1[1][1]])} therefore change places.`, `Alempi puolikas on keko, jonka huipulla on **suurin** luku. Siksi luvut ${some(xs[up1[1][0]])} ja ${some(xs[up1[1][1]])} vaihtavat paikkaa.`)
        : t(`The upper half is a heap with the **smallest** number at the top. The ${some(xs[up1[1][0]])} and the ${some(xs[up1[1][1]])} therefore change places.`, `Ylempi puolikas on keko, jonka huipulla on **pienin** luku. Siksi luvut ${some(xs[up1[1][0]])} ja ${some(xs[up1[1][1]])} vaihtavat paikkaa.`)) }); }
      const from = half.lower.length > half.upper.length + 1 ? "lower" : half.upper.length > half.lower.length ? "upper" : null;
      if (from) {
        const to = from === "lower" ? "upper" : "lower", h = half[from], jump = h[0], end = h.pop(), way = [from === "lower" ? "right" : "left"];
        step({ mover: null, ready: jump, code: way, ms: slow ? 3000 : 1700, lower: [...s.lower], upper: [...s.upper], ...(from === "lower" ? { lower: [...h, end] } : { upper: [...h, end] }), cap: from === "upper" ? t("The upper half now has more numbers than the lower one, so its top number **moves to the other side**.", "Nyt ylemmässä puolikkaassa on enemmän lukuja kuin alemmassa. Siksi sen huipulla oleva luku **siirretään toiselle puolelle**.") : t("The lower half now has two numbers more than the upper one, so its top number **moves to the other side**.", "Nyt alemmassa puolikkaassa on kaksi lukua enemmän kuin ylemmässä. Siksi sen huipulla oleva luku **siirretään toiselle puolelle**.") });
        if (h.length) h[0] = end;
        half[to].push(jump);
        step({ mover: null, jump, code: way, ms: 1300 });
        for (let a = 0, b = half[to].length - 1, down = 1, high = 1; down || high; ) {
          down = down && h.length ? sink(from, a) : null; high = high && rise(to, b);
          if (down) a = down[0]; if (high) b = high[0];
          if (down || high) step({ mover: null, pairs: [down, high].filter(Boolean).map((q) => q[1]), code: way, ms: 900 });
        }
      }
      const meds = [...s.meds, xs[half.lower[0]]], mean = means(xs), m = last(meds), old = s.meds.length ? last(s.meds) : m, avg = last(mean), leap = id && avg > 3 * mean[id - 1] && m <= 2 * old;
      step({ mover: null, meds, done: true, code: [], ms: leap ? 4800 : slow ? 3000 : 2000, cap: once("median", t(`The median is always at the top of the lower half. At the moment, it's **${some(m)}**.`, `Mediaani on aina alemman puolikkaan huipulla. Nyt se on **${some(m)}**.`))
        || (leap ? (m === old ? t(`The average jumps to **${some(avg)}**, while the median is still **${some(m)}**.`, `Keskiarvo hyppää arvoon **${some(avg)}**, mutta mediaani on edelleen **${some(m)}**.`) : t(`The average jumps to **${some(avg)}**, while the median only moves from ${some(old)} to **${some(m)}**.`, `Keskiarvo hyppää arvoon **${some(avg)}**, mutta mediaani muuttuu vain luvusta ${some(old)} lukuun **${some(m)}**.`)) : null) });
      const after = { xs, lower: half.lower, upper: half.upper, meds };
      return F.map((f) => ({ ...f, after }));
    }
    const all = (xs) => { const was = told; told = new Set(); const s = xs.reduce((q, v) => last(adding(q, v)).after, EMPTY); told = was; return s; };
    // The finished picture of a state.
    function full(s, more) {
      const m = last(s.meds), avg = last(means(s.xs)), most = Math.max(...s.xs);
      return { ...s, after: s, done: true, full: true, code: [], ms: 5600, cap: avg > 2 * m && most > 10 * m ? t(`The ${some(most)} pulls the average up to **${some(avg)}**. The median, which is where the two halves touch, is only **${some(m)}**.`, `Luku ${some(most)} nostaa keskiarvon arvoon **${some(avg)}**. Mediaani on siinä, missä puolikkaat koskettavat toisiaan, ja se on vain **${some(m)}**.`)
        : t(`The two halves touch at the median, which is **${some(m)}**. The average is **${some(avg)}**.`, `Mediaani on siinä, missä puolikkaat koskettavat toisiaan. Se on **${some(m)}**, ja keskiarvo on **${some(avg)}**.`), ...more };
    }
    const spoken = (F) => { let cap = ""; return F.map((f) => ({ ...f, cap: (cap = f.cap || cap) })); };
    // The whole story of a list of numbers, with the finished picture before and after it.
    function opening(xs = NUMBERS) {
      told = new Set();
      const F = [full(all(xs), { paper: true })];
      let s = EMPTY;
      xs.forEach((v, j) => { const more = adding(s, v, j < 2); F.push(...more); s = last(more).after; });
      F.push(full(s, xs !== NUMBERS ? { ms: 5000 } : { ms: 5000, cap: t("The median has hardly changed. You can add more numbers, or drag one of the points up or down.", "Mediaani ei ole juuri muuttunut. Voit lisätä lukuja tai vetää pisteitä ylös ja alas.") }));
      return spoken(F);
    }

    const G = phone ? { C: 215, CY: 94, root: 26, dx: 62, base: 184, slope: 0.46, gap: 8, w: 47, h: 22, f: 11.5 } : { C: 430, CY: 116, root: 38, dx: 110, base: 306, slope: 0.34, gap: 8, w: 68, h: 28, f: 14.5 };
    const place = (side, k) => { const L = level(k), d = G.root + G.dx * L, j = k - firstOf(L), far = G.slope * (d - G.w / 2 - G.gap) - G.h / 2 - 2; return [Math.max(G.w / 2 + 2, G.C + (side === "lower" ? -d : d)), G.CY + (L ? -far + (2 * far * j) / (2 ** L - 1) : 0)]; };
    // The two parts of the sand clock. Their lines move, and their light changes at once.
    const glass = (cy, a, b, slope, gap) => [["lower", -1, a, "is-c1"], ["upper", 1, b, "is-c0"]].flatMap(([key, d, len, c]) => { const x = G.C + d * gap, x2 = x + d * len, h = slope * len; return [{ k: `gf-${key}${Math.round(len)}`, t: "path", d: `M${x} ${cy}L${x2} ${cy - h}V${cy + h}Z`, c: `is-fill ${c}` }, { k: `g1-${key}`, t: "line", x, y: cy, x2, y2: cy - h, c, o: 0.6 }, { k: `g2-${key}`, t: "line", x, y: cy, x2, y2: cy + h, c, o: 0.6 }, { k: `g3-${key}`, t: "line", x: x2, y: cy - h, x2, y2: cy + h, c, o: 0.6 }]; });

    const Q = phone ? { x: 54, y: 216, w: 270, h: 112, f: 11.5 } : { x: 92, y: 248, w: 582, h: 122, f: 13 };
    function few(f, instant) {
      const { xs, lower, upper, meds, mover, wait, ready, jump, pairs } = f, L = [], n = xs.length, m = last(meds), moved = new Map();
      (pairs || []).forEach(([a, b]) => { moved.set(a, -1); moved.set(b, 1); });
      L.push(...glass(G.CY, G.base - G.gap, G.base - G.gap, G.slope, G.gap));
      for (const [key, h] of [["lower", lower], ["upper", upper]]) h.forEach((id, k) => { if (k && !(wait && id === mover)) { const [x, y] = place(key, up(k)), [x2, y2] = place(key, k), d = key === "lower" ? -1 : 1; L.push({ k: `e-${key}${k}`, t: "line", x: x + (d * G.w) / 2, y, x2: x2 - (d * G.w) / 2, y2, c: key === "lower" ? "is-c1" : "is-c0", o: 0.7 }); } });
      const names = phone ? [G.C - G.base, "start", G.CY + 97, 12.5] : [G.C - G.base - 16, "end", G.CY - 88, 14.5];
      L.push({ k: "n-lower", t: "text", x: names[0], y: names[2], a: names[1], s: LOWER(), f: names[3], c: "is-code is-c1" }, { k: "n-upper", t: "text", x: W - names[0], y: names[2], a: phone ? "end" : "start", s: UPPER(), f: names[3], c: "is-code is-c0" });

      // The numbers. The top of the lower half is the median.
      const node = (id, x, y, c, more) => L.push({ k: `n${id}`, t: "cell", x, y, w: G.w, h: G.h, r: G.h / 2, s: some(xs[id]), f: G.f, c, g: 0, z: 0.4, ...more });
      for (const [key, h] of [["lower", lower], ["upper", upper]]) h.forEach((id, k) => {
        const [x, y] = place(key, k), tip = key === "lower" && !k && f.done, hot = id === mover || id === ready || id === jump, lit = own != null && f.full && own === id;
        node(id, x, y, tip ? "is-ok is-f" : hot || lit ? "is-cur is-f" : key === "lower" ? "is-c1" : "is-c0", { g: tip ? 0.3 : hot || lit ? 0.22 : 0, z: hot || tip ? 0.8 : 0.4, start: [G.C, -20], ...(id === jump ? { hop: phone ? 34 : 46, time: 0.8, ease: "io", z: 2 } : moved.has(id) ? { hop: moved.get(id) * (phone ? 16 : 22), time: 0.6, ease: "io" } : id === mover ? { time: 0.7, ease: "io" } : { time: 0.6, ease: "io" }) });
      });
      if (wait) {
        const y = phone ? 16 : 20;
        node(mover, G.C, y, "is-cur is-f", { g: 0.28, z: 1, start: [G.C, -24], time: 0.6, ease: "io" });
        if (f.sign) { const w = (phone ? 7.4 : 8.4) * f.sign.length + 14, [x2, y2] = place("lower", 0); L.push({ k: "look", t: "line", x: G.C - 6, y: y + G.h / 2 + 2, x2: x2 + 6, y2: y2 - G.h / 2 - 3, c: "is-cur is-bold", start: [G.C - 6, y + G.h / 2 + 2], delay: 0.35 }, { k: "sign", t: "cell", x: G.C + G.w / 2 + w / 2 + 8, y, w, h: phone ? 22 : 25, r: 12, s: f.sign, f: phone ? 12 : 14, c: "is-mono is-cur", g: 0.06, z: 0.9, delay: 0.35 }); }
      }
      if (f.done && m != null) L.push({ k: "word", t: "text", x: place("lower", 0)[0] + (phone ? 14 : 0), y: G.CY - G.h / 2 - (phone ? 20 : 18), s: t("median", "mediaani"), f: phone ? 12.5 : 14, c: "is-strong is-ok" });

      // The same numbers in time.
      const pitch = Q.w / Math.max(7, n), X = (j) => Q.x + pitch * (j + 0.5), ch = chart({ k: "few", x: Q.x, y: Q.y, w: pitch * (n - 0.5) + 9, h: Q.h, xs: [0, 1], ys: [LOW, HIGH], logy: true, yt: phone ? [1, 100, 1e4] : [1, 10, 100, 1000, 1e4, 1e5], yf: comma }), Y = (v) => ch.Y(Math.max(LOW, Math.min(HIGH, v))), mean = means(xs), k = meds.length;
      L.push(...ch.shapes);
      const wide = (v) => some(v).length * (phone ? 6.9 : 7.8), stagger = xs.some((v, j) => j && (wide(v) + wide(xs[j - 1])) / 2 + 5 > pitch);
      for (let j = 1; j < k; j++) {
        L.push({ k: `a${j}`, t: "line", x: X(j - 1), y: Y(mean[j - 1]), x2: X(j), y2: Y(mean[j]), c: "is-bad", g: 0.04, start: [X(j - 1), Y(mean[j - 1])], time: 0.5, ease: "io" });
        L.push({ k: `m${j}`, t: "line", x: X(j - 1), y: Y(meds[j - 1]), x2: X(j), y2: Y(meds[j]), c: "is-ok is-bold", g: 0.12, start: [X(j - 1), Y(meds[j - 1])], time: 0.5, ease: "io" });
      }
      xs.forEach((v, j) => {
        const lit = own === j && f.full, c = lower.includes(j) ? "is-c1" : upper.includes(j) ? "is-c0" : "is-cur";
        L.push({ k: `p${j}`, t: "dot", x: X(j), y: Y(v), r: phone ? 4.6 : 5.6, c: `${j === mover || lit ? "is-cur" : c} is-f`, g: j === mover || lit ? 0.25 : 0.05, z: 0.7, start: [X(j), Q.y - 24] });
        L.push({ k: `x${j}`, t: "text", x: X(j), y: Q.y + Q.h + 15 + (stagger && j % 2 ? 13 : 0), s: some(v), f: Q.f, c: `is-num${lit || j === mover ? " is-cur" : ""}` });
        if (lit) L.push({ k: "at", t: "line", x: X(j), y: Q.y, x2: X(j), y2: Q.y + Q.h, c: "is-hair is-cur", o: 0.7 }, { k: "at-m", t: "dot", x: X(j), y: Y(meds[j]), r: 5, c: "is-ok is-f", g: 0.2, z: 0.9 }, { k: "at-a", t: "dot", x: X(j), y: Y(mean[j]), r: 5, c: "is-bad is-f", g: 0.2, z: 0.9 });
      });
      if (k) {
        // The names of the two lines have the order of their values, and they never touch each other.
        const x = X(k - 1) + 15, far = phone ? 15 : 17, ym = Y(meds[k - 1]), ya = mean[k - 1] < meds[k - 1] ? Math.max(Y(mean[k - 1]), ym + far) : Math.min(Y(mean[k - 1]), ym - far), up = Math.max(0, Math.max(ym, ya) - (Q.y + Q.h - 7)), seen = k < n ? 0 : 1;
        if (k === 1) L.push({ k: "a0", t: "dot", x: X(0), y: ym, r: phone ? 4.6 : 5.6, c: "is-ok is-f", g: 0.2, z: 0.8 });
        L.push({ k: "l-m", t: "text", x, y: ym - up, a: "start", s: t(`median ${some(meds[k - 1])}`, `mediaani ${some(meds[k - 1])}`), f: Q.f + 0.5, c: "is-strong is-ok", o: seen });
        if (k > 1) L.push({ k: "l-a", t: "text", x, y: ya - up, a: "start", s: t(`average ${some(mean[k - 1])}`, `keskiarvo ${some(mean[k - 1])}`), f: Q.f + 0.5, c: "is-bad", o: seen });
      }
      xs.forEach((v, j) => L.push({ k: `z${j}`, t: "area", x: X(j) - pitch / 2, y: Q.y - 8, w: pitch, h: Q.h + 26, r: 0, grip: [X(j), Y(v)], c: "is-pick is-line is-soft is-grab", say: t(`number ${j + 1}, ${some(v)}`, `luku ${j + 1}, ${some(v)}`) }));
      if (cloud.n) cloud.clear();
      border.set({ ends: [], kind: [] });
      board.draw(L, instant);
      program.set(...(f.code || []));
      ui.setCaption(own != null && f.full ? (own ? t(`After ${own + 1} numbers, the median was **${some(meds[own])}** and the average **${some(mean[own])}**.`, `Kun lukuja oli ${own + 1}, mediaani oli **${some(meds[own])}** ja keskiarvo **${some(mean[own])}**.`) : t(`The first number was ${some(xs[0])}, so this was also the median and the average.`, `Ensimmäinen luku oli ${some(xs[0])}, joten myös mediaani ja keskiarvo olivat **${some(xs[0])}**.`)) : f.cap);
      if (controls) controls(f.after);
    }

    /* The second view. The class is the same, but the lower half can have another share of the numbers. */
    const N = 2000, R = phone ? { x: 50, y: 112, w: 272, h: 212, cy: 50, long: 150, slope: 0.2 } : { x: 76, y: 116, w: 640, h: 252, cy: 52, long: 270, slope: 0.15 }, luck = rng(29), dice = range(N, () => [luck(), Math.max(10.5, 26 * Math.exp(0.86 * (luck() + luck() + luck() - 1.5))), 300 * 10 ** (1.4 * luck())]);
    range(N).sort((a, b) => dice[a][0] - dice[b][0]).forEach((j, rank) => { dice[j][0] = rank / N; });      // now exactly 2 % are below 0.02
    let share = 0.5, slow = 2;
    const cloud = new Points(board, [R.x, R.y, R.w, R.h], { palette: ["var(--vz-c1)", "var(--vz-c0)"], size: phone ? 2.1 : 3, arc: 0, under: true }), border = new Lines(board, [["var(--vz-bad)", phone ? 1.8 : 2.2], ["var(--vz-ok)", phone ? 2.6 : 3.2]]);
    const FAST = 10, TOP = 1e4, time = (v) => nb(v < 1000 ? `${fixed(v)} ms` : `${fixed(v / 1000, 1)} s`), y1 = (v) => 1 - Math.log(v / FAST) / Math.log(TOP / FAST);
    function flood() {
      const xs = dice.map(([a, quick, long]) => (100 * a < slow ? long : quick)), half = { lower: [], upper: [] }, inUpper = new Uint8Array(N), value = new Float64Array(N), mean = means(xs), F = [], marks = [], stride = 40;
      const above = { lower: (a, b) => xs[a] > xs[b], upper: (a, b) => xs[a] < xs[b] };
      const push = (q, id) => { const h = half[q]; h.push(id); inUpper[id] = +(q === "upper"); for (let k = h.length - 1; k > 0 && above[q](h[k], h[up(k)]); k = up(k)) [h[k], h[up(k)]] = [h[up(k)], h[k]]; };
      const pop = (q) => { const h = half[q], first = h[0], end = h.pop(); if (h.length) { h[0] = end; for (let k = 0, l; (l = 2 * k + 1) < h.length; ) { const c = l + 1 < h.length && above[q](h[l + 1], h[l]) ? l + 1 : l; if (!above[q](h[c], h[k])) break; [h[k], h[c]] = [h[c], h[k]]; k = c; } } return first; };
      for (let j = 0; j < N; j++) {
        push(!half.lower.length || xs[j] <= xs[half.lower[0]] ? "lower" : "upper", j);
        const want = Math.ceil(share * (j + 1) - 1e-9);      // with one half, this is the rule of the class
        while (half.lower.length > want) push("upper", pop("lower"));
        while (half.lower.length < want) push("lower", pop("upper"));
        value[j] = xs[half.lower[0]];
        if ((j + 1) % stride === 0) marks.push({ m: j + 1, up: inUpper.slice(), sizes: [half.lower.length, half.upper.length] });
      }
      const end = { many: true, xs, value, mean, ...last(marks), full: true }, v = time(value[N - 1]), avg = time(mean[N - 1]);
      const far = mean[N - 1] > 1.5 * value[N - 1], words = share === 0.5 ? t(`Half of the requests took at most **${v}**, ${far ? "but" : "and"} the average is **${avg}**.`, `Puolet pyynnöistä kesti enintään **${v}**, ${far ? "mutta" : "ja"} keskiarvo on **${avg}**.`) : t(`99 % of the requests took at most **${v}**. The average is **${avg}**.`, `99 % pyynnöistä kesti enintään **${v}**. Keskiarvo on **${avg}**.`);
      F.push({ ...end, paper: true, ms: 6000, cap: slow ? t(`These 2,000 times are made up, with ${slow} % of the requests being very slow. ${words}`, `Nämä 2 000 aikaa ovat keksittyjä, ja ${slow} % pyynnöistä on hyvin hitaita. ${words}`) : t(`These 2,000 times are made up, and none of the requests is very slow. ${words}`, `Nämä 2 000 aikaa ovat keksittyjä, eikä mikään pyynnöistä ole hyvin hidas. ${words}`) });
      marks.forEach((q, i) => F.push({ many: true, xs, value, mean, ...q, ms: i ? 110 : 700, cap: t("Every new time goes into one of the two heaps, and the green line is always the border between them.", "Jokainen uusi aika lisätään toiseen keoista. Vihreä viiva on aina niiden raja.") }));
      F.push({ ...end, ms: 5000, cap: words });
      return F;
    }
    function many(f, instant) {
      const { xs, value, mean, m, up: high, sizes } = f, L = [], ch = chart({ k: "many", x: R.x, y: R.y, w: R.w, h: R.h, xs: [0, N], ys: [FAST, TOP], logy: true, xt: phone ? [0, 1000, 2000] : [0, 500, 1000, 1500, 2000], yt: [10, 100, 1000, 1e4], xf: comma, yf: (v) => time(v).replace(/[.,]0/, ""), xname: t("requests", "pyyntöjä") }), { X, Y } = ch;
      L.push(...ch.shapes);
      const long = (n) => R.long * Math.sqrt(n / N) + 4, [a, b] = sizes.map(long);
      L.push(...glass(R.cy, a, b, R.slope, 2));
      const f1 = phone ? 12 : 14.5, f2 = phone ? 14 : 18, gap = phone ? 10 : 16;
      L.push({ k: "s-lower", t: "text", x: G.C - a - gap, y: R.cy - (phone ? 8 : 10), a: "end", s: LOWER(), f: f1, c: "is-code is-c1" }, { k: "c-lower", t: "text", x: G.C - a - gap, y: R.cy + (phone ? 9 : 12), a: "end", s: comma(sizes[0]), f: f2, c: "is-num" });
      L.push({ k: "s-upper", t: "text", x: G.C + b + gap, y: R.cy - (phone ? 8 : 10), a: "start", s: UPPER(), f: f1, c: "is-code is-c0" }, { k: "c-upper", t: "text", x: G.C + b + gap, y: R.cy + (phone ? 9 : 12), a: "start", s: comma(sizes[1]), f: f2, c: "is-num" });
      const ends = [], kind = [], from = [], to = [], jump = 10;
      [mean, value].forEach((series, q) => { for (let j = jump; j <= N; j += jump) { const i = j - jump; ends.push(X(i), Y(series[Math.max(0, i - 1)]), X(j), Y(series[j - 1])); kind.push(q); from.push(i / N); to.push(j / N); } });
      border.set({ ends, kind, from, to });
      board.clock(f.full ? 1.1 : m / N, instant ? 0 : f.ms / 1000);
      cloud.set({ x: xs.map((_, j) => (j + 0.5) / N), y: xs.map((v, j) => (j < m ? y1(v) : -0.12)), c: Array.from(high), size: xs.map((_, j) => +(j < m)) }, { time: f.full ? 0.9 : 0.45, instant });
      const v = value[m - 1], avg = mean[m - 1], x = R.x + R.w + (phone ? 8 : 14), far = phone ? 16 : 20, yv = Y(v), ya = Y(avg), apart = Math.abs(ya - yv) >= far * 2 ? 0 : (far * 2 - Math.abs(ya - yv)) / 2, d = ya < yv ? 1 : -1;
      L.push({ k: "tv", t: "text", x, y: yv + d * apart - far / 2.4, a: "start", s: share === 0.5 ? t("median", "mediaani") : "99 %", f: f1, c: "is-strong is-ok" }, { k: "tv2", t: "text", x, y: yv + d * apart + far / 2.2, a: "start", s: time(v), f: phone ? 14 : 16.5, c: "is-num is-ok" });
      L.push({ k: "ta", t: "text", x, y: ya - d * apart - far / 2.4, a: "start", s: t("average", "keskiarvo"), f: f1, c: "is-bad" }, { k: "ta2", t: "text", x, y: ya - d * apart + far / 2.2, a: "start", s: time(avg), f: phone ? 14 : 16.5, c: "is-num is-bad" });
      board.draw(L, instant);
      program.set();
      ui.setCaption(f.cap);
    }

    const go = (f, instant) => { own = null; (f.many ? many : few)(f, instant); };
    player = story(fig, opening(), go, 1500);
    inPython(() => (view === "few" ? few : many)(player.frames[player.i], false));      // the names of the two heaps
    const T = tools(ui), now = () => player.frames[player.i].after;
    const field = T.text(t("Number", "Luku"), { value: "40", max: 5, width: 5, clean: (v) => v.replace(/\D/g, "") }, () => controls(now()));
    const add = T.button(t("Add", "Lisää"), () => { const v = +field.input.value, s = now(); field.set(String(NEXT[s.xs.length % NEXT.length])); player.add(spoken([...adding(s, v), full(all([...s.xs, v]))])); }, "is-primary");
    const again = T.button(t("The first numbers", "Ensimmäiset luvut"), () => swap(player, opening()));
    field.input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !add.disabled) add.click(); });
    controls = (s) => { add.disabled = !s || s.xs.length >= MOST || !+field.input.value; };
    const part = T.toggle(t("Below the line", "Viivan alla"), [["0.5", "50 %"], ["0.99", "99 %"]], "0.5", (key) => { share = +key; swap(player, flood()); });
    const pace = T.slider(t("Slow requests", "Hitaita pyyntöjä"), { min: 0, max: 60, value: slow, format: (v) => `${v} %` }, (v) => { slow = v; swap(player, flood()); });
    const see = () => { const small = view === "few"; ui.head.querySelector(".viz-title").textContent = TITLE[view]; board.size(W, H[view]); ui.side.style.display = small ? "" : "none"; for (const q of [field.el, add, again]) q.hidden = !small; for (const q of [part.el, pace.el]) q.hidden = small; };
    const look = (key) => { const f = player.frames[player.i]; if (key[0] === "z" && f.full && !f.many) { own = +key.slice(1); few(f, false); } };
    pointed(board, player, look);
    board.pick(look);
    board.drag((key, x, y, phase) => {
      if (phase === "start") { if (player.playing) player.pause(); return; }
      const f = player.frames[player.i], j = +key.slice(1), s = f.after, u = Math.max(0, Math.min(1, (Q.y + Q.h - y) / Q.h)), raw = LOW * (HIGH / LOW) ** u, unit = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 1), v = Math.max(LOW, Math.min(99000, Math.round(raw / unit) * unit));
      if (f.many || !s || s.xs[j] == null || (f.full && (v === s.xs[j] || Math.abs(Q.h * (u - Math.log(s.xs[j] / LOW) / Math.log(HIGH / LOW))) < 0.6))) return;
      swap(player, opening(s.xs.map((q, i) => (i === j ? v : q))));
    });
    controls(now());
    see();
    player.playWhenVisible();
  });
})();
