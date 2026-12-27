/* c = a * b with 16 rows, 24 columns and 12 steps in every sum. A tile has the rows from i to i + h and the columns from j to j + w. In one step, it loads h numbers of a and w numbers of b, and makes h * w multiply-adds. */
"use strict";
const ROWS = 16, COLS = 24, DEEP = 12;
class Product {
  constructor(tiles, pace) { this.tiles = tiles; this.pace = pace; this.sums = new Uint8Array(ROWS * COLS); this.at = 0; this.k = 0; this.t = 0; this.loads = 0; this.adds = 0; this.flash = Array(DEEP).fill(9); }
  get tile() { return this.tiles[Math.min(this.at, this.tiles.length - 1)]; }
  get done() { return this.at >= this.tiles.length; }
  /* The next step of the sums in this tile */
  step() { const { i, j, h, w } = this.tile; for (let r = i; r < i + h; r++) for (let c = j; c < j + w; c++) this.sums[r * COLS + c]++; this.loads += h + w; this.adds += h * w; this.flash[this.k] = 0; if (++this.k === DEEP) { this.at++; if (!this.done) { this.k = 0; } } }
  go(dt) { this.flash = this.flash.map((f) => f + dt); if (this.done) return this.flash.some((f) => f < 2); this.t += dt; while (this.t > this.pace && !this.done) { this.t -= this.pace; this.step(); } return true; }
  finish() { while (!this.done) this.step(); this.flash.fill(9); return this; }
}
const one = (i, j, h, w) => [{ i, j, h, w }];
function cut(t) { const out = []; for (let i = 0; i < ROWS; i += t) for (let j = 0; j < COLS; j += t) out.push({ i, j, h: t, w: t }); return out; }
