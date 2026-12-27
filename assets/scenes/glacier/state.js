/* From the notes of the tale and a time T to all that can be seen at T: the layers, the crystals, the drill, the holes, the light and the place of the eye.
   There's no memory in here, so the same T always gives the same picture. */
"use strict";
const THIN = 78, THICK = 172, FULL = 86, COVER = 15, OLD = 3 * THIN, ROW = 62, SEAT = 43;   // heights: a thin layer, the thick one, four flakes of fresh snow, the snow on top. A thick layer was OLD high before it was pressed
const BREAKS = [[0.36, 1], [0.53, 0.65]];                                                          // when the ice breaks while it's pressed (share of the time), and how loudly
/* A weight presses hardest in the middle. So the ice gives way there first, and the sides follow some time later: less time if a lot of ice has to go down, or else it would look like rubber */
const late = (e) => clamp(0.36 * Math.sqrt(234 / (e.from.reduce((s, q) => s + (q.thick ? THICK : THIN), 0) - THICK)), 0.3, 0.6), lag = (e, x) => late(e) * soft(Math.abs(x) / 660);
const N = 512, EYE = 1150, RADIUS = 29, HIGH = 640;
const rows = new Float32Array(N * 8 * 4), ref = new Float32Array(24), marks = new Float32Array(12);
const soft = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); }, heavy = (x) => { const t = clamp(x); return t * t * t * (t * (6 * t - 15) + 10); };
/* Slow uneven lines, one for each layer and always the same */
const wave = (x, s) => { let r = 0, a = 1; for (const w of [190, 83, 31]) { const q = x / w + s * 7.31, i = Math.floor(q), f = q - i, h = (n) => { const v = Math.sin(n * 127.1 + s * 311.7 + w) * 43758.5453; return 2 * (v - Math.floor(v)) - 1; }; r += a * mix(h(i), h(i + 1), f * f * (3 - 2 * f)); a *= 0.42; } return r; };
let P = null;                                          // the place of everything for the current size
function place() {
  const k = G.H / HIGH, wide = G.W / k, step = clamp((wide - 252) / 11, 84, 128), x0 = -wide / 2 - 80, span = wide + 160, X = Array.from({ length: N }, (_, i) => x0 + ((i + 0.5) / N) * span);
  const lines = Array.from({ length: 12 }, (_, s) => Float32Array.from(X, (x) => wave(x, s + 1))); P = { k, wide, step, x0, span, X, lines, col: (key) => (key - 5.5) * step, at: (x) => clamp(Math.round(((x - x0) / span) * N - 0.5), 0, N - 1) };
}
const bell = (x) => Math.exp(-x * x);
/* How high the fresh snow lies at x, with some flakes that have landed or are just landing */
function drift(flakes, T, x) { let n = 0, open = 1; for (const { f, g } of flakes) { n += g; const b = g * bell((x - P.col(f.key)) / 60); open *= 1 - b; } const base = FULL * (1 - (1 - n / 4) ** 1.55); return base + (FULL + 5 - base) * (1 - open); }
const landed = (f, T) => soft((T - f.t1 + 0.32) / 0.75);

