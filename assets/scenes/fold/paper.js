/* The shape of the paper. No drawing here, only numbers, so this file also runs outside of the browser.

   The strip has 16 cells, each 1 long. It stands on its edge, so its shape is the same at every height: a curve in the plane (a, b).
   a runs along the strip, b goes towards us. Everything is a developable surface, straight across the strip and bent along it.

   After k folds the paper is a flat packet of 2^k layers. We know the exact place of each point in this packet (stackOf), because the
   creases are nested half circles around the same axis. The next fold bends the whole packet along one curve, the front curve:
   the front layer keeps its length, and each deeper layer runs in parallel to it, so the layers never cut each other. */
"use strict";
const NUMBERS = [2, 5, 8, 11, 14, 17, 21, 24, 28, 31, 35, 37, 42, 46, 50, 57], CELLS = 16, FOLDS = 4;
const GAP = 0.0215, THICK = 0.0165;                       // from one layer to the next, and the paper itself: 0.4 mm if a cell is 2.5 cm wide
const ZONE = 8, INNER = 12, PER = 2 * ZONE + INNER, CREASE = 0.035, COUNT = CELLS * PER + 1;   // points near a crease, between two, for each cell. CREASE: half its width

/* The places of the points along the strip. They're close together at each crease, and each cell is its own mirror image, so a fold maps points to points. */
const AT = new Float64Array(COUNT);
for (let i = 0; i < COUNT; i++) { const c = Math.floor(i / PER), k = i % PER; AT[i] = c + (k <= ZONE ? (CREASE * k) / ZONE : k <= ZONE + INNER ? CREASE + ((1 - 2 * CREASE) * (k - ZONE)) / INNER : 1 - CREASE + (CREASE * (k - ZONE - INNER)) / ZONE); }

