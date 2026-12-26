/* The story: look(T) says everything that one sees at the moment T, and nothing else is remembered. So a click on another step, a jump back and a jump in the
   middle of a flight always give the right picture. Only the last step also knows which routes were clicked, and when. */
"use strict";
const soft = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); }, slow = (x) => { x = clamp(x); return 1 - (1 - x) ** 3; }, bump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2);
/* A flight begins and ends slowly. The same line is in the shader of the birds */
const pace = (u) => { u = clamp(u); return 0.35 * u + 0.65 * u * u * (3 - 2 * u); };

/* ------------------------------------------------------------- the single bird */
const HOP = 1.12, WAIT = 0.50, WALK = [0, 2, 4, 5], JUMP = bored(0, 5), COMES = 53;      // it goes A, B, C, D, A, and then it's bored and flies to F
WAYS[COMES] = { P: [[-9.2, 5.4], [-5.6, 4.0], [-4.4, 1.7], [LAKES[0].x, LAKES[0].y]], high: 1.0, kind: 1 }; WAYS[COMES].long = lengthOf(WAYS[COMES].P);
/* The way of a bird through the air: the middle of its curve, and its height. u: the time in the flight, from 0 to 1 */
const airAt = (w, u) => { const s = pace(u), { P, high } = WAYS[w], [x, y] = curve(P, s); return [x, y, high * soft(s / 0.30) * (1 - soft((s - 0.66) / 0.34))]; };

/* ------------------------------------------------------------------ the times */
const TIMES_ = (() => {
  const s1 = 4.0, hops = []; hops.push({ w: COMES, t0: s1 + 0.15, long: 1.45 }); let t = s1 + 1.75; for (const w of WALK) { hops.push({ w, t0: t + WAIT, long: HOP, from: t }); t += WAIT + HOP; }
  const s2 = t + 0.45, jump = { w: JUMP, t0: s2 + 1.25, long: 2.35, from: s2 + 0.1 }; hops.push(jump); const s3 = jump.t0 + jump.long + 0.6, s4 = s3 + 5.6, s5 = s4 + 12.3, s6 = s5 + 5.7; return { start: [0, s1, s2, s3, s4, s5, s6], end: [s1, s2, s3, s4, s5, s6, s6 + 0.5], hops };
})();
const ROUND = 1.72, FLY = 0.95;
const flyTime = (scale) => (w) => { const q = WAYS[w]; return scale * (q.kind === 1 ? clamp(0.55 + 0.095 * q.long, 0.9, 1.42) : FLY * (q.long / 4.2) ** 0.6); };
const flySpeed = (scale) => (w) => WAYS[w].long / flyTime(scale)(w);
/* A stream is wider where more birds fly */
const streamWide = (w, share) => (w < 10 ? 0.20 + 2.1 * share : 0.16 + 3 * share);
const flyOptions = (scale) => ({ place: placeOf, time: flyTime(scale), wide: streamWide, speed: flySpeed(scale) });

/* 500 birds come to each lake, one after the other. The ones that land first take the middle */
function arrival(state, t0, long) {
  const data = new Float32Array(4 * BIRDS * 3), r = random(77), n = SIX.map(() => 0), by = SIX.map(() => []); for (let b = 0; b < BIRDS; b++) by[state.lake[b]].push(b);
  by.forEach((list, v) => { list.sort((a, b) => state.slot[a] - state.slot[b]); const way = FROM_AFAR + v, fly = 2.55, speed = WAYS[way].long / fly, g = 11, late = [0, 0.22, 0.35, 0.12, 0.42, 0.28][v]; for (let j = 0; j * g < list.length; j++) { const m = list.slice(j * g, (j + 1) * g), side = ((j * 0.618034 + v * 0.3) % 1) - 0.5; let left = 0, right = 0; const split = 0.35 + 0.3 * r(); m.forEach((b, i) => { const on = i === 0 ? 0 : (left + 1) * (1 - split) <= (right + 1) * split ? -++left : ++right; data.set([t0 + late + ((j * g) / list.length) * long + (Math.abs(on) * GAP[0] * 1.25 + (r() - 0.5) * 0.05) / speed, way, side * 1.25 + on * GAP[1] * 1.2 + (r() - 0.5) * 0.04, fly], 4 * (BIRDS + b)); const p = placeOf(v, state.slot[b]); data.set([...WAYS[way].P[0], 0, v], 4 * b); data.set([p[0], p[1], p[2], v], 4 * (2 * BIRDS + b)); }); } });
  data.set([-1e9, FROM_AFAR + 5, 0, 1], 4 * BIRDS); return { data, rows: 3, K: 1, list: [{ t0, long }], end: t0 + long + 3.1 };      // bird 0 is there already
}
/* The big flights of the story: the birds arrive, six rounds, and two more rounds. ROUNDS has the exact shares of each round. The lives of the birds are worked out during the
   first steps, a few milliseconds in each picture, so the first picture doesn't have to wait for them. If somebody jumps to a later step, episode(i) does the rest at once */
