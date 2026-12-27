/* The story of the lock. Everything in the picture follows from the step and from the seconds in it:  story(step, t).  Nothing in this file remembers
   anything, so a quick click, a jump back and a jump in the middle of a motion always lead to the right picture.
     x runs along the canal, y away from us, z up. The canal climbs from left to right, and each lock lifts a boat by LIFT.
     GATES    where the gates have their hinges: two of the single lock, and three of the two locks in a row
     levels   the water between the gates, from left to right: canal, lock, canal, lock 1, lock 2, canal */
"use strict";
const LIFT = 0.9, LONG = 7, INNER = 1.7, OUTER = 2.9, SECOND = 46, HULL = 4.4, BEAM = 0.68;
const GATES = [-LONG / 2, LONG / 2, SECOND - LONG, SECOND, SECOND + LONG], USUAL = [0, 0, LIFT, LIFT, 2 * LIFT, 3 * LIFT], LATER = [LIFT, 3 * LIFT, 3 * LIFT];      // USUAL: the lowest water of each part, LATER: how the second place waits for its step
const END = [3.9, 8.3, 4.4, 9.4, 4.8, 7.8, 15.6], LAST = END.length - 1;
const BEFORE = 2.75;      // the middle of a boat that waits is so far in front of the gate

const PITCH = 0.83, YAW = 0.17, UPRIGHT = 1 / Math.cos(PITCH), FLAT = 1 / Math.sin(PITCH);      // the camera. A number on a wall or on a deck is stretched by this much, so that it stands upright in the picture

/* ------------------------------------------------------------------ motion */
const soft = (u) => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); }, part = (t, a, b) => soft((t - a) / (b - a));
/* A heavy boat gathers way for a third of the time, runs, and loses its way again */
const sail = (t, a, b, p = 0.36, q = 0.48) => { const u = clamp((t - a) / (b - a)), run = (x, w) => (x <= 0 ? 0 : x < w ? w * ((x / w) ** 3 - (x / w) ** 4 / 2) : x - w / 2), all = 1 - p / 2 - q / 2; return u <= 1 - q ? run(u, p) / all : 1 - run(1 - u, q) / all; };
const way = (t, from, legs, f = sail) => { let x = from, last = from; for (const [a, b, to] of legs) { x += (to - last) * f(t, a, b); last = to; } return x; }, swing = (t, from, legs) => way(t, from, legs, part);
const chamberOf = (x) => { let n = 0; for (const g of GATES) if (x > g) n++; return n; };

/* ------------------------------------------------------------------ the camera */
/* x: the middle of the picture along the canal, wide: how many units of the canal are in the picture, z: how far the place has climbed */
const VIEWS = [{ x: -4.1, wide: 22.8, z: 0 }, { x: 0, wide: 18.6, z: 0 }, { x: -2.2, wide: 20.0, z: 0 }, { x: 0.9, wide: 22.8, z: 0 }, { x: -6.6, wide: 27.4, z: 0 }, { x: SECOND, wide: 23.4, z: 1.5 * LIFT }, { x: SECOND + 1.1, wide: 30.8, z: 1.5 * LIFT }];
const PAN = [0, 2.9, 2.6, 4.6, 4.2, 3.3, 2.4];
const view = (step, t) => { const a = VIEWS[Math.max(0, step - 1)], b = VIEWS[step], k = step ? part(t, 0, PAN[step]) : 1; return { x: mix(a.x, b.x, k), wide: mix(a.wide, b.wide, k) + (step === 5 ? 9 * Math.sin(Math.PI * k) ** 2 : 0), z: mix(a.z, b.z, k) }; };

