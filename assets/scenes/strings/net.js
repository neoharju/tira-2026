/* The net as a mechanical model, without any drawing. Lengths are in the unit of the weights, so a node that hangs d units below the held
   node has the distance d.
     The five heavy balls hang on ropes: a rope is a distance between two balls that can't get longer.
     Each string is a chain of points between its two balls. The balls don't feel the weight of the strings, so their heights are exact at rest.
   Both parts are position based dynamics with 600 small steps in a second. The chain solves all its links at once (a tridiagonal system). */
"use strict";
const Net = (() => {
  const EDGES = [[0, 1, 8], [0, 2, 1], [1, 4, 5], [2, 1, 4], [2, 3, 2], [3, 1, 1], [3, 4, 3]], N = 5, M = EDGES.length;
  const BALL = 0.34, CORD = 0.047, GRAVITY = 32, STEP = 1 / 600, TOP = 7.75, TURN = 0.24;
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;

  /* Dijkstra's algorithm from one node: the distance of each node, the string on which it hangs, the node above it, and the order. */
  function dijkstra(from) {
    const dist = Array(N).fill(Infinity), by = Array(N).fill(-1), up = Array(N).fill(-1), order = [], left = new Set(dist.keys()); dist[from] = 0;
    while (left.size) {
      let v = -1; for (const u of left) if (v < 0 || dist[u] < dist[v]) v = u; left.delete(v); order.push(v);
      EDGES.forEach(([a, b, w], e) => { for (const [x, y] of [[a, b], [b, a]]) if (x === v && dist[v] + w < dist[y]) { dist[y] = dist[v] + w; by[y] = e; up[y] = v; } });
    }
    return { from, dist, by, up, order };
  }
  const PATHS = Array.from({ length: N }, (_, v) => dijkstra(v)), TIGHT = EDGES.map((_, e) => PATHS.some((p) => p.by.includes(e)));

  /* Under one point everything would hang on one vertical line. So each string that can be tight leans to one side, by LEAN for each unit of its
     weight, and it's longer by exactly so much that the ball at its end still hangs one weight lower. A loose string is as long as its weight. */
  const LEAN = [0, 0.46, 0, 0, 0.56, 0.48, 0.27], LENGTH = EDGES.map(([, , w], e) => w * Math.hypot(1, TIGHT[e] ? LEAN[e] : 0));

  /* A hanging chain of the length L between a and b (x and y), as n + 1 points with the same distance along the chain. */
  function chain(a, b, L, n) {
    const flip = a[0] > b[0], [p, q] = flip ? [b, a] : [a, b], h = Math.max(0.02, q[0] - p[0]), v = q[1] - p[1], D = Math.hypot(h, v), out = []; let k;
    if (L <= D * 1.0005) for (let i = 0; i <= n; i++) out.push([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]);
    else {
      const want = Math.sqrt(L * L - v * v) / h; let lo = 1e-4, hi = 60; for (let i = 0; i < 60; i++) { k = (lo + hi) / 2; if (Math.sinh(k) / k < want) lo = k; else hi = k; }
      const c = h / 2 / k, m = (p[0] + q[0]) / 2 - c * Math.asinh(v / Math.sqrt(L * L - v * v)), s0 = Math.sinh((p[0] - m) / c), y0 = p[1] - c * Math.cosh((p[0] - m) / c);
      for (let i = 0; i <= n; i++) { const u = Math.asinh(s0 + (L * i) / n / c); out.push([m + c * u, y0 + c * Math.cosh(u)]); } if (flip) out.reverse();
    }
    return out;
  }

  /* The places under a held node: x to the side, z to the viewer. The rule: try all ways in which the tight strings can lean to the left or to the
     right (the shortest ones also half to the viewer), and take the one with the fewest crossings of strings, of strings with balls, and of strings
     with the lines to the ruler, which stands on the left. */
  const MIDDLE = -0.55, places = [];
  const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  function hang(root) {
    if (places[root]) return places[root]; const { dist, by, up, order } = PATHS[root], ways = order.slice(1).map((v) => (EDGES[by[v]][2] < 2 ? [-1, 1, -0.5, 0.5] : [-1, 1])), all = ways.reduce((n, w) => n * w.length, 1); let best = null;
    for (let way = 0; way < all; way++) {
      const x = Array(N).fill(0), z = Array(N).fill(0); let k = way, cost = 0;
      order.slice(1).forEach((v, i) => { const c = ways[i][k % ways[i].length], w = EDGES[by[v]][2] * LEAN[by[v]]; k = Math.floor(k / ways[i].length); x[v] = x[up[v]] + c * w; z[v] = z[up[v]] + Math.sqrt(1 - c * c) * w; if (c * c < 1) cost += 4; });
      const at = x.map((q, v) => [q, -dist[v]]), lines = EDGES.map(([a, b], e) => chain(at[a], at[b], LENGTH[e], 20)), left = Math.min(...x) - 1;
      for (let e = 0; e < M; e++) {
        const [a, b] = EDGES[e];
        for (let f = 0; f < e; f++) for (let i = 1; i < 19; i++) for (let j = 1; j < 19; j++) if (cross(lines[e][i], lines[e][i + 1], lines[f][j], lines[f][j + 1])) cost += 10;
        for (let v = 0; v < N; v++) if (v !== a && v !== b) { let d = 9; lines[e].forEach((p, i) => { d = Math.min(d, Math.hypot(p[0] - at[v][0], p[1] - at[v][1], 0.7 * (lerp(z[a], z[b], i / 20) - z[v]))); }); cost += 100 * Math.max(0, 0.42 - d) + 6 * Math.max(0, 0.6 - d); }
        for (let v = 0; v < N; v++) if (v !== root) for (let i = 1; i < 19; i++) if (cross(lines[e][i], lines[e][i + 1], [left, at[v][1]], [at[v][0] - BALL, at[v][1]])) cost += 2;
      }
      for (let u = 0; u < N; u++) for (let v = 0; v < u; v++) cost += 100 * Math.max(0, 0.7 - Math.hypot(x[u] - x[v], dist[u] - dist[v]));
      cost += 0.3 * (Math.max(...x) - Math.min(...x)); if (!best || cost < best.cost - 1e-9) best = { cost, x, z };
    }
    const c = MIDDLE - (Math.max(...best.x) + Math.min(...best.x)) / 2; return (places[root] = { x: best.x.map((q) => q + c), z: best.z, cost: best.cost });
  }

  /* The net on the table: the places of the balls, and for each string the points that it goes through (x to the right, z to the viewer).
     The bend of each curve is chosen so that the string has exactly its length. */
  const TABLES = {
    wide: { balls: [[1.24, -1.24], [-0.47, 0.87], [0.3, -0.73], [-1.42, 0.34], [-2.5, -1.5]],
      curves: [[[2.9, -1.05], [3.4, 0.7], [1.9, 1.9], [0.35, 1.6]], [[0.7, -1.05]], [[-1.2, 1.95], [-2.5, 1.75], [-2.9, 0.0]], [[1.3, 0.05], [0.7, 0.95]], [[-0.6, -0.75]], [[-1.0, 0.85]], [[-2.01, 0.44], [-2.25, -0.28], [-2.06, -1.07]]] },
    tall: { balls: [[1.17, -1.73], [-0.36, 0.66], [0.4, -1.0], [-1.15, -0.05], [-2.15, -2.1]],
      curves: [[[2.45, -1.05], [2.6, 0.9], [1.6, 2.6], [0.1, 2.15]], [[0.7, -1.45]], [[-1.2, 1.8], [-2.45, 1.35], [-2.75, -0.5]], [[1.3, -0.1], [0.9, 1.05]], [[-0.4, -0.8]], [[-0.95, 0.4]], [[-2.0, -0.32], [-1.84, -0.92], [-1.45, -1.89]]] },
  };
  const spline = (p, k, t) => { const g = (i) => p[Math.max(0, Math.min(p.length - 1, i))], a = g(k - 1), b = g(k), c = g(k + 1), d = g(k + 2); return [0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)); };
  const SIZE = EDGES.map((_, e) => Math.max(12, Math.round(LENGTH[e] / 0.19))), FIRST = []; let POINTS = 0; for (const n of SIZE) { FIRST.push(POINTS); POINTS += n + 1; }
  const low = (s) => lerp(BALL, CORD, ease(0.05, 0.75, s));     // the height of a string on the table, s units away from the middle of its ball
  function lay(name) {
    const { balls, curves } = TABLES[name], X = new Float64Array(3 * POINTS);
    EDGES.forEach(([a, b], e) => {
      const A = balls[a], B = balls[b], n = SIZE[e], L = LENGTH[e], C = curves[e]; let best = null, lo = 0, hi = 3;
      const along = (q) => { const p = [A, ...C.map((c, i) => { const t = (i + 1) / (C.length + 1), m = [lerp(A[0], B[0], t), lerp(A[1], B[1], t)]; return [lerp(m[0], c[0], q), lerp(m[1], c[1], q)]; }), B], out = [A]; for (let k = 0; k < p.length - 1; k++) for (let i = 1; i <= 40; i++) out.push(spline(p, k, i / 40)); return out; };
      const measured = (p) => { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return s; };
      for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2, p = along(q), s = measured(p); if (s[s.length - 1] < L * 0.995) lo = q; else hi = q; best = [p, s]; }
      const [p, s] = best, all = s[s.length - 1]; for (let i = 0, k = 0; i <= n; i++) { const want = (all * i) / n; while (k < s.length - 2 && s[k + 1] < want) k++; const t = (want - s[k]) / Math.max(1e-9, s[k + 1] - s[k]), o = 3 * (FIRST[e] + i); X[o] = lerp(p[k][0], p[k + 1][0], t); X[o + 1] = low(Math.min(want, all - want)); X[o + 2] = lerp(p[k][1], p[k + 1][1], t); }
    });
    return { balls, X };
  }

  const RESTED = new Map();

  /* ------------------------------------------------------------------------------------------------------------- the simulation */
  function create(name) {
    const P = new Float64Array(3 * N), Q = new Float64Array(3 * N), V = new Float64Array(3 * N), X = new Float64Array(3 * POINTS), Y = new Float64Array(3 * POINTS), U = new Float64Array(3 * POINTS);
    const big = Math.max(...SIZE) + 2, D = new Float64Array(3 * big), dia = new Float64Array(big), off = new Float64Array(big), rhs = new Float64Array(big), B = new Float64Array(3 * (big + 1)), side = new Float64Array(N), deep = new Float64Array(N), load = new Float64Array(N), touch = new Uint8Array(POINTS);
    let table = lay(name), rest = 0, since = 0, place = table.X, led = false;     // place: where the strings lie on the table. led: they're led to it, also when the hand is high
    /* root: the held node. free: the viewer plays, so nothing is guided on the table. hand: how the held node moves. */
    const net = { P, V, X, root: 0, free: false, table: name, hand: null, still: true, speed: 0, time: 0 };
    const column = (h) => { if (net.free || net.root) return [hang(net.root).x[net.root], 0]; const t = ease(0, 1.05, h), T = table.balls[0]; return [lerp(T[0], hang(0).x[0], t), lerp(T[1], 0, t)]; };

    /* The hand: lift(h) brings the held node to the height h with the smoothest curve that starts with the present speed, and follow(x, y) goes
       to the pointer. */
    net.lift = (h, seconds, where = null) => {      // where: the points of a net that is at rest at this height, for the way down
      place = where || table.X; led = !!where;
      const o = 3 * net.root, now = P[o + 1] - BALL, c = column(now), T = Math.max(0.05, seconds); net.still = false; since = rest = 0;
      net.hand = { kind: "lift", from: now, to: h, v: V[o + 1] * T, t: 0, T, dx: P[o] - c[0], dz: P[o + 2] - c[1], sx: V[o], sz: V[o + 2] };
    };
    net.follow = (x, y) => { net.still = false; since = rest = 0; if (net.hand && net.hand.kind === "follow") { net.hand.x = x; net.hand.y = y; } else net.hand = { kind: "follow", x, y }; };
    net.take = (v) => { if (v !== net.root) { net.root = v; net.hand = null; net.still = false; since = rest = 0; } };
    function lead(h) {
      const o = 3 * net.root, a = net.hand; if (!a) return [P[o], P[o + 1], P[o + 2]];
      if (a.kind === "follow") {      // a critically damped spring to the pointer, not faster than a careful hand
        const w = 15, r = [0, 0, 0]; [a.x, a.y, 0].forEach((to, i) => { let s = V[o + i] + h * (w * w * (to - P[o + i]) - 2 * w * V[o + i]); s = Math.max(-16, Math.min(16, s)); r[i] = P[o + i] + h * s; }); r[1] = Math.max(BALL, r[1]); return r;
      }
      a.t += h; const t = Math.min(1, a.t / a.T), t3 = t * t * t, d = a.to - a.from, y = a.from + a.v * t + (10 * d - 6 * a.v) * t3 + (8 * a.v - 15 * d) * t3 * t + (6 * d - 3 * a.v) * t3 * t * t, c = column(y), k = 1 - (10 - 15 * t + 6 * t * t) * t3;
      const j = a.t * Math.exp(-6 * a.t) * k; return [c[0] + a.dx * k + a.sx * j, Math.max(0, y) + BALL, c[1] + a.dz * k + a.sz * j];
    }
    net.height = () => P[3 * net.root + 1] - BALL;
    net.hangs = (v) => P[3 * v + 1] > BALL + 0.012;
    net.gap = (e) => { const [a, b] = EDGES[e]; return LENGTH[e] - Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]); };

    /* One link of rope: if it's too long, both balls move, but the held one doesn't. sign 1: not longer than L, -1: not shorter */
    function link(a, b, L, sign) {
      const i = 3 * a, j = 3 * b, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], d = Math.hypot(x, y, z) || 1e-9, c = (d - L) * sign; if (c <= 0) return;
      const wa = a === net.root ? 0 : 1, wb = b === net.root ? 0 : 1, s = (d - L) / d / (wa + wb); P[i] += x * s * wa; P[i + 1] += y * s * wa; P[i + 2] += z * s * wa; P[j] -= x * s * wb; P[j + 1] -= y * s * wb; P[j + 2] -= z * s * wb;
    }
    function balls(h, calm) {
      const r = net.root, { dist, by, up, order } = PATHS[r], H = hang(r), high = net.height(); Q.set(P); const lead0 = lead(h);
      /* The force that keeps each ball at its sideways place: exactly what the leaning strings pull at it. Then the place is where it rests. */
      side.fill(0); deep.fill(0); load.fill(0);
      for (let i = N - 1; i > 0; i--) { const v = order[i], e = by[v]; load[v] += GRAVITY; load[v] *= Math.max(ease(0, 0.05, P[3 * v + 1] - BALL), net.free || r ? 0 : ease(dist[v] - 0.06, dist[v], high)); const w = EDGES[e][2], s = (H.x[v] - H.x[up[v]]) / w * load[v], t = (H.z[v] - H.z[up[v]]) / w * load[v]; side[v] += s; side[up[v]] -= s; deep[v] += t; deep[up[v]] -= t; load[up[v]] += load[v]; }
      for (let v = 0; v < N; v++) {
        const o = 3 * v; if (v === r) continue; const up1 = P[o + 1] - BALL, air = ease(0, 0.05, up1); let ax = 0, az = 0, k = 1.2 + calm;
        ax += air * (side[v] - 1.4 * (P[o] - H.x[v])); az += air * (deep[v] - 2.2 * (P[o + 2] - H.z[v]));
        if (air < 1 && !net.free && !r) { const w = EDGES[by[v]][2], b = ease(dist[v] - 0.15 - 0.47 * w, dist[v] - 0.26, high), T = table.balls[v]; ax -= (1 - air) * 150 * (P[o] - lerp(T[0], H.x[v], b)); az -= (1 - air) * 150 * (P[o + 2] - lerp(T[1], H.z[v], b)); k += (1 - air) * 24; }
        V[o] = (V[o] + h * ax) * (1 - k * h); V[o + 1] = (V[o + 1] - h * GRAVITY) * (1 - (1.2 + calm) * h); V[o + 2] = (V[o + 2] + h * az) * (1 - k * h);
        for (let i = 0; i < 3; i++) P[o + i] += h * V[o + i];
      }
      P[3 * r] = lead0[0]; P[3 * r + 1] = lead0[1]; P[3 * r + 2] = lead0[2];
      for (let k = 0; k < 7; k++) {
        for (let i = 1; i < N; i++) { const v = order[i], e = by[v]; link(up[v], v, LENGTH[e], 1); }
        for (let e = 0; e < M; e++) if (!TIGHT[e]) link(EDGES[e][0], EDGES[e][1], LENGTH[e], 1);
        for (let a = 0; a < N; a++) for (let b = 0; b < a; b++) link(a, b, 2 * BALL + 0.02, -1);
        for (let v = 0; v < N; v++) if (v !== r && P[3 * v + 1] < BALL) P[3 * v + 1] = BALL;
      }
      let most = 0;
      for (let v = 0; v < N; v++) {
        const o = 3 * v; let s = 0; for (let i = 0; i < 3; i++) { V[o + i] = Math.max(-45, Math.min(45, (P[o + i] - Q[o + i]) / h)); s += V[o + i] ** 2; } s = Math.sqrt(s); most = Math.max(most, s);
        if (net.free && v !== r && P[o + 1] < BALL + 1e-4) { const t = Math.hypot(V[o], V[o + 2]), f = t > 0 ? Math.max(0, 1 - (0.45 * GRAVITY * h) / t) : 0; V[o] *= f; V[o + 2] *= f; }
      }
      return most;
    }

    /* All links of one string at once: how far each of them has to pull, from the first to the last and back. */
    function pull(a, n, L) {
      for (let j = 0; j < n; j++) {
        const o = 3 * (a + j), k = 3 * j, x = X[o + 3] - X[o], y = X[o + 4] - X[o + 1], z = X[o + 5] - X[o + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-9; D[k] = x / d; D[k + 1] = y / d; D[k + 2] = z / d;
        let m = (j ? 1 : 0) + (j < n - 1 ? 1 : 0) + 0.004, q = L - d; if (j) { const c = -(D[k] * D[k - 3] + D[k + 1] * D[k - 2] + D[k + 2] * D[k - 1]); off[j] = c; m -= (c * c) / dia[j - 1]; q -= (c * rhs[j - 1]) / dia[j - 1]; } dia[j] = m; rhs[j] = q;
      }
      for (let j = n - 1; j >= 0; j--) { if (j < n - 1) rhs[j] -= off[j + 1] * rhs[j + 1]; rhs[j] /= dia[j]; }
      for (let i = 1; i < n; i++) { const o = 3 * (a + i), k = 3 * i, s = rhs[i - 1], t = rhs[i]; X[o] += D[k - 3] * s - D[k] * t; X[o + 1] += D[k - 2] * s - D[k + 1] * t; X[o + 2] += D[k - 1] * s - D[k + 2] * t; }
    }
    /* A string doesn't go through the table, and not through a ball. Its own balls hold it in their middle. */
    function keepOut(a, n, L, e) {
      const inside = Math.ceil((BALL * 1.6) / L);
      for (let i = 1; i < n; i++) {
        const o = 3 * (a + i); if (X[o + 1] < CORD) { X[o + 1] = CORD; touch[a + i] = 1; }
        for (let v = 0; v < N; v++) { if ((v === EDGES[e][0] && i <= inside) || (v === EDGES[e][1] && n - i <= inside)) continue; const x = X[o] - P[3 * v], y = X[o + 1] - P[3 * v + 1], z = X[o + 2] - P[3 * v + 2], q = x * x + y * y + z * z, m = BALL + CORD; if (q < m * m) { const d = Math.sqrt(q) || 1e-9, s = (m - d) / d; X[o] += x * s; X[o + 1] += y * s; X[o + 2] += z * s; } }
      }
    }
    /* A cord can't be folded: each point keeps so much distance from the next but one that no turn has a smaller radius than TURN. */
    function unfold(a, n, L) {
      const least = 2 * L * Math.sqrt(1 - (L / (2 * TURN)) ** 2);
      for (let i = 1; i < n; i++) {
        const o = 3 * (a + i - 1), q = o + 6, x = X[q] - X[o], y = X[q + 1] - X[o + 1], z = X[q + 2] - X[o + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-9; if (d >= least) continue;
        const wa = i > 1 ? 1 : 0, wb = i < n - 1 ? 1 : 0, s = (0.5 * (least - d)) / d / (wa + wb || 1); X[o] -= x * s * wa; X[o + 1] -= y * s * wa; X[o + 2] -= z * s * wa; X[q] += x * s * wb; X[q + 1] += y * s * wb; X[q + 2] += z * s * wb;
      }
    }
    const PUSH = [-1.3, 0, 1.4, 0.8, 0, 0, 0], STIFF = 1.7;
    function strings(h, calm) {
      let most = 0; const guided = !net.free && !net.root, hold = led ? 13 : lerp(13, 2.5, ease(1.2, 3.6, net.height())), slow = 15 * Math.sqrt(hold / 13);     // the higher the hand is, the weaker the strings are pulled to their place
      for (let e = 0; e < M; e++) {
        const a = FIRST[e], n = SIZE[e], L = LENGTH[e] / n, stiff = STIFF / L ** 4, H = place, drag = Math.exp(-(1.7 + calm) * h);
        B.fill(0, 0, 3 * (n + 1)); for (let i = 1; i < n; i++) for (let k = 0; k < 3; k++) { const o = 3 * (a + i) + k; B[3 * i + k] = X[o - 3] - 2 * X[o] + X[o + 3]; }
        if (guided) for (let i = 1; i < n; i++) { const o = 3 * (a + i), down = 1 - ease(0.02, 0.10, X[o + 1] - CORD); if (down) { B[3 * i] -= down * (H[o - 3] - 2 * H[o] + H[o + 3]); B[3 * i + 2] -= down * (H[o - 1] - 2 * H[o + 2] + H[o + 5]); } }
        for (let i = 1; i < n; i++) {
          const o = 3 * (a + i), down = guided ? 1 - ease(0.02, 0.10, X[o + 1] - CORD) : 0; let ax = 0, ay = -GRAVITY, az = PUSH[e] * (1 - down); const b = 3 * i;
          ax -= stiff * (B[b - 3] - 2 * B[b] + B[b + 3]); ay -= stiff * (B[b - 2] - 2 * B[b + 1] + B[b + 4]); az -= stiff * (B[b - 1] - 2 * B[b + 2] + B[b + 5]);
          let c = drag;
          if (down) { let x = H[o] - X[o], z = H[o + 2] - X[o + 2]; const d = Math.hypot(x, z) || 1e-9, f = Math.min(60 * d, hold) / d * down; ax += x * f; az += z * f; c *= Math.exp(-slow * down * h); }
          U[o] = (U[o] + h * ax) * c; U[o + 1] = (U[o + 1] + h * ay) * drag; U[o + 2] = (U[o + 2] + h * az) * c;
        }
        /* Neighbours lose the difference of their speeds, so a string swings but doesn't tremble. */
        for (let i = 1; i < n; i++) for (let k = 0; k < 3; k++) { const o = 3 * (a + i) + k; B[3 * i + k] = U[o - 3] - 2 * U[o] + U[o + 3]; }
        for (let i = 1; i < n; i++) for (let k = 0; k < 3; k++) { const o = 3 * (a + i) + k; U[o] += 0.06 * B[3 * i + k]; Y[o] = X[o]; X[o] += h * U[o]; }
        const p = 3 * EDGES[e][0], q = 3 * EDGES[e][1], s = 3 * a, t = 3 * (a + n); for (let k = 0; k < 3; k++) { X[s + k] = P[p + k]; X[t + k] = P[q + k]; U[s + k] = V[p + k]; U[t + k] = V[q + k]; }
        touch.fill(0, a, a + n); pull(a, n, L); unfold(a, n, L); keepOut(a, n, L, e); pull(a, n, L); keepOut(a, n, L, e);
        for (let i = 1; i < n; i++) {
          const o = 3 * (a + i); let s2 = 0; for (let k = 0; k < 3; k++) { const u = Math.max(-60, Math.min(60, (X[o + k] - Y[o + k]) / h)); U[o + k] = u; s2 += u * u; } most = Math.max(most, s2);
          if (!guided && touch[a + i]) { const m = Math.hypot(U[o], U[o + 2]), f = m > 0 ? Math.max(0, 1 - (0.6 * GRAVITY * h) / m) : 0; U[o] *= f; U[o + 2] *= f; }
        }
      }
      return Math.sqrt(most);
    }

    /* run(dt): the time goes on by dt. The longer the hand has been still, the more the air brakes, so everything comes to rest. */
    let owed = 0;
    net.run = (dt, thick = 0) => {
      if (net.still) return false; owed += dt; let fastest = 0;
      while (owed >= STEP) {
        owed -= STEP; net.time += STEP; const a = net.hand, moves = a && (a.kind === "follow" ? Math.hypot(a.x - P[3 * net.root], a.y - P[3 * net.root + 1]) > 0.004 : a.t < a.T); since = moves ? 0 : since + STEP;
        const calm = thick + 1.6 * Math.max(0, since - 0.8) ** 1.5; fastest = Math.max(balls(STEP, calm), strings(STEP, calm)); rest = moves || fastest > 0.02 ? 0 : rest + STEP;
        if (rest > 0.12) { net.still = true; U.fill(0); V.fill(0); owed = 0; break; }
      }
      net.speed = fastest; return !net.still;
    };
    /* Everything on the table, at rest. */
    net.lay = (nameOfTable = net.table) => {
      net.table = nameOfTable; table = lay(nameOfTable); led = false; net.root = 0; net.free = false; net.hand = null; V.fill(0); table.balls.forEach(([x, z], v) => P.set([x, BALL, z], 3 * v)); EDGES.forEach(([a, b], e) => { table.X.set(P.subarray(3 * a, 3 * a + 3), 3 * FIRST[e]); table.X.set(P.subarray(3 * b, 3 * b + 3), 3 * (FIRST[e] + SIZE[e])); });
      /* The drawn curves aren't quite a state of rest, and the first step would turn the difference into speed. So the strings find their rest once: first without any speed, then with thick air. */
      if (!RESTED.has(nameOfTable)) { X.set(table.X); place = X.slice(); for (let i = 0; i < 1100; i++) { if (i < 80) U.fill(0); strings(STEP, 9); } RESTED.set(nameOfTable, X.slice()); }
      table.X.set(RESTED.get(nameOfTable)); place = table.X; X.set(table.X); U.fill(0); net.still = true; owed = 0;
    };
    /* Everything in the air under one node, as chains, so close to rest that a short run is enough. */
    net.hangUp = (root, h, free) => {
      const { x, z } = hang(root), { dist } = PATHS[root]; net.root = root; net.free = free; for (let v = 0; v < N; v++) P.set([x[v], BALL + h - dist[v], z[v]], 3 * v); V.fill(0); U.fill(0);
      EDGES.forEach(([a, b], e) => chain([P[3 * a], P[3 * a + 1]], [P[3 * b], P[3 * b + 1]], LENGTH[e], SIZE[e]).forEach(([px, py], i) => X.set([px, Math.max(CORD, py), lerp(z[a], z[b], i / SIZE[e]) + PUSH[e] * 0.9 * Math.sqrt(Math.max(0, CORD - py))], 3 * (FIRST[e] + i)))); net.hand = null; net.lift(h, 0.05);
    };
    net.settle = (longest = 6) => { const end = net.time + longest; while (!net.still && net.time < end) net.run(0.02, 1.2); net.still = true; U.fill(0); V.fill(0); };
    net.save = () => ({ P: P.slice(), X: X.slice(), root: net.root, free: net.free });
    net.load = (s) => { P.set(s.P); X.set(s.X); V.fill(0); U.fill(0); net.root = s.root; net.free = s.free; net.hand = null; net.still = true; owed = 0; };
    net.lay(); return net;
  }
  return { EDGES, N, M, BALL, CORD, TOP, LENGTH, LEAN, TIGHT, PATHS, SIZE, FIRST, POINTS, hang, chain, create, TABLES };
})();
