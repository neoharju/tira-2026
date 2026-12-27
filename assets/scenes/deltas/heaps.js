/* Two heaps as river deltas with 64 mouths. The left one splits into 2 channels on every level, and the right one into 4. */
"use strict";
const FAN = 6.5, TOP = 3.3, FOOT = -3.1, DELTAS = [{ d: 2, x: -3.75, levels: 6 }, { d: 4, x: 3.75, levels: 3 }];
const wild = (() => { const r = random(17), a = Array.from({ length: 1024 }, () => r() * 2 - 1); return (k) => a[((k % 1024) + 1024) % 1024]; })();
/* Where the node i of a level is. Its x lies in the middle of all of its mouths, pushed a little to one side, and its y depends on how many mouths it has */
function node(D, level, i) { const many = D.d ** level, room = FAN / many, deep = (level * Math.log2(D.d)) / 6, k = i * 7 + Math.log2(many) * 131; const free = level === 0 || level === D.levels ? 0 : 1; return [D.x + ((i + 0.5) / many - 0.5) * FAN * (0.42 + 0.58 * Math.pow(deep, 0.8)) + free * room * 0.30 * wild(k), TOP + (FOOT - TOP) * Math.pow(deep, 0.86) + free * 0.30 * wild(k + 511) * (1.1 - deep) + (level === D.levels ? 0.42 * (1 - Math.cos((i / 63 - 0.5) * 2.4)) + 0.10 * wild(k) : 0)]; }
const wide = (D, level) => 0.105 * Math.pow(D.d, -level * 0.36) + 0.004;
/* A channel from a node to its child j, as a curve with four points */
function channel(D, level, i, j) { const a = node(D, level, i), b = node(D, level + 1, i * D.d + j), h = a[1] - b[1]; return [a, [a[0] + (b[0] - a[0]) * 0.12, a[1] - h * 0.45], [b[0] - (b[0] - a[0]) * 0.05, b[1] + h * 0.42], b]; }
/* The key is compared with the children on every level: d - 1 comparisons to find the smallest, and one with the key itself */
const way = (D, seed) => { const r = random(seed); return Array.from({ length: D.levels }, () => Math.floor(r() * D.d)); };