const plan = (x, t0, n, long) => { const l = []; for (let k = 0; k < n; k++) { const y = after(x, ALL); l.push({ t0: t0 + k * long, long, open: ALL, x, y }); x = y; } return l; };
const SIX_ROUNDS = plan(SIX.map(() => 1 / 6), TIMES_.start[4] + 0.15, 6, ROUND), TWO_ROUNDS = plan(SIX_ROUNDS[5].y, TIMES_.start[5] + 0.45, 2, 1.85), EPISODES = [];
const telling = (function* () { const first = gather(); EPISODES[0] = arrival(first, TIMES_.start[3] + 0.1, 2.0); yield; EPISODES[1] = yield* living(first, SIX_ROUNDS, flyOptions(1)); yield; EPISODES[2] = yield* living(EPISODES[1].state, TWO_ROUNDS, flyOptions(1)); })();
const episode = (i) => { while (!EPISODES[i]) telling.next(); return EPISODES[i]; };
/* Returns true as long as there's work left */
const prepare = (ms) => { const began = performance.now(); while (!EPISODES[2] && performance.now() - began < ms) telling.next(); return !EPISODES[2]; };

/* ------------------------------------------------------------- the free play
   A click closes a route or opens it again. The birds of the rounds that have begun, or begin in the next moment, still finish them, and from then on all follow the new web.
   The new lives of all birds are worked out beside the pictures, a few milliseconds in each. They replace the old ones as soon as they're ready, and always before anything in
   them is different. So nobody sees this change, no bird stops for a moment, and no bird jumps. */
