/* 260 mushrooms and the threads between them, and a breadth-first search in both directions. A few mushrooms have very many neighbours, as in a social network. */
"use strict";
const MANY = 260, FAR = 99;
const NET = (() => {
  const r = random(23), at = []; let tries = 0;
  /* places: a sunflower pattern in an ellipse, slightly disturbed */
  for (let i = 0; i < MANY; i++) { const a = i * 2.39996, d = Math.sqrt((i + 0.6) / MANY); at.push([Math.cos(a) * d * 6.0 + (r() - 0.5) * 0.24, Math.sin(a) * d * 3.1 + (r() - 0.5) * 0.18]); }
  const pull = at.map(() => 0.35 + 0.65 * r()); const hubs = [7, 19, 44, 71, 103, 150]; hubs.forEach((h) => { pull[h] = 9; });
  const list = at.map(() => []), edges = [], has = new Set(), add = (a, b) => { const k = a < b ? a * 1000 + b : b * 1000 + a; if (a === b || has.has(k)) return false; has.add(k); edges.push([a, b]); list[a].push(b); list[b].push(a); return true; };
  /* every mushroom knows its nearest neighbour, and further ones by their pull and distance */
  at.forEach((p, i) => { let best = -1, d = 1e9; at.forEach((q, j) => { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (j !== i && !has.has(Math.min(i, j) * 1000 + Math.max(i, j)) && e < d) { d = e; best = j; } }); add(i, best); });
  while (edges.length < 900 && tries++ < 60000) { const i = Math.floor(r() * MANY), j = Math.floor(r() * MANY), d = Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]); if (r() < pull[i] * pull[j] * 0.10 * Math.exp(-d * 0.55)) add(i, j); }
  return { at, list, edges };
})();
/* ways: "push" or "pull" for every round. looks: which mushroom looks along which thread, in which order */
function search(from, ways) {
  const dist = Array(MANY).fill(FAR); dist[from] = 0; const rounds = []; let level = 0;
  for (;;) { const front = []; dist.forEach((d, i) => { if (d === level) front.push(i); }); if (!front.length) break; const way = ways[Math.min(level, ways.length - 1)], looks = [], fresh = []; if (way === "push") for (const a of front) NET.list[a].forEach((b, k) => { const ok = dist[b] === FAR; if (ok) { dist[b] = level + 1; fresh.push(b); } looks.push({ a, b, k: 0, ok }); }); else { const found = []; for (let a = 0; a < MANY; a++) if (dist[a] === FAR) { let k = 0; for (const b of NET.list[a]) { const ok = dist[b] === level; looks.push({ a, b, k: k++, ok }); if (ok) { found.push(a); break; } } } found.forEach((a) => { dist[a] = level + 1; fresh.push(a); }); } rounds.push({ way, looks, fresh, front: front.length }); level++; }
  return { rounds, dist, looks: rounds.reduce((s, q) => s + q.looks.length, 0) };
}
/* For every round, the way that looks at fewer threads */
function best(from) { const p = search(from, ["push"]), q = search(from, ["pull"]); return p.rounds.map((r, i) => (q.rounds[i].looks.length < r.looks.length ? "pull" : "push")); }
