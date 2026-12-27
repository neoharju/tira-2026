/* The story: three runs of the machine, and what each step shows of them. Everything follows from the step and the time in it, so every jump gives the right picture. It runs in node too.
   Steps 0 to 4 are one long run with good pivots (the 5, then the 2 and the 7), step 5 is a run with the smallest stone as the pivot each time, and in step 6 the pivots are random. */
"use strict";
if (typeof require !== "undefined" && typeof LIST === "undefined") Object.assign(globalThis, require("./stones.js"), require("./machine.js"), require("./roll.js"));
const ALL = LIST.map((_, k) => k), ease = (a, b, t) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const lift = (y, z) => z * Math.cos(LOOK) + y * Math.sin(LOOK);                              // how high a point is in the picture

/* ---------------------------------------------------------------------------------------------------- the runs */
/* How far the wires of a frame are apart: shut until the time a, and at b they fit the pivot */
const opening = (f, a, b) => (t) => SHUT + (f.gap - SHUT) * ease(a, b, t);
/* When stone k is past the point s of frame f */
const past = (path, f, k, s, from) => { let i = Math.ceil(from * RATE); while (i < path.n - 1 && (path.x[k][i] - f.x) * LC - (path.z[k][i] - f.z) * LS < s) i++; return i / RATE; };

/* Besides the paths, a run says what the machine does. come: [from, to, way] a sieve comes in from the side. grow: [from, to] its wires come out from under the sheet. away: [from, to] the shelf leaves.
   ledges: { f: the frame (-1 is the shelf), s: where, down: [[from, to], …] } */
function goodRun() {
  const m = build(grow(ALL, GOOD), { waits: true }), [main, small, large] = m.frames, one = 4.2, two = one + 4.5, three = two + 6.7, four = three + 5.3, end = four + 2.9;
  /* step 1: the wires open, and the first 5 goes over the sieve. Step 2: the others follow. Step 3: both heaps get their own holes. The 7 sinks into its hole, and the 9 rolls on over the end. Step 4: the stones drop out */
  const leave = [one + 1.45, ...Array(7).fill(two + 0.45)], go = { 1: three + 1.30, 2: three + 1.80, 6: three + 2.35, 7: three + 2.95 }, drop = []; [[5, 0.30], [0, 0.45], [7, 0.62], [2, 0.75], [4, 0.90]].forEach(([k, t]) => { drop[k] = four + t; });
  const wires = [opening(main, one + 0.35, one + 1.35), opening(small, three + 0.35, three + 1.15), opening(large, three + 0.35, three + 1.15)], wait = { 1: { at: small.solid, order: small.ids, go, y: 0.05 }, 2: { at: large.solid + large.long, order: large.ids, go: { 3: three + 1.75, 4: three + 0.35 }, y: 0.10, shut: true } };
  const run = { m, long: end + 0.1, leave, enter: ALL.map((k) => 0.05 + 0.19 * k), open: (i, t) => wires[i](t), wait, drop, rowAt: row(m), settle: four + 1.45 }, path = roll(run);
  const last = Math.max(...ALL.map((k) => path.marks[k].legs[0])), ledges = [{ f: -1, down: [[leave[0] - 0.10, path.marks[0].legs[0] + 0.05], [two + 0.30, 1e9]] }, { f: 1, s: small.solid, down: small.ids.map((k) => [go[k] - 0.10, past(path, small, k, small.solid + 0.5 * RADIUS[k], go[k])]) }, { f: 2, s: large.solid + large.long, down: [[three + 1.62, 1e9]] }];
  return { ...run, path, good: true, at: [0, one, two, three, four, end], ledges, last, come: [null, [two - 0.05, two + 0.85, -1.9], [two + 0.05, two + 1.05, 2.2]], grow: [null, [three + 0.05, three + 0.95]], away: [last + 0.1, last + 1.4], rise: [four + 1.3, four + 2.8] };
}
/* A run without a pause: the stones follow each other through all sieves. drops: at the end, the stuck stones fall into one row */
const FREE = { start: 0.7, drops: true, lead: 0.30, tail: 0.20 };
function straightRun(tree, { start = 1.0, drops = false, lead = 0.45, tail = 0.28 } = {}) {
  const m = build(tree, { lead, tail }), leave = ALL.map(() => start), open = (i) => m.frames[i].gap, plan = { m, leave, enter: [], open, wait: {}, drop: [], rowAt: drops ? row(m) : m.column }; let path = roll({ ...plan, long: start + 7 + 1.6 * m.depth });
  const done = Math.max(...ALL.map((k) => path.marks[k].stuck ?? path.marks[k].end ?? start + 7 + 1.6 * m.depth)); let long = done + 0.15; if (drops) { m.order.forEach((k, i) => { if (path.marks[k].stuck != null) plan.drop[k] = done + 0.35 + 0.07 * i; }); plan.settle = done + 1.45; long = done + 3.0; path = roll({ ...plan, long }); }
  const last = Math.max(...ALL.map((k) => path.marks[k].legs[0])); return { ...plan, long, path, done, last, ledges: [{ f: -1, down: [[start - 0.12, 1e9]] }], come: [], grow: [], away: [last + 0.1, last + 1.4], rise: drops ? [done + 1.2, done + 2.7] : null };
}