/* ------------------------------------------------------------------ the numbers */
const WALL = [0, INNER, 2.12];                    // the middle of the number on the wall
const above = (b, z) => [b.x, b.y, z + 1.62];     // a number that a boat carries stands here
/* A number on its way: from the wall to the boat (read) or back (write). It takes a low arc over the water. */
const fly = (a, b, u) => { const k = soft(u), s = Math.sin(Math.PI * k); return [mix(a[0], b[0], k), mix(a[1], b[1], k) - 0.25 * s, mix(a[2], b[2], k) + 0.32 * s]; };
/* A new number lands on the wall at the time w. The old one goes out before that, so two numbers never lie on each other: until k = 0.5 one sees the old number, and then the new one. */
const LAND = 0.14, lands = (t, w) => 0.5 * smooth(w - 0.76, w - 0.46, t) + 0.5 * smooth(w - 0.04, w + LAND, t), flash = (t, w) => smooth(w - 0.04, w + 0.1, t) * smooth(w + 0.75, w + 0.1, t);
/* How far the number at p is clear of the one at q, as one sees them in the picture: 0 when they would cover each other, 1 when there's room between them. size: the mean of both */
const inView = (p) => [p[0] * Math.cos(YAW) - p[1] * Math.sin(YAW), (p[0] * Math.sin(YAW) + p[1] * Math.cos(YAW)) * Math.sin(PITCH) + p[2] * Math.cos(PITCH)];
const clear = (p, q, size) => { const a = inView(p), b = inView(q); return smooth(1, 1.22, Math.max(Math.abs(a[0] - b[0]) / (0.70 * size), Math.abs(a[1] - b[1]) / (1.06 * size))); };
/* What a boat does with the number. A number that leaves another one is only light at first (light), and it gets its form (alpha) when it's clear of it. times: it reads from [0] to [1], adds 1 from [2] to [3], and writes from [4] to [5]. keeps: what stays above it afterwards. lies: 1 when the
   number lies on the wall, 0 when it looks at us */
function work(boat, z, t, value, [r0, r1, a0, a1, w0, w1], keeps = 0) {
  if (t < r0) return []; const top = above(boat, z), out = [], one = (p, more) => out.push({ from: value, to: value + 1, roll: part(t, a0, a1), p, tint: boat.tint, lies: 0, light: 1, ...more });
  if (t < r1) { const p = fly(WALL, top, (t - r0) / (r1 - r0)), size = mix(1, 0.72, part(t, r0, r1)); one(p, { size, alpha: clear(p, WALL, (1 + size) / 2), light: smooth(r0, r0 + 0.12, t), lies: 1 - part(t, r0, r1) }); }
  else if (t < w0) one(top, { size: 0.72, alpha: 1 });
  else {
    const p = fly(top, WALL, (t - w0) / (w1 - w0)), size = mix(0.72, 1, part(t, w0, w1)); if (keeps > 0) { const k = keeps * clear(p, top, (0.72 + size) / 2); one(top, { size: 0.72, alpha: k, light: k }); }
    if (t < w1 + LAND) { const k = smooth(w1 + LAND, w1, t); one(p, { size, alpha: k, light: k, lies: part(t, w0, w1) }); }
  }
  return out;
}

