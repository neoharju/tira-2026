/* The floor: 64 x 32 tiles with walls on it, and how far it is from s to each place around these walls. It's all exact: a shortest way around walls is a tight cord, so it only bends at the corners.
   Water that gets to a place x after the way d(x) has the level  d(x) + a (|x - t| - |s - t|),  where a says how far the floor has sunk (0: flat, 1: each place is as high as its distance to t).
   Dijkstra's algorithm (a = 0) and A* search (a > 0) take the tiles in the order of this level. */
"use strict";
const TILE = 0.25, NX = 64, NY = 32, LEFT = -8, LOW = -4, THICK = 0.15, SINK = 0.98;
const S = [-5.95, -0.45], T0 = [5.75, 0.55];
/* The middle lines of the walls */
const WALLS = [
  [[-0.95, 1.25], [0.5, 1.25], [0.5, -0.95], [-0.95, -0.95]],
  [[-4.0, 3.99], [-4.0, 1.3]],
  [[-3.6, -3.99], [-3.6, -2.1], [-2.0, -2.1]],
  [[2.75, 3.99], [2.75, 1.75], [4.3, 1.75]],
  [[2.4, -2.2], [4.9, -2.2], [4.9, -1.0]],
  [[-1.9, 2.55], [0.6, 2.55]],
  [[-0.4, -2.95], [-0.4, -3.99]],
];
const BARS = WALLS.flatMap((w) => w.slice(1).map((b, i) => [w[i][0], w[i][1], b[0], b[1]]));
const toBar = (x, y, [ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
const side = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
/* Is the straight way from a to b free? It keeps the distance THICK from the middle line of each wall */
function free(ax, ay, bx, by) {
  for (const w of BARS) {
    if (side(ax, ay, bx, by, w[0], w[1]) * side(ax, ay, bx, by, w[2], w[3]) < 0 && side(w[0], w[1], w[2], w[3], ax, ay) * side(w[0], w[1], w[2], w[3], bx, by) < 0) return false;
    if (Math.min(toBar(ax, ay, w), toBar(bx, by, w)) < THICK - 1e-6) return false; const s = [ax, ay, bx, by]; if (Math.min(toBar(w[0], w[1], s), toBar(w[2], w[3], s)) < THICK - 1e-6) return false;
  } return true;
}
/* The corners that a tight cord can touch: six at each end of a wall, three at each bend */
const CORNERS = (() => {
  const C = [], round = (x, y, from, turn, n) => { const r = THICK / Math.cos(turn / n / 2) + 1e-5; for (let i = 0; i < n; i++) { const a = from + (turn * (i + 0.5)) / n; C.push([x + r * Math.cos(a), y + r * Math.sin(a)]); } };
  for (const w of WALLS) w.forEach(([x, y], i) => { const a = w[i - 1], b = w[i + 1]; if (!a || !b) { const o = a || b, e = Math.atan2(y - o[1], x - o[0]); round(x, y, e - Math.PI / 2, Math.PI, 6); } else { const u = Math.atan2(y - a[1], x - a[0]), v = Math.atan2(b[1] - y, b[0] - x); let k = v - u; k = Math.atan2(Math.sin(k), Math.cos(k)); const q = k > 0 ? -Math.PI / 2 : Math.PI / 2; round(x, y, u + q, k, 3); } });
  return C.filter(([x, y]) => Math.abs(x) < 8 && Math.abs(y) < 4);
})();
/* From s to each corner, with Dijkstra's algorithm */
const FAR = (() => {
  const D = CORNERS.map(([x, y]) => (free(...S, x, y) ? Math.hypot(x - S[0], y - S[1]) : 1e9)), from = CORNERS.map(() => -1), done = CORNERS.map(() => false);
  for (;;) { let u = -1; D.forEach((d, i) => { if (!done[i] && d < 1e8 && (u < 0 || d < D[u])) u = i; }); if (u < 0) break; done[u] = true; CORNERS.forEach(([x, y], v) => { if (done[v]) return; const d = D[u] + Math.hypot(x - CORNERS[u][0], y - CORNERS[u][1]); if (d < D[v] - 1e-9 && free(...CORNERS[u], x, y)) { D[v] = d; from[v] = u; } }); }
  return { D, from };
})();
const ORDERED = CORNERS.map((_, i) => i).sort((a, b) => FAR.D[a] - FAR.D[b]);
/* The way from s to (x, y): how long it is, and its last corner (-1: straight from s) */
function reach(x, y) { let d = free(...S, x, y) ? Math.hypot(x - S[0], y - S[1]) : 1e9, last = -1; if (d < 1e8) return { d, last }; for (const i of ORDERED) { if (FAR.D[i] >= d) break; const c = CORNERS[i], e = FAR.D[i] + Math.hypot(x - c[0], y - c[1]); if (e < d && free(...c, x, y)) { d = e; last = i; } } return { d, last }; }
const way = (x, y) => { const P = [[x, y]]; let i = reach(x, y).last; while (i >= 0) { P.unshift(CORNERS[i]); i = FAR.from[i]; } P.unshift(S.slice()); return P; };
const inWall = (x, y) => BARS.some((b) => toBar(x, y, b) < THICK);
const TILES = (() => { const A = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = LEFT + (i + 0.5) * TILE, y = LOW + (j + 0.5) * TILE; if (!inWall(x, y)) A.push([x, y, reach(x, y).d]); } return A; })();
/* The level of the water when it gets to t, and how many tiles are wet then */
const level = (t, a) => reach(...t).d - a * Math.hypot(S[0] - t[0], S[1] - t[1]);
const count = (t, a, l = level(t, a)) => { const h = a * Math.hypot(S[0] - t[0], S[1] - t[1]); let n = 0; for (const [x, y, d] of TILES) if (d + a * Math.hypot(x - t[0], y - t[1]) - h <= l) n++; return n; };
/* A place for t next to (x, y) that isn't in a wall and not too close to the edge or to s */
function place(x, y) { x = Math.max(-7.4, Math.min(7.4, x)); y = Math.max(-3.4, Math.min(3.4, y)); for (let k = 0; k < 4; k++) for (const b of BARS) { const m = THICK + 0.42, d = toBar(x, y, b); if (d < m) { const dx = b[2] - b[0], dy = b[3] - b[1], u = Math.max(0, Math.min(1, ((x - b[0]) * dx + (y - b[1]) * dy) / (dx * dx + dy * dy))), qx = b[0] + dx * u, qy = b[1] + dy * u, l = d || 1e-3; x = qx + ((x - qx) / l) * m; y = qy + ((y - qy) / l) * m; } } return [Math.max(-7.5, Math.min(7.5, x)), Math.max(-3.5, Math.min(3.5, y))]; }
if (typeof module === "object") module.exports = { TILE, NX, NY, S, T0, WALLS, BARS, CORNERS, FAR, TILES, THICK, SINK, reach, way, level, count, place, free, inWall };
