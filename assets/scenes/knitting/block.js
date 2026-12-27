/* The LZ4 block of the chapter: a list of sequences, each with some new letters (literals) and a copy from the text before it */
"use strict";
const TEXT = "sing a song of sixpence, sing a song of sixpence, a pocket full of rye, rye, rye, rye, rye, rye, rye!", PARTS = [{ lit: 25, back: 25, copy: 25, bytes: 30 }, { lit: 13, back: 52, copy: 4, bytes: 16 }, { lit: 4, back: 5, copy: 25, bytes: 8 }, { lit: 5, back: 0, copy: 0, bytes: 6 }];
const COLS = 26, ROWS = 4, CW = 6, CH = 10, SW = COLS * CW + 4, SH = ROWS * CH + 4;
/* How every letter gets into the text: from the block (-1), or from the place that it's copied from */
const FROM = (() => { const a = []; for (const p of PARTS) { for (let i = 0; i < p.lit; i++) a.push(-1); for (let i = 0; i < p.copy; i++) a.push(a.length - p.back); } return a; })();
/* The letters in stitches: 5 wide, and 9 rows from the top. A number is one row, with the left stitch as the highest bit */
const LETTERS = { s: [0, 0, 14, 16, 14, 1, 30], i: [4, 0, 12, 4, 4, 4, 14], n: [0, 0, 30, 17, 17, 17, 17], g: [0, 0, 15, 17, 17, 15, 1, 14], a: [0, 0, 14, 1, 15, 17, 15], o: [0, 0, 14, 17, 17, 17, 14], f: [6, 9, 8, 28, 8, 8, 8], x: [0, 0, 17, 10, 4, 10, 17], p: [0, 0, 30, 17, 17, 30, 16, 16], e: [0, 0, 14, 17, 31, 16, 14], c: [0, 0, 14, 16, 16, 17, 14], k: [16, 16, 18, 20, 24, 20, 18], t: [8, 8, 28, 8, 8, 9, 6], u: [0, 0, 17, 17, 17, 19, 13], l: [12, 4, 4, 4, 4, 4, 14], r: [0, 0, 22, 25, 16, 16, 16], y: [0, 0, 17, 17, 17, 15, 1, 14], ",": [0, 0, 0, 0, 0, 6, 4, 8], "!": [4, 4, 4, 4, 4, 0, 4] };
const cell = (i) => [i % COLS, Math.floor(i / COLS)];