/* ------------------------------------------------------------------ the steps */
const boat = (name, tint, x, more = {}) => ({ name, tint, x, y: 0, turn: 0, ...more }), A = "c1", B = "c3";
const left = (n) => GATES[n] - BEFORE;            // the first place in front of gate n, seen from the left
const right = (n) => GATES[n] + BEFORE + 2.4;     // and from the right: the gate opens to this side, and the boat that comes out needs room to pass
const PLACE = 4.85;                               // from one boat in the queue to the next one
/* The canal is wide enough for two boats, so the one that waits on the right keeps to our side, and the one that leaves to the other side. */
const bend = (x, from, to, y) => { const u = clamp((x - from) / (to - from)); return [y * soft(u), (y * 30 * u * u * (1 - u) * (1 - u)) / (to - from)]; };
const STEPS = [
  (t) => ({ gates: [1, 1, 1, 0, 1], levels: [0, 0, 0, ...LATER], wall: { a: 5, b: 5, k: 0 },
    boats: [boat("A", A, way(t, left(0) - 6.5, [[0, 3.5, left(0)]])), boat("B", B, way(t, left(0) - PLACE - 7.5, [[0.2, 3.9, left(0) - PLACE]]))] }),
  /* The data race: read, read, write, write */
  (t) => {
    const a = boat("A", A, way(t, left(0), [[0, 3.0, 2.45]])), b = boat("B", B, way(t, left(0) - PLACE, [[0.1, 3.2, -2.45]]));
    return { gates: [1, 1, 1, 0, 1], levels: [0, 0, 0, ...LATER], boats: [a, b], carry: [...work(a, 0, t, 5, [3.15, 3.9, 4.85, 5.25, 5.45, 6.15], 0.9), ...work(b, 0, t, 5, [3.95, 4.7, 5.0, 5.4, 6.85, 7.55], 0.9)],
      wall: t < 6.4 ? { a: 5, b: 6, k: lands(t, 6.15), pulse: flash(t, 6.15) + 0.4 * (flash(t, 3.15) + flash(t, 3.95)) } : { a: 6, b: 6, k: lands(t, 7.55), red: 1, pulse: Math.max(flash(t, 6.15), flash(t, 7.55)) } };
  },
  /* It starts again, and now the gates close */
  (t) => ({ gates: [swing(t, 1, [[2.5, 4.1, 0]]), 0, 1, 0, 1], levels: [0, 0, LIFT, ...LATER], wall: { a: 5, b: 5, k: 0 },
    boats: [boat("A", A, way(t, left(0), [[0.45, 2.9, 0]])), boat("B", B, way(t, left(0) - PLACE, [[1.7, 4.2, left(0)]]))] }),
  (t) => {
    const a = boat("A", A, way(t, 0, [[2.0, 4.3, 8.7]])), b = boat("B", B, way(t, left(0), [[5.6, 7.35, 0]])), z = swing(t, 0, [[0.25, 1.75, LIFT], [4.3, 5.4, 0], [7.8, 9.2, LIFT]]);
    return { gates: [swing(t, 0, [[5.3, 6.2, 1], [6.9, 7.8, 0]]), swing(t, 0, [[1.7, 2.6, 1], [3.5, 4.4, 0]]), 1, 0, 1], levels: [0, z, LIFT, ...LATER], boats: [a, b], stir: [smooth(0.2, 0.5, t) * smooth(1.9, 1.4, t) + smooth(7.8, 8.1, t) * smooth(9.3, 8.8, t) + 0.6 * smooth(4.3, 4.6, t) * smooth(5.5, 5.1, t), 0, 0],
      carry: [...work(a, z, t, 5, [0, 0.65, 0.8, 1.15, 1.25, 1.85]), ...work(b, z, t, 6, [7.1, 7.75, 7.9, 8.25, 8.4, 9.0])],
      wall: t < 5 ? { a: 5, b: 6, k: lands(t, 1.85), pulse: flash(t, 1.85) + 0.4 * flash(t, 0.04) } : { a: 6, b: 7, k: lands(t, 9.0), pulse: flash(t, 9.0) * smooth(9.4, 9.2, t) + 0.4 * flash(t, 7.1) } };
  },
  /* One boat is inside for a long time, and three others wait */
  (t) => ({ gates: [0, 0, 1, 0, 1], levels: [0, LIFT, LIFT, ...LATER], wall: { a: 7, b: 7, k: 0 },
    boats: [boat("A", A, way(t, 8.7, [[0, 3.8, 24]])), boat("B", B, 0), boat("C", "c2", way(t, left(0) - 13.5, [[0, 3.7, left(0)]])), boat("D", "c5", way(t, left(0) - 19.3, [[0.25, 4.2, left(0) - PLACE]])), boat("E", "c7", way(t, left(0) - 25, [[0.5, 4.8, left(0) - 2 * PLACE]]))] }),
  /* The deadlock */
  (t) => {
    const near = 0.42 * part(t, 6.2, 7.2), z1 = swing(t, LIFT, [[4.7, 6.2, 2 * LIFT]]), z2 = swing(t, 3 * LIFT, [[4.9, 6.4, 2 * LIFT]]);
    return { gates: [0, 0, swing(t, 1, [[3.6, 4.8, 0]]), 0, swing(t, 1, [[3.8, 5.0, 0]])], levels: [0, LIFT, LIFT, z1, z2, 3 * LIFT], wall: { a: 7, b: 7, k: 0 }, stir: [0, smooth(4.7, 5, t) * smooth(6.3, 5.8, t), 0.6 * smooth(4.9, 5.2, t) * smooth(6.5, 6, t)], stuck: smooth(6.4, 7.7, t),
      own: [[A, smooth(3.4, 4.2, t)], [B, smooth(3.6, 4.4, t)]],
      boats: [boat("B", B, 0), boat("C", "c2", left(0)), boat("D", "c5", left(0) - PLACE), boat("E", "c7", left(0) - 2 * PLACE), boat("A", A, way(t, left(2) - 5.5, [[0.9, 4.0, SECOND - LONG / 2]]) + near, { far: 1 }), boat("B", B, way(t, right(4) + 5.5, [[1.0, 4.2, SECOND + LONG / 2]]) - near, { turn: Math.PI, far: 1 })] };
  },
  /* The rule: lock 1 first, for both */
  (t) => {
    const ax = way(t, left(2), [[0.2, 1.8, SECOND - LONG / 2], [3.3, 4.8, SECOND + LONG / 2], [6.4, 9.1, SECOND + 13.2]]), bx = way(t, right(4), [[7.7, 9.9, SECOND + LONG / 2], [11.2, 12.7, SECOND - LONG / 2], [14.0, 15.6, left(2) + 0.35]]);
    const [ay, as] = bend(ax, SECOND + 7.2, SECOND + 13.4, 1.45), [by, bs] = bend(bx, SECOND + 6.9, right(4), -1.42), on = (a, b, c, d) => smooth(a, b, t) * smooth(d, c, t);
    return { gates: [0, 0, swing(t, 1, [[1.6, 2.4, 0], [13.7, 14.4, 1]]), swing(t, 0, [[3.0, 3.7, 1], [4.6, 5.3, 0], [10.9, 11.6, 1], [12.5, 13.2, 0]]), swing(t, 0, [[6.0, 6.7, 1], [9.7, 10.4, 0]])],
      levels: [0, LIFT, LIFT, swing(t, LIFT, [[2.3, 3.1, 2 * LIFT], [13.1, 13.8, LIFT]]), swing(t, 2 * LIFT, [[5.2, 6.1, 3 * LIFT], [10.3, 11.0, 2 * LIFT]]), 3 * LIFT], wall: { a: 7, b: 7, k: 0 },
      stir: [0, on(2.3, 2.5, 2.9, 3.2) + 0.6 * on(13.1, 13.3, 13.6, 13.9), on(5.2, 5.4, 5.9, 6.2) + 0.6 * on(10.3, 10.5, 10.8, 11.1)],
      own: [t < 5.2 ? [A, on(1.1, 1.7, 4.7, 5.1)] : [B, on(5.3, 5.9, 14.9, 15.5)], t < 7.8 ? [A, on(3.8, 4.4, 7.1, 7.6)] : [B, on(8.3, 8.9, 12.0, 12.6)]],
      boats: [boat("B", B, 0), boat("C", "c2", left(0)), boat("D", "c5", left(0) - PLACE), boat("E", "c7", left(0) - 2 * PLACE), boat("A", A, ax, { y: ay, turn: Math.atan(as), far: 1 }), boat("B", B, bx, { y: by, turn: Math.PI + Math.atan(bs), far: 1 })] };
  },
];

