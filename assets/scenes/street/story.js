/* What is where at the time t of a step. The hash table of table.js decides which places a car or the light looks at, drive.js turns this into a way, and here
   everything gets its moment. story(step, t) depends on nothing else, so a jump to any step is always right. Only the free play at the end has a memory: a list of what was clicked, and when. */
"use strict";
const REAR = 0.42, FRONT_ = 0.2;      // the lamps of a car that is parked: the red line, and a small light in front
const soft = (a, b, t) => smooth(a, b, t), fade = (t, a, d) => 1 - smooth(a, a + d, t);

/* ------------------------------------------------------------- the acts */
/* Each act of the script: who comes, who leaves, what is looked for. before[i]: which cars and cones are there when step i begins */
const script = (() => {
  const T = new Table(), before = [], acts = []; let cones = [];
  const come = (...keys) => { const list = []; let at = 0.1; for (const key of keys) { const r = T.insert(key), trip = arrive(r.seen); const start = list.length ? startAfter(trip, list, at + 0.3) : at; list.push({ kind: "come", key, trip, start, place: r.place, home: T.home(key) }); at = start; } return list; };
  const look = (key, start) => { const r = T.find(key); return { kind: "look", key, seen: r.seen, found: r.place >= 0, here: T.at.includes(key), start }; };      // here: the car stands somewhere, although the light may not find it
  const now = () => { before.push({ cars: T.at.map((k, p) => (typeof k === "number" ? { key: k, place: p } : null)).filter(Boolean), cones: T.at.map((k, p) => (k === CONE ? p : -1)).filter((p) => p >= 0) }); };
  now(); acts.push(come(23, 47)); now(); acts.push(come(33)); now(); acts.push(come(24, 63)); now();
  const end = T.copy().insert(53).place; acts.push([{ kind: "row", from: 3, to: end, start: 0.25 }]); now(); acts.push([look(63, 0.2)]); now(); acts.push([look(53, 0.45)]); now();
  { const trip = leave(T.find(33).place), place = T.remove(33, false).place; acts.push([{ kind: "go", key: 33, trip, start: 0.1, place }, look(63, 0.1 + trip.free - 0.25)]); now(); T.at[place] = CONE; acts.push([{ kind: "cone", place, start: 0.35 }, look(63, 1.15)]); } now(); acts.push([]); return { before, acts };
})();
const pace = (i) => { const k = Math.min(1, i / 4); return { stay: mix(0.46, 0.34, k), move: mix(0.38, 0.32, k) }; };      // how long the light stays at the place i of its way, and how long it needs to the next one: it gets a bit quicker when we know what it does
const comesTo = (i) => { let t = 0.3; for (let j = 0; j < i; j++) { const p = pace(j); t += p.stay + p.move; } return t; };      // when it comes there
const lookEnd = (a) => a.start + comesTo(a.seen.length - 1);
const lookOver = (a) => lookEnd(a) + (a.found ? 0.95 : a.here ? 1.95 : 0.5);      // its colour has changed, and the car that it looks for has answered
/* When a step is over and everything stands still */
const lengths = script.acts.map((list) => Math.max(0.5, ...list.map((a) => (a.kind === "come" ? a.start + a.trip.end + 0.04 : a.kind === "go" ? a.start + a.trip.end : a.kind === "look" ? lookOver(a) : a.kind === "row" ? 2.95 : 1.4))));

/* -------------------------------------------------------------- the parts */
const still_ = (key, place) => ({ key, place, x: spotX(place), y: REST, h: Math.PI / 2, steer: 0, spin: 0, pitch: 0, roll: 0, tail: REAR, brake: 0, head: FRONT_, back: 0 });
/* A car that comes: it's not there before its start, its lamps are bright on the way, and they go down when it stands */
function coming(key, trip, t) { if (t < 0) return null; const q = trip.at(t), dim = soft(trip.stop + 0.15, trip.stop + 0.85, t); return { key, ...q, tail: mix(0.7, REAR, dim), head: mix(soft(0, 0.3, t), FRONT_, dim) }; }
function going(key, trip, t) { if (t > trip.end) return null; const q = trip.at(t), on = soft(0, 0.25, t); return { key, ...q, tail: mix(REAR, 0.7, on), head: mix(FRONT_, 1, on) }; }
/* The light that walks along the row: where it is, and what it says */
function lookAt(a, t) {
  const s = t - a.start; if (s < 0) return null; const n = a.seen.length; let k = 0; while (k < n - 1 && s >= comesTo(k + 1)) k++; const p = pace(k), f = k < n - 1 ? smooth(p.stay, p.stay + p.move, s - comesTo(k)) : 0, x0 = spotX(a.seen[k]), x = mix(x0, spotX(a.seen[Math.min(n - 1, k + 1)]), f), e = soft(lookEnd(a) + 0.12, lookEnd(a) + 0.42, t);
  return { x, level: soft(0, 0.3, s), done: e, found: a.found, key: a.key, place: a.seen[k], tint: V.add(V.mul([0.60, 0.83, 1], 1 - soft(0, 0.5, e)), V.mul(a.found ? [0.07, 0.90, 0.30] : [1, 0.085, 0.028], soft(0.45, 1, e))) };
}

