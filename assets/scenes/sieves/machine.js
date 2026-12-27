/* The machine: which stone goes over which sieve, and where the sieves stand. It runs in node too.
   Quicksort makes a tree. Each knot is a sieve with holes as wide as its pivot: the smaller stones fall through it to a sieve below, the larger ones roll off its end to a sieve
   on the right, and the pivot (and every stone of the same size) stays in a hole. All sieves lean to the right. So from left to right, everything that has come to rest is in order. */
"use strict";
if (typeof require !== "undefined" && typeof LIST === "undefined") Object.assign(globalThis, require("./stones.js"));
const LEAN = 0.17, LC = Math.cos(LEAN), LS = Math.sin(LEAN), LT = Math.tan(LEAN), HALF = 0.63, LOOK = 0.384;      // LEAN: how steep the sieves are. HALF: half of their depth. LOOK: how far we look down
const wire = (n) => 0.013 + 0.0008 * n, gapOf = (n) => wide(n) * 0.988 + 2 * wire(n), SHUT = 0.20;                     // the radius of a wire, the distance of the wires for the holes of size n, and for a sieve that's still shut
/* A ledge holds the stones that wait: a thin bar across the way, LEDGE high. BAR is its radius, and stay() is how far before it the middle of a stone comes to rest */
const LEDGE = 0.09, BAR = 0.013, stay = (R) => Math.sqrt((R + BAR) ** 2 - (R - LEDGE) ** 2) + 0.004;
const SHELF = { x: 0.62, up: 1.0, lean: 0.05, long: 5.4 };                                                             // the shelf with the stones ends over the left end of the first sieve

/* A knot: { pivot, small, same, large }, a single stone: { one }. pick(ids) chooses the stone that gives the size of the holes */
function grow(ids, pick, depth = 0) {
  if (!ids.length) return null; if (ids.length === 1) return { one: ids[0], ids, depth };
  const n = LIST[pick(ids, depth)], part = (f) => ids.filter((k) => f(LIST[k])); return { pivot: n, ids, depth, same: part((m) => m === n), small: grow(part((m) => m < n), pick, depth + 1), large: grow(part((m) => m > n), pick, depth + 1) };
}
const FIRST = (n) => (ids) => ids.find((k) => LIST[k] === n), GOOD = (ids) => ids.find((k) => LIST[k] === (ids.length === 8 ? 5 : ids.some((q) => LIST[q] === 9) ? 7 : 2)), BAD = (ids) => ids.reduce((a, b) => (LIST[b] < LIST[a] ? b : a));

/* What a stone needs below a frame, so that the front rail of the frame doesn't cover it in the picture */
const under = (k, y = 0.05) => RADIUS[k] + 0.06 + (HALF * Math.sin(LOOK) + RADIUS[k] + 0.02 + y * Math.sin(LOOK)) / Math.cos(LOOK);
const most = (ids) => ids.reduce((a, b) => (RADIUS[b] > RADIUS[a] ? b : a));

/* The places. waits: the good example, in which the two heaps wait before their own sieves come. A frame: x, z: its left end. solid: the length of its sheet, before the wires begin. gap, long: how far the
   wires are apart, and how long they go on (both along the frame). holes: where the pivots sit (stone → number of the hole).
   lead, tail: how much sieve there is at least before the first of these holes, and after the last one */
