/* The outlines of the plates and the numbers on them. Each outline is a closed cubic B-spline (so its curvature has no jumps) through a few points.
   It's then moved so that its middle of mass is below the upper hole, as with a real plate that hangs still, and scaled so that both holes have the same place in all plates. */
"use strict";
const OUTLINE = {      // a point that comes twice makes a tip. The tips point up or to the side, because each plate has its rod below it
  2: { w: 128, p: [[-1.66, 0.30], [-1.66, 0.30], [-1.10, -0.56], [-0.26, -1.10], [0.72, -1.04], [1.50, -1.12], [1.50, -1.12], [1.12, 0.12], [0.44, 1.02], [-0.40, 1.10], [-1.08, 0.72]] },
  3: { w: 130, p: [[-1.04, 0.36], [-0.98, -0.62], [-0.22, -1.10], [0.70, -0.94], [1.34, -1.00], [1.94, -1.30], [1.94, -1.30], [1.34, -0.20], [0.66, 0.74], [-0.28, 1.12]] },
  5: { w: 112, p: [[-1.42, -1.30], [-1.42, -1.30], [-0.40, -1.00], [0.60, -1.10], [1.18, -0.42], [1.08, 0.50], [0.36, 1.12], [-0.50, 1.04], [-1.02, 0.30]] },
  6: { w: 128, p: [[-1.62, -1.02], [-1.62, -1.02], [-0.70, -1.02], [0.24, -1.00], [1.50, -1.34], [1.50, -1.34], [1.22, 0.10], [0.62, 0.96], [-0.24, 1.14], [-0.98, 0.52]] },
  7: { w: 130, p: [[1.98, 0.14], [1.98, 0.14], [1.10, 0.66], [0.20, 1.14], [-0.72, 0.98], [-1.14, 0.22], [-0.92, -0.70], [-0.12, -1.14], [0.70, -0.88], [1.20, -0.30]] },
  8: { w: 128, p: [[-1.92, -0.72], [-1.92, -0.72], [-1.06, -0.82], [-0.18, -1.14], [0.72, -0.98], [1.14, -0.22], [0.92, 0.70], [0.12, 1.14], [-0.70, 0.80], [-1.18, 0.06]] },
  9: { w: 124, p: [[1.64, -0.46], [1.64, -0.46], [1.04, 0.62], [0.14, 1.12], [-0.80, 0.86], [-1.12, 0.02], [-1.34, -1.14], [-1.34, -1.14], [-0.20, -0.98], [0.82, -1.00]] },
};
const EDGE = 160; // points of an outline
function outlineOf(v) {
  const { w, p } = OUTLINE[v], n = p.length, o = [];
  for (let i = 0; i < EDGE; i++) { const u = i / EDGE * n, k = Math.floor(u), t = u - k, B = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], q = [0, 0]; for (let j = 0; j < 4; j++) { const c = p[(k + j) % n]; q[0] += B[j] * c[0]; q[1] += B[j] * c[1]; } o.push(q); }
  let a = 0, cx = 0; for (let i = 0; i < EDGE; i++) { const [x, y] = o[i], [X, Y] = o[(i + 1) % EDGE], d = x * Y - X * y; a += d; cx += (x + X) * d; } cx /= 3 * a; for (const q of o) q[0] -= cx;
  const cuts = []; for (let i = 0; i < EDGE; i++) { const [x, y] = o[i], [X, Y] = o[(i + 1) % EDGE]; if (x < 0 !== X < 0) cuts.push(y + (Y - y) * (-x) / (X - x)); }
  const top = Math.min(...cuts), low = Math.max(...cuts), xs = o.map((q) => q[0]), kx = w / (Math.max(...xs) - Math.min(...xs)), ky = 80 / (low - top); return o.map(([x, y]) => [x * kx, (y - (top + low) / 2) * ky]);
}
