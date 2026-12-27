/* The data and the geometry: the keys and their hash values, which holes are open in each step, and where the plate, the lamps and the camera are.
   Every number that the picture shows comes from the table of the keys. One unit is the distance between two holes. x goes to the right, y away from the
   viewer, z up, and the upper side of the plate is z = 0. */
"use strict";
const HOLES = 16, ANT = 0, BEE = 1, CAT = 2, DOG = 3, FOX = 4;
const KEYS = [
  { name: "ant", holes: [2, 7, 12] },
  { name: "bee", holes: [4, 7, 9] },
  { name: "cat", holes: [1, 9, 14] },
  { name: "dog", holes: [4, 10, 14] },
  { name: "fox", holes: [1, 4, 12] },
];
/* keys: the lamps that shine, added: how many of the first keys are in the set, asks: we only look and no shutter moves */
const STEPS = [
  { keys: [], added: 0 },
  { keys: [ANT], added: 1 },
  { keys: [BEE, CAT], added: 3 },
  { keys: [DOG], added: 3, asks: true },
  { keys: [CAT], added: 3, asks: true },
  { keys: [FOX], added: 3, asks: true, tags: true },
  { keys: [ANT, BEE, CAT], added: 3, asks: true, free: true },
];
const range = (n) => Array.from({ length: n }, (_, i) => i);
/* opener[h]: the key that opened hole h, or -1. */
const opener = range(HOLES).map((h) => [ANT, BEE, CAT].find((k) => KEYS[k].holes.includes(h)) ?? -1);
const openAfter = (added) => range(HOLES).map((h) => opener[h] >= 0 && opener[h] < added);
/* A strange key gets through when all three of its holes are open: the share of such keys in percent, and as a text. */
const percentage = (open) => (open / HOLES) ** 3 * 100;
const percent = (p) => `${p < 0.05 ? 0 : p < 9.95 ? p.toFixed(1) : Math.round(p)} %`;

/* One room and two ways to look at it. On a phone everything is turned by 90 degrees: the plate stands upright with hole 0 at the top, the lamps hang on the
   left, and the light falls on a wall on the right. So the shaders don't have to know about it, and only the camera, the letters and some lengths differ.
   lamps: x of the lamp of each key. They hang in such an order that no pool of light falls out of the picture. high: from the plate up to the lamps,
   deep: down to the floor, half, front, back: the edges of the plate, number: y of the numbers.
   up: how far the camera looks down (degrees), across, along: units that must fit into the picture, middle: height of the plate in the picture (0 at the
   side of the lamps, 1 at the floor), shift: along the plate. first: the same for the first step, where the camera looks at the shutters from the side
   (turn). last: room for the number. sun: how flat the light of the sun comes in. */
const WIDE = {
  hole: 0.38, half: 8.3, front: -1.04, back: 0.68, corner: 0.16, thick: 0.16, blades: 0.07, number: -0.72, lamps: [0, -1.72, 1.72, 3.44, -3.44], lampY: 1.6, high: 4.7, deep: 1.9,
  up: 32, far: 26, across: 22, along: 11, middle: 0.612, shift: 0, first: { close: 1.14, middle: 0.45, up: 38, far: 17, turn: -0.34, shift: 0.42 }, last: { close: 0.93, shift: -0.7 }, rim: 44, sun: 1,
};
const TALL = {
  ...WIDE, turned: true, front: -2.55, number: -1.06, high: 4.4, deep: 2.5,
  up: 40, far: 26, across: 21.8, along: 12.4, middle: 0.545, shift: 0.92, first: { close: 1.1, middle: 0.5, up: 44, far: 17, turn: -0.26, shift: 0.3 }, last: { close: 1, shift: 0.92 }, rim: 18, sun: 0.84,
};
/* The room for a canvas of this size. In a low window the lamps hang lower and the floor is nearer, so the plate can stay large. */
function roomFor(w, h) {
  if (h > w) return TALL; const t = clamp(w / h - 2);
  return { ...WIDE, high: mix(WIDE.high, 3.5, t), deep: mix(WIDE.deep, 1.5, t), along: mix(WIDE.along, 9.1, t), middle: mix(WIDE.middle, 0.602, t), sun: mix(1, 1.15, t), rim: mix(WIDE.rim, 30, t), last: { ...WIDE.last, close: mix(WIDE.last.close, 1, t) } };
}
const placeOf = (h) => [h - (HOLES - 1) / 2, 0];

/* near: 1 = the first step, aside: 1 = the last step. sway: the camera follows the pointer a little. */
function camera(L, near, aside, sway) {
  const F = L.first, [a, b] = L.turned ? [G.H, G.W] : [G.W, G.H], S = Math.min(a / L.across, b / L.along) * mix(1, F.close, near) * mix(1, L.last.close, aside), far = mix(L.far, F.far, near);
  const up = ((mix(L.up, F.up, near) + sway[1] * 2.6) * Math.PI) / 180, yaw = sway[0] * 0.075 + F.turn * near, shift = mix(mix(L.shift, L.last.shift, aside), F.shift, near);
  const s = Math.sin(up), c = Math.cos(up), sy = Math.sin(yaw), cy = Math.cos(yaw), right = [cy, sy, 0], top = [-sy * s, cy * s, c], middle = [a / 2 + shift * S, b * mix(L.middle, F.middle, near)];
  const cam = {
    uCam: [far * sy * c, -far * cy * c, far * s], uRight: L.turned ? top.map((v) => -v) : right, uUp: L.turned ? right.map((v) => -v) : top, uFwd: [-sy * c, cy * c, -s],
    uCentre: L.turned ? middle.reverse() : middle, uFocal: S * far,
  };
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  /* A point of the room in CSS pixels, and the point of the plate that lies under a pixel. */
  cam.at = (p) => { const v = p.map((q, i) => q - cam.uCam[i]), d = dot(cam.uFwd, v); return [cam.uCentre[0] + (dot(cam.uRight, v) / d) * cam.uFocal, cam.uCentre[1] - (dot(cam.uUp, v) / d) * cam.uFocal]; };
  cam.onPlate = (x, y) => { const u = (x - cam.uCentre[0]) / cam.uFocal, v = (y - cam.uCentre[1]) / cam.uFocal, r = cam.uFwd.map((q, i) => q + cam.uRight[i] * u - cam.uUp[i] * v), t = -cam.uCam[2] / r[2]; return [cam.uCam[0] + r[0] * t, cam.uCam[1] + r[1] * t]; };
  cam.scale = S; return cam;
}
