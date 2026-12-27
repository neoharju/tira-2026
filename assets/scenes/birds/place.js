/* Where everything is: the lakes, the places of the birds on them, the ways between them, and the camera.
   The world has x to the right, y away from us and z up. The whole land is about 15 units wide in the picture, and a flying bird has wings of 0.16 units. */
"use strict";
/* The shape of a lake: around its middle, the shore is r (1 + a2 cos(2w - b2) + … + a5 cos(5w - b5)) away. All six have the same area, because
   the white islands on them show the shares, and nobody should think that a large lake means something */
const LAKES = [
  { x: -2.10, y: 1.92, a: [0.10, 0.055, 0.030, 0.022], b: [0.3, 1.9, 0.6, 2.0] },
  { x: -5.10, y: -0.08, a: [0.07, 0.070, 0.035, 0.018], b: [2.5, 0.4, 2.2, 0.3] },
  { x: -1.00, y: -2.22, a: [0.13, 0.045, 0.030, 0.020], b: [-0.2, 2.6, 0.2, 1.1] },
  { x: 2.38, y: 1.38, a: [0.09, 0.065, 0.025, 0.025], b: [0.7, 0.2, 1.4, 2.7] },
  { x: 3.08, y: -2.32, a: [0.12, 0.050, 0.035, 0.015], b: [0.1, 3.3, 2.9, 0.9] },
  { x: 6.12, y: -0.10, a: [0.08, 0.060, 0.030, 0.020], b: [1.9, 1.2, 0.4, 1.8] },
];
/* ROOM: the area that each bird adds to its island. The fullest lake of all possible webs has 45 % of the birds, and they still fit.
   RIM: the birds at the edge of an island stick out of it by this part of the lake's radius, and that would make small islands too large. So all places lie this much further inside */
const LAKE_AREA = 3.60, ROOM = 0.00258, RIM = 0.008;
LAKES.forEach((l) => { l.r = Math.sqrt(LAKE_AREA / Math.PI / (1 + l.a.reduce((s, v) => s + (v * v) / 2, 0))); });
const shoreAt = (l, w) => l.r * (1 + l.a.reduce((s, v, i) => s + v * Math.cos((i + 2) * w - l.b[i]), 0));
/* 0 in the middle of the lake, 1 on its shore, and larger on the land */
const inLake = (l, x, y) => { const dx = x - l.x, dy = y - l.y; return Math.hypot(dx, dy) / shoreAt(l, Math.atan2(dy, dx)); };

/* The places on the water. They're spread evenly but without rows, like birds that keep their distance to each other, and sorted from the middle of the lake to its shore.
   So the first n places are an island with the shape of the lake, and with all of its birds it has the area n times ROOM: twice as many birds look twice as large */
const places = (() => {
  const d = Math.sqrt(1.1547 * ROOM), far = 1.42, P = [], r = random(11); for (let j = 0; j * d * 0.866 < 2 * far; j++) for (let i = 0; i * d < 2 * far; i++) P.push([(i + (j & 1) / 2) * d - far + (r() - 0.5) * d * 0.9, j * d * 0.866 - far + (r() - 0.5) * d * 0.9]);
  const n = Math.ceil((2 * far) / d) + 1, cell = (x, y) => clamp(Math.floor((y + far) / d), 0, n - 1) * n + clamp(Math.floor((x + far) / d), 0, n - 1);
  for (let k = 0; k < 4; k++) {      // each place moves away from the ones that are too near
    const grid = new Map(); P.forEach((p, i) => { const c = cell(p[0], p[1]); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(i); });
    const M = P.map((p, i) => { let x = 0, y = 0; const c = cell(p[0], p[1]); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get(c + a * n + b) || []) { if (q === i) continue; const dx = p[0] - P[q][0], dy = p[1] - P[q][1], l = Math.hypot(dx, dy); if (l < d * 0.98 && l > 1e-6) { const s = (0.42 * (d * 0.98 - l)) / l; x += dx * s; y += dy * s; } } return [x, y]; }); P.forEach((p, i) => { p[0] += M[i][0]; p[1] += M[i][1]; });
  }
  return LAKES.map((l, v) => {      // the same places for all lakes, but turned. The birds look into the wind, and the wind turns a little from place to place
    const c = Math.cos(1.1 * v + 0.3), s = Math.sin(1.1 * v + 0.3), q = random(40 + v);
    return P.map(([x, y]) => [x * c - y * s, x * s + y * c]).map(([x, y]) => { const far = inLake(l, l.x + x, l.y + y), k = Math.max(0.8, far / (far + RIM)); return [l.x + x * k, l.y + y * k, far * k, x, y]; }).filter((p) => p[2] < 0.98).sort((a, b) => a[2] - b[2]).map(([X, Y, , x, y]) => [X, Y, 2.55 + 0.55 * Math.sin(2.3 * x + 1.4 * y + v) + 0.40 * Math.sin(3.1 * y - 1.2 * x + 2 * v) + (q() + q() + q() - 1.5) * 1.5]);
  });
})();
const placeOf = (v, s) => places[v][Math.min(s, places[v].length - 1)];

