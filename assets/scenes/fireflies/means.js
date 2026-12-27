/* k-means in the plane: every firefly belongs to the nearest lantern, and every lantern goes to the mean of its fireflies */
"use strict";
const FLIES = 1200, LAMPS = 6, WIDE = 6.5, DEEP = 3.35;
const flies = (() => { const r = random(11), a = [], g = () => { let s = 0; for (let i = 0; i < 4; i++) s += r() - 0.5; return s * 1.7; }; const middles = [[-4.9, 1.6, 0.75, 0.24], [-4.0, -1.9, 0.62, 0.15], [-0.7, 0.5, 0.80, 0.22], [2.3, -1.9, 0.66, 0.15], [3.1, 1.9, 0.60, 0.12], [5.4, -0.1, 0.52, 0.12]]; for (let i = 0; a.length < FLIES; i++) { let u = r(), m = 0; while (m < 5 && u > middles[m][3]) u -= middles[m++][3]; const [x, y, s] = middles[m], p = r() < 0.05 ? [(r() * 2 - 1) * WIDE, (r() * 2 - 1) * DEEP] : [x + s * g(), y + s * g() * 0.8]; if (Math.abs(p[0]) < WIDE && Math.abs(p[1]) < DEEP) a.push(p); } return a; })();
const START = [[-5.9, 2.8], [-5.0, 0.4], [-3.4, 2.4], [-1.9, -2.7], [0.6, -0.9], [4.5, 0.6]];
const nearest = (p, lamps) => { let best = 0, d = 1e9; lamps.forEach((c, j) => { const e = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (e < d) { d = e; best = j; } }); return best; };
const assign = (lamps) => flies.map((p) => nearest(p, lamps));
/* A lantern without fireflies stays where it is */
function middle(lamps, own) { const s = lamps.map(() => [0, 0, 0]); own.forEach((j, i) => { s[j][0] += flies[i][0]; s[j][1] += flies[i][1]; s[j][2]++; }); return lamps.map((c, j) => (s[j][2] ? [s[j][0] / s[j][2], s[j][1] / s[j][2]] : c)); }
/* How far a firefly is from its lantern on average */
const cost = (lamps, own) => own.reduce((s, j, i) => s + Math.hypot(flies[i][0] - lamps[j][0], flies[i][1] - lamps[j][1]), 0) / FLIES;
/* All rounds until no firefly changes its lantern */
function rounds(lamps) { const all = []; let own = null; for (;;) { const now = assign(lamps), moved = own ? now.filter((j, i) => j !== own[i]).length : FLIES; if (!moved) return { all, end: lamps, own, cost: cost(lamps, own) }; const to = middle(lamps, now); all.push({ from: lamps, own: now, to, moved }); lamps = to; own = now; } }
