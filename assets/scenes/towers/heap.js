/* 24 spans with the same number of blocks. A block is freed if its random number is smaller than the share of the blocks that we free. */
"use strict";
const SPANS = 24, PLACES = 64;
const LUCK = (() => { const r = random(12); return Array.from({ length: SPANS * PLACES }, () => r()); })();
class Heap {
  constructor(blocks) { this.blocks = blocks; this.used = Array.from({ length: SPANS }, () => Array(blocks).fill(true)); this.gone = Array(SPANS).fill(false); }
  free(share) { this.used.forEach((u, s) => u.forEach((x, b) => { if (LUCK[s * PLACES + b] < share) u[b] = false; })); return this.tidy(); }
  /* Only an empty span can go back to the system */
  tidy() { this.used.forEach((u, s) => { if (!u.some((x) => x)) this.gone[s] = true; }); return this; }
  get count() { return this.used.reduce((n, u) => n + u.filter((x) => x).length, 0); }
  get spans() { return this.gone.filter((g) => !g).length; }
  /* The nearest span with its blocks at other places than those of the span s */
  partner(s) { let best = -1; for (let t = 0; t < SPANS; t++) if (t !== s && !this.gone[t] && !this.used[s].some((x, b) => x && this.used[t][b]) && (best < 0 || Math.abs(t - s) < Math.abs(best - s))) best = t; return best; }
  mesh(s, t) { const moved = []; this.used[s].forEach((x, b) => { if (x) { this.used[t][b] = true; this.used[s][b] = false; moved.push(b); } }); this.tidy(); return moved; }
}