/* -------------------------------------------------------------------------------------------- what stands there */
const RAIL = 0.021, SKIN = 0.010;
function stage(run, T) {
  const { m } = run, frames = [], rods = [], sheets = [], rod = (a, b, r, light = 1) => { if (light > 0.003) rods.push([a, b, r, light]); }, D = HALF, back = HALF + 0.045, rise = run.rise ? ease(...run.rise, T) : 0;
  const ledge = (f) => { const l = run.ledges.find((q) => q.f === f); return l ? 1 - Math.min(1, l.down.reduce((o, [a, b]) => o + ease(a, a + 0.10, T) - ease(b, b + 0.12, T), 0)) : 0; };
  /* the shelf, with its ledge */
  const gone = run.away ? ease(...run.away, T) : 0, up = 1.7 * gone, bright = 1 - ease(0.15, 0.85, gone); if (bright > 0.003) {
    const l = SHELF.long / 2, c = Math.cos(SHELF.lean), s = Math.sin(SHELF.lean), z = (x) => SHELF.up + up + (x - SHELF.x) * Math.tan(SHELF.lean), E = 0.44; sheets.push({ at: [SHELF.x + l * c, 0, SHELF.up + up + l * s - SKIN], half: [l, E, SKIN], lean: -SHELF.lean, light: bright });
    for (const y of [-E, E]) rod([SHELF.x, y, z(SHELF.x) - SKIN], [SHELF.x + 2 * l * c, y, SHELF.up + up + 2 * l * s - SKIN], 0.017, bright); rod([SHELF.x, -E, z(SHELF.x) - SKIN], [SHELF.x, E, z(SHELF.x) - SKIN], 0.015, bright);
    const h = LEDGE * ledge(-1) - 0.03; rod([SHELF.x - 0.004, -E + 0.03, z(SHELF.x) + h], [SHELF.x - 0.004, E - 0.03, z(SHELF.x) + h], BAR, bright); for (const x of [1.35, 4.7]) { rod([x, back, m.floor], [x, back, z(x) - 0.13], 0.019, bright); rod([x, back, z(x) - 0.13], [x, 0.2, z(x) - 0.05], 0.014, bright); }
  }
  /* the sieves */
  m.frames.forEach((f, i) => {
    const c = run.come[i], e = c ? ease(c[0], c[1], T) : 1, dx = c ? (1 - e) * (1 - e) * c[2] : 0, light = (c ? ease(0.0, 0.45, e) : 1) * (1 - 0.5 * rise), g = run.grow[i] ? ease(...run.grow[i], T) : 1, long = f.long * g, end = f.solid + long, at = (s, y = 0, h = 0) => [f.x + dx + s * LC + h * LS, y, f.z + 0.62 * rise - s * LS + h * LC]; if (light < 0.004) return;
    if (long > 0.02) { const p = at(f.solid); frames.push({ x: p[0], z: p[2], lean: LEAN, pitch: run.open(i, T), long, r: f.wire, light }); } if (f.solid) sheets.push({ at: at(f.solid / 2, 0, f.wire - SKIN), half: [f.solid / 2, D, SKIN], lean: LEAN, light });
    for (const y of [-D, D]) rod(at(0, y), at(end, y), RAIL, light); rod(at(0, -D), at(0, D), 0.019, light); rod(at(end, -D), at(end, D), 0.019, light); if (f.solid && long > 0.02) rod(at(f.solid, -D), at(f.solid, D), 0.016, light);
    const l = run.ledges.find((q) => q.f === i); if (l) { const h = f.wire + LEDGE * ledge(i) - 0.03; rod(at(l.s, -D + 0.04, h), at(l.s, D - 0.04, h), BAR, light); }
    if (!i) { const w = at(0), v = (y, z) => [w[0], y, w[2] + z]; for (const y of [-D, D]) rod(v(y, 0), v(y, 0.42), 0.017, light); for (const z of [0.21, 0.42]) rod(v(-D, z), v(D, z), 0.013, light); }      // the back wall: the stones bounce off it
    f.posts.forEach((s) => { if (s <= end) rod([f.x + dx + s * LC, back, m.floor], at(s, back, -0.02), 0.019, light); });
  });
  return { frames, rods, sheets };
}
/* Each sieve is carried by posts behind it: at its left end if no other sieve stands there, and at its right end */
function posts(m) { const used = []; m.frames.forEach((f) => { f.posts = []; const end = f.solid + f.long; for (const s of [0.05, end - 0.05]) { const x = f.x + s * LC; if (used.some((u) => Math.abs(u - x) < 0.3)) continue; used.push(x); f.posts.push(s); } }); return m; }

