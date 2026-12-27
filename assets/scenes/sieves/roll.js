/* How the stones move. Each stone is a disc with a weight, seen from the front: it falls, bounces, rolls, hops from wire to wire, slips through a hole or gets stuck in it.
   machine.js says where each stone ends up, and here it gets there with fixed steps in time, so the same plan always gives the same paths. They're kept in a table (120 times a second),
   and the scene only looks them up. It runs in node too. */
"use strict";
if (typeof require !== "undefined" && typeof LIST === "undefined") Object.assign(globalThis, require("./stones.js"), require("./machine.js"));
const PULL = 15, TICK = 1 / 960, RATE = 120, BACK = -0.01;     // PULL: the weight. BACK: the back wall of the first sieve

/* In which lane of a sieve a stone rolls. A stone that's stuck sits in a lane near us, so its number stays free, and the others go past behind it */
const lanes = (p) => { const c = []; for (let y = -HALF + p / 2; y + p / 2 < HALF + 0.04; y += p) c.push(y); return c; }, nearest = (a, y) => a.reduce((m, c) => (Math.abs(c - y) < Math.abs(m - y) ? c : m));
const stuckLane = (p) => nearest(lanes(p), -0.22), fallLane = (p) => { const a = lanes(p).filter((c) => c !== stuckLane(p)); return a.length ? nearest(a, 0.12) : stuckLane(p); };
const restOf = (k, f, p = f.gap) => { const R = RADIUS[k] + f.wire; return Math.sqrt(Math.max(R * R - (p * p) / 4, 0)); };                         // how high the middle of a stuck stone is over the wires
const dipOf = (R, r, p) => Math.min(0.42 * (R + r - Math.sqrt(Math.max((R + r) ** 2 - (p * p) / 4, 0))), 0.05);                                      // how far a rolling stone sinks between two wires
const passLane = (k, f) => { const R = RADIUS[k], P = wide(f.pivot) / 2, s = R + P + 0.025, d = R + f.wire - dipOf(R, f.wire, f.gap) - restOf(LIST.indexOf(f.pivot), f); return Math.max(0.10, stuckLane(f.gap) + THIN * Math.sqrt(Math.max(s * s - d * d, 0))); };
const blend = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

/* The plan: m (from machine.js), long (seconds), leave[k] (when stone k may leave the shelf), enter[k] (when it rolls in from the right, or nothing if it lies there from the start),
   open(i, t): how far the wires of frame i are apart, drop[k]: when a stuck stone falls out, rowAt[k]: its place in the row on the ground, and
   settle: when they all roll there from the places where they came down.
   wait[i]: a heap waits on frame i. { at: where the ledge is, order: the stones, go: { stone: when it may go on }, shut: true if they wait on the wires themselves, y: their lane } */