/* ----------------------------------------------------------------- camera
   We look down from high above, like out of a plane with a very long lens. So a thing at the back is exactly as large in the picture as the same thing in front, and
   equal areas on the land are equal areas on the screen. That matters here, because the islands of birds show the shares with their areas.
   In a low window, the camera sinks a little, so that all lakes still fit without becoming small. near: from 0 (the whole land) to 1 (a bit closer, for the single bird) */
const FAR_AWAY = 600;
const frameOf = (near, shape) => { const low = clamp((shape - 2.0) / 1.05), pitch = (60 - 12 * low - 3.5 * near) * (Math.PI / 180), at = [0.51, -0.16 - 0.05 * low, 0]; return { pitch, at, eye: [at[0], at[1] - FAR_AWAY * Math.cos(pitch), FAR_AWAY * Math.sin(pitch)], wide: Math.max(14.7, shape * (6.95 * Math.sin(pitch) + 0.42)) * (1 - 0.045 * near) }; };
function camera(near, jitter = [0, 0], w = G.w, h = G.h) { const shape = G.W / G.H, { pitch, at, eye, wide } = frameOf(near, shape), c = lens({ eye, at, wide: wide / 2 / FAR_AWAY, high: wide / 2 / FAR_AWAY / shape, near: FAR_AWAY - 14, far: FAR_AWAY + 14, jitter, w, h });
  /* uLow: how flat a circle on the ground looks. uDot: the size of a pixel on the ground. uSee: only for the sky in the lakes, we look from nearer, so each lake shows another part of it */
  c.wide = wide; c.pitch = pitch; Object.assign(c.set, { uLow: Math.sin(pitch), uDot: wide / w, uSee: V.add(at, V.mul(V.sub(eye, at), 22 / FAR_AWAY)) }); return c; }
/* The scene is about 900 pixels wide in a chapter and 1280 on its own page. There, everything on the land follows the width, but the letters and the birds become small a bit more slowly */
const slowly = (power, least = 0, most = 9) => clamp((G.W / 1280) ** power, least, most);
/* How far a place is from the nearest edge of the picture, in CSS pixels, in the window size where it's worst */
const WINDOWS = [[1280, 640], [1400, 640], [1280, 530], [1366, 450]].map(([W, H]) => ({ W, H, ...frameOf(0, W / H) }));
const inside = ([x, y, z]) => Math.min(...WINDOWS.map(({ W, H, pitch, at, eye, wide }) => { const Y = y - eye[1], Z = z - eye[2], c = Math.cos(pitch), s = Math.sin(pitch), d = Y * c - Z * s, X = ((x - at[0]) / d) * FAR_AWAY * (W / wide), U = ((Y * s + Z * c) / d) * FAR_AWAY * (W / wide); return Math.min(W / 2 - Math.abs(X), H / 2 - Math.abs(U)); }));

/* ------------------------------------------------------------------ ways
   Each way is a curve with four points, from the middle of a lake to the middle of another one. high: how high the birds fly there */
const curve = (P, s) => { const q = 1 - s, a = q * q * q, b = 3 * q * q * s, c = 3 * q * s * s, d = s * s * s; return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]]; };
const along = (P, s) => { const q = 1 - s, d = [0, 1].map((i) => 3 * (q * q * (P[1][i] - P[0][i]) + 2 * q * s * (P[2][i] - P[1][i]) + s * s * (P[3][i] - P[2][i]))); return d; };
const lengthOf = (P) => { let l = 0, a = P[0]; for (let i = 1; i <= 40; i++) { const b = curve(P, i / 40); l += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } return l; };
/* How far each route bows to its left side. A to B and B to A run beside each other */
const BOW = [0.60, 0.60, -0.30, -0.26, 0.24, 0.26, 0.24, 0.26, 0.26, -0.24];
const WAYS = [];
ROUTES.forEach(([u, v], i) => { const a = [LAKES[u].x, LAKES[u].y], b = [LAKES[v].x, LAKES[v].y], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l, d[0] / l], at = (s) => [a[0] + d[0] * s + n[0] * BOW[i] * 1.33, a[1] + d[1] * s + n[1] * BOW[i] * 1.33]; WAYS.push({ P: [a, at(0.30), at(0.70), b], high: 0.42, kind: 0 }); });
/* A bored bird takes a wide, high curve. It bows away from the middle of the land, and whoever comes back to the same lake flies a loop. A curve that comes too near to the
   edge of the picture gets lower and flatter until it fits */
