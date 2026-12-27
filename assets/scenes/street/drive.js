/* How a car drives. Everything is in metres and seconds, the street has x to the right and y away from us. The reference point of a car is the middle of
   its rear axle, because this point follows the path exactly, and the front wheels steer by atan(wheelbase · curvature).
   A trip is computed once, from its path and its speed limits, and then it's only a function of the time: trip.at(t). */
"use strict";
const PITCH = 2.4, PLACES = 10, LANE = -5.8, PARK = 1.25, BASE = 2.72, FROM = -16.4, AWAY = 17.5;      // PARK: y of a rear axle in its place. FROM, AWAY: x outside of the picture
const spotX = (p) => (p - (PLACES - 1) / 2) * PITCH, RADIUS = 0.345;
const ramp5 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };

/* ------------------------------------------------------------------ paths */
const DS = 0.02;
/* A curve that turns by the angle all, with the curvature k in its middle, and ramps of the length r where the wheels are turned */
function curve(all, k, r) { const L = Math.abs(all) / k + r, n = Math.round(L / DS), K = []; for (let i = 0; i <= n; i++) { const s = (i / n) * L; K.push(k * ramp5(s / r) * ramp5((L - s) / r)); } const sum = K.reduce((a, b) => a + b, 0) * (L / n), f = all / sum; return K.map((q) => q * f); }
/* Path: points at the distance DS. start = [x, y, heading], pieces = lists of curvatures or lengths of straight parts */
function pathOf([x, y, h], pieces) {
  const X = [x], Y = [y], H = [h], K = [0], put = (k) => { const m = h + (k * DS) / 2; x += Math.cos(m) * DS; y += Math.sin(m) * DS; h += k * DS; X.push(x); Y.push(y); H.push(h); K.push(k); };
  const marks = []; for (const q of pieces) { marks.push((X.length - 1) * DS); if (Array.isArray(q)) for (const k of q) put(k); else for (let i = Math.round(q / DS); i > 0; i--) put(0); } return { X, Y, H, K, S: (X.length - 1) * DS, marks };
}
const TURN = curve(Math.PI / 2, 0.30, 1.8), TURN_END = pathOf([0, 0, 0], [TURN]), TURN_X = TURN_END.X.at(-1), STRAIGHT = PARK - LANE - TURN_END.Y.at(-1), REST = pathOf([0, LANE, 0], [TURN, STRAIGHT]).Y.at(-1);      // the turn begins TURN_X before the middle of the place, and then the nose is exactly at its left line
const at_ = (A, s) => { const i = Math.min(A.length - 1.001, Math.max(0, s / DS)), j = Math.floor(i); return A[j] + (A[j + 1] - A[j]) * (i - j); };

/* ------------------------------------------------------------------- speed */
/* The highest speed at each point: the limits of the way, what the curve allows, and how fast a car can brake and speed up. first, last = 0: it starts or stops at rest. soft, end: how quickly it gets going, and how quickly it comes to rest */
function plan(path, { cruise, limits = [], first = null, last = null, brake = 9, faster = 8, across = 9, soft = 3.4, end = soft }) {
  const n = path.X.length, v = new Float64Array(n); for (let i = 0; i < n; i++) v[i] = Math.min(cruise, Math.sqrt(across / Math.max(Math.abs(path.K[i]), 0.02)));
  for (const [s, w] of limits) { const i = Math.round(s / DS); if (i >= 0 && i < n) v[i] = Math.min(v[i], w); }
  if (first !== null) v[0] = Math.min(v[0], first); if (last !== null) v[n - 1] = Math.min(v[n - 1], last);
  if (first === 0) for (let i = 0; i < n; i++) v[i] = Math.min(v[i], soft * (i * DS) ** (2 / 3)); if (last === 0) for (let i = 0; i < n; i++) v[i] = Math.min(v[i], end * ((n - 1 - i) * DS) ** (2 / 3));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * DS)); for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * faster * DS));
  const w = v.slice(), r = 16; for (let i = 0; i < n; i++) { let a = 0, b = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { const q = 1 - Math.abs(j - i) / (r + 1); a += v[j] * q; b += q; } w[i] = Math.min(v[i] * 1.6 + 0.02, a / b); }
  if (first === 0) for (let i = 0; i < n; i++) w[i] = Math.min(w[i], soft * (i * DS) ** (2 / 3)); if (last === 0) for (let i = 0; i < n; i++) w[i] = Math.min(w[i], end * ((n - 1 - i) * DS) ** (2 / 3));
  const t = new Float64Array(n); for (let i = 1; i < n; i++) { const d0 = (i - 1) * DS, d1 = i * DS, e0 = (n - i) * DS, e1 = (n - 1 - i) * DS, slow = Math.min(w[i], w[i - 1]) < 0.9; t[i] = t[i - 1] + (slow && first === 0 && i < n / 2 ? (3 / soft) * (Math.cbrt(d1) - Math.cbrt(d0)) : slow && last === 0 && i > n / 2 ? (3 / end) * (Math.cbrt(e0) - Math.cbrt(e1)) : (2 * DS) / (w[i] + w[i - 1])); }
  return t;
}

