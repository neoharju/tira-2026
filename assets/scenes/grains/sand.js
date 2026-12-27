/* 1,200 keys as grains of sand, with a digit from 0 to 7. A counter lets one grain through in each step, like the neck of an hourglass. Before that, the grains lie in a glass above it: they are round bodies that push each other away (positions are corrected directly, three times for each small step of time). */
"use strict";
const KEYS = 1200, DIGITS = 8, BLOCKS = 4, R = 0.046, TOP = 1.55, TICK = 0.026, FLOOR = -3.0, SHELF = -0.86, SHARE = [0.06, 0.10, 0.17, 0.24, 0.19, 0.12, 0.08, 0.04];
const wideX = (d) => (d - 3.5) * 1.58, slimX = (b, d) => (b - 1.5) * 3.22 + (d - 3.5) * 0.375;
const glass = (many, b, d) => (many ? { x: slimX(b, d), w: 0.158, h: 0.26 } : { x: wideX(d), w: 0.60, h: 0.62 });
/* hot: a digit that a third of all keys have */
function digitsOf(hot) { const r = random(17), S = SHARE.map((s, d) => (hot < 0 ? s : d === hot ? 0.33 : (s * 0.67) / (1 - SHARE[hot]))); return Array.from({ length: KEYS }, () => { let x = r(), d = 0; while (d < 7 && x > S[d]) x -= S[d++]; return d; }); }
class Sand {
  constructor(many, hot = -1) {
    this.many = many; this.digit = digitsOf(hot); this.box = this.digit.map((d, i) => (many ? (i % BLOCKS) * DIGITS + d : d)); this.boxes = Array.from({ length: many ? BLOCKS * DIGITS : DIGITS }, (_, k) => ({ ...glass(many, Math.floor(k / DIGITS), k % DIGITS), wait: [], n: 0 })); this.x = new Float32Array(KEYS); this.y = new Float32Array(KEYS); this.vx = new Float32Array(KEYS); this.vy = new Float32Array(KEYS); this.state = new Uint8Array(KEYS); this.goal = Array(KEYS); this.clock = 0; this.steps = 0; this.open = false; this.merged = 0; this.mt = 0; this.sums = Array(DIGITS).fill(0); this.adds = 0;
    const r = random(4); for (let i = 0; i < KEYS; i++) { const B = this.boxes[this.box[i]], k = B.wait.length, per = Math.max(1, Math.floor((B.w - R) / R)), q = k % per; B.wait.push(i); this.x[i] = B.x + (q - (per - 1) / 2) * 2 * R * 1.02 + (r() - 0.5) * 0.01; this.y[i] = TOP + B.h + 0.05 + Math.floor(k / per) * 2 * R * 1.02; }
  }
  /* One small step of time for the grains in the glasses */
  push(dt) {
    const { x, y, vx, vy, boxes } = this; for (const B of boxes) { const W = B.wait, n = W.length; if (!n) continue; const L = Math.hypot(B.w - 0.02, B.h), nx = B.h / L, ny = (B.w - 0.02) / L, ox = W.map((i) => x[i]), oy = W.map((i) => y[i]); for (const i of W) { vy[i] -= 9 * dt; x[i] += vx[i] * dt; y[i] += vy[i] * dt; }
      for (let it = 0; it < 3; it++) { const cell = new Map(), s = 2 * R; for (const i of W) { const k = Math.floor(x[i] / s) * 4096 + Math.floor(y[i] / s); const c = cell.get(k); if (c) c.push(i); else cell.set(k, [i]); } for (const i of W) { const cx = Math.floor(x[i] / s), cy = Math.floor(y[i] / s); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = cell.get((cx + a) * 4096 + cy + b); if (c) for (const j of c) if (j > i) { const dx = x[j] - x[i], dy = y[j] - y[i], q = dx * dx + dy * dy; if (q < s * s && q > 1e-12) { const l = Math.sqrt(q), m = ((s - l) / l) * 0.5; x[i] -= dx * m; y[i] -= dy * m; x[j] += dx * m; y[j] += dy * m; } } } const lim = B.w - R; if (x[i] - B.x > lim) x[i] = B.x + lim; if (x[i] - B.x < -lim) x[i] = B.x - lim; for (const f of [1, -1]) { const u = (x[i] - B.x) * f, d = -(u - 0.02) * nx + (y[i] - TOP) * ny; if (d < R) { x[i] -= f * nx * (R - d); y[i] += ny * (R - d); } } } }
      W.forEach((i, k) => { vx[i] = ((x[i] - ox[k]) / dt) * 0.90; vy[i] = ((y[i] - oy[k]) / dt) * 0.985; }); }
  }
  /* The place of the grain with number n in a column. Down there are the wide columns, on the shelf the slim ones */
  slot(k, n, down) { const w = down ? 1.40 : 0.37, base = down ? FLOOR : SHELF, X = down ? wideX(k % DIGITS) : this.boxes[k].x, per = Math.floor(w / (2 * R)), row = Math.floor(n / per), q = n % per; return [X + (q - (per - 1) / 2 + (down ? (row % 2 ? 0.24 : -0.24) : row % 2 ? 0.02 : -0.02)) * 2 * R, base + R + row * R * (down ? 1.76 : 1.98)]; }
  /* Every counter takes one grain */
  tick() { let some = false; this.boxes.forEach((B, k) => { if (!B.wait.length) return; let m = 0; B.wait.forEach((i, j) => { if (this.y[i] < this.y[B.wait[m]]) m = j; }); const i = B.wait.splice(m, 1)[0]; this.state[i] = 1; this.goal[i] = this.slot(k, B.n++, !this.many); this.vy[i] = -2.4; this.x[i] = B.x + (this.x[i] - B.x) * 0.25; this.y[i] = TOP - 0.02; some = true; }); if (some) this.steps++; return some; }
  go(dt) {
    let on = false; const left = this.boxes.some((B) => B.wait.length); if (this.open && left) { this.clock += dt; while (this.clock > TICK) { this.clock -= TICK; this.tick(); } on = true; }
    if (left) { const n = Math.max(1, Math.ceil(dt / 0.006)); for (let k = 0; k < n; k++) this.push(dt / n); let v = 0; for (const B of this.boxes) for (const i of B.wait) v = Math.max(v, Math.abs(this.vx[i]) + Math.abs(this.vy[i])); if (v > 0.25) on = true; }
    for (let i = 0; i < KEYS; i++) if (this.state[i] === 1) { on = true; const g = this.goal[i]; this.vy[i] -= 11 * dt; const l = this.y[i] - g[1], s = -this.vy[i] * dt; if (l <= s) { this.x[i] = g[0]; this.y[i] = g[1]; this.state[i] = 2; } else { this.x[i] += (g[0] - this.x[i]) * (s / l); this.y[i] -= s; } } else if (this.state[i] === 3) { on = true; const g = this.goal[i], t = Math.min(1, (this.vx[i] += dt / 0.75)), e = smooth(0, 1, t); this.x[i] = mix(g[2], g[0], smooth(0.1, 0.75, t)); this.y[i] = mix(g[3], g[1], e * e); if (t >= 1) { this.x[i] = g[0]; this.y[i] = g[1]; this.state[i] = 2; } }
    if (this.merging && this.merged < BLOCKS) { on = true; this.mt -= dt; if (this.mt <= 0) { this.mt = 0.55; this.pour(this.merged++); } } return on;
  }
  /* A block adds its eight counters to the ones in the memory */
  pour(b) { const at = Array(DIGITS).fill(0); for (let i = 0; i < KEYS; i++) if (Math.floor(this.box[i] / DIGITS) === b) { const d = this.digit[i], g = this.slot(d, this.sums[d] + at[d]++, true); this.goal[i] = [...g, this.x[i], this.y[i]]; this.vx[i] = 0; this.state[i] = 3; } at.forEach((n, d) => { this.sums[d] += n; }); this.adds += DIGITS; }
  settle() { for (let k = 0; k < 170; k++) this.push(0.009); this.vx.fill(0); this.vy.fill(0); return this; }
  /* Everything at once: the counting, and with all the addition of the blocks too */
  finish(all) { while (this.tick()); for (let i = 0; i < KEYS; i++) { this.x[i] = this.goal[i][0]; this.y[i] = this.goal[i][1]; this.state[i] = 2; } if (all && this.many) { while (this.merged < BLOCKS) this.pour(this.merged++); for (let i = 0; i < KEYS; i++) { this.x[i] = this.goal[i][0]; this.y[i] = this.goal[i][1]; this.state[i] = 2; } } return this; }
}
