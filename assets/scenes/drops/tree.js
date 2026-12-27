/* A sum as a tree of drops. A drop holds a number, and its volume is this number. Every drop knows when it appears, when it starts to run down, and when it reaches its parent. All of it is known in advance, so that a picture depends on nothing but the time. */
"use strict";
const ROUND = 1.0;
class Tree {
  /* n numbers, wide: half of the width that they take up, group: how many come together in rounds of pairs. The results of the groups are then added one after the other */
  constructor(n, wide, group, quick = 0.2) {
    const r = random(9), bits = Math.log2(group), many = n / group, rows = Math.max(1, n / 32), unit = 0.0205 * Math.cbrt(32 / n); this.n = n; this.group = group; this.drops = []; this.steps = []; this.adds = 0; let level = [];
    for (let i = 0; i < n; i++) { const v = 1 + Math.floor(r() * 9); level.push(this.drop(((i + 0.5) / n - 0.5) * 2 * wide, 0.80 - ((i * 5) % rows) * (0.42 / rows) - 0.03 * r() * (rows > 1 ? 0 : 1), v, 0)); }
    this.unit = unit; let t = 0; const low = many > 1 ? -0.28 : -0.62, top = 0.80 - (rows > 1 ? 0.42 : 0.02);
    for (let b = 0; b < bits; b++) { this.steps.push(t); const next = []; for (let i = 0; i < level.length; i += 2) { const [p, q] = [level[i], level[i + 1]], a = q.v / (p.v + q.v), e = this.drop((p.x + q.x) / 2 + (a - 0.5) * 0.12 * Math.abs(q.x - p.x), mix(top, low, Math.pow((b + 1) / bits, 0.92)) + (r() - 0.5) * 0.03, p.v + q.v, t + ROUND); for (const c of [p, q]) this.join(c, e, t, t + ROUND); this.adds++; next.push(e); } level = next; t += ROUND; }
    if (many > 1) { const slow = group > 1 ? 0.45 : quick; level.sort((p, q) => Math.abs(p.x) - Math.abs(q.x)); let sum = null; for (const p of level) { this.steps.push(t); const e = this.drop(0, -0.68, p.v + (sum ? sum.v : 0), t + slow); this.join(p, e, Math.max(p.born, t - slow * 0.8), t + slow); if (sum) { sum.dies = t + slow; this.adds++; } sum = e; t += slow; } level = [sum]; }
    this.end = t; this.root = level[0];
  }
  drop(x, y, v, born) { const d = { x, y, v, born, dies: Infinity, go: Infinity, to: null }; this.drops.push(d); return d; }
  join(d, to, go, at) { d.to = to; d.go = go; d.dies = at; }
  /* How many steps have begun */
  count(t) { return this.steps.filter((s) => s < t - 1e-6).length; }
  /* Where the drops are at the time t: x, y, radius, speed. And the tracks behind them: from, to, width */
  at(t) { const drops = [], tracks = []; for (const d of this.drops) { if (d.born > t) continue; const u = d.to && Number.isFinite(d.go) ? clamp((t - d.go) / (d.dies - d.go), 0, 1) : 0, s = u * u * (1.6 - 0.6 * u), R = this.unit * Math.cbrt(d.v); let x = d.x, y = d.y; if (d.to) { x = mix(d.x, d.to.x, smooth(0.15, 1, u) * 0.75 + 0.25 * s); y = mix(d.y, d.to.y, s); } if (d.dies > t) drops.push([x, y, R * Math.min(1, 0.4 + (t - d.born) * 5 + (d.born === 0 ? 1 : 0)), u > 0 && u < 1 ? u : 0]); if (u > 0) tracks.push([d.x, d.y, d.to.x, d.to.y, R, s, 0, 0]); } return { drops, tracks }; }
}