const SURE = 0.62, TURN = 0.42;      // SURE: how long after a click the first bird follows the new web. TURN: this long before its start, a bird begins to turn
class Play {
  constructor() { this.open = ALL.slice(); this.turns = []; this.say = []; this.runs = []; this.last = null; this.now = null; this.was = null; this.work = null; this.end = TIMES_.end[6]; }
  click(w, T) {
    this.finish(); if (!this.last) this.last = episode(2); const before = limit(this.open), open = this.open.map((o, i) => (i === w ? !o : o)), long = 1.22; this.open = open; this.turns.push({ w, t: T, open: open[w] }); let kept = [], was = this.was;
    if (this.now && T < this.now.end) kept = this.now.list.filter((q) => q.t0 <= T + SURE);
    else { if (this.now) { was = this.flows(T); this.last = this.now; } this.runs.push({ t: T, end: Infinity, green: this.green(T) }); }
    const l = kept[kept.length - 1], x = (l || this.last.list[this.last.list.length - 1]).y, t0 = Math.max(T + SURE, l ? l.t0 + l.long : 0); this.runs[this.runs.length - 1].end = this.end = Infinity;
    this.work = { was, by: t0 - TURN, run: living(this.last.state, [...kept, ...rounds(x, open, t0, long)], flyOptions(0.74)) }; const [u, v] = ROUTES[w], left = outOf(u, open).length;
    this.say = [{ t: T, text: open[w] ? `The route from ${NAMES[u]} to ${NAMES[v]} is open again.` : left ? `The route from ${NAMES[u]} to ${NAMES[v]} is closed now. The birds on ${NAMES[u]} take the other one instead.` : `No route leaves ${NAMES[u]} any more. Its birds therefore fly to any lake at all.` }, { t: Infinity, text: sentence(w, open, before) }];
  }
  /* In each picture, a part of the work. If the time is up, the rest of it is done at once */
  go(T, ms = 4) {
    const { work } = this; if (!work) return; const began = performance.now(); let q; do q = work.run.next(); while (!q.done && (T >= work.by || performance.now() - began < ms)); if (!q.done) return;
    this.now = q.value; this.was = work.was; this.work = null; this.runs[this.runs.length - 1].end = this.now.end; this.end = this.now.end + 0.6; this.say[1].t = this.now.end - 0.2;
  }
  finish() { this.go(Infinity); }
  /* How open a route is at the moment T, from 0 to 1 */
  openAt(w, T) { let o = 1; for (const q of this.turns) if (q.w === w && T >= q.t) { const u = soft((T - q.t) / 0.7); o = q.open ? Math.max(o, 0) * (1 - u) + u : o * (1 - u); } return o; }
  /* The share of all birds on each route */
  flows(T) { return this.now ? flowsAt(this.now, T, this.was || FLOWS) : FLOWS; }
  /* The numbers get the colour for "found" when the birds have settled, and they lose it when they fly again */
  green(T) { const r = this.runs[this.runs.length - 1]; return r ? Math.max(r.green * (1 - soft((T - r.t) / 0.4)), soft((T - r.end) / 0.5)) : 0; }
  /* The lights on the routes glide on while the birds fly */
  phase(T) { return this.runs.reduce((s, r) => { const t = Math.max(0, Math.min(T, r.end + 0.6) - r.t); return s + 0.55 * (t < 0.6 ? (t * t) / 1.2 : t - 0.3); }, 0); }
}

