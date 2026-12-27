/* A trie of eleven words as a flash of lightning. The words stand on the water in alphabetical order. Every letter is one fork, and words with the same beginning share their way through the sky. */
"use strict";
const WORDS = ["rain", "river", "rock", "sand", "snow", "star", "stone", "storm", "wave", "wind", "wolf"], TOPY = 0.115, SEA = 0.775, LEVEL = 0.116;
const NODES = (() => { const all = [], at = new Map(), r = random(23); const add = (text) => { if (at.has(text)) return at.get(text); const up = text.length > 1 ? add(text.slice(0, -1)) : -1, i = all.length; all.push({ text, up, i, words: WORDS.map((w, k) => (w.startsWith(text) ? k : -1)).filter((k) => k >= 0) }); at.set(text, i); return i; }; WORDS.forEach(add);
  for (const n of all) { const m = n.words.reduce((a, b) => a + b, 0) / n.words.length, d = n.text.length; n.x = 0.075 + 0.085 * m + (n.words.length > 1 || d < 4 ? (r() - 0.5) * 0.022 : 0); n.y = TOPY + 0.055 + LEVEL * d - 0.045 + (r() - 0.5) * 0.02; n.end = WORDS.indexOf(n.text); } return all; })();
const ROOT = { x: 0.5, y: TOPY - 0.06 }, find = (text) => NODES.findIndex((n) => n.text === text);
/* The way from the cloud to a text, as numbers of the nodes, and all nodes below it */
const way = (text) => { const w = []; for (let k = 1; k <= text.length; k++) { const i = find(text.slice(0, k)); if (i < 0) break; w.push(i); } return w; }, below = (text) => NODES.filter((n) => n.text.startsWith(text)).map((n) => n.i);
/* Each edge as a crooked line: x and y of both ends (parts of the width and the height) and the number of the edge. The last letter goes on to the water. */
function crooked(aspect) {
  const out = []; NODES.forEach((n, e) => { const r = random(100 + e * 7), a = n.up < 0 ? ROOT : NODES[n.up], line = (p, q, wild) => { let P = [[p.x * aspect, p.y], [q.x * aspect, q.y]]; for (let k = 0, size = wild; k < 4; k++, size *= 0.56) P = P.flatMap((u, i) => { if (i === P.length - 1) return [u]; const v = P[i + 1], dx = v[0] - u[0], dy = v[1] - u[1], s = (r() - 0.5) * size; return [u, [u[0] + dx * (0.42 + 0.16 * r()) - dy * s, u[1] + dy * (0.42 + 0.16 * r()) + dx * s * 0.5]]; }); for (let i = 0; i < P.length - 1; i++) out.push(P[i][0] / aspect, P[i][1], P[i + 1][0] / aspect, P[i + 1][1], e); };
    line(a, n, n.up < 0 ? 0.42 : 0.62); if (n.end >= 0) line(n, { x: 0.075 + 0.085 * n.end, y: SEA + 0.012 }, 0.5); });
  return new Float32Array(out);
}
