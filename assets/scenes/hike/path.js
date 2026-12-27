/* The list as a hike: what the numbers are, and where everything is in each step at each time. Also for node. */
"use strict";
const LIST = [2, 3, 5, -3, 4, 4, 6, 2], SUMS = LIST.reduce((s, x) => [...s, s[s.length - 1] + x], [0]);
/* The distance between two stops, and the height of one unit of altitude in the world of the picture */
const DX = 2, HZ = 0.31;
const altitude = (u) => { const i = Math.min(7, Math.max(0, Math.floor(u))); return SUMS[i] + LIST[i] * (u - i); };
const signed = (x) => (x < 0 ? `−${-x}` : `${x}`), LASTS = [7.8, 8.6, 5.6, 5.4, 0.1];
const ramp = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/* A walk from stop a to stop b. each: seconds for a piece, rest: seconds of it at the stop */
const walk = (t, from, a, b, each, rest) => { const k = Math.max(0, (t - from) / each), i = Math.min(b - a, Math.floor(k)); if (i >= b - a) return b; const f = Math.max(0, Math.min(1, ((k - i) * each - rest) / (each - rest))); return a + i + f * f * (3 - 2 * f); };
function story(step, t, play) {
  const s = { fog: 0, above: 0.072, lit: [0, 8], pick: [0, 8, 0], light: [0, 0], level: [0, 0], lines: 1, list: Array(8).fill(1), alts: Array(9).fill(1), poles: Array(9).fill(1), fly: Array(8).fill(1), add: null, rule: null,
    /* a small ruler for each number: how much of it is there, how bright it is, and whether the numbers stand beside the rulers (1) or below the path (0) */
    rise: Array(8).fill(1), ruler: Array(8).fill(step < 3 ? 1 : 0), side: step < 3 ? 1 : 0 };
  if (step === 0) {
    s.fog = t < 0.35 ? 24.5 : 24.5 * (1 - ramp(0.35, 3.1, t)); s.above = t < 1.3 ? 0.20 : 0.072; s.lines = 0.35 * ramp(2, 3.4, t); s.alts.fill(0); s.poles.fill(0);
    const u = walk(t, 2.7, 0, 8, 0.58, 0.06); s.lit = [0, u]; s.light = [u, ramp(2.4, 2.8, t) * (1 - ramp(7.3, 7.8, t))]; /* the list stands in the sky first, and each number flies to its piece of the path */
    s.list = LIST.map(() => (t > 0.5 ? 1 : 0)); s.fly = LIST.map((_, i) => ramp(2.55 + 0.58 * i, 3.2 + 0.58 * i, t)); s.rise = LIST.map((_, i) => Math.min(1, Math.max(0, u - i)));
  }
  if (step === 1) { const u = walk(t, 0.5, 0, 8, 0.9, 0.3), on = ramp(0.1, 0.5, t) * (1 - ramp(7.9, 8.5, t)); s.light = [u, on]; s.level = [altitude(u), on]; s.alts = SUMS.map((_, i) => (t > 0.4 && u > i - 0.04 ? 1 : 0)); s.poles = s.alts; s.ruler.fill(0.6); }
  if (step === 2) {
    const u = walk(t, 0.9, 2, 6, 0.95, 0.35), on = ramp(0.5, 0.9, t) * (1 - ramp(4.9, 5.5, t)); s.pick = [2, 6, 1]; s.light = [u, on]; s.list = LIST.map((_, i) => (i > 1 && i < 6 ? 1 : 0.3)); s.alts = SUMS.map((_, i) => (i < 2 || i > 6 ? 0.38 : 0)); s.ruler = LIST.map((_, i) => (i > 1 && i < 6 ? 1 : 0.22));
    const done = Math.floor(u + 0.03); if (done > 2) s.add = { u, text: signed(SUMS[done] - SUMS[2]), end: u > 5.99 ? 1 : 0 };
  }
  if (step === 3) Object.assign(s, part(2, 6, t, 0.3));
  if (step === 4) Object.assign(s, part(play.from, play.to, play.t, 0));
  return s;
}
/* The sum of a part without a walk: the fog rises to its first stop, and a line measures from there to its last stop */
function part(a, b, t, wait) {
  const n = b == null ? 0 : Math.abs(SUMS[b] - SUMS[a]), go = wait ? 2.2 : 0.55, each = Math.min(0.16, 1.7 / Math.max(1, n));
  return { fog: wait ? SUMS[a] * ramp(wait, 2.0, t) : SUMS[a], pick: [a, b ?? a, 0.8], list: LIST.map((_, i) => (b != null && i >= a && i < b ? 0.8 : 0.3)), alts: SUMS.map((_, i) => (i === a || i === b ? 1 : 0.38)), rule: b == null ? null : { a, b, n: Math.min(n, Math.max(0, (t - go) / each)), all: n, on: ramp(go - 0.1, go + 0.1, t) } };
}
if (typeof module !== "undefined") module.exports = { LIST, SUMS, altitude, story, part, signed, LASTS, walk };
