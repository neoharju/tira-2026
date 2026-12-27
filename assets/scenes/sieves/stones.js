/* The eight stones: their numbers, their sizes and their outlines. It runs in node too. One unit is 100 pixels of a picture that is 900 pixels wide.
   A stone is a pebble: seen from the front it's nearly round, and it's thinner from the front to the back. So it rolls like a thick wheel, and its number always faces us. */
"use strict";
const LIST = [5, 1, 2, 9, 7, 5, 4, 2];
/* The width of a stone. In the picture a stone covers an area that's exactly as large as its number: the 2 twice as much as the 1, and the 9 nine times as much.
   The smallest one is 24 pixels wide, so there's room for its digit */
const wide = (n) => 0.242 * Math.sqrt(n), RADIUS = LIST.map((n) => wide(n) / 2), THIN = 0.84;

/* The outline of stone k at the angle a: 1 is the radius. The two ends of its width lie at 0 and at half a turn, and there it's exactly 1, so a stone that sits in a hole fills it exactly */
const WAVES = LIST.map((_, k) => { let s = 77 * k + 13; const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; for (let i = 0; i < 5; i++) r(); return [[2, 0.026 + 0.014 * r(), 6.283 * r()], [3, 0.022 + 0.012 * r(), 6.283 * r()], [4, 0.010 + 0.008 * r(), 6.283 * r()], [5, 0.007 + 0.006 * r(), 6.283 * r()]]; });
const wave = (k, a) => WAVES[k].reduce((s, [n, h, p]) => s + h * Math.cos(n * a + p), 0);
const outline = (k, a) => { const u = wave(k, 0), v = wave(k, Math.PI); return 1 + wave(k, a) - (u + v) / 2 - ((u - v) / 2) * Math.cos(a); };
/* How far the lowest point is below the middle if the stone is turned by t: that's how high it lies on a flat ground */
const LOWS = LIST.map((_, k) => Float32Array.from({ length: 128 }, (_, i) => { const t = (i / 128) * 2 * Math.PI; let m = 0; for (let j = 0; j < 180; j++) { const a = (j / 180) * 2 * Math.PI; m = Math.max(m, -outline(k, a) * Math.sin(a + t)); } return m; }));
const low = (k, t) => { const x = (((t / (2 * Math.PI)) % 1) + 1) % 1 * 128, i = Math.floor(x), f = x - i; return (LOWS[k][i % 128] * (1 - f) + LOWS[k][(i + 1) % 128] * f) * RADIUS[k]; };

if (typeof module !== "undefined") module.exports = { LIST, wide, RADIUS, THIN, outline, low };