/* ------------------------------------------------------------------------------------------------- the camera */
/* The pose that shows everything from x0 to x1 and from u0 to u1. zoom 1: 100 pixels for one unit in a picture of 900 x 450 pixels. broad: 1 for such a picture, and more in a low window, where there's more room at the sides */
const fit = (broad, x0, x1, u0, u1, most = 1.3) => ({ x: (x0 + x1) / 2, u: (u0 + u1) / 2, zoom: Math.min(most, (8.50 * broad) / (x1 - x0), 4.24 / (u1 - u0)) }), between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, u: a.u + (b.u - a.u) * t, zoom: a.zoom * (b.zoom / a.zoom) ** t });
function poses(run, broad = 1) {
  const { m } = run, low_ = lift(-0.5, m.floor), high = lift(0, SHELF.up + 0.86), right = Math.max(m.width, SHELF.x + 5.1) + 0.12, first = m.frames[0], own = first.x + (first.solid + first.long) * LC, r = m.order.map((k) => [run.rowAt[k] - RADIUS[k], run.rowAt[k] + RADIUS[k]]);
  return { broad, sieve: fit(broad, -0.2, Math.max(own, 5.9), lift(-HALF, m.plane(first, own)) - 0.09, high + 0.11), all: fit(broad, -0.25, right, low_, high), below: fit(broad, -0.25, m.width + 0.12, low_ - 0.2, lift(HALF, 0.7)), row: fit(broad, r[0][0] - 0.35, r[7][1] + 0.35, low_ - 0.1, m.floor + 2.75, 1.25) };
}

