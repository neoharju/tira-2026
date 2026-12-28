/* The store, and its story.

   Store is an LSM tree as in the chapter: put, freeze, compact, get. It knows nothing about pictures.
   Tale writes down what the store does, with the times: which flake falls when, when a layer freezes, when the layers are pressed, where the
   drill goes. Everything in the picture is a function of these notes and of one time T, so a jump to any moment always gives the right picture. */
"use strict";
const ROOM = 4;          // so many flakes fit into the fresh snow (the memtable)
const MANY = 3;          // so many thin layers are pressed into one

class Store {
  constructor() { this.snow = new Map(); this.layers = []; }                    // layers[0] is the newest layer. Each one is sorted by key
  /* A new value always goes into the fresh snow. Nothing that's frozen is ever changed. */
  put(flake) { this.snow.set(flake.key, flake); return this.snow.size === ROOM; }
  /* The snow is full: it freezes and becomes a layer. */
  freeze() { const layer = { thick: false, items: [...this.snow.values()].sort((a, b) => a.key - b.key) }; this.layers.unshift(layer); this.snow = new Map(); return layer; }
  /* All layers become one. They're sorted, so one finger in each layer is enough: the smallest key comes next, and if several layers have it, the newest one wins. */
  compact() {
    const from = this.layers, at = from.map(() => 0), items = [], gone = [];
    for (;;) {
      let key = Infinity; from.forEach((l, i) => { if (at[i] < l.items.length) key = Math.min(key, l.items[at[i]].key); }); if (key === Infinity) break;
      let first = true; from.forEach((l, i) => { const f = l.items[at[i]]; if (!f || f.key !== key) return; (first ? items : gone).push(f); first = false; at[i]++; });
    }
    const layer = { thick: true, items }; this.layers = [layer]; return { from, layer, gone };
  }
  /* From the top to the bottom, and the first value is the right one. */
  get(key) {
    if (this.snow.has(key)) return this.snow.get(key);
    for (const { items } of this.layers) { let a = 0, b = items.length - 1; while (a <= b) { const m = (a + b) >> 1; if (items[m].key === key) return items[m]; if (items[m].key < key) a = m + 1; else b = m - 1; } }
    return null;
  }
}

/* ------------------------------------------------------------------ the story */
const WRITES = [[2, 5], [7, 3], [4, 8], [9, 1], [1, 6], [4, 2], [7, 9], [11, 4], [3, 7], [9, 6], [6, 5], [2, 1], [7, 2], [10, 8]];
/* What falls when the reader clicks into the sky. Never two flakes with the same key in one snowfall. After the first two, the next quads repeat. */
const MORE = [[4, 6], [0, 3], [8, 5], [2, 9], [11, 7], [5, 2], [1, 4], [9, 8], [6, 3], [3, 1], [10, 2], [0, 9], [5, 7], [8, 6], [7, 4], [2, 3], [4, 1], [11, 5], [9, 2], [6, 8], [3, 4], [0, 6], [10, 7], [1, 9], [8, 3], [5, 1]];
const FROST = 1.05, PRESS = 2.95;      // seconds that a layer needs to freeze, and that the compaction needs