function look(tale, T) {
  const { X, lines } = P, out = { crystals: [], holes: [], drill: null, dust: null, lamps: [], snap: 0 };
  /* ------------------------------------------------------------ the layers, from the bottom */
  const slabs = tale.layers.filter((l) => (l.press ? l.press.t1 : l.frost.t0) <= T && !(l.into && T >= l.into.t1)), snow = tale.flakes.filter((f) => f.t0 <= T && !(f.frost && T >= f.frost.t0)).map((f) => ({ f, g: landed(f, T) }));
  const H = slabs.length + 1, bed = Float32Array.from(lines[0], (b) => b * 7.5); let high = 0, base = 0, below = bed, under = bed;
  for (let i = 0; i < N; i++) { rows[4 * i] = below[i]; rows[4 * i + 2] = rows[4 * i + 3] = 0; }
  /* The border above a layer is never quite level. It follows the bed a little, and it has its own slow line */
  const uneven = (l, j) => (i) => lines[1 + (l.id % 9)][i] * 6.2 + bed[i] * 0.5 ** (j + 1);
  slabs.forEach((l, j) => {
    const top = new Float32Array(N), at = 4 * N * (j + 1), e = l.into, own = uneven(l, j), frost = l.frost; let u = 0, tall = l.thick ? THICK : THIN, flat = tall, r = l.thick ? OLD : THIN, goal = own, cur = tall, give = () => 0; const kind = l.thick ? 2 : 1;
    if (e) {      // it's being pressed: the lowest layer first, because it carries the most
      const all = e.from.reduce((s, q) => s + (q.thick ? OLD : THIN), 0), n = e.from.length, i = e.from.indexOf(l), after = 0.24, d = e.t1 - e.t0 - late(e) - after * (n - 1), last = uneven(e.layer, 0); give = (x) => heavy((T - e.t0 - lag(e, x) - after * i) / d); u = give(230);
      const part = e.from.slice(0, i + 1).reduce((s, q) => s + (q.thick ? OLD : THIN), 0) / all; flat = (r / all) * THICK; cur = mix(tall, flat, u); r = mix(r, (r / all) * OLD, u); goal = (i) => mix(bed[i], last(i), part);
    }
    const was = frost && T < frost.t1 + 0.6 ? l.items.map((f) => ({ f, g: 1 })) : null, from = frost ? P.col(frost.from) : 0;
    const near = new Float32Array(N); for (let i = 0; i < N; i++) {
      const w = give(X[i]), crust = 1 - soft((w - 0.1) / 0.6); let h = mix(tall, flat, w), mm = mix(kind, 2, soft((w - 0.22) / 0.7)), glow = 0, s = 1; if (was) { const front = ((T - frost.t0) / (frost.t1 - frost.t0)) * 1.55 - Math.abs(X[i] - from) / 1050; s = soft(front / 0.5); h = mix(drift(was, T, X[i]), h, s); mm = s; glow = bell((front - 0.18) / 0.17); }
      const line = near[i] = mix(own(i), goal(i), w); top[i] = below[i] + h + s * (line - under[i]); rows[at + 4 * i] = top[i]; rows[at + 4 * i + 1] = mm; rows[at + 4 * i + 2] = glow; rows[at + 4 * i + 3] = crust * Math.min(1, mm);
    }
    ref.set([base, r, 1.2 + 26 * u, 0], 4 * (j + 1)); base += r; high += frost ? mix(FULL, cur, soft((T - frost.t0) / (frost.t1 - frost.t0))) : cur; l.low = below; l.top = top; under = near; below = top;
  });
  /* the fresh snow on top, always with a soft cover */
  const surface = new Float32Array(N), at = 4 * N * H; let n = 0; for (const s of snow) n += soft((T - s.f.t0 - 0.2) / (s.f.t1 - s.f.t0 + 0.45)); high += (FULL * n) / 4;
  const heaps = tale.drills.filter((d) => d.tc < T).map((d) => ({ x: P.col(d.key), h: 8.5 * soft((T - d.tc) / (d.te - d.tc) / 0.7) * (d.deep ? 1 : 0.55) * open(d, T) }));
  for (let i = 0; i < N; i++) { const x = X[i]; let s = below[i] + drift(snow, T, x) + COVER + lines[10][i] * 3.6; rows[4 * i + 2] = s; for (const h of heaps) { const q = Math.abs(x - h.x); s += h.h * (bell((q - 25) / 10) - 0.45 * bell(q / 13)); } surface[i] = s; rows[at + 4 * i] = s; rows[at + 4 * i + 1] = 0; rows[at + 4 * i + 2] = 0; rows[at + 4 * i + 3] = 0; rows[4 * i + 1] = s; }
  ref.set([base, FULL + COVER, 1.6, 0], 4 * H); out.many = H; out.top = slabs.length; out.surface = surface; out.mean = surface.reduce((a, b) => a + b, 0) / N;
  /* ------------------------------------------------------------ the eye. When the ice breaks, it shakes for a moment, and so only what lies deep moves, never a digit */
  const bedLine = 452 + 108 * (1 - Math.exp(-high / 150)), S = high + COVER, quake = tale.presses.reduce((s, e) => s + BREAKS.reduce((q, [at, k]) => { const t = T - e.t0 - at * (e.t1 - e.t0); return q + (t > 0 && t < 1.2 ? k * Math.exp(-6 * t) * Math.sin(52 * t) : 0); }, 0), 0), eye = [46 * Math.sin(0.6 + high / 95) + 20 * quake, S + 0.42 * (bedLine - S) - 9 * quake]; Object.assign(out, { zTop: bedLine, eye, high });
  /* ------------------------------------------------------------ the crystals */
  for (const f of tale.flakes) {
    if (f.t0 > T || (f.gone && T >= f.gone.t1)) continue; const x = P.col(f.key), i = P.at(x), home = slabs.find((l) => l.items.includes(f)); let z, frozen = 0, melt = 0, y = 7, sky = 0, turn = 0.5236 + 0.21 * (((f.id * 37) % 11) / 11 - 0.5), lean = 0, X_ = x, R = RADIUS;
    if (!home) {
      const u = (T - f.t0) / (f.t1 - f.t0), seat = below[i] + SEAT; z = seat;
      if (u < 1) { const a = 0.84, v = 2 / (1 + a), s = u < a ? v * u : 1 - (v * (1 - u) * (1 - u)) / (2 * (1 - a)), from = out.zTop + 44, p = f.id * 2.4 + u * (5.2 + (f.id % 3)), w = (1 - u) ** 1.3; z = mix(from, seat, s); X_ = x + 27 * Math.sin(p) * w; turn += (0.9 * Math.sin(p * 0.7 + 1) + 0.5) * w; lean = 0.75 * Math.cos(p * 1.1) * w; y = mix(-60, 7, s); sky = soft((z - surface[i] + 18) / 34); }
      R = mix(RADIUS + 6, RADIUS + 3, soft(u));
    } else if (home.press && !home.into) { z = home.low[i] + ROW; frozen = 1; y = 15; }
    else {
      const e = home.into, half = (home.low[i] + home.top[i]) / 2, fr = home.frost; frozen = fr ? soft((T - fr.t0 - Math.abs(x - P.col(fr.from)) / 1150) / 0.55) : 1; z = mix(home.low[i] + SEAT, half, frozen); y = mix(7, 13, frozen); R = mix(RADIUS + 3, RADIUS, frozen); if (home.press) z = home.low[i] + ROW * ((home.top[i] - home.low[i]) / THICK);
      if (e) { const p = (T - e.t0 - lag(e, x)) / (e.t1 - e.t0 - late(e)), go = heavy((p - 0.16) / 0.68), goal = bed[i] + ROW; if (f.gone) { z = mix(z, goal - 4, go * 0.5); melt = soft((p - 0.45) / 0.27); } else { z = mix(z, goal, go); y = 13 + 2 * go; } }
    }
    let found = 0; for (const d of f.lit) found = Math.max(found, soft((T - d.te + 0.08) / 0.42) * (1 - soft((T - d.off) / 0.4)));
    const fresh = 1 - soft((T - f.old + 0.15) / 0.75); if (f.t0 <= T) out.crystals.push({ f, x: X_, z, y, R: R * (1 + 0.26 * found), turn, lean, kind: (f.id * 3 + 1) % 4, frozen, fresh, found, melt, sky });
    if (found > 0.01) out.lamps.push({ x, z, y: y + 6, power: 430 * found, tint: G.c.ok, take: 0.012 });
  }
  out.crystals.sort((a, b) => b.y - a.y || a.fresh - b.fresh);
  /* ------------------------------------------------------------ the drill and its holes */
  const end = (d) => { const i = P.at(P.col(d.key)); if (!d.found) return bed[i] - 1; const c = out.crystals.find((q) => q.f === d.found); return (c ? c.z : ROW) + RADIUS * 1.02 + 4; };
  const top = (d) => surface[P.at(P.col(d.key))], list = tale.drills.filter((d) => d.t0 <= T), d = list[list.length - 1];
  if (d) {
    const x = P.col(d.key), S0 = top(d), goal = end(d), prev = list[list.length - 2]; let X_ = x, z = S0 + 46, spin = 0, power = 1;
    if (T < d.tm) { const u = (T - d.t0) / (d.tm - d.t0); if (prev && !prev.away) { const up = soft(u / 0.55), a = end(prev); z = mix(a, Math.max(top(prev), S0) + 46, up); X_ = mix(P.col(prev.key), x, heavy((u - 0.36) / 0.64)); z = mix(z, S0 + 46, soft((u - 0.6) / 0.4)); } else { z = mix(out.zTop + 30, S0 + 46, 1 - (1 - u) ** 2.2); power = soft(u * 2); } }
    else if (T < d.tc) z = mix(S0 + 46, S0 + 2, soft((T - d.tm) / (d.tc - d.tm)) ** 1.2);
    else { const u = clamp((T - d.tc) / (d.te - d.tc)); z = mix(S0 + 2, goal, mix(u, soft(u), 0.55)); }
    const ramp = (t, a, r) => { const s = clamp((t - a) / r); return t <= a ? 0 : r * (s * s * s - (s * s * s * s) / 2) + Math.max(0, t - a - r); }; spin = 4.6 * (ramp(T, d.tm - 0.1, 0.35) - ramp(T, d.te - 0.02, 0.4));
    if (d.away && T > d.off) { const u = soft((T - d.off) / 1.05); z = mix(goal, out.zTop + 40, u ** 1.5); power = 1 - soft((T - d.off) / 0.5); }
    // the white light goes out, and then the green or the red one comes. So there's never a colour between them
    const done = soft((T - d.te + 0.06) / 0.36), here = done >= 0.5, tint = here ? (d.found ? G.c.ok : G.c.bad) : [0.62, 0.90, 1.0]; power *= Math.abs(2 * done - 1) ** 0.8; if (z < out.zTop + 38) out.drill = { x: X_, z, spin, tint, power: power * (here ? (d.found ? 2.2 : 3.4) : 2.6) };
    const inside = z < S0; out.lamps.unshift({ x: X_, z: z + 9, y: 15, power: power * (here ? (d.found ? 160 : 640) : inside ? 420 : 210), tint, take: here ? (d.found ? 0.012 : 0.052) : 0.010 });
    if (T > d.tc && T < d.te + 1.2) out.dust = [T, d.tc, d.te, S0, x];
  }
  for (const q of list) { if (T <= q.tc) continue; const live = q === d && T < q.te; const o = open(q, T); if (o > 0.004) out.holes.push({ x: P.col(q.key), z: live ? out.drill.z : end(q), open: o }); }
  /* ------------------------------------------------------------ the scale, the light */
  marks.fill(0); for (const f of tale.flakes) if (T > f.t0 && T < f.t1 + 1) marks[f.key] = Math.max(marks[f.key], soft((T - f.t0) / 0.3) * (1 - soft((T - f.t1 - 0.2) / 0.5))); for (const q of list) marks[q.key] = Math.max(marks[q.key], soft((T - q.t0) / 0.3) * (1 - soft((T - q.off) / 0.3)));
  const pr = tale.presses.filter((e) => e.t0 <= T), e = pr[pr.length - 1], ice = e ? soft((T - e.t0 - 0.9) / (e.t1 - e.t0 - 0.9)) : 0, p = e ? (T - e.t0) / (e.t1 - e.t0) : 0; out.ice = pr.length > 1 ? 1 : ice; out.inner = mix(0.55, 1, out.ice) * (1 + 0.55 * bell((p - 0.72) / 0.2)); out.snap = e ? BREAKS.reduce((s, [at, k]) => { const t = (p - at) * (e.t1 - e.t0); return s + (t > -0.05 && t < 1.2 ? k * soft((t + 0.05) / 0.06) * Math.exp(-4.2 * Math.max(0, t)) : 0); }, 0) : 0;
  /* the snow on top drops with the layers, and powder flies up at the edge */
  out.puff = e ? [soft((p - 0.24) / 0.24) * (1 - soft((p - 0.62) / 0.5)), T - e.t0] : [0, 0];
  return out;
}
/* A hole stays open until new snow closes it. */
const open = (d, T) => 1 - soft((T - (d.heal ?? Infinity)) / 0.9);
