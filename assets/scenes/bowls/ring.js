/* A ring with 16 slots for two threads. The producer lights the fire of slot tail & 15 and then moves tail on. The consumer puts out the fire of slot head & 15 and then moves head on. */
"use strict";
const SLOTS = 16, WIDE = 5.0, DEEP = 3.25;
const spot = (u) => { const a = 1.25 - (u / SLOTS) * 2 * Math.PI; return [WIDE * Math.cos(a), DEEP * Math.sin(a)]; };
class Ring {
  /* wrong: tail moves on before the fire burns */
  constructor(head, tail, wrong = false) { this.head = head; this.tail = tail; this.wrong = wrong; this.lit = Array.from({ length: SLOTS }, (_, i) => { for (let n = head; n < tail; n++) if ((n & (SLOTS - 1)) === i) return 1; return 0; }); this.fire = this.lit.slice(); this.puff = Array(SLOTS).fill(9); this.miss = Array(SLOTS).fill(9); this.p = { t: 0, go: true, span: 0.62, busy: false, x: tail, dip: 0, wait: 0 }; this.c = { t: 0, go: true, span: 0.62, busy: false, x: head, dip: 0, wait: 0 }; this.missed = 0; }
  side(w, dt) {
    const s = w === "p" ? this.p : this.c, n = w === "p" ? this.tail : this.head, can = w === "p" ? this.tail - this.head < SLOTS : this.tail > this.head, i = n & (SLOTS - 1); let on = false;
    if (!s.busy) { if (!s.go || !can || Math.abs(s.x - n) > 0.03) { s.wait += dt; } else { s.busy = true; s.t = 0; s.did = s.moved = false; s.slot = i; s.wait = 0; } }
    if (s.busy) { on = true; s.t += dt / s.span; const early = w === "p" && this.wrong, act = early ? 1.5 : 0.36, move = early ? 0.30 : 0.50, end = early ? 1.7 : 0.50;
      s.dip = Math.sin(Math.PI * clamp(s.t / (early ? 1.7 : 0.72), 0, 1)); if (!s.did && s.t >= act) { s.did = true; if (w === "p") this.lit[s.slot] = 1; else { if (this.lit[s.slot]) this.puff[s.slot] = 0; else { this.miss[s.slot] = 0; this.missed++; } this.lit[s.slot] = 0; } } if (!s.moved && s.t >= move) { s.moved = true; if (w === "p") this.tail++; else this.head++; } if (s.t >= end) s.busy = false; } else s.dip *= Math.exp(-dt * 8);
    const m = w === "p" ? this.tail : this.head, goal = s.busy ? s.slot + (Math.round((n - s.slot) / SLOTS) * SLOTS) : m, d = goal - s.x; if (Math.abs(d) > 0.002) { const v = Math.min(Math.abs(d), (dt / s.span) * 2.3); s.x += Math.sign(d) * Math.min(v, Math.abs(d) * (1 - Math.exp(-dt * 16)) + 0.004); on = true; } return on;
  }
  go(dt) { const a = this.side("p", dt), b = this.side("c", dt); let on = a || b; for (let i = 0; i < SLOTS; i++) { const d = this.lit[i] - this.fire[i]; if (Math.abs(d) > 0.003) { this.fire[i] += d * (1 - Math.exp(-dt * (d > 0 ? 6 : 15))); on = true; } for (const q of [this.puff, this.miss]) if (q[i] < 2.4) { q[i] += dt; on = true; } } return on; }
}
