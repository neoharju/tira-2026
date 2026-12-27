/* The bodies: the eight pebbles, the wires of the sieves, rods and sheets of steel, and the ground. stones.js says what a pebble looks like from the front. */
"use strict";
const DEEP = 0.63, WIRES = 220, RODS = 72, SHEETS = 12, FRAMES = 7;      // DEEP: half of the depth of a sieve. The others: how many of each there can be

/* A pebble is where solid() is zero: round from the front, a little flatter on its two faces than an ellipsoid, and with soft dents */
function solid(k, x, y, z) {
  const a = Math.atan2(z, x), r = Math.hypot(x, z) / outline(k, a), d = Math.abs(y) / THIN, w = d * d;
  return r ** 2.5 + d ** 2.5 - 1 + w * (0.10 * Math.sin(1.9 * x + 1.3 * k) * Math.sin(2.3 * z + 2.1 * k + 0.6) + 0.045 * Math.sin(4.1 * x + k) * Math.sin(3.7 * z + 1.7 * k)) * (y < 0 ? 1 : 0.8);
}
function pebbles(nA = 72, nB = 34) {
  const P = [], N = [], U = [], K = [], I = [];
  LIST.forEach((_, k) => {
    const at = P.length / 3; for (let j = 0; j <= nB; j++) for (let i = 0; i <= nA; i++) {
      const b = (j / nB) * Math.PI, a = (i / nA) * 2 * Math.PI, d = [Math.sin(b) * Math.cos(a), -Math.cos(b) * THIN, Math.sin(b) * Math.sin(a)]; let lo = 0.5, hi = 1.5; for (let s = 0; s < 18; s++) { const m = (lo + hi) / 2; if (solid(k, d[0] * m, d[1] * m, d[2] * m) < 0) lo = m; else hi = m; }
      const p = d.map((x) => x * lo), e = 2e-3, g = [0, 1, 2].map((q) => { const u = p.slice(), v = p.slice(); u[q] += e; v[q] -= e; return solid(k, ...u) - solid(k, ...v); }), l = Math.hypot(...g) || 1;
      P.push(...p); N.push(...g.map((x) => x / l)); K.push(k); U.push(b * 0.92 * Math.cos(a) * RADIUS[k] + 0.37 * k, b * 0.92 * Math.sin(a) * RADIUS[k] + 0.23 * k);
    }
    for (let j = 0; j < nB; j++) for (let i = 0; i < nA; i++) { const q = at + j * (nA + 1) + i; I.push(q, q + 1, q + nA + 2, q, q + nA + 2, q + nA + 1); }
  });
  return mesh({ aPos: { at: 0, data: new Float32Array(P), size: 3 }, aNormal: { at: 1, data: new Float32Array(N), size: 3 }, aUV: { at: 2, data: new Float32Array(U), size: 2 }, aK: { at: 3, data: new Float32Array(K), size: 1 } }, new Uint16Array(I));
}
/* A grid for a wire: how far along it (0 to 1), and the angle round it. Each instance is one wire */
function strands(along, round, count) {
  const S = [], I = []; for (let i = 0; i <= along; i++) for (let j = 0; j <= round; j++) S.push(i / along, (j / round) * 2 * Math.PI);
  for (let i = 0; i < along; i++) for (let j = 0; j < round; j++) { const a = i * (round + 1) + j; I.push(a, a + 1, a + round + 2, a, a + round + 2, a + round + 1); }
  return mesh({ aGrid: { at: 0, data: new Float32Array(S), size: 2 }, aWire: { at: 1, data: new Float32Array(4 * count), size: 4, each: 1, dynamic: true } }, new Uint16Array(I));
}
/* A round rod between two points, with round ends. aEnd: which end, how far past it, the radius there, the angle */
function rods(round = 10) {
  const S = [], I = [], rings = [[0, -1, 0], [0, -0.7, 0.714], [0, 0, 1], [1, 0, 1], [1, 0.7, 0.714], [1, 1, 0]]; for (const r of rings) for (let j = 0; j <= round; j++) S.push(...r, (j / round) * 2 * Math.PI);
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < round; j++) { const a = i * (round + 1) + j; I.push(a, a + 1, a + round + 2, a, a + round + 2, a + round + 1); }
  return mesh({ aEnd: { at: 0, data: new Float32Array(S), size: 4 }, aFrom: { at: 1, data: new Float32Array(4 * RODS), size: 4, each: 1, dynamic: true }, aTo: { at: 2, data: new Float32Array(4 * RODS), size: 4, each: 1, dynamic: true } }, new Uint16Array(I));
}
/* A flat sheet: its middle, its half sizes, and how it leans */
function sheets() {
  const b = box([0, 0, 0], [1, 1, 1], 0.001, 1), F = []; for (let f = 0; f < 6; f++) F.push(f);
  return mesh({ aPos: { at: 0, data: b.P, size: 3 }, aNormal: { at: 1, data: b.N, size: 3 }, aAt: { at: 2, data: new Float32Array(4 * SHEETS), size: 4, each: 1, dynamic: true }, aHalf: { at: 3, data: new Float32Array(4 * SHEETS), size: 4, each: 1, dynamic: true } }, b.I);
}
