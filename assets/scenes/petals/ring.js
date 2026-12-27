/* An all-reduce with six GPUs and six pieces. A piece is a set of six bits: whose numbers are in this sum already. */
"use strict";
const GPUS = 6, ALL = 63;
const start = (on = ALL) => Array.from({ length: GPUS }, (_, g) => Array(GPUS).fill(on & (1 << g)));
/* A move: from GPU a to b the pieces ps, long: how many pieces go one after the other. add: added there, or only copied */
const RING_1 = Array.from({ length: GPUS - 1 }, (_, k) => Array.from({ length: GPUS }, (_, g) => ({ a: g, b: (g + 1) % GPUS, ps: [(g - k + GPUS) % GPUS], add: true })));
const RING_2 = Array.from({ length: GPUS - 1 }, (_, k) => Array.from({ length: GPUS }, (_, g) => ({ a: g, b: (g + 1) % GPUS, ps: [(g + 1 - k + GPUS) % GPUS], add: false })));
const NAIVE = [...Array.from({ length: GPUS - 1 }, (_, k) => [{ a: k + 1, b: 0, ps: [0, 1, 2, 3, 4, 5], add: true }]), ...Array.from({ length: GPUS - 1 }, (_, k) => [{ a: 0, b: k + 1, ps: [0, 1, 2, 3, 4, 5], add: false }])];
function send(state, moves) { const old = state.map((r) => r.slice()); for (const m of moves) for (const p of m.ps) state[m.b][p] = m.add ? state[m.b][p] | old[m.a][p] : old[m.a][p]; }