/* jump: we come from somewhere else, so there is no light of the step before that has to go out */
function story(step, t, jump = false) {
  const { cars: there, cones: marked } = script.before[step], acts = script.acts[step], S = { cars: [], cones: [], digits: Array(PLACES).fill(0), search: null, row: null, still: t >= lengths[step] }, gone = new Set();
  const lit = (p, v) => { S.digits[p] = Math.max(S.digits[p], v); };
  for (const a of acts) {
    const s = t - a.start;
    if (a.kind === "come") { const c = coming(a.key, a.trip, s); if (c) S.cars.push(c); a.trip.looks.forEach((l, i) => { const last = i === a.trip.looks.length - 1; lit(l.p, soft(l.t - 0.30, l.t - 0.05, s) * (last ? mix(1, 0.5, soft(a.trip.stop + 0.2, a.trip.stop + 0.9, s)) : fade(s, a.trip.looks[i + 1].t + 0.05, 0.5))); }); }
    else if (a.kind === "go") { gone.add(a.place); const c = going(a.key, a.trip, s); if (c) S.cars.push(c); }
    else if (a.kind === "look") { const l = lookAt(a, t); if (l) { S.search = l; a.seen.forEach((p, i) => { const at = comesTo(i) - 0.18; lit(p, soft(at, at + 0.2, s) * (i === a.seen.length - 1 ? 1 : 0.55)); }); } }
    else if (a.kind === "cone") { gone.add(-1 - a.place); S.cones.push({ place: a.place, ...falling(s) }); }
    else if (a.kind === "row") { const r = (S.row = rowAt(a, s)); for (let p = a.from; p < a.to; p++) lit(p, 0.55 * smooth(-0.2, 0.5, (mix(r.from, r.to, r.head) - spotX(p)) / PITCH)); lit(a.to, r.end); }
  }
  for (const c of there) if (!gone.has(c.place)) S.cars.push(still_(c.key, c.place)); for (const p of marked) if (!gone.has(-1 - p)) S.cones.push({ place: p, z: 0, tilt: 0, glow: 1 });
  /* The car that is looked for answers with its lamps: once when the light finds it, and twice when the light has given up too early */
  for (const a of acts) if (a.kind === "look") for (const c of S.cars) if (c.key === a.key) { const e = lookEnd(a), k = a.found ? wink(t, e + 0.55) : wink(t, e + 0.95) + wink(t, e + 1.55); c.head += 0.75 * k; if (!a.found) c.tail += 0.5 * k; }
  /* the light of the step before goes out first */
  const last = step ? script.acts[step - 1].find((a) => a.kind === "look" || a.kind === "row") : null, out = jump ? 0 : fade(t, 0, 0.4);
  if (last && out > 0) { if (last.kind === "look" && !S.search) { S.search = { ...lookAt(last, 1e3), level: out }; last.seen.forEach((p, i) => lit(p, out * (i === last.seen.length - 1 ? 1 : 0.55))); } else if (last.kind === "row") { S.row = { ...rowAt(last, 1e3), level: out }; for (let p = last.from; p <= last.to; p++) lit(p, out * (p === last.to ? 1 : 0.55)); } }
  if (last && last.kind === "look" && S.search && S.search.place === undefined) S.search = null;
  /* the lit numbers of the step before */
  if (step && out > 0) for (const a of script.acts[step - 1]) if (a.kind === "come") lit(a.place, 0.5 * out);
  if (step === script.acts.length - 1) play.add(S, t);
  return S;
}
const wink = (t, at) => { const u = (t - at) / 0.15; return Math.exp(-u * u); };
/* A cone falls into the gap, jumps once, and its light goes on */
function falling(s) { const T = 0.38, H = 1.7; let z, tilt = 0; if (s < 0) return { z: H, tilt: 0, glow: 0, seen: 0 }; if (s < T) z = H * (1 - (s / T) ** 2); else { const u = s - T, J = 0.20; z = u < J ? 0.09 * 4 * (u / J) * (1 - u / J) : 0; tilt = 0.10 * Math.exp(-u * 7) * Math.sin(u * 19); } return { z, tilt, glow: soft(T, T + 0.45, s), seen: soft(0, 0.18, s) }; }
/* The light that runs along the full places, and ends where the next car has to go */
function rowAt(a, s) { return { from: spotX(a.from) - PITCH / 2, to: spotX(a.to) - PITCH / 2, head: mix(0, 1, soft(0, 2.1, s)), end: soft(1.9, 2.6, s), level: soft(0, 0.25, s), last: a.to }; }