class Tale {
  constructor() {
    this.store = new Store(); this.flakes = []; this.layers = []; this.frosts = []; this.presses = []; this.drills = []; this.steps = []; this.t = 0; this.next = 0; this.ready = 0;
    this.script();
  }
  /* One flake falls: it starts at t and needs d seconds. The value that it replaces gets old at the moment when it lands. */
  snow(key, value, t, d) {
    const f = { id: this.flakes.length, key, value, t0: t, t1: t + d, old: Infinity, frost: null, gone: null, lit: [] }, before = this.store.get(key); if (before) before.old = f.t1;
    this.flakes.push(f); f.full = this.store.put(f); this.heal(f.t1 - 0.55, key); return f;
  }
  frost(t, d = FROST, from = null) { const layer = this.store.freeze(), e = { t0: t, t1: t + d, layer, from: from ?? layer.items.reduce((a, f) => (f.t1 > a.t1 ? f : a)).key }; layer.frost = e; layer.id = this.layers.length; this.layers.push(layer); layer.items.forEach((f) => { f.frost = e; }); this.frosts.push(e); this.heal(t); return e; }
  /* New snow closes a hole: at once where a flake falls into it, and everywhere when a layer freezes */
  heal(t, key = null) { for (const d of this.drills) if (key === null || d.key === key) d.heal = Math.min(d.heal ?? Infinity, t); }
  press(t, d = PRESS) { const { from, layer, gone } = this.store.compact(), e = { t0: t, t1: t + d, from: from.slice().reverse(), layer }; gone.forEach((f) => { f.gone = e; }); from.forEach((l) => { l.into = e; }); layer.press = e; layer.id = this.layers.length; this.layers.push(layer); this.presses.push(e); this.heal(t); return e; }
  /* The drill goes to a column at t. It leaves its last hole, moves over (these two overlap), goes down to the snow at c, and drills until e. */
  drill(key, t, { over = 0.95, down = 0.45, pace = 88 } = {}) {
    const found = this.store.get(key), deep = found ? (this.store.snow.has(key) ? 0 : 1) : 2, c = t + over + down, long = [0.75, 1.9, 2.55][deep] * (88 / pace), e = c + long;
    const d = { key, found, deep, t0: t, tm: t + over, tc: c, te: e, t1: e + 0.7, off: Infinity }, last = this.drills[this.drills.length - 1]; if (last) last.off = Math.min(last.off, t); if (found) found.lit.push(d); this.drills.push(d); return d;
  }
  leave(t) { const last = this.drills[this.drills.length - 1]; if (last && last.off > t) { last.off = t; last.away = true; } }
  script() {
    const S = this.steps, W = WRITES, begin = () => { S.push({ t0: this.t, t1: this.t }); return this.t; }, end = (t) => { S[S.length - 1].t1 = t; this.t = t + 0.001; };
    const fall = (n, t, gap, d) => { let f; for (let i = 0; i < 4; i++) f = this.snow(...W[n + i], t + i * gap, d - (i === 3 ? 0 : 0)); return f.t1; };
    let t = begin(), a = fall(0, t + 0.1, 0.62, 2.1); end(a + 0.8);                                                              // 0  the first four flakes
    t = begin(); this.frost(t + 0.05, 1.2); a = fall(4, t + 1.05, 0.33, 1.4); this.frost(a + 0.2); end(a + 0.2 + FROST + 0.25);         // 1  they freeze, and the next four too
    t = begin(); a = fall(8, t + 0.05, 0.36, 1.45); this.frost(a + 0.25); end(a + 0.25 + FROST + 0.45);                              // 2  the third layer
    t = begin(); this.press(t + 0.2); this.snow(...W[12], t + 2.75, 1.4); a = this.snow(...W[13], t + 3.1, 1.4).t1; end(a + 0.6);       // 3  compaction, and then two new flakes
    t = begin(); a = this.drill(4, t).t1; end(a + 0.1);                                                                              // 4  key 4
    t = begin(); a = this.drill(7, t).t1; end(a + 0.2);                                                                              // 5  key 7
    t = begin(); a = this.drill(8, t).t1; end(a + 0.2);                                                                              // 6  key 8
    t = begin(); this.leave(t); end(t + 1.1); this.ready = this.t;                                                                    // 7  the reader's turn
  }
  /* The free play. now: the time of the click. An action starts when the one before it lets it. A drill always shows what it found before it leaves */
  click(key, now) { const busy = this.drills.filter((d) => d.t1 > now).length; if (busy > 2) return false; const t = Math.max(now, this.ready); this.ready = this.drill(key, t, { over: 0.8, down: 0.35, pace: 104 }).t1 - 0.45; return true; }
  flake(now) {
    if (this.flakes.filter((f) => f.t0 > now).length > 3) return false;
    const last = this.drills[this.drills.length - 1], t = Math.max(now, this.ready - 0.9, this.falling ?? 0, last ? last.te - 0.05 : 0); if (last) this.leave(Math.max(now, Math.min(Math.max(t, last.te + 0.4), last.t1))); const f = this.snow(...this.ahead(), t, 1.5); this.next++; this.falling = t + 0.34; this.ready = Math.max(this.ready, f.t1 + 0.1);
    if (f.full) { const e = this.frost(f.t1 + 0.28); this.falling = e.t0 + 0.55; this.ready = e.t1; if (this.store.layers.filter((l) => !l.thick).length === MANY) { const p = this.press(e.t1 + 0.15); this.falling = p.t1 - 1.3; this.ready = p.t1; } }
    return true;
  }
  ahead() { const n = this.next; return MORE[n < MORE.length ? n : 2 + ((n - 2) % (MORE.length - 2))]; }
  get last() { return Math.max(this.steps[7].t1, this.ready, ...this.flakes.slice(-8).map((f) => f.t1 + 0.85), ...this.frosts.slice(-1).map((e) => e.t1 + 0.3), ...this.presses.slice(-1).map((e) => e.t1 + 0.3), ...this.drills.slice(-1).map((d) => (d.off < Infinity ? d.off + 1.1 : d.t1 + 0.1))); }
}
if (typeof module !== "undefined") module.exports = { Store, Tale, WRITES, MORE };