function build(tree, { waits = false, lead = 0.45, tail = 0.16 } = {}) {
  const frames = [], route = LIST.map(() => []), column = {}, at = (f, s) => f.x + s * LC, plane = (f, x) => f.z - (x - f.x) * LT;
  function place(t, x, z, from, parent) {
    const p = gapOf(t.pivot), f = { x, z, pivot: t.pivot, gap: p, wire: wire(t.pivot), solid: 0, from, parent, depth: t.depth, holes: {}, ids: t.ids }, i = frames.push(f) - 1; let right = -9;
    if (from === "small") {                                    // the sheet under the holes through which the stones fall. In the good example it's long enough for all of them to wait
      const q = frames[parent]; let need = q.x + q.solid * LC + q.gap * LC * (t.ids.length > 1 ? 1.72 : 1) + 0.10; if (waits) { let row = 0; for (let j = 0; j + 1 < t.ids.length; j++) row += 2 * Math.sqrt(RADIUS[t.ids[j]] * RADIUS[t.ids[j + 1]]); need = Math.max(need, q.x + 0.50 + row + stay(RADIUS[t.ids[0]])); } f.solid = (need - x) / LC;
    }
    const x0 = x + f.solid * LC, hole = (n) => x0 + (n - 0.5) * p * LC, S = t.small, B = t.large; let n = 1; while ((n - 0.5) * p * LC < (from === "first" ? Math.max(0.62, lead) : from === "large" && !waits ? lead : 0)) n++;      // the stones land on the first piece of a sieve
    if (S) {
      if (S.one != null) { column[S.one] = hole(1); route[S.one].push({ f: i, out: "fall", hole: 1 }); right = hole(1) + RADIUS[S.one]; }
      else { const kid = place(S, from === "first" ? x - 0.06 : x0 - 0.12, 0, "small", i); right = kid.right; S.ids.forEach((k) => route[k].splice(-kid.legs(k), 0, { f: i, out: "fall", hole: 1 })); }
      while (hole(n) < right + (waits ? 0.05 : 0.13) + wide(t.pivot) / 2) n++;
    }
    const two = t.same.length > 1; t.same.forEach((k, j) => { f.holes[k] = n + (two && !j ? 2 : 0); route[k].push({ f: i, out: "stick", hole: f.holes[k] }); column[k] = hole(f.holes[k]); }); n += two ? 2 : 0;
    f.long = n * p + (B ? Math.max(0.10, tail) : 0.16); let end = at(f, f.solid + f.long);
    if (waits && B && B.one == null) f.long = n * p + 0.07, end = at(f, f.solid + f.long);
    right = Math.max(right, hole(n) + wide(t.pivot) / 2, end);
    if (B) {
      if (B.one != null) { column[B.one] = end + RADIUS[B.one] + (!waits && f.from === "large" && f.long < 1.2 ? 0.36 : 0.18); route[B.one].push({ f: i, out: "leave" }); right = column[B.one] + RADIUS[B.one]; }
      else { const kid = place(B, end + 0.03, 0, "large", i); right = Math.max(right, kid.right); B.ids.forEach((k) => route[k].splice(-kid.legs(k), 0, { f: i, out: "leave" })); }
    }
    return { right, legs: (k) => route[k].filter((l) => frames[l.f].depth > t.depth || l.f === i).length };
  }
  const width = place(tree, 0, 0, "first", -1).right;
  /* the heights, from the first frame down: a sieve on the right is one step lower, a sieve below leaves room for the largest stone that rolls on it */
  frames.forEach((f, i) => { if (i === 0) return; const q = frames[f.parent]; f.z = f.from === "large" ? plane(q, at(q, q.solid + q.long)) - 0.16 : plane(q, f.x) - under(most(f.ids)); });
  if (waits) {                                                 // the sieve on the right: the 7 waits where its hole will be, and the 9 in front of it at the end
    const f = frames.find((g) => g.from === "large"), [a, b] = f.ids; f.long = (0.5 * f.gap * LC + 2 * Math.sqrt(RADIUS[a] * RADIUS[b]) + stay(RADIUS[a])) / LC; column[a] = at(f, f.long) + RADIUS[a] + 0.20;
  }
  /* the ground: deep enough for every stone to be seen under the frame above it */
  let floor = -2.03; const order = Object.keys(column).map(Number).sort((a, b) => column[a] - column[b]); for (const f of frames) for (const k of order) if (column[k] + RADIUS[k] > f.x && column[k] - RADIUS[k] < at(f, f.solid + f.long)) floor = Math.min(floor, plane(f, column[k]) - under(k, 0));
  return { frames, route, column, order, floor, width: Math.max(width, ...order.map((k) => column[k] + RADIUS[k])), at, plane, depth: Math.max(...route.map((r) => r.length)) };
}
/* The row on the ground: the same order, with even gaps between its two ends */
function row(m) { const a = m.order[0], b = m.order[7], from = m.column[a] - RADIUS[a], to = m.column[b] + RADIUS[b], gap = (to - from - 2 * RADIUS.reduce((s, r) => s + r, 0)) / 7, out = {}; let x = from; for (const k of m.order) { out[k] = x + RADIUS[k]; x += 2 * RADIUS[k] + gap; } return out; }

if (typeof module !== "undefined") module.exports = { LEAN, LC, LS, LT, HALF, LOOK, wire, gapOf, SHUT, LEDGE, BAR, stay, SHELF, grow, FIRST, GOOD, BAD, build, row, under };