/* ---------------------------------------------------------- the free play */
/* Clicks go into the table at once. A car that comes or leaves waits until its way is free */
const PLATES = [5, 8, 1, 7, 2, 9, 6, 4, 3];
const play = {
  table: null, cars: [], cones: [], used: new Set(), clock: 0, lit: [],      // clock: the time of the last picture. lit: how bright the number under the pointer is. S.soft: only the light under the pointer changes
  start() { const { cars, cones } = script.before[script.before.length - 1]; this.table = new Table(); for (const c of cars) this.table.at[c.place] = c.key; for (const p of cones) this.table.at[p] = CONE; this.cars = cars.map((c) => ({ ...c, come: null, go: null })); this.cones = cones.map((p) => ({ place: p, from: -9, to: Infinity })); this.used = new Set([23, 47, 33, 24, 63, 53]); this.clock = 0; this.lit = Array(PLACES).fill(0); },
  trips() { return this.cars.flatMap((c) => [...(c.come && !c.go ? [c.come] : []), ...(c.go ? [c.go] : [])]); },
  /* the next car with the last digit p */
  send(p, t) {
    if (!this.table || this.table.full) return false; let key = PLATES.map((d) => 10 * d + p).find((k) => !this.used.has(k)); if (key === undefined) key = PLATES.map((d) => 10 * d + p).find((k) => this.table.find(k).place < 0 && !this.cars.some((c) => c.key === k && !(c.go && t > c.go.start + c.go.trip.end))); if (key === undefined) return false;
    const r = this.table.insert(key), trip = arrive(r.seen), start = G.calm ? -1e3 : startAfter(trip, this.trips().filter((o) => t < o.start + o.trip.end), t + 0.05); this.used.add(key); const come = { trip, start }; this.cars = this.cars.filter((c) => !(c.go && t > c.go.start + c.go.trip.end)); this.cars.push({ key, place: r.place, come, go: null });
    if (r.cone) { const k = this.cones.find((c) => c.place === r.place && c.to === Infinity); if (k) k.to = start + trip.looks.at(-1).t - 0.35; } return true;
  },
  away(key, t) {
    const c = this.cars.find((q) => q.key === key && !q.go); if (!c || (c.come && t < c.come.start + c.come.trip.stop)) return false; this.table.remove(key); const trip = leave(c.place), others = this.cars.filter((q) => q !== c).flatMap((q) => (q.go ? [q.go] : q.come ? [q.come] : [])).filter((o) => t < o.start + o.trip.end), start = G.calm ? -1e3 : startAfter(trip, others, t + 0.05);
    c.go = { trip, start }; this.cones.push({ place: c.place, from: start + trip.free + 0.1, to: Infinity }); return true;
  },
  add(S, t) {
    S.cars = []; S.cones = []; let still = true, soft_ = true; const u = G.calm ? 1 : 1 - Math.exp(-clamp(t - this.clock, 0, 0.1) * 13), warm = (o, k, to) => { const d = to - (o[k] || 0); o[k] = (o[k] || 0) + d * u; if (Math.abs(d) > 0.01) soft_ = false; else o[k] = to; return o[k]; }; this.clock = t;
    for (const c of this.cars) {
      let q; if (c.go && t >= c.go.start) { q = going(c.key, c.go.trip, t - c.go.start); still = still && !q; } else if (c.come) { const s = t - c.come.start; q = coming(c.key, c.come.trip, s); if (s < c.come.trip.end + 0.04) still = false; c.come.trip.looks.forEach((l, i) => { const L = c.come.trip.looks, last = i === L.length - 1, v = smooth(l.t - 0.30, l.t - 0.05, s) * (last ? 1 - smooth(c.come.trip.stop, c.come.trip.stop + 0.9, s) : fade(s, L[i + 1].t + 0.05, 0.5)); S.digits[l.p] = Math.max(S.digits[l.p], v); }); } else q = still_(c.key, c.place);
      if (c.go && t < c.go.start) still = false; if (q) { const w = warm(c, "warm", this.over && this.over.key === c.key ? 1 : 0); S.cars.push({ ...q, place: c.place, tail: q.tail + 0.7 * w * (1 - q.brake), head: Math.max(q.head, FRONT_ + 0.5 * w) }); }
    }
    for (const c of this.cones) { if (t < c.from) { still = false; continue; } const f = falling(t - c.from), up = c.to === Infinity ? 0 : smooth(c.to, c.to + 0.35, t); if (t < c.from + 1.6 || (t > c.to - 0.1 && t < c.to + 0.4)) still = false; if (up < 1) S.cones.push({ place: c.place, ...f, z: f.z + 1.2 * up * up, seen: (f.seen ?? 1) * (1 - up), glow: f.glow * (1 - up) }); }
    this.cones = this.cones.filter((c) => t < c.to + 1); for (let p = 0; p < PLACES; p++) S.digits[p] = Math.max(S.digits[p], 0.65 * warm(this.lit, p, this.over && this.over.place === p ? 1 : 0)); still = still && t >= lengths.at(-1); S.soft = still && !soft_; S.still = still && soft_;
  },
};