/* ----------------------------------------------------------------- look(T) */
/* The shares on the lakes at the moment T: { from, to, u }, the rounded numbers before and after the last change, and how far this change is */
function sharesAt(ep, T) {
  let from = null, to = null, at = -1e9; for (const q of ep.list) { const t = q.t0 + q.long * 0.5 + 0.8 * FLY; if (from === null) { from = q.x; to = q.x; } if (T >= t) { from = q.x; to = q.y; at = t; } } return { from: from.map(percent), to: to.map(percent), u: clamp((T - at) / 0.9) };
}
/* The share of all birds that took each route in the last round, for the width of the routes */
function flowsAt(ep, T, was) {
  let f = was; for (const q of ep.list) { if (T < q.t0) break; const now = ROUTES.map(([u], w) => { const out = outOf(u, q.open); return q.open[w] ? (STAY * q.x[u]) / out.length : 0; }), k = soft((T - q.t0) / 1.0); f = f.map((v, i) => mix(v, now[i], k)); } return f;
}
/* The shares of the flights when nothing is closed. Before the birds come, all routes look the same */
const EVEN = ROUTES.map(() => 0.062), FLOWS = flowsAt({ list: TWO_ROUNDS }, 1e9, EVEN);
function look(T, play) {
  const { start, hops } = TIMES_, [s0, s1, s2, s3, s4, s5, s6] = start, out = { T };
  out.near = soft((T - s1) / 1.6) * (1 - soft((T - s3) / 2.4));
  /* the lines of the routes run on while something happens, and then they come to rest */
  out.phase = 0; [[s0 + 0.1, 3.9, 1.8], [s1, s2 - s1, 2.4], [s2, s3 - s2, 1.4], [s3, 4.6, 1.4], [s4, 12.0, 6.4], [s5, 5.4, 2.8]].forEach(([t, d, far]) => { const u = clamp((T - t) / d); out.phase += far * (0.25 * u + 0.75 * (u * u * (3 - 2 * u))); }); if (T > s6 && play) out.phase += play.phase(T);
  /* the flock */
  const ep = T >= s6 && play && play.now ? play.now : T >= s5 ? episode(2) : T >= s4 ? episode(1) : T >= s3 ? episode(0) : null; out.flock = ep && { ep, t: T };
  /* the single bird, and the lines of its last flights */
  out.hero = null; out.trace = []; out.rings = []; out.fan = null; const big = 1 - soft((T - s3) / 1.5);
  if (T >= hops[0].t0 && T < s4) {
    let i = 0; hops.forEach((q, k) => { if (T >= q.t0) i = k; }); const h = hops[i], n = hops[i + 1], u = (T - h.t0) / h.long; out.hero = { w: h.w, u, t: T, big, next: n ? n.w : null, wait: n ? (T - h.t0 - h.long) / Math.max(0.1, n.t0 - h.t0 - h.long) : 0 };      // next: while it rests, it turns to the way that it takes then
    for (const q of hops) for (const [t, s] of [[q.t0 + 0.06, 0], [q.t0 + q.long * 0.985, 1]]) if (T > t && T < t + 2.6 && !(q.w === COMES && !s)) { const [x, y] = q.w === JUMP && s ? placeOf(5, 0) : WAYS[q.w].P[s ? 3 : 0]; out.rings.push([x, y, T - t, s ? 1 : 0.6]); }
    const own = hops.filter((q) => T >= q.t0 && q.w !== COMES), gone = 1 - soft((T - s3) / 1.0); own.forEach((q, i) => { const age = own.length - 1 - i, k = clamp((T - own[own.length - 1].t0) / 0.8), a = mix(Math.max(0, 1 - 0.27 * (age - 1)), 1 - 0.27 * age, age ? k : 1); if (a > 0.02 && gone > 0) out.trace.push({ w: q.w, to: clamp((T - q.t0) / q.long), a: a * gone, dash: q.w >= 10 }); });
    const j = hops[hops.length - 1]; if (T > j.from && T < s3 + 1) out.fan = { u: (T - j.from) / 0.9, gone: soft((T - j.t0 - 0.2) / 0.9) };
  }
  /* the routes. grow: how far they shine from their first lake, power: how bright, wide: the share of all birds that flies there, mark: 1 where we look now */
  const flows = T >= s6 && play ? play.flows(T) : T >= s4 ? flowsAt({ list: TWO_ROUNDS }, T, flowsAt({ list: SIX_ROUNDS }, T, EVEN)) : EVEN;
  const five = soft((T - s5) / 0.8) * (1 - soft((T - s6) / 0.4)), second = soft((T - s5 - 2.3) / 0.7);
  out.routes = ROUTES.map(([u, v], w) => {
    const t = s0 + 0.10 + 0.17 * w, grow = soft((T - t) / 1.15); let power = 1, mark = 0;
    for (const q of hops) { if (q.w >= 10) continue; const from = ROUTES[q.w][0], a = soft((T - q.from) / 0.22), b = soft((T - q.t0 + 0.05) / 0.25), c = soft((T - q.t0 - q.long + 0.1) / 0.5); if (from === u) mark = Math.max(mark, a * (w === q.w ? 1 - c : 1 - b)); }
    if (five > 0) { const f = w === 0 ? 1 : w === 6 || w === 9 ? second : 0; mark = Math.max(mark, five * f); power = mix(power, 0.35 + 0.65 * f, five); }
    return { grow, power: power * (1 - 0.45 * out.near) * (1.45 - 0.45 * soft((T - s1) / 1.2)), wide: flows[w], mark, open: play ? play.openAt(w, T) : 1 };
  });
  /* the shares */
  const seen = soft((T - s3 - 3.9) / 0.7), sh = T >= s4 ? sharesAt(ep, T) : { from: SIX.map(() => 17), to: SIX.map(() => 17), u: 1 }, done = T >= s6 && play ? play.green(T) : T >= s4 ? soft((T - episode(1).end + 0.1) / 0.7) * (1 - soft((T - s5) / 0.5)) : 0;
  out.labels = SIX.map((v) => { const f = v === 1 ? 1 : v === 4 ? second : v === 0 ? 0.6 : 0, light = five * f, dim = five * (1 - f); return { from: sh.from[v], to: sh.to[v], u: sh.u, seen, done, light, dim }; });
  return out;
}