/* ------------------------------------------------------------------- trips */
const DT = 1 / 120;
/* legs: { path, dir (1 forward, -1 backward), t: the time at each point, wait: a pause before it }. lap: from this distance of the first leg on, the car is one round further */
class Trip {
  constructor(legs, { settle = 0.9, parks = false } = {}) {
    const N = ["x", "y", "h", "steer", "spin", "pitch", "roll", "brake", "back", "v"], A = Object.fromEntries(N.map((k) => [k, []])); let time = 0, spin = 0, steer = null; this.legs = legs;
    for (const leg of legs) {
      leg.from = time + (leg.wait || 0); const T = leg.t[leg.t.length - 1], n = Math.round((leg.from + T) / DT); let i = 0, s0 = null;
      for (let q = A.x.length; q <= n; q++) {
        const t = Math.min(T, Math.max(0, q * DT - leg.from)); while (i < leg.t.length - 2 && leg.t[i + 1] < t) i++; const f = Math.min(1, Math.max(0, (t - leg.t[i]) / Math.max(1e-9, leg.t[i + 1] - leg.t[i]))), s = (i + f) * DS, P = leg.path, x = at_(P.X, s), k = at_(P.K, s);
        spin += s0 === null ? 0 : (leg.dir * (s - s0)) / RADIUS; const v = s0 === null ? 0 : (leg.dir * (s - s0)) / DT; s0 = s; const want = Math.atan(BASE * k * leg.dir); steer = steer === null ? want : steer + (want - steer) * (1 - Math.exp(-DT / 0.05));
        A.x.push(x); A.y.push(at_(P.Y, s)); A.h.push(at_(P.H, s)); A.steer.push(steer); A.spin.push(spin); A.v.push(v);
      }
      time = leg.from + T;
    }
    this.stop = time; const n = Math.round((time + (parks ? settle : 0)) / DT); for (let q = A.x.length; q <= n; q++) { for (const k of ["x", "y", "h", "spin"]) A[k].push(A[k].at(-1)); A.v.push(0); A.steer.push(A.steer.at(-1) * Math.exp(-DT / 0.12)); }
    /* The body stands on springs: it dives when the car brakes, leans in the curve, and settles after the stop */
    let p = 0, vp = 0, r = 0, vr = 0, b = 0, w = 0; const W = 2 * Math.PI * 1.45, Z = 0.42, m = A.x.length, a = (q) => (A.v[Math.min(m - 1, q + 4)] - A.v[Math.max(0, q - 4)]) / (8 * DT);
    A.v[0] = A.v[1]; for (let q = 0; q < m; q++) {
      const along = Math.abs(a(q)) > 25 ? 0 : a(q), across = q ? (A.v[q] * (A.h[q] - A.h[q - 1])) / DT : 0, sign = A.v[q] < -0.02 ? -1 : 1;
      vp += (-W * W * (p - 0.0026 * along) - 2 * Z * W * vp) * DT; p += vp * DT; vr += (-W * W * (r - 0.0030 * across) - 2 * Z * W * vr) * DT; r += vr * DT; const end = parks ? 1 - ramp5((q * DT - time - settle * 0.45) / (settle * 0.5)) : 1; A.pitch.push(p * end); A.roll.push(r * end);
      const on = along * sign < -1.0 || (Math.abs(A.v[q]) < 0.4 && q * DT < time + (parks ? 0.35 : 0)) ? 1 : 0; b += (on - b) * (1 - Math.exp(-DT / (on ? 0.035 : 0.10))); A.brake.push(b); w += ((A.v[q] < -0.02 ? 1 : 0) - w) * (1 - Math.exp(-DT / 0.06)); A.back.push(w);
    }
    this.A = Object.fromEntries(N.map((k) => [k, Float32Array.from(A[k])])); this.end = (m - 1) * DT; this.parks = parks;
  }
  pose(t) { const A = this.A, i = Math.min(A.x.length - 1, Math.max(0, Math.round(t / DT))); return { x: A.x[i], y: A.y[i], h: A.h[i] }; }
  at(t) { const i = Math.min(this.A.x.length - 1.001, Math.max(0, t / DT)), j = Math.floor(i), f = i - j, o = {}; for (const k in this.A) o[k] = this.A[k][j] + (this.A[k][j + 1] - this.A[k][j]) * f; if (Math.abs(this.A.x[j + 1] - this.A.x[j]) > 3) o.x = this.A.x[f < 0.5 ? j : j + 1]; return o; }
}
/* seen: the places at which the car looks, and in the last one it parks. When the way goes on at 0, the car leaves the picture on the right and comes back from the left.
   trip.looks: [{ p, t }] the moments in which its nose comes to the line of each of them */
