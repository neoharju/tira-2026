/* 200 documents with their scores, and a heap with the ten best of them. The worst of the ten is on top. */
"use strict";
const MANY = 200, KEEP = 10;
const SCORES = (() => { const r = random(77); return Array.from({ length: MANY }, () => clamp(0.42 + 0.52 * -Math.log(1 - r() * 0.996) + 0.16 * r(), 0.42, 3.25)); })();
class Heap {
  constructor() { this.a = []; this.changes = 0; this.looks = 0; }
  get top() { return this.a.length < KEEP ? null : this.a[0]; }
  less(i, j) { return this.a[i].s < this.a[j].s; } swap(i, j) { [this.a[i], this.a[j]] = [this.a[j], this.a[i]]; }
  /* Returns true if the document gets in */
  offer(d, s) { const { a } = this; if (a.length < KEEP) { a.push({ d, s }); let i = a.length - 1; while (i && this.less(i, (i - 1) >> 1)) { this.swap(i, (i - 1) >> 1); i = (i - 1) >> 1; } this.changes++; return true; } if (s <= a[0].s) return false; a[0] = { d, s }; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < KEEP && this.less(c, m)) m = c; if (m === i) break; this.swap(i, m); i = m; } this.changes++; return true; }
}
/* What happens after each document: the level of the water, and who is in the heap */
function replay(scores) { const h = new Heap(), level = [0], inside = [new Set()], changes = [0]; scores.forEach((s, d) => { h.offer(d, s); level.push(h.top ? h.top.s : 0); inside.push(new Set(h.a.map((x) => x.d))); changes.push(h.changes); }); return { level, inside, changes }; }
