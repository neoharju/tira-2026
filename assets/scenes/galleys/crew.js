/* A galley with 32 oars is a warp with 32 lanes. All oars that take part in a stroke do the same, and the others are held up. The ship moves by the number of oars that pull, so the way is the useful work
   and the number of strokes is the time. */
"use strict";
const OARS = 32, STROKE = 0.74, PULL = 0.56, WORK = 8;
/* kind: for each oar 0 or 1, the branch that it wants to take. left: for each oar the number of strokes (a loop), refill: a free oar gets new work */
class Ship {
  constructor(y, kind, left = null, refill = false) { this.y = y; this.kind = kind; this.need = left ? left.slice() : null; this.left = left ? left.slice() : null; this.refill = refill; this.strokes = 0; this.done = 0; this.t = 0; this.now = null; this.end = false; this.x0 = 0; this.wait = 0.5; this.turn = 0; this.pool = refill && left ? left.reduce((a, b) => a + b, 0) : 0; }
  /* The oars of the next stroke */
  next() {
    if (this.left) { if (this.refill) { const n = Math.min(OARS, this.pool); this.pool -= n; return Array.from({ length: OARS }, (_, i) => (i < n ? 1 : 0)); } const on = this.left.map((k) => (k > 0 ? 1 : 0)); this.left = this.left.map((k) => Math.max(0, k - 1)); return on; }
    if (this.done >= WORK * OARS - 1e-6) return Array(OARS).fill(0); const both = [0, 1].filter((b) => this.kind.includes(b)), b = both[this.turn % both.length]; this.turn++; return this.kind.map((k) => (k === b ? 1 : 0));
  }
  go(dt, splash) {
    if (this.end) return false; if (this.wait > 0) { this.wait -= dt; return true; } if (!this.now) { this.now = this.next(); this.t = 0; if (!this.now.some((q) => q)) { this.end = true; this.now = null; return true; } this.strokes++; }
    const was = this.t; this.t += dt / STROKE; if (was < PULL && this.t >= PULL) splash(this); const n = this.now.reduce((a, b) => a + b, 0), f = (t) => smooth(0.05, 0.95, t), d = f(Math.min(1, this.t)) - f(Math.min(1, was)); this.done += d * n; if (this.t >= 1) { this.now = null; } return true;
  }
  finish() { let n = 0; for (;;) { const q = this.next(), k = q.reduce((a, b) => a + b, 0); if (!k || n++ > 99) break; this.strokes++; this.done += k; } this.now = null; this.end = true; }
  /* The angle of an oar (1: far in front, −1: far back) and whether it's in the water */
  oar(i) { if (!this.now) return [0.15, 0]; const on = this.now[i]; if (!on) return [0.15, 0]; const t = this.t; return t < PULL ? [mix(1, -1, smooth(0, 1, t / PULL)), smooth(0, 0.08, t) * smooth(PULL, PULL - 0.05, t)] : [mix(-1, 1, smooth(0, 1, (t - PULL) / (1 - PULL))), 0]; }
}
const MIXED = (() => { const r = random(4), k = Array.from({ length: OARS }, (_, i) => i % 2); for (let i = OARS - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [k[i], k[j]] = [k[j], k[i]]; } return k; })();
/* The lengths of 32 loops, 8 on average */
const LOOPS = (() => { const r = random(9), k = Array.from({ length: OARS }, () => 1 + Math.floor(Math.pow(r(), 1.7) * 17)); k[13] = 19; let s = k.reduce((a, b) => a + b, 0); for (let i = 0; s !== WORK * OARS; i = (i + 7) % OARS) { if (i === 13) continue; if (s < WORK * OARS && k[i] < 16) { k[i]++; s++; } else if (s > WORK * OARS && k[i] > 1) { k[i]--; s--; } } return k; })();
