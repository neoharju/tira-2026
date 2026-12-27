/* The board and the search. It's the program of chapter 7: row by row, always the first free square, and one step back when a row has none. This file also runs in node. */
"use strict";
const hits = (a, b) => a[0] === b[0] || a[1] === b[1] || Math.abs(a[0] - b[0]) === Math.abs(a[1] - b[1]); // [row, column]
/* Every board that the search looks at, as a list of columns, until it has found so many solutions */
function search(n, most = Infinity) {
  const boards = [[]], won = [], cols = [];
  (function go() {
    if (cols.length === n) { won.push(boards.length); return won.length >= most; }
    for (let c = 0, r = cols.length; c < n; c++) if (cols.every((q, i) => !hits([i, q], [r, c]))) { cols.push(c); boards.push(cols.slice()); if (go()) return true; cols.pop(); }
    return false;
  })();
  return { boards, won };
}
/* The place of a square in the world. Row 0 is at the back, and a square is 1 wide */
const place = (n, r, c) => [c - (n - 1) / 2, (n - 1) / 2 - r];
const dark = (n, queens) => { const free = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!queens.some((q) => hits(q, [r, c]))) free.push([r, c]); return free; };
if (typeof module !== "undefined") module.exports = { hits, search, place, dark };
