/* The small web, its exact shares, and the life of the 3,000 birds. There's no drawing in here, so it can be tested without a browser.

   The shares come from the power iteration and never from the birds. It's the other way round: each round of flights gets its birds from the shares.
   From lake u, 0.85 x[u] go in equal parts along the routes that are open there, and 0.15 x[u] in equal parts to all six lakes. If no route is open,
   all birds of the lake go to any lake. The parts are rounded in such a way that a lake has exactly its rounded share of the 3,000 after each round.
   Which bird gets which part is random, so each single bird has a believable life. */
"use strict";
const NAMES = "ABCDEF", BIRDS = 3000, STAY = 0.85, SIX = [0, 1, 2, 3, 4, 5];
const ROUTES = [[0, 1], [1, 0], [1, 2], [2, 0], [2, 3], [3, 0], [3, 4], [4, 2], [5, 3], [5, 4]], ALL = ROUTES.map(() => true);
/* Each flight has a way: 0 to 9 are the routes, then come the bored flights from u to v, and the last six come from outside of the picture */
const bored = (u, v) => 10 + 6 * u + v, FROM_AFAR = 46;

const outOf = (u, open) => ROUTES.flatMap(([a], i) => (a === u && open[i] ? [i] : []));
/* What one round does to the shares x: a list of [from, to, way, share] */
function parts(x, open) {
  const list = []; for (const u of SIX) { const out = outOf(u, open), go = out.length ? (STAY * x[u]) / out.length : 0, any = (x[u] - go * out.length) / 6; for (const w of out) list.push([u, ROUTES[w][1], w, go]); for (const v of SIX) list.push([u, v, bored(u, v), any]); } return list;
}
function after(x, open) { const y = SIX.map(() => 0); for (const [, v, , p] of parts(x, open)) y[v] += p; return y; }
/* The shares that stay as they are: the PageRank */
const limits = new Map();
function limit(open) { const key = open.map(Number).join(""); let x = limits.get(key); if (x) return x; x = SIX.map(() => 1 / 6); for (let k = 0; k < 2000; k++) { const y = after(x, open), far = Math.max(...y.map((v, i) => Math.abs(v - x[i]))); x = y; if (far < 1e-15) break; } limits.set(key, x); return x; }
/* F has exactly 2.5 percent, so a tiny error of the machine must not turn its 3 into a 2 */
const percent = (v) => Math.round(100 * v + 1e-7);
/* Whole birds: every share is rounded down, and the largest rests get the birds that are left */
function whole(x, total = BIRDS) {
  const want = x.map((v) => v * total), n = want.map((v) => Math.floor(v + 1e-9)), left = total - n.reduce((a, b) => a + b, 0); want.map((v, i) => [v - n[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, left).forEach(([, i]) => n[i]++); return n;
}
/* The same round in whole birds. have: the birds on each lake now, goal: the birds on each lake after it. Both sums stay exactly right, and no part is a whole bird away
   from its exact size: every part is rounded down or up, and which of them go up is a small flow from the lakes with birds that are left to the lakes that still need some */
function flights(x, have, goal, open) {
  const list = parts(x, open).map(([u, v, way, p]) => ({ u, v, way, exact: p * BIRDS, want: p * BIRDS, up: false })), fit = (side, n) => { const sum = SIX.map(() => 0); for (const f of list) sum[f[side]] += f.want; for (const f of list) if (sum[f[side]] > 0) f.want *= n[f[side]] / sum[f[side]]; };
  for (let i = 0; i < 80; i++) { fit("v", goal); fit("u", have); } const row = have.slice(), col = goal.slice(); for (const f of list) { f.n = Math.floor(f.want + 1e-6); f.rest = f.want - f.n; row[f.u] -= f.n; col[f.v] -= f.n; }
  const most = list.filter((f) => f.rest > 1e-6).sort((a, b) => b.rest - a.rest || a.way - b.way); for (const f of most) if (row[f.u] > 0 && col[f.v] > 0) { f.up = true; row[f.u]--; col[f.v]--; }
  for (const u of SIX) while (row[u] > 0) {      // a way over other parts: one goes up, another one of the same lake goes down again, and so on
    const from = new Map([[`u${u}`, null]]), next = [`u${u}`]; let end = null; while (next.length && !end) { const at = next.shift(), i = +at[1], out = at[0] === "u"; for (const f of most) { if (out ? f.u !== i || f.up : f.v !== i || !f.up) continue; const to = out ? `v${f.v}` : `u${f.u}`; if (from.has(to)) continue; from.set(to, [at, f]); if (out && col[f.v] > 0) { end = to; break; } next.push(to); } }
    if (!end) { const v = col.findIndex((c) => c > 0); list.find((q) => q.way === bored(u, v)).n++; row[u]--; col[v]--; continue; } row[u]--; col[+end[1]]--; for (let at = end; from.get(at); at = from.get(at)[0]) { const f = from.get(at)[1]; f.up = !f.up; }
  }
  for (const f of list) if (f.up) f.n++; return list.filter((f) => f.n > 0);
}

/* --------------------------------------------------------------- the rounds
   A round is { t0, long, open, x, y, last }: when its first bird leaves, how long it takes until the last one has left, the routes that are open, and the shares before and after it.
   last: this round lands on the limit itself. After a few rounds that's a difference of about one bird in a hundred or less, and then the birds can stay. */
function rounds(x, open, t0, long, most = 8, least = 4) {
  const list = [], goal = limit(open); let y = x;
  for (let k = 0; k < most; k++) { const z = after(y, open), far = Math.max(...z.map((v, i) => Math.abs(v - goal[i]))), last = k === most - 1 || (k >= least - 1 && far < 0.004); list.push({ t0: t0 + k * long, long, open, x: y, y: last ? goal : z, last }); y = z; if (last) break; } return list;
}

/* ------------------------------------------------------- the life of the birds
   Every bird has its own clock: it leaves a little earlier or later than the others, and it keeps this place in all rounds. So half of the birds are always in the
   air and the other half sits on the lakes, and the white islands keep their size while every single bird moves.

   place(lake, slot) → [x, y, heading]: the places on a lake lie from its middle outwards. A bird that lands takes the free place nearest to the middle, so an
   island has no holes, and its area is always the number of birds on it.
   time(way): how long a flight takes. wide(way, share): the width of the stream on this way

   The result has two rows for each round, and each bird has its column (4 numbers in each):
     row 2k      x, y and heading of the place where it sits before the round, and the lake
     row 2k + 1  when it leaves, its way, how far beside the middle of the stream it flies, and how long the flight takes
   and one last row with the places at the end.

   living() works in portions: it stops after each round and after some thousand starts and landings, so a picture never has to wait for all of it. life() does all at once. */
const GAP = [0.075, 0.075];      // from one bird of a skein to the next: how far back, and how far to the side
function* living(start, list, { place, time, wide, speed }) {
  const K = list.length, data = new Float32Array(4 * BIRDS * (2 * K + 1)), lake = Uint8Array.from(start.lake), slot = Uint16Array.from(start.slot), own = Float32Array.from(start.own), r = random(start.seed), leave = [], land = [], to = [], ways = [];
  let where = lake, have = start.have.slice(), free = new Float32Array(BIRDS).fill(-1e9);      // free: from when on a bird can leave again
  for (let k = 0; k < K; k++) {
    const round = list[k], goal = whole(round.y), D = new Float32Array(BIRDS), A = new Float32Array(BIRDS), next = new Uint8Array(BIRDS), W = new Uint8Array(BIRDS), row = 4 * BIRDS * (2 * k + 1), here = SIX.map(() => []);
    for (let b = 0; b < BIRDS; b++) here[where[b]].push(b); const f = flights(round.x, have, goal, round.open), count = {}; round.flights = f;
    for (const u of SIX) {
      const birds = here[u].sort((a, b) => own[a] - own[b]), deal = f.filter((q) => q.u === u).flatMap((q) => Array(q.n).fill(q)); for (let i = deal.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deal[i], deal[j]] = [deal[j], deal[i]]; }
      const groups = new Map(); birds.forEach((b, i) => { const q = deal[i]; if (!groups.has(q)) groups.set(q, []); groups.get(q).push(b); });
      for (const [q, group] of groups) {
        const w = q.way, long = time(w), n = group.length, W0 = wide(w, n / BIRDS), g = n < 4 ? n : Math.min(n, Math.max(4, Math.min(w < 10 ? 9 : 13, Math.round(1.6 * Math.sqrt(n))))), J = Math.ceil(n / g), turn = r(); count[w] = n;
        /* Birds that leave at about the same time fly as a skein: the first one in front, and the others behind it on both sides */
        for (let j = 0; j < J; j++) {
          const m = group.slice(Math.floor((j * n) / J), Math.floor(((j + 1) * n) / J)), mid = m.reduce((s, b) => s + own[b], 0) / m.length, split = 0.3 + 0.4 * r(), half = (m.length * GAP[1]) / 4, side = ((j * 0.618034 + turn) % 1) - 0.5, y0 = J > 1 ? side * 2 * Math.max(0, W0 / 2 - half * 0.6) : 0; let left = 0, right = 0;
          const first = round.t0 + mid * round.long - (m.length / 4) * (GAP[0] / speed(w));
          m.forEach((b, i) => {
            const on = i === 0 ? 0 : (left + 1) * (1 - split) <= (right + 1) * split ? -++left : ++right, back = Math.abs(on), t = Math.max(first + (back * GAP[0] + (r() - 0.5) * 0.035) / speed(w), free[b], round.t0);
            D[b] = t; A[b] = t + long; W[b] = w; next[b] = q.v; free[b] = t + long + 0.10; data.set([t, w, y0 + on * GAP[1] + (r() - 0.5) * 0.03, long], row + 4 * b);
          });
        }
      }
    }
    leave.push(D); land.push(A); to.push(next); ways.push(W); where = next; have = goal; round.count = count; yield;
  }
  /* Now the places. All starts and landings in the order of their time: a bird that leaves makes its place free, and a bird that lands takes the first free one */
  const total = 2 * K * BIRDS, order = new Float64Array(total), base = K ? list[0].t0 : start.time || 0; for (let k = 0; k < K; k++) for (let b = 0; b < BIRDS; b++) { const i = 2 * (k * BIRDS + b); order[i] = Math.round((leave[k][b] - base) * 1e4) * 131072 + i; order[i + 1] = Math.round((land[k][b] - base) * 1e4) * 131072 + i + 1; } order.sort();
  const taken = SIX.map(() => new Uint8Array(BIRDS + 1)), low = SIX.map(() => 0), put = (row, b, v, s) => { const p = place(v, s); data.set([p[0], p[1], p[2], v], 4 * (BIRDS * row + b)); }; for (let b = 0; b < BIRDS; b++) { taken[lake[b]][slot[b]] = 1; put(0, b, lake[b], slot[b]); }
  yield; let n = 0; for (const key of order) {
    if (++n % 6000 === 0) yield; const i = key % 131072, b = (i >> 1) % BIRDS, k = ((i >> 1) - b) / BIRDS; if (!(i & 1)) { taken[lake[b]][slot[b]] = 0; low[lake[b]] = Math.min(low[lake[b]], slot[b]); continue; }
    const v = to[k][b], t = taken[v]; let s = low[v]; while (t[s]) s++; low[v] = s; t[s] = 1; lake[b] = v; slot[b] = s; put(2 * k + 2, b, v, s);
  }
  const end = K ? Math.max(...land.map((A) => A.reduce((a, t) => Math.max(a, t), 0))) : base;
  return { data, rows: 2 * K + 1, K, list, end, state: { lake, slot, own: queue(lake, slot, start.seed + 7), have, seed: start.seed + 13, time: end } };
}
const life = (...a) => { const run = living(...a); let q; do q = run.next(); while (!q.done); return q.value; };
/* When all birds rest, the ones at the edge of an island leave first, and so it melts from its edge. Returns the place of each bird in the queue, from 0 to 1 */
function queue(lake, slot, seed) { const r = random(seed), n = SIX.map(() => 0), own = new Float32Array(BIRDS); for (let b = 0; b < BIRDS; b++) n[lake[b]]++; for (let b = 0; b < BIRDS; b++) own[b] = clamp(1 - (slot[b] + 0.5) / n[lake[b]] + (r() - 0.5) * 0.10, 0.001, 0.999); return own; }
/* 500 birds on each lake, and bird 0 is the one from the first steps: it already sits in the middle of F */
function gather(seed = 5) { const lake = new Uint8Array(BIRDS), slot = new Uint16Array(BIRDS), n = SIX.map(() => 0); for (let b = 0; b < BIRDS; b++) { const v = b === 0 ? 5 : (b + 5) % 6; lake[b] = v; slot[b] = n[v]++; } return { lake, slot, own: queue(lake, slot, seed), have: n, seed: seed + 1, time: 0 }; }

/* ---------------------------------------------------------------- sentences for the last step. All numbers are the exact shares, rounded */
const route = (w) => `the route from ${NAMES[ROUTES[w][0]]} to ${NAMES[ROUTES[w][1]]}`;
function sentence(w, open, before) {      // w: the route that was clicked, open: what is open now, before: the shares until now
  const x = limit(open), [, v] = ROUTES[w], now = percent(x[v]), was = percent(before[v]), closed = open.filter((o) => !o).length, more = "You can close another one or open it again.";
  if (!closed) return `With all routes open, B has ${percent(x[1])} % of the birds again. You can close another one.`;
  if (open[w]) return `With ${route(w)} open again, ${now} % of the birds are on ${NAMES[v]}. You can open or close another one.`;
  return now < was ? `Without ${route(w)}, only ${now} % of the birds are on ${NAMES[v]}. ${more}` : `Even without ${route(w)}, ${now} % of the birds are still on ${NAMES[v]}. ${more}`;
}
