/* A shortest path along a ridge. The height of a node is its rank, and the fog covers the nodes in this order, as the contraction does. */
"use strict";
const NODES = 14, X = Array.from({ length: NODES }, (_, i) => -7.6 + (15.2 * i) / (NODES - 1) + (i % (NODES - 1) ? 0.22 * Math.sin(i * 2.7) : 0));
const WEIGHTS = [4, 3, 6, 2, 5, 3, 4, 7, 2, 4, 3, 5, 4], LENGTH = WEIGHTS.reduce((s, x) => s + x, 0);
/* Every node that is a valley when its turn comes is replaced by a bridge between its two neighbours. cost[i] is the way from i to right[i] */
function build(rank) {
  const left = rank.map((_, i) => i - 1), right = rank.map((_, i) => (i + 1 < NODES ? i + 1 : -1)), cost = [...WEIGHTS], bridges = [], order = rank.map((_, i) => i).sort((a, b) => rank[a] - rank[b]);
  for (const x of order) { const u = left[x], w = right[x]; if (u < 0 || w < 0 || rank[u] < rank[x] || rank[w] < rank[x]) continue; bridges.push({ u, x, w, a: cost[u], b: cost[x], over: rank[x] }); cost[u] += cost[x]; right[u] = w; left[w] = u; }
  const rest = []; for (let i = 0; i >= 0; i = right[i]) rest.push(i); return { rank, bridges, rest, length: rest.slice(0, -1).reduce((s, i) => s + cost[i], 0) };
}
const mixed = (seed) => { const r = random(seed), a = Array.from({ length: NODES }, (_, i) => i); for (let i = NODES - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