function roll(plan) {
  const { m, long, leave, enter = [], open, wait = {}, drop = [], rowAt, settle = 1e9 } = plan, N = Math.ceil(long * RATE) + 1, F = m.frames, out = { n: N, long, x: [], y: [], z: [], t: [], marks: [] };
  const shelfZ = (x) => SHELF.up + (x - SHELF.x) * Math.tan(SHELF.lean), place = []; LIST.forEach((_, k) => { place[k] = k ? place[k - 1] + 2 * Math.sqrt(RADIUS[k] * RADIUS[k - 1]) + 0.02 : SHELF.x + stay(RADIUS[0]); });
  LIST.forEach((_, k) => {
    const R = RADIUS[k], X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), A = new Float32Array(N), flat = new Float32Array(N), legs = m.route[k], prev = k ? { x: out.x[k - 1], z: out.z[k - 1] } : null, marks = { legs: [] };
    const starts = enter[k] != null; let x = starts ? SHELF.x + SHELF.long + R : place[k], z = shelfZ(x) + R, y = 0, vx = starts ? -3.3 : 0, vz = 0, w = 0, a = 0;      // place, speed, how fast it turns, how far it's turned
    let mode = "shelf", leg = -1, soft = 1, still = false, stuck = false, slip = 0, i = 0, t = 0, laneY = 0;
    const toward = (now, goal, tau) => now + (goal - now) * (1 - Math.exp(-TICK / tau));
    const next = () => { leg++; stuck = still = false; mode = leg < legs.length ? "frame" : "ground"; marks.legs.push(t); };
    /* A hit from the direction (nx, nz): deep is how far the stone is inside, bounce how much of the speed comes back, grip how well it holds, so that sliding turns into rolling */
    const hit = (nx, nz, deep, bounce, grip) => { x += nx * deep; z += nz * deep; const v = vx * nx + vz * nz; if (v >= 0) return; const j = -(1 + (v < -0.7 ? bounce : 0)) * v; vx += nx * j; vz += nz * j; const s = vx * nz - vz * nx - w * R, g = Math.max(-grip * j, Math.min(grip * j, (-s * 2) / 7)); vx += nz * g; vz -= nx * g; w -= (g * 2.5) / R; };
    /* The stones that went before are in the way. The later one gives way, so each stone can be worked out on its own. It can only pass behind a stone that's stuck. Everywhere else two stones
       touch as soon as they would touch in the picture, so no number ever lies on another one (a stone farther back is a little higher in the picture) */
    const meet = () => { const f = t * RATE - i, n = Math.min(i + 1, N - 1); for (let j = 0; j < k; j++) { const S = R + RADIUS[j] + 0.006, xj = out.x[j][i] + (out.x[j][n] - out.x[j][i]) * f, zj = out.z[j][i] + (out.z[j][n] - out.z[j][i]) * f, fixed = t >= (out.marks[j].stuck ?? 1e9), dx = x - xj, dz = z - zj + (fixed ? 0 : (y - out.y[j][i]) * Math.tan(LOOK)); if (dx * dx + dz * dz >= S * S) continue; const dy = fixed ? (y - out.y[j][i]) / THIN : 0, e = S * S - dy * dy, d = Math.hypot(dx, dz) || 1; if (e <= d * d) continue;
      const nx = dx / d, nz = dz / d, deep = Math.min(Math.sqrt(e) - d, 0.004), v = (vx - (out.x[j][n] - out.x[j][i]) * RATE) * nx + (vz - (out.z[j][n] - out.z[j][i]) * RATE) * nz; x += nx * deep; z += nz * deep; if (v < 0) { vx -= 1.1 * v * nx; vz -= 1.1 * v * nz; } } };
    const near = (h, top) => (h < top + 0.05 ? 1 - Math.max(0, h - top) / 0.05 : 0);

    function shelf() {
      if (starts && t < enter[k]) return; const free = t >= leave[k], hold = SHELF.x + stay(R), px = prev ? prev.x[i] + (prev.x[Math.min(i + 1, N - 1)] - prev.x[i]) * (t * RATE - i) : -9;
      const S = prev ? R + RADIUS[k - 1] + 0.012 : 0, dz = prev ? prev.z[i] - z : 9, behind = Math.abs(dz) < S ? px + Math.sqrt(S * S - dz * dz) : -9, stop = Math.max(free ? -9 : hold, behind), room = x - stop, want = free ? -0.85 : -Math.min(3.3, Math.sqrt(Math.max(0, 9 * room)));
      vx = toward(vx, room > 0 ? want : 0, free ? 0.13 : 0.06); x += vx * TICK; if (x < stop) { x = stop; vx = vx < -0.3 ? -0.2 * vx : 0; } w = Math.abs(vx) < 1e-9 ? 0 : vx / R; a -= w * TICK; z = shelfZ(x) + R; vz = 0; soft = 1; if (x < SHELF.x) mode = "edge";
    }
    function edge() { const dx = x - SHELF.x, dz = z - SHELF.up, d = Math.hypot(dx, dz); if (d < R) hit(dx / d, dz / d, R - d, 0, 0.9); laneY = fallLane(F[0].gap) * 0.5; if (z < SHELF.up - 0.04) next(); }
    function frame() {
      const l = legs[leg], f = F[l.f], p = open(l.f, t), r = f.wire, top = R + r, W = wait[l.f], held = W && t < W.go[k], end = f.solid + f.long, last = leg === legs.length - 1;
      let s, h, vs, vh; const get = () => { const ox = x - f.x, oz = z - f.z; s = ox * LC - oz * LS; h = ox * LS + oz * LC; vs = vx * LC - vz * LS; vh = vx * LS + vz * LC; }, put = () => { x = f.x + s * LC + h * LS; z = f.z - s * LS + h * LC; vx = vs * LC + vh * LS; vz = -vs * LS + vh * LC; }, bump = (e, bounce, grip) => { const dx = s - e, d = Math.hypot(dx, h); if (d < top && d > 0) { put(); hit((dx * LC + h * LS) / d, (-dx * LS + h * LC) / d, top - d, bounce, grip); get(); } };
      get(); const on = () => s - f.solid, over = () => { bump(end, 0, 0.9); put(); if (s - end > 0.35 * R && h < top * 0.93) next(); };
      laneY = held || on() < -0.45 ? (W ? W.y : 0.05) : l.out === "stick" ? stuckLane(f.gap) : l.out === "fall" ? fallLane(f.gap) : passLane(k, f);
      if (leg && legs[leg - 1].out === "leave") { const g = F[legs[leg - 1].f], e = g.solid + g.long, dx = x - (g.x + e * LC), dz = z - (g.z - e * LS), d = Math.hypot(dx, dz), S = R + g.wire; if (d < S) { hit(dx / d, dz / d, S - d, 0, 0.2); get(); } }      // the end of the sieve that it came from is still behind it
      if (leg === 0 && x - R < BACK) { x = BACK + R; if (vx < 0) { vx *= -0.35; w *= 0.3; } get(); }
      if (held || (W && W.shut && l.out === "leave")) {
        if (!held && s > end) { soft = 0; over(); return; }
        /* it waits with its heap: on the sheet before the wires, or on the wires while they're still close together */
        let lim = held ? W.at - stay(R) : 1e9; const j = W.order.indexOf(k); if (j > 0) { const q = W.order[j - 1], qx = out.x[q][i] - f.x, qz = out.z[q][i] - f.z, qs = qx * LC - qz * LS, qh = qx * LS + qz * LC; if (qs < W.at && qh > 0 && qh < 1.1) lim = Math.min(lim, qs - 2 * Math.sqrt(R * RADIUS[q]) - 0.02); }
        if (h < top) { h = top; vh = vh < -0.8 ? -0.28 * vh : 0; } if (h < top + 0.03) { vs = toward(vs, held ? Math.min(1.6, Math.sqrt(6 * Math.max(0, lim - s))) : 1.05, held ? 0.10 : 0.16); w = toward(w, vs / R, 0.02); } if (s >= lim) { s = lim; vs = vs > 0.3 ? -0.15 * vs : 0; if (!vs) w = 0; } soft = near(h, top); put(); return;
      }
      if (l.out === "leave") {
        /* larger than the holes: it rolls over the wires and dips a little between them */
        if (s > end) { soft = 0; over(); return; } const q = on(), dip = q > 0 ? dipOf(R, r, p) : 0, u = (2 * Math.PI * q) / p, floor = top - dip * (0.5 - 0.5 * Math.cos(u)), up = ((-dip * Math.PI) / p) * Math.sin(u) * vs, fall = Math.max(0.05, f.z - end * LS - m.floor);
        const slow = last ? Math.min(2.2, Math.max(0.6, (m.column[k] - 0.05 - (f.x + end * LC)) / Math.sqrt((2 * fall) / PULL))) : 2.2, brake = last && s > end - 1.1, want = blend(2.25, slow, (s - end + 1.1) / 0.6);      // before its last fall it slows down, so it doesn't roll too far
        if (h < floor) { h = floor; if (vh < up - 0.8) { vh = up - 0.36 * (vh - up); vs += (want - vs) * 0.45; } else vh = Math.max(vh, up); } if (h < floor + (brake ? 0.12 : 0.05)) { vs = toward(vs, want, brake ? 0.10 : 0.16); w = toward(w, vs / R, 0.03); } soft = near(h, floor); put(); return;
      }
      const stick = l.out === "stick", left = (l.hole - 1) * p, mid = (l.hole - 0.5) * (W && W.shut ? f.gap : p); soft = 0;
      if (stick && !(W && W.shut) && on() < left - 0.02) {
        /* exactly as wide as the holes: it's too fast to sink in, and hops from one wire to the next */
        if (h < top && vh < 0) { const hard = vh < -1.2, q = on(); vs += (2.75 - vs) * (hard ? 0.55 : 0.35); if (q < -0.05) vh = hard ? -0.36 * vh : 0; else { const n = Math.max(Math.floor(q / p + 0.12) + 1, Math.round((q + Math.max(vs, 0.6) * 0.1) / p + 0.62)), T = Math.max(Math.min(n, l.hole - 1) * p - q, 0.10) / Math.max(vs, 0.8); vh = 0.5 * PULL * LC * Math.min(T, 0.27); } h = top; } if (on() < 0 && h < top + 0.02) vs = toward(vs, 2.75, 0.12); w = toward(w, vs / R, 0.05); put(); return;
      }
      if (on() < 0 && !stick) { if (h < top) { h = top; vh = vh < -0.8 ? -0.3 * vh : 0; } vs = toward(vs, 1.15, 0.14); w = toward(w, vs / R, 0.03); soft = near(h, top); put(); return; }
      /* at its hole: the wires on both sides are real now. A smaller stone slips through between them, and one that's exactly as wide stays */
      if (h < top + 0.03) { vs += (-(stick ? 90 : 46) * (on() - mid) - (stick ? 11 : 7) * vs) * TICK; w = toward(w, h < top * 0.85 ? 0 : vs / R, 0.05); put(); }
      const n0 = Math.floor(on() / p); for (const e of W && W.shut ? [n0 * p, (n0 + 1) * p] : [left, left + p]) bump(f.solid + e, stick ? 0.16 : 0.24, 0.12);
      if (!stick) { if (h < -top) next(); return; }
      const rest = restOf(k, f, p); if (h < rest) { h = rest; vh = Math.max(vh, 0); put(); }
      if (p > f.gap - 1e-4 && Math.abs(vs) < 0.06 && Math.abs(vh) < 0.06 && h - rest < 0.006 && Math.abs(on() - mid) < 0.006) { stuck = still = true; marks.stuck = t; s = f.solid + mid; h = rest; vs = vh = w = 0; put(); }
    }
    function out_() { const f = F[legs[leg].f]; if (t - slip < 0.12) { vz *= 0.94; vx = 0; } laneY = stuckLane(f.gap); w = 0; soft = 0; if (z < f.z - (x - f.x) * LT - 0.8 * R) next(); }
    function ground() {
      const goal = t < settle ? m.column[k] : rowAt[k], base = m.floor + R; laneY = 0; if (z < base) { z = base; if (vz < -0.7) vz *= -0.30; else vz = 0; marks.down ??= t; } soft = near(z, base);
      if (z > base + 0.03) { const l = legs[legs.length - 1], f = F[l.f], off = l.out === "leave"; if (marks.down == null && (!off || z < f.z - (f.solid + f.long) * LS - 0.15)) { const down = Math.sqrt(vz * vz + 2 * PULL * (z - base)), left = (vz + down) / PULL + (0.5 * down) / PULL; vx = toward(vx, Math.max(off ? 0.1 : -9, (goal - x) / Math.max(left, 0.06)), 0.08); } return; }      // it flies so that it's at its place when it has bounced once
      vx += (-42 * (x - goal) - 11.5 * vx) * TICK; w = toward(w, vx / R, 0.03);
      if (Math.abs(vx) < 0.012 && Math.abs(x - goal) < 0.0025 && Math.abs(vz) < 0.05) { x = goal; z = base; vx = vz = w = 0; still = true; soft = 1; marks.end ??= t; }
    }
    for (i = 0; i < N; i++) {
      X[i] = x; Y[i] = y; Z[i] = z; A[i] = a; flat[i] = soft;
      for (let q = 0; q < 8; q++) {
        t = i / RATE + q * TICK; if (mode === "shelf") { shelf(); continue; } if (stuck && t >= (drop[k] ?? 1e9)) { stuck = still = false; mode = "out"; slip = t; } if (still && mode === "ground" && t >= settle && x !== rowAt[k]) still = false; if (still) { if (Math.abs(y - laneY) > 1e-5) y = toward(y, laneY, 0.085); continue; }
        vz -= PULL * TICK; x += vx * TICK; z += vz * TICK; a -= w * TICK; meet(); if (mode === "edge") edge(); else if (mode === "frame") frame(); else if (mode === "out") out_(); else ground(); y = toward(y, laneY, 0.085);
      }
    }
    /* A stone that sits in a hole shows its exact width, so the turning is counted back from there. On something flat it lies on its lowest point */
    const turn = marks.stuck != null ? A[Math.min(N - 1, Math.ceil(marks.stuck * RATE) + 1)] : 0, start = -turn + Math.PI * Math.ceil((turn - 0.4) / Math.PI); for (i = 0; i < N; i++) { A[i] += start; Z[i] += flat[i] * (low(k, A[i]) - R); }
    out.x.push(X); out.y.push(Y); out.z.push(Z); out.t.push(A); out.marks.push(marks);
  });
  return out;
}
/* The stone k at the time t: [x, y, z, how far it's turned] */
function where(path, k, t) { const u = Math.max(0, Math.min(path.n - 1.001, t * RATE)), i = Math.floor(u), f = u - i, g = (a) => a[k][i] + (a[k][i + 1] - a[k][i]) * f; return [g(path.x), g(path.y), g(path.z), g(path.t)]; }

if (typeof module !== "undefined") module.exports = { roll, where, RATE, stuckLane, fallLane, passLane, restOf, lanes, dipOf, BACK };