const HEART = [0.4, -0.15], EDGE = 40;
for (const u of SIX) for (const v of SIX) {
  const a = [LAKES[u].x, LAKES[u].y], b = [LAKES[v].x, LAKES[v].y], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / (l || 1), d[0] / (l || 1)], m = [(a[0] + b[0]) / 2 - HEART[0], (a[1] + b[1]) / 2 - HEART[1]], out = m[0] * n[0] + m[1] * n[1] >= 0 ? 1 : -1, o = Math.atan2(m[1], m[0]);
  const make = (k) => { if (u === v) { const far = 2.5 * k, at = (w) => [a[0] + far * Math.cos(w), a[1] + far * Math.sin(w)]; return { P: [a, at(o - 0.8), at(o + 0.8), b], high: 0.9 * k, kind: 1 }; } const w = out * (0.55 + 0.16 * l) * k * k, at = (s) => [a[0] + d[0] * s + n[0] * w, a[1] + d[1] * s + n[1] * w]; return { P: [a, at(0.22), at(0.78), b], high: Math.max(0.62, (0.90 + 0.06 * l) * k), kind: 1 }; };
  let k = 1, way = make(k); while (k > 0.45 && Math.min(...Array.from({ length: 21 }, (_, i) => inside([...curve(way.P, i / 20), way.high * Math.sin((Math.PI * i) / 20) ** 0.7]))) < EDGE) way = make((k -= 0.03)); WAYS.push(way);
}
/* From outside of the picture the birds come to their lakes in wide curves, from all sides: two points far away, and then one near the lake */
const AFAR = [[-6.6, 9.4, -5.0, 5.2, -2.9, 3.3], [-14.6, -1.2, -10.2, -2.6, -6.7, -1.2], [2.6, -9.8, 1.5, -6.2, -0.3, -4.0], [7.4, 9.4, 6.4, 5.0, 3.6, 2.9], [6.9, -9.8, 5.4, -6.4, 3.5, -4.2], [15.4, 2.2, 11.4, 3.6, 7.9, 1.2]];
AFAR.forEach((q, v) => WAYS.push({ P: [q.slice(0, 2), q.slice(2, 4), q.slice(4, 6), [LAKES[v].x, LAKES[v].y]], high: 0.95, kind: 2 }));
WAYS.forEach((w) => { w.long = lengthOf(w.P); });
/* The part of a route that lies on the land */
WAYS.slice(0, 10).forEach((w, i) => { const [u, v] = ROUTES[i]; let s = 0; while (inLake(LAKES[u], ...curve(w.P, s)) < 1) s += 0.002; w.from = s + 0.11 / w.long; s = 1; while (inLake(LAKES[v], ...curve(w.P, s)) < 1) s -= 0.002; w.to = s - 0.015 / w.long; });

/* The size of the letters A to F and of the shares, in CSS pixels: 31 and 22 where the scene is 900 wide, 38 and 25 where it's 1280 wide */
const letterSizes = () => ({ letter: 38 * slowly(0.58, 0.79, 1.35), share: 25 * slowly(0.37, 0.86, 1.25) });
/* The letters and the shares lie beside the lakes, where no route begins or ends */
const LABELS = [[1.55, -1.15], [-0.10, -1.72], [-1.78, -0.40], [-0.36, -1.65], [1.66, -0.32], [0.22, -1.75]];

/* All of the ways as numbers for the shaders: four points, and then the height, the length and the kind */
const wayData = () => { const D = new Float32Array(4 * 3 * 64); WAYS.forEach(({ P, high, long, kind }, i) => { D.set([...P[0], ...P[1], ...P[2], ...P[3], high, long, kind, 0], 12 * i); }); return D; };
const lakeData = () => vec4s(LAKES.flatMap((l) => [[l.x, l.y, l.r, 0], l.a, l.b]));
