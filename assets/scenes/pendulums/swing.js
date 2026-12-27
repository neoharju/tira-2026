/* N pendulums on one bar (Grover and Sengupta, "From coupled pendulums to quantum search", 2001). The bar is held by a spring, so it gives way a little to the pull of all pendulums. All of them are equal,
   except for one with a longer string. Since the equal ones always move together, two numbers are enough: a for all of them, and b for the long one. Small swings, no friction, frequency 1 for the equal ones.
     a″ = −(a − X)     b″ = −r (b − X)     X = (a (N − 1) + r b) / N / (K + (N − 1 + r) / N)          X: the place of the bar, r = 1 / (length of the long string) */
"use strict";
const SOFT = 0.30, SPRING = (1 - SOFT) / SOFT, STEP = 0.004;
class Swing {
  constructor(n, r) { this.n = n; this.r = r; this.fixed = false; const s = 1 / Math.sqrt(n); this.a = s; this.b = s; this.va = 0; this.vb = 0; this.t = 0; }
  get bar() { return this.fixed ? 0 : (this.a * (this.n - 1) + this.r * this.b) / this.n / (SPRING + (this.n - 1 + this.r) / this.n); }
  go(t) { const k = Math.max(1, Math.round(t / STEP)), h = t / k; for (let i = 0; i < k; i++) { let X = this.bar; this.va -= (this.a - X) * h * 0.5; this.vb -= this.r * (this.b - X) * h * 0.5; this.a += this.va * h; this.b += this.vb * h; X = this.bar; this.va -= (this.a - X) * h * 0.5; this.vb -= this.r * (this.b - X) * h * 0.5; } this.t += t; }
  /* How far each kind swings at the moment, and the share of the long one: this is the probability of the marked number */
  get wide() { const w = this.r < 1 ? (this.fixed ? 1 : 1 - SOFT) : 1 - SOFT; return [Math.hypot(this.a, this.va / Math.sqrt(this.fixed ? 1 : w)), Math.hypot(this.b, this.vb / Math.sqrt(this.fixed ? this.r : w))]; }
  get share() { const [a, b] = this.wide; return (b * b) / (b * b + (this.n - 1) * a * a); }
}
/* The length for which the long one gets the most, the moment when it has it (the bar stands in the middle then), and the time of one swing */
const TUNED = new Map();
function tune(n) {
  if (TUNED.has(n)) return TUNED.get(n); let best = { share: 0 };
  const look = (r) => { const s = new Swing(n, r); let top = { share: 0, t: 0 }, old = s.bar; const end = 2 * Math.PI * Math.sqrt(n) * 2.4; while (s.t < end) { s.go(0.03); const x = s.bar; if (x * old <= 0 && s.share > top.share) top = { share: s.share, t: s.t, r }; old = x; } return top; };
  for (let r = 0.5; r <= 0.95; r += 0.01) { const q = look(r); if (q.share > best.share) best = q; } for (let r = best.r - 0.01, e = best.r + 0.01; r <= e; r += 0.001) { const q = look(r); if (q.share > best.share) best = q; }
  best.period = (2 * Math.PI) / Math.sqrt(1 - SOFT); best.swings = best.t / best.period; TUNED.set(n, best); return best;
}