function arrive(seen, { from = FROM, cruise = 13, slow = 3 } = {}) {
  const p = seen.at(-1), round = AWAY - FROM, X = []; let lap = 0; seen.forEach((q, i) => { if (i && q < seen[i - 1]) lap++; X.push(spotX(q) - TURN_X + lap * round); });
  const path = pathOf([from, LANE, 0], [X.at(-1) - from, TURN, STRAIGHT]), limits = X.slice(0, -1).map((x) => [x - from, slow]), t = plan(path, { cruise, limits, last: 0 });
  path.X = path.X.map((x, i) => x - lap * round * (i * DS < path.marks[1] - (spotX(p) - TURN_X - FROM) ? 0 : 1)); const leg = { path, dir: 1, t }, trip = new Trip([leg], { parks: true });
  trip.looks = X.map((x, i) => ({ p: seen[i], t: t[Math.min(t.length - 1, Math.max(0, Math.round((x - from) / DS)))] })); trip.place = p; return trip;
}
/* A car leaves: backwards on the way on which it came, until it nearly stands along the street, and then forwards and away. */
function leave(p, { cruise = 13, angle = 0.36 } = {}) {
  const come = pathOf([spotX(p) - TURN_X, LANE, 0], [TURN, STRAIGHT]); let i = 0; while (come.H[i] < angle) i++;
  const cut = (A) => A.slice(i).reverse(), back = { X: cut(come.X), Y: cut(come.Y), H: cut(come.H), K: cut(come.K) }, h = come.H[i], away = pathOf([come.X[i], come.Y[i], h], [curve(-h, 0.2, 1.1), 0.02]); const rest = AWAY + 1 - away.X.at(-1); const go = pathOf([come.X[i], come.Y[i], h], [curve(-h, 0.2, 1.1), rest]);
  const trip = new Trip([{ path: back, dir: -1, t: plan(back, { cruise: 6, first: 0, last: 0, across: 9, faster: 5.5, end: 4.6 }), wait: 0.20 }, { path: go, dir: 1, t: plan(go, { cruise, first: 0, faster: 8, soft: 4.6 }), wait: 0.06 }]); trip.place = p;
  /* free: the moment from which on the place is empty */
  let q = 0; while (q < trip.A.y.length && trip.A.y[q] > -3.2) q++; trip.free = q * DT; trip.leaves = true; return trip;
}

/* ----------------------------------------------------------- no two at once */
const BOX = [[-0.80, -0.72], [-0.58, -0.94], [3.11, -0.94], [3.46, -0.49], [3.46, 0.49], [3.11, 0.94], [-0.58, 0.94], [-0.80, 0.72]];
const outline = ({ x, y, h }, m = 0) => { const c = Math.cos(h), s = Math.sin(h); return BOX.map(([a, b]) => { a += a > 1 ? m : -m; b += b > 0 ? m : -m; return [x + c * a - s * b, y + s * a + c * b]; }); };
/* The distance of two convex outlines along the best axis, smaller than 0 if they overlap */
function gap(A, B) { let best = -9; for (const [P, Q] of [[A, B], [B, A]]) { const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l; if (nx * (mx - a[0]) + ny * (my - a[1]) > 0) { nx = -nx; ny = -ny; } best = Math.max(best, Math.min(...Q.map((q) => nx * (q[0] - a[0]) + ny * (q[1] - a[1])))); } } return best; }
/* The first start (seconds, not before begin) at which the trip never comes near one of the others: [{ trip, start }]. A car that's going to leave stands in its place until then */
function startAfter(trip, others, begin = 0, room = 0.22) {
  const D = 0.04, N = Math.ceil(trip.end / D), own = Array.from({ length: N + 1 }, (_, i) => { const p = trip.pose(i * D); return { p, b: outline(p, room / 2) }; });
  const free = (s, o) => { for (let i = 0; i <= N; i++) { const t = s + i * D - o.start; if ((t < 0 && !o.trip.leaves) || (t > o.trip.end && !o.trip.parks)) continue; const a = own[i], q = o.trip.pose(t); if (Math.hypot(a.p.x - q.x, a.p.y - q.y) < 7.2 && gap(a.b, outline(q, room / 2)) < 0) return false; } return true; };
  for (let s = begin; s < begin + 60; s += 2 * D) if (others.every((o) => free(s, o))) return s; return begin + 60;
}
