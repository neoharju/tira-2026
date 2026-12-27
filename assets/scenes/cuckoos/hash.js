/* Cuckoo hashing with ten nests. Every egg has two nests and is always in one of them. */
"use strict";
const NESTS = 10, FULL = 14;
/* The eggs of the story: their two nests */
const PAIRS = { a: [0, 6], b: [2, 6], c: [3, 1], d: [1, 5], e: [5, 9], f: [8, 4], g: [6, 2], x: [3, 8], h: [0, 2] };
class Table {
  constructor(room = 1) { this.room = room; this.at = Array.from({ length: NESTS }, () => []); this.pairs = []; this.turn = 0; }
  /* Puts an egg into the table. The answer is the list of its moves, [egg, nest, slot]. If it takes too many kicks, the last egg stays outside (ok is false) */
  insert(pair) {
    let e = this.pairs.length, moves = []; this.pairs.push(pair); for (const n of pair) if (this.at[n].filter((q) => q !== undefined).length < this.room) { const s = this.free(n); this.at[n][s] = e; return { ok: true, kicks: 0, moves: [[e, n, s]] }; }
    let n = pair[0]; for (let k = 0; k <= FULL; k++) { const s0 = this.free(n); if (s0 >= 0) { this.at[n][s0] = e; moves.push([e, n, s0]); return { ok: true, kicks: k, moves }; } if (k === FULL) return { ok: false, kicks: k, moves, out: e }; const s = this.turn++ % this.room, old = this.at[n][s]; this.at[n][s] = e; moves.push([e, n, s]); e = old; const p = this.pairs[e]; n = p[0] === n ? p[1] : p[0]; }
  }
  free(n) { for (let s = 0; s < this.room; s++) if (this.at[n][s] === undefined) return s; return -1; }
}
/* Eight more eggs for the nests with room for two */
const MORE = (() => { for (let seed = 1; ; seed++) { const r = random(seed), T = new Table(2), out = []; Object.values(PAIRS).forEach((p) => T.insert(p)); let ok = true, kicks = 0; for (let i = 0; i < 8 && ok; i++) { const a = Math.floor(r() * NESTS); let b = Math.floor(r() * (NESTS - 1)); if (b >= a) b++; const q = T.insert([a, b]); ok = q.ok; kicks += q.kicks; out.push([a, b]); } if (ok && kicks >= 2 && kicks <= 5) return out; } })();