const cut = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { const t = cut((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); }, blend = (a, b, t) => a + (b - a) * t;

/* Binary search for the number with the index goal. In each round we compare with the first number of the right half (its index is c).
   side: which half goes away, 1 the right one and -1 the left one. lo and hi: what is left before this fold. */
function foldsFor(goal) {
  const list = []; let lo = 0, hi = CELLS;
  while (hi - lo > 1) { const c = (lo + hi) / 2, side = NUMBERS[c] > NUMBERS[goal] ? 1 : -1; list.push({ c, side, lo, hi, half: (hi - lo) / 2 }); if (side > 0) hi = c; else lo = c; }
  return list;
}

/* Where each point lies after the first k folds, when they're closed. base: the point of the front layer that it lies behind. off: how far it's shifted along the
   front (only inside of a crease). deep: how far it's behind the front layer. turn: how much its direction has turned. layer, and up: does its front face us? */
const stacks = new Map();
function stackOf(goal, k, gap = GAP) {
  const key = `${goal}|${k}|${gap}`, old = stacks.get(key); if (old) return old; if (stacks.size > 90) stacks.clear();
  const S = { base: new Int32Array(COUNT), off: new Float64Array(COUNT), deep: new Float64Array(COUNT), turn: new Float64Array(COUNT), layer: new Int32Array(COUNT), up: new Int8Array(COUNT).fill(1), layers: 1 << k };
  for (let i = 0; i < COUNT; i++) S.base[i] = i;
  foldsFor(goal).slice(0, k).forEach(({ c, side }, j) => {
    const n = 1 << j, axis = -(n - 0.5) * gap, ic = c * PER;      // the axis lies on the back of the packet
    for (let i = 0; i < COUNT; i++) {
      const u = side * (AT[S.base[i]] - c), whole = u >= CREASE - 1e-9;
      if (whole) { S.base[i] = 2 * ic - S.base[i]; S.off[i] = -S.off[i]; S.deep[i] = 2 * axis - S.deep[i]; S.turn[i] -= side * Math.PI; }
      else if (u > -CREASE + 1e-9) { const w = (Math.PI * (u + CREASE)) / (2 * CREASE), r = S.deep[i] - axis; S.base[i] = ic - side * ZONE; S.off[i] = side * r * Math.sin(w); S.deep[i] = axis + r * Math.cos(w); S.turn[i] -= side * w; }
      if (u > 0) { S.layer[i] = 2 * n - 1 - S.layer[i]; S.up[i] = -S.up[i]; }
    }
  });
  stacks.set(key, S); return S;
}

/* How the angle of a fold is spread along the moving half. At first the paper bends softly over its whole length, most of it near the middle, like a strip that we
   pull behind at its end. Then the bend gets shorter, and in the end everything is in the crease. p: from 0 (open) to 1 (closed), back: how far it springs open again. */
const SOFT = [0.98, 0.95, 0.9, 0.95];
function bendOf(p, back, half, level) { const all = (Math.PI - back) * ease(0, 0.84, p), h = ease(0.56, 1, p); return { crease: all * h, soft: all * (1 - h), reach: Math.max(0.12, half * SOFT[level] * (1 - 0.86 * ease(0.4, 1, p))) }; }
const bent = (B, u) => B.crease * cut((u + CREASE) / (2 * CREASE)) + (u > 0 ? B.soft * (1 - (1 - cut(u / B.reach)) ** 2) : 0);

/* The shape at one moment. state: goal, level (0 to 3, the fold that moves), p, back, wave (how much the paper is curved, in radians), kinks (17 angles: what
   is left of the old creases), gap. Result: x, y (the plane), dir (the direction along the strip) for each point, and the same for the front curve (C). */
const C = { a: new Float64Array(COUNT), b: new Float64Array(COUNT), dir: new Float64Array(COUNT) };
const shape = { a: new Float64Array(COUNT), b: new Float64Array(COUNT), dir: new Float64Array(COUNT), S: null, fold: null, C, from: 0, to: COUNT - 1, mid: 8, kept: null };
const waveAt = (x) => Math.cos((2 * Math.PI * (x + 0.6)) / 14.5);
function shapeOf({ goal, level, p, back = 0, wave = 0, kinks = null, gap = GAP, turn = 0 }) {
  const fold = foldsFor(goal)[level], S = stackOf(goal, level, gap), B = bendOf(p, back, fold.half, level), radius = (S.layers - 0.5) * gap, m = ease(0, 1, p);
  const i0 = fold.lo * PER, i1 = fold.hi * PER, start = goal * PER + PER / 2, dir = C.dir, kept = fold.side > 0 ? [fold.lo, fold.c] : [fold.c, fold.hi];
  /* First without the fold. all and part: the middle and the mean direction of the whole packet, and of the half that stays. The part that we look at always stands in the
     middle of the picture and faces us, so the paper is moved and turned by these values. */
  let h = 0; const all = [0, 0, 0], part = [0, 0, 0], open = (i) => { const x = AT[i]; let d = wave * waveAt(x); if (kinks) for (let j = fold.lo + 1; j < fold.hi; j++) if (x > j - CREASE) d += kinks[j] * (j === fold.c ? 1 - ease(0, 0.5, p) : 1) * ease(-CREASE, CREASE, x - j); return d; };
  for (let i = i0; i <= i1; i++) {
    const x = AT[i], u = fold.side * (x - fold.c), d = open(i), du = i > i0 ? x - AT[i - 1] : 0; h += du * d; all[0] += du; all[1] += du * h; all[2] += du * d; if (x > kept[0] && x <= kept[1]) { part[0] += du; part[1] += du * h; part[2] += du * d; } if (i === start) all.at = h;
    dir[i] = d + (u > 0 ? wave * m * (waveAt(2 * fold.c - x) - waveAt(x)) : 0) - fold.side * bent(B, u);
  }
  const t = ease(0, 0.7, p), rot = -blend(all[2] / all[0], part[2] / part[0], t), mid = blend((fold.lo + fold.hi) / 2, (kept[0] + kept[1]) / 2, t), lift = all.at - blend(all[1] / all[0], part[1] / part[0], t) + rot * (AT[start] - mid);
  for (let i = i0; i <= i1; i++) dir[i] += rot + turn;
  /* From the middle of the number that we look for, in both directions. A step along a circle is exact. Where the front would have to bend more sharply than the packet
     behind it allows, it runs around the packet: that's the round back of a thick fold. A closed crease is exactly as long as its half circle. */
  C.a[start] = mid + (AT[start] - mid) * Math.cos(turn) - lift * Math.sin(turn); C.b[start] = (AT[start] - mid) * Math.sin(turn) + lift * Math.cos(turn); const shut = ease(0.8, 1, p);
  const go = (i, j) => {
    const du = AT[j] - AT[i], t = dir[j] - dir[i], mid = (dir[i] + dir[j]) / 2, ui = fold.side * (AT[i] - fold.c), uj = fold.side * (AT[j] - fold.c), need = (Math.abs(bent(B, uj) - bent(B, ui)) / Math.abs(du)) * radius;
    const l = du * (Math.max(Math.abs(ui), Math.abs(uj)) < CREASE + 1e-9 ? blend(Math.max(1, need), need, shut) : Math.max(1, need)) * (Math.abs(t) > 1e-6 ? Math.sin(t / 2) / (t / 2) : 1);
    C.a[j] = C.a[i] + l * Math.cos(mid); C.b[j] = C.b[i] + l * Math.sin(mid);
  };
  for (let i = start; i < i1; i++) go(i, i + 1); for (let i = start; i > i0; i--) go(i, i - 1);
  for (let i = 0; i < COUNT; i++) { const q = S.base[i], s = Math.sin(dir[q]), c = Math.cos(dir[q]); shape.a[i] = C.a[q] + S.off[i] * c - S.deep[i] * s; shape.b[i] = C.b[q] + S.off[i] * s + S.deep[i] * c; shape.dir[i] = dir[q] + S.turn[i]; }
  Object.assign(shape, { S, fold, from: i0, to: i1, mid, kept }); return shape;
}

/* The angles that stay in the paper after the folds of this goal, for each of the 16 borders. A fold goes through all layers, so in every second layer it bends the paper
   the other way. After four folds each border has its crease, and the signs are those of the paper folding sequence, the one that makes the dragon curve. */
const REST = [0.15, 0.13, 0.12, 0.13];
function kinksOf(goal, amount = [1, 1, 1, 1]) {
  const K = new Float64Array(CELLS + 1); foldsFor(goal).forEach(({ c }, k) => { const S = stackOf(goal, k); for (let j = 1; j < CELLS; j++) if (S.base[j * PER] === c * PER) K[j] = -S.up[j * PER] * REST[k] * amount[k]; }); return K;
}