/* ---------------------------------------------------------------------------------------------- the whole state */
/* The front wire of its hole crosses the lower part of a stuck stone. There the digit goes up a little, into the part that's free, but never over the edge of the stone. BIG: how high the digits are (the size of the letters) */
const BIG = (n) => 0.268 + 0.013 * n;
function raised(run, k, T) {
  const at = run.path.marks[k].stuck, out = run.drop[k] ?? 1e9, u = at == null ? 0 : ease(at - 0.2, at + 0.1, T) - ease(out, out + 0.15, T); if (u <= 0) return 0;
  const f = run.m.frames[run.m.route[k].find((l) => l.out === "stick").f], front = (f.gap / 2) * Math.sin(LOOK); const R = RADIUS[k], half = 0.36 * BIG(LIST[k]); return u * Math.max(0, Math.min(0.25 * R, 0.9 * R - half, half + 0.036 - front));
}
const Runs = { good: null, bad: null };
const ready = (run) => { posts(run.m); run.cams = poses(run); return run; };
const good = () => (Runs.good ||= ready(goodRun())), badOne = () => (Runs.bad ||= ready(straightRun(grow(ALL, BAD), { start: 0.8 })));

/* step, t: where we are. free: the run of the last step. broad: see fit() */
function story(step, t, free, broad = 1) {
  const run = step < 5 ? good() : step === 5 ? badOne() : free, from = run.good ? run.at[step] : 0, to = run.good ? run.at[step + 1] : run.long, T = Math.min(from + t, to), c = run.cams.broad === broad ? run.cams : (run.cams = poses(run, broad)), glow = ALL.map(() => 1); let cam, wash = 1;
  if (run.good) {
    const [, one, two, three, four] = run.at, up = (a, b) => ease(a, a + 0.5, T) - ease(b, b + 0.5, T); cam = between(between(between(c.sieve, c.all, ease(two - 0.1, two + 1.2, T)), c.below, ease(run.last, run.last + 1.7, T)), c.row, ease(four + 0.8, four + 2.7, T));
    wash = 0.25 + 0.75 * ease(two, two + 1.4, T);      // how much light lies on the ground: at first, only the sieve counts
    /* the stones that give the size of the holes are brighter */
    const p = up(one + 0.1, two + 0.2), q = up(three + 0.1, four + 0.2); ALL.forEach((k) => { glow[k] += k === 0 ? 0.45 * p : -0.22 * p; if (k === 2 || k === 4) glow[k] += 0.40 * q; });
  } else if (step === 5) { cam = between(c.all, c.below, ease(run.last - 0.2, run.last + 1.6, T)); glow[3] = 1.25; } else { cam = between(between(c.all, c.below, ease(run.last - 0.4, run.last + 1.4, T)), c.row, ease(run.done + 0.9, run.done + 2.8, T)); }
  const stones = ALL.map((k) => { const [x, y, z, a] = where(run.path, k, T); return { k, x, y, z, t: a, up: raised(run, k, T), glow: glow[k], light: 1 - ease(4.7, 5.9, z > SHELF.up ? x : 0) }; });
  return { run, T, still: from + t >= to, cam, wash, stones, floor: run.m.floor, ...stage(run, T) };
}
/* The run of the last step after a click on stone k (or without a click: -1). The other pivots are random, but from a fixed row of numbers: after the same clicks, the same picture comes */
function freeRun(k, count) { let s = 2680 + 7919 * count; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; rnd(); const tree = grow(ALL, (ids, depth) => (depth === 0 && k >= 0 ? k : ids[Math.floor(rnd() * ids.length)])); return ready(straightRun(tree, FREE)); }
/* What the last run was like, in words */
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
function told(run) { const n = run.m.frames.length, over = run.m.route.map((r) => r.length), most = Math.max(...over), many = WORDS[over.filter((x) => x === most).length]; return `With ${run.m.frames[0].pivot} as the first pivot we needed ${WORDS[n]} sieves. ${many[0].toUpperCase()}${many.slice(1)} ${many === "one" ? "stone" : "stones"} had to go over ${most === n ? "all" : WORDS[most]} of them. Try another stone.`; }

if (typeof module !== "undefined") module.exports = { ALL, ease, lift, FREE, BIG, goodRun, straightRun, stage, story, freeRun, told, good, badOne };