/* The bow rises when a boat gathers way and dips when it stops, and then the boat rocks on for a moment. That's the answer of a soft spring to every push of the last seconds,
   so it follows from the step and the time as well. pitch: how much the hull climbs from the middle to the bow */
const BEAT = 0.12, SPRING = [...Array(22)].map((_, i) => { const u = (i + 0.5) * BEAT; return BEAT * Math.exp(-1.25 * u) * Math.sin(4.4 * u); });
function rock(step, t, boats) {
  const X = SPRING.map((_, i) => STEPS[step](clamp(t - i * BEAT, 0, END[step])).boats); X.push(STEPS[step](clamp(t - 22 * BEAT, 0, END[step])).boats, STEPS[step](clamp(t - 23 * BEAT, 0, END[step])).boats);
  boats.forEach((b, n) => { let q = 0; SPRING.forEach((g, i) => { const [p1, p2, p3] = [X[i][n], X[i + 1][n], X[i + 2][n]]; q += (g * ((p1.x - 2 * p2.x + p3.x) * Math.cos(p2.turn) + (p1.y - 2 * p2.y + p3.y) * Math.sin(p2.turn))) / (BEAT * BEAT); }); b.pitch = 0.034 * Math.tanh(q * 0.55) * smooth(END[step] + 4.6, END[step] + 1.5, t); });
}

/* The whole state at one moment. Each boat also gets the height of the water that it swims in. */
function story(step, t) {
  const s = { stir: [0, 0, 0], carry: [], stuck: 0, own: [[A, 0], [B, 0]], ...STEPS[step](Math.min(t, END[step])) }; s.wall = { red: 0, pulse: 0, ...s.wall }; s.view = view(step, t); s.step = step;
  for (const b of s.boats) { b.sea = chamberOf(b.x); b.z = s.levels[b.sea]; } rock(step, t, s.boats); return s;
}
/* Does step b begin where step a has ended? If not, the old picture melts into the new one. */
const follows = (a, b) => b === a + 1 && b !== 2 && b !== 6;
