/* Figures for chapters 19 and 20: A*, reduced costs, landmarks, the search from both ends, the Manhattan distance, and
   contraction hierarchies. The small graphs are the ones of the chapters, and their figures run the C++ code of the chapter
   step by step, with the same order for equal keys (the smaller distance first, then the smaller node), so their
   numbers are the numbers of the text. The large map is a generated city. The same algorithms run on it in the
   browser each time the reader moves an end of the route. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, Player, CodePanel, frame, reduced } = V;
  const { Board, Points, Lines, tools, rng, comma, plural, range, onView, facts } = V.kit;
  const TAU = 2 * Math.PI, far = (dx, dy) => Math.sqrt(dx * dx + dy * dy);
  const and = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

  /* ================================================================== graphs */
  // A binary heap of keys, as in the C++ code: the distance in the high part, the node in the low part.
  const LOW = 8192, nodeOf = (key) => key % LOW, distOf = (key) => Math.floor(key / LOW);
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    get top() { return this.a[0]; }
    push(d, v) {
      const a = this.a, key = d * LOW + v;
      let i = a.length;
      a.push(key);
      while (i > 0) { const p = (i - 1) >> 1; if (a[p] <= key) break; a[i] = a[p]; i = p; }
      a[i] = key;
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop(), n = a.length;
      if (!n) return top;
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && a[c + 1] < a[c]) c++; if (a[c] >= last) break; a[i] = a[c]; i = c; }
      a[i] = last;
      return top;
    }
    list() { return this.a.slice().sort((x, y) => x - y).map((k) => [distOf(k), nodeOf(k)]); }
  }
  // A graph in CSR form. The arc i goes from[i] -> to[i] and has the weight w[i].
  function csr(n, from, to, w) {
    const m = from.length, offset = new Int32Array(n + 1), target = new Int32Array(m), weight = new Int32Array(m);
    for (let i = 0; i < m; i++) offset[from[i] + 1]++;
    for (let u = 0; u < n; u++) offset[u + 1] += offset[u];
    const at = offset.slice();
    for (let i = 0; i < m; i++) { const j = at[from[i]]++; target[j] = to[i]; weight[j] = w[i]; }
    return { n, offset, target, weight };
  }
  // The graph of a small example: each road [a, b, w] can be used in both directions.
  const both = (n, roads) => csr(n, roads.flatMap(([a, b]) => [a, b]), roads.flatMap(([a, b]) => [b, a]), roads.flatMap(([, , w]) => [w, w]));
  const chain = (parent, v) => { const p = []; for (; v >= 0; v = parent[v]) p.push(v); return p; };
  const infinite = (n) => new Float64Array(n).fill(Infinity), nobody = (n) => new Int32Array(n).fill(-1);

  /* A* from s to t, and Dijkstra's algorithm if there is no h. With t = -1 the search goes everywhere.
     `order` has the settled nodes, and parent[0] is the search tree. */
  function astar(g, s, t, h) {
    const dist = infinite(g.n), parent = nobody(g.n), done = new Uint8Array(g.n), heap = new Heap(), order = [];
    dist[s] = 0;
    heap.push(h ? h(s) : 0, s);
    while (heap.size) {
      const u = nodeOf(heap.pop());
      if (done[u]) continue;
      done[u] = 1;
      order.push(u);
      if (u === t) break;
      for (let e = g.offset[u]; e < g.offset[u + 1]; e++) {
        const v = g.target[e], d = dist[u] + g.weight[e];
        if (d < dist[v]) { dist[v] = d; parent[v] = u; heap.push(d + (h ? h(v) : 0), v); }
      }
    }
    return { order, side: null, parent: [parent], dist, length: t < 0 ? 0 : dist[t], path: t >= 0 && dist[t] < Infinity ? chain(parent, t).reverse() : [] };
  }
  // Two searches that take turns, with the stopping rule of the chapter. `side` says which of them settled a node.
  function bidirectional(g, rev, s, t) {
    const G = [g, rev], dist = [infinite(g.n), infinite(g.n)], parent = [nobody(g.n), nobody(g.n)], heap = [new Heap(), new Heap()], order = [], side = [];
    dist[0][s] = dist[1][t] = 0;
    heap[0].push(0, s);
    heap[1].push(0, t);
    let mu = s === t ? 0 : Infinity, a = s, b = s;                    // the shortest route so far, and its arc in the middle
    for (let dir = 0; heap[0].size && heap[1].size; dir ^= 1) {
      if (distOf(heap[0].top) + distOf(heap[1].top) >= mu) break;
      const key = heap[dir].pop(), u = nodeOf(key), h = G[dir];
      if (distOf(key) !== dist[dir][u]) continue;
      order.push(u);
      side.push(dir);
      for (let e = h.offset[u]; e < h.offset[u + 1]; e++) {
        const v = h.target[e], d = dist[dir][u] + h.weight[e];
        if (d < dist[dir][v]) { dist[dir][v] = d; parent[dir][v] = u; heap[dir].push(d, v); }
        if (d + dist[1 - dir][v] < mu) { mu = d + dist[1 - dir][v]; a = dir ? v : u; b = dir ? u : v; }
      }
    }
    return { order, side, parent, length: mu, meet: a, path: mu === Infinity ? [] : a === b ? [s] : [...chain(parent[0], a).reverse(), ...chain(parent[1], b)] };
  }

  /* ---------------------------------------------- contraction hierarchies */
  /* The graph while its nodes are contracted. A witness search stops after 50 nodes. Then there can be a shortcut
     too many, but never a wrong one. In the parallel version, the searches skip all the nodes of the round. */
  class Contraction {
    constructor(g) {
      const n = (this.n = g.n), maps = () => Array.from({ length: n }, () => new Map());
      this.out = maps();                                              // out[u]: v -> [weight, middle node]
      this.in = maps();
      for (let u = 0; u < n; u++) for (let e = g.offset[u]; e < g.offset[u + 1]; e++) this.arc(u, g.target[e], g.weight[e], -1);
      this.gone = new Uint8Array(n);
      this.dist = infinite(n);
      this.seen = [];
      this.up = [[], [], []];                                         // the hierarchy: from, to, weight
      this.down = [[], [], []];
      this.middle = new Map();
      this.added = 0;
    }
    arc(u, v, w, mid) {
      const old = this.out[u].get(v);
      if (old && old[0] <= w) return false;
      const a = [w, mid];
      this.out[u].set(v, a);
      this.in[v].set(u, a);
      return true;
    }
    witness(u, v, limit, skip) {
      const { dist, seen, out } = this, heap = new Heap();
      for (const x of seen) dist[x] = Infinity;
      seen.length = 0;
      dist[u] = 0;
      seen.push(u);
      heap.push(0, u);
      for (let left = 50; heap.size && left; ) {
        const key = heap.pop(), d = distOf(key), x = nodeOf(key);
        if (d > dist[x]) continue;
        if (d > limit) break;
        left--;
        out[x].forEach((a, y) => {
          if (y === v || (skip && skip[y]) || d + a[0] >= dist[y]) return;
          if (dist[y] === Infinity) seen.push(y);
          dist[y] = d + a[0];
          heap.push(dist[y], y);
        });
      }
    }
    // The shortcuts [u, w, weight, v] that the graph needs when v goes away.
    shortcuts(v, skip) {
      const list = [], out = this.out[v];
      let most = 0;
      out.forEach((b) => { most = Math.max(most, b[0]); });
      this.in[v].forEach((a, u) => {
        this.witness(u, v, a[0] + most, skip);
        out.forEach((b, w) => { if (w !== u && this.dist[w] > a[0] + b[0]) list.push([u, w, a[0] + b[0], v]); });
      });
      return list;
    }
    // The arcs of v lead to nodes that go later, so they belong to the hierarchy.
    remove(v) {
      const put = (h, x, a) => { h[0].push(v); h[1].push(x); h[2].push(a[0]); };
      this.gone[v] = 1;
      this.out[v].forEach((a, x) => { put(this.up, x, a); this.middle.set(v * LOW + x, a[1]); this.in[x].delete(v); });
      this.in[v].forEach((a, x) => { put(this.down, x, a); this.middle.set(x * LOW + v, a[1]); this.out[x].delete(v); });
    }
    add(list) { for (const [u, w, d, v] of list) if (this.arc(u, w, d, v)) this.added++; }
    result() { return { up: csr(this.n, ...this.up), down: csr(this.n, ...this.down), middle: this.middle, added: this.added }; }
  }
  // Two searches that only go up. Each of them stops by itself, when its smallest key is not below mu.
  function upwards(H, s, t) {
    const G = [H.up, H.down], n = H.up.n, dist = [infinite(n), infinite(n)], parent = [nobody(n), nobody(n)], heap = [new Heap(), new Heap()], order = [], side = [];
    dist[0][s] = dist[1][t] = 0;
    heap[0].push(0, s);
    heap[1].push(0, t);
    let mu = Infinity, top = -1;
    for (let dir = 0; heap[0].size || heap[1].size; dir ^= 1) {
      const q = heap[dir], g = G[dir];
      if (!q.size) continue;
      if (distOf(q.top) >= mu) { q.a.length = 0; continue; }
      const key = q.pop(), u = nodeOf(key);
      if (distOf(key) !== dist[dir][u]) continue;
      order.push(u);
      side.push(dir);
      if (dist[0][u] + dist[1][u] < mu) { mu = dist[0][u] + dist[1][u]; top = u; }
      for (let e = g.offset[u]; e < g.offset[u + 1]; e++) { const v = g.target[e], d = dist[dir][u] + g.weight[e]; if (d < dist[dir][v]) { dist[dir][v] = d; parent[dir][v] = u; q.push(d, v); } }
    }
    const hops = top < 0 ? [] : [...chain(parent[0], top).reverse(), ...chain(parent[1], top).slice(1)], path = hops.slice(0, 1);
    const unpack = (a, b) => { const m = H.middle.get(a * LOW + b); if (m >= 0) { unpack(a, m); unpack(m, b); } else path.push(b); };
    for (let i = 0; i + 1 < hops.length; i++) unpack(hops[i], hops[i + 1]);
    return { order, side, parent, length: mu, meet: top, hops, path };
  }

  /* ================================================================== the city */
  /* A generated city: streets that bend a little, lakes, a river with a few bridges, avenues, and two highways. Its
     roads have two weights, their lengths and their travel times. A highway is 2.5 times faster than the fastest
     street. Only the part is kept where every node can reach every other node. */
  function makeCity({ GW, GH, seed, W = 640 }) {
    const { sin, cos, atan2, round, ceil, sign } = Math, rand = rng(seed), SP = W / (GW + 0.6), H = SP * (GH + 0.6), B = (SP * GW) / 40;
    const bendX = (x, y) => x + 0.55 * B * sin(TAU * (y / H) * 1.1 + 1.2 + (1.7 * x) / W) + 0.3 * B * sin(TAU * (y / H) * 2.3 + (4 * x) / W);
    const bendY = (x, y) => y + 0.6 * B * sin(TAU * (x / W) * 1.2 + 0.6) + 0.35 * B * sin(TAU * (x / W) * 2.6 + (3 * y) / H);
    const RW = SP * 0.95, river = (y) => W * (0.415 + 0.075 * sin(TAU * (y / H) * 0.62 + 0.4) + 0.018 * sin(TAU * (y / H) * 2.1));   // half its width, and its middle
    const lakes = [[0.2, 0.3, 0.105, 0.4], [0.71, 0.63, 0.1, 2.1], [0.62, 0.12, 0.05, 1.1], [0.1, 0.78, 0.045, 3]].map(([x, y, r, q]) => ({ x: x * W, y: y * H, big: r * W * 1.3, r: (a) => r * W * (1 + 0.17 * sin(2 * a + q) + 0.1 * sin(3 * a + 2 * q)) }));
    const wet = (x, y, more) => { for (const l of lakes) { const d = far(x - l.x, y - l.y); if (d < l.big + more && d < l.r(atan2(y - l.y, x - l.x)) + more) return true; } return false; };
    const HR = round(GH * 0.82), HC = round(GW * 0.83), LANE = 8, BRIDGES = [round(GH * 0.16), round(GH * 0.5)];
    const id = new Int32Array(GW * GH).fill(-1), xs = [], ys = [], bank = [];
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const fast = gy === HR || gx === HC, j = fast ? 0 : 0.5 * SP, px = (gx + 0.8) * SP + (rand() - 0.5) * j, py = (gy + 0.8) * SP + (rand() - 0.5) * j, x = bendX(px, py), y = bendY(px, py), side = x - river(y);
      if ((Math.abs(side) < RW && gx !== HC) || (!fast && wet(x, y, 0.35 * SP))) continue;
      id[gy * GW + gx] = xs.length;
      xs.push(x);
      ys.push(y);
      bank.push(sign(side));
    }
    // The arcs: from, to, length, travel time. The roads of the drawing: a, b, and 0 for a street, 1 for an avenue, 2 for a highway.
    const from = [], to = [], len = [], time = [], ra = [], rb = [], rk = [], n0 = xs.length;
    const arc = (a, b, l, t) => { from.push(a); to.push(b); len.push(l); time.push(t); };
    const road = (a, b, kind) => {
      const l = (far(xs[a] - xs[b], ys[a] - ys[b]) * 40) / SP, whole = Math.max(1, ceil(l)), slow = kind === 2 ? 0.4 : kind === 1 ? 0.62 + 0.1 * rand() : 1 + 0.6 * rand(), t = Math.max(1, round(l * slow)), one = rand();
      if (kind || one >= 0.05) arc(a, b, whole, t);                   // one street of ten has one direction
      if (kind || one < 0.05 || one >= 0.1) arc(b, a, whole, t);
      ra.push(a); rb.push(b); rk.push(kind);
    };
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const i = gy * GW + gx, a = id[i], east = gx + 1 < GW, south = gy + 1 < GH;
      if (a < 0) continue;
      const row = gy === HR ? 2 : gy % LANE === 3 ? 1 : 0, col = gx === HC ? 2 : gx % LANE === 4 ? 1 : 0;
      const right = east ? id[i + 1] : -1, below = south ? id[i + GW] : -1, across = east && south ? id[i + GW + 1] : -1, back = gx > 0 && south ? id[i + GW - 1] : -1;
      if (right >= 0 && bank[right] === bank[a]) { if (row || rand() < 0.88) road(a, right, row); }
      else if (right < 0 && bank[a] < 0 && xs[a] > river(ys[a]) - 3 * SP && (row === 2 || BRIDGES.includes(gy))) for (let q = gx + 2; q < GW; q++) if (id[gy * GW + q] >= 0) { road(a, id[gy * GW + q], row || 1); break; }
      if (below >= 0 && bank[below] === bank[a] && (col || rand() < 0.88)) road(a, below, col);
      if (across >= 0 && bank[across] === bank[a] && rand() < 0.12) road(a, across, 0);
      else if (back >= 0 && bank[back] === bank[a] && rand() < 0.07) road(a, back, 0);
    }
    // Keep the nodes that a central node can reach, and that can reach it.
    let centre = 0, best = Infinity;
    for (let i = 0; i < n0; i++) { const d = far(xs[i] - W * 0.6, ys[i] - H * 0.4); if (d < best) { best = d; centre = i; } }
    const reach = (g) => { const seen = new Uint8Array(n0), todo = [centre]; seen[centre] = 1; while (todo.length) { const u = todo.pop(); for (let e = g.offset[u]; e < g.offset[u + 1]; e++) { const v = g.target[e]; if (!seen[v]) { seen[v] = 1; todo.push(v); } } } return seen; };
    const there = reach(csr(n0, from, to, len)), home = reach(csr(n0, to, from, len)), name = nobody(n0), x = [], y = [];
    for (let i = 0; i < n0; i++) if (there[i] && home[i]) { name[i] = x.length; x.push(xs[i]); y.push(ys[i]); }
    const F = [], T = [], w = { len: [], time: [] }, roads = [];
    for (let i = 0; i < from.length; i++) { const a = name[from[i]], b = name[to[i]]; if (a >= 0 && b >= 0) { F.push(a); T.push(b); w.len.push(len[i]); w.time.push(time[i]); } }
    for (let i = 0; i < ra.length; i++) { const a = name[ra[i]], b = name[rb[i]]; if (a >= 0 && b >= 0) roads.push(a, b, rk[i]); }
    const C = { W, H, SP, n: x.length, x, y, roads, lakes, river, RW };
    for (const key of ["len", "time"]) {                              // two graphs with the same roads
      let c = Infinity;                                               // the largest c with c * straight line <= weight
      for (let i = 0; i < F.length; i++) c = Math.min(c, w[key][i] / far(x[F[i]] - x[T[i]], y[F[i]] - y[T[i]]));
      C[key] = { g: csr(C.n, F, T, w[key]), rev: csr(C.n, T, F, w[key]), c: c * (1 - 1e-9), marks: [] };
    }
    C.nearest = (px, py) => { let b = 0, d = Infinity; for (let i = 0; i < C.n; i++) { const dx = x[i] - px, dy = y[i] - py, q = dx * dx + dy * dy; if (q < d) { d = q; b = i; } } return b; };
    C.at = (px, py) => C.nearest(px * W, py * H);
    return C;
  }

  let CITY = null;
  const theCity = () => CITY || (CITY = makeCity({ GW: 72, GH: 45, seed: 7 }));
  // The straight-line bound of the chapter for the target t.
  const straight = (C, G, t) => (v) => Math.floor(G.c * far(C.x[v] - C.x[t], C.y[v] - C.y[t]));
  /* Farthest-point landmarks, as in the chapter. Each has its distances from and to all nodes, and `close`, the
     distance of each node to the nearest landmark so far. */
  function landmarks(C, G, k) {
    for (const list = G.marks; list.length < k; ) {
      const last = list[list.length - 1], start = last ? last.close : astar(G.g, C.at(0.5, 0.5), -1, null).dist;
      let v = 0;
      for (let i = 1; i < C.n; i++) if (start[i] > start[v]) v = i;
      const from = astar(G.g, v, -1, null).dist;
      list.push({ v, from, to: astar(G.rev, v, -1, null).dist, close: last ? start.map((d, i) => Math.min(d, from[i])) : from });
    }
    return G.marks.slice(0, k);
  }
  const triangle = (list, t) => (v) => { let h = 0; for (const l of list) h = Math.max(h, l.from[t] - l.from[v], l.to[v] - l.to[t]); return h; };

  /* The order in which the nodes of the city are contracted (travel times), two letters for each node. It comes from
     the rules of chapter 20: the smallest edge difference plus contracted neighbours is next, with lazy updates. To
     find it takes some seconds, and to use it takes only a part of one. */
  const ORDER = "gQgXbegVgtgvijJtLJjDpTDAE2FAFREbF4LDLxQHQkSVSfTRVPVfWJXkXzZ7a5bSbkcjdiekf-gJgdgfgliDiGiTihirizi7l3mKmSmwowozplCIEOIoJDK7MCSYV0ZWaLZdZuetewd6f_gHgKgNgPgcgngog1g0iFiXimjAkBkCkPkWkvmvm9nPo2pbpaAJAMASARAVAYAdAqAzA3A7BFBNBfBgBtCWCYCbCeCjCnCpCvCwCxC4DCDLDKDWETEUEWEZFPEfEhEjEsE4E8E-FJFXFZFhFjEuFpFwGQGTGcGeGmGnGsF7F6GzHKHVHoHyH3IrJiI9I-JKJRJVJXJcJeJkJlJoJpJvJwJzLFLMLWLbMPLmL7L_MHMNMRMkNaMyNpNONSNkNtN8ONOlO2PRPaPbPiP0QDQFQQQUQaQcQiQpQuQ8RvR1R5R-SNSPSXSdSuS8R3TCTkTmToT-UaUiVNVVVbVdVtVvV3V5WGWaW4XRXVXjXpXxX3X5YBYFYIYyZLZNZPZrZsZxZzZ4aVZgaZabZmbDbbbrbwb9cVctcudNdTdYd0d1eEeHeOeReTdgeVeZeneye2e4f7f8gEgSgYgagigqg3g5iIiJiSibifigioipi3i5i9i-jBkHjFjTiNjUjjj7kXknjhlIlKlumUmZmcmdmhlbmnmsmzm4nKmEnSnToGoMoloooqosorouo0o3o5o-pBpApDpFpEpNpPpXpdphpnAEAGAKATAXAsAwCGCFA_CJCNCaCdClCmC8DsEPEREVEYFOEeEkElExEwE1E5FVFeFnF9F_GkFzFyGoGpG0HJHRIEHcHzH_IqI2JEJPJTJdJfJgJnIwJqK1K3K4K5LBLCLRLTLUMILZLYLdLgLhMVLpKzMhMsMuM4M9NMNgNhN7OGOPOZQMOhO6O-O_P3PFPZPnPpPxQsP2P7P6P8QCQKPPQOQWQfQhQgRsR9SDSJSTSgSxSyS3S4TATITOTaTpTvTwT2U7U_VQVTVUV8WDWfWiWoWtW6W7XGXJXPXUXhXoXnXrXuXtXsYQXZY2ZSZUZYZ9aFaQagaobyb8cBcEcLcdckcldPeCdbdmdndveAeFegehejfAfSgGgUgjgrgwgyg2h6iAiBiRiQidisiviwi1jLjYjdjnjvkJkOkrktlBlQlclml-mAmHmemflZmklemomym5nMnYn0oIomonovo9pKpLpUpWpjAAACAIBLALAOAaAbAfAgAiAhAjAuAyA0A5A8A9CDBBBABCBDBHBSBTCZBVBdBlB1C6AvB6B_DECACSCVChCgCoCrCsCzC1DDB9DGDVDxDyELEMEQEcFSGDEdEnEmEoEpErEqFfE6E7FCFGFMFrF3F5GAGFGNFcGOFdGZGfGuHhGvG4G5G7G8G9HCHGHHHOHUHXHbHiHjIUHnHpHrHqH4H5H6H-IOIRIQJGIVIWJJIcIeIkIlIsIuI1JsKiJCJ5JIJMJLJNJSJZJhJyI7J1J3KAKJKtKvKyKxK-K_LHLILQLjMXLoLrLsLtL0L2L5LGMALLMKMJMQMiMjMmMnM3NAN4NHNPNUNVNWOMNXNmNxN0N2N9OAOCO5OFOKPBP5Q0OOOQOVOWOXOdPVOkOnOvPJPLPXQSQRPfPsPrPuPvQqO3P-P_QBQGQJQbQ7Q-RFRuRxR0R8SASFSMSQSbScShSiSjSkSrTrS0S-S_TKTMSGTeTgTfTjTxUwTzSzT0T4UDUHULUOUTUVTUTVTWUXUdUeUjUlVhViUsUvU1VAVGVIVZUbWVVjVnUrVqVpVuV-VCWFWKWYWcWeXXWgWkWqWrW8X1XHXOXNXSXbXcXeXfXvXwX4X7X6X9X8X_YAYDYEYKYSYUXdY9Y-ZAZBZIZKZOZQZeZhZiZkZvZwZyZ1Z2Z3aDaGaHZRaIaOaPZaaSaeafZqamasatavaxawa0a1bqa3a4aCa8a-a9bGbHbIbNbVbWbXbcbibmbxcAbOcGcJcQcRcfcmcodaeNcqczc2c3c_dBdCdDdEdHdKdXddcrdpdtc8d5d8eJeKeSeWdjcxeXeaedeeemdyepeqerexe0d-fHfOfafffkflgBgCgDgFgLgMgTgZggfigkg6htiLjRjQiKiWjckiiliui0jGjHjbjfjmjtjujxk2j5j8i2j-i4j_kLkKjEkRkTkcjWkdkekjkkkmkyk4lJlRmXlUlflhljltlwlvl1l2l6nAm_mOmVmYmgmimqmpmtmum2m1m0nEnInLmFnNnOnUnVnWnanbncndojoxo1o4o7o8pHpIpOpQpRpVpepgpfAWAkAlAmAoAxB3BIBJBKCPCOAFBQBPBaBhAcBmBnBqBuBvBzB7A1CKBEABCiCyC2C3ByC7DHCCDIDNDjD9C_ECESFBFNFlFmFvF1F2GRGWGXGdGjG2HAHFHEGSHMHdHuHxH8ICHPIFIKIMINIPIZIbIgHvIyIzJBHaJHJOJWIjIiJYImJxKCKHKWKYLOK2J_LVLXLcNFLkLlMZL1L6L8MBMEM5MqMpMvM0M6MFNINKNcOTNdNeNfNqNrOUOcOoOrN1OqOpOuPmO7PGPOPQPSQNPTPdPkPlP1QXQmQlQvQ9RARXRrRyRzR_SSSlSoSpSqTqUpSwTHTSSLSKTcTnT5UEUKUWUzU2U6U9VLVMVrVxV4V9WBWMWNWRXLWUWXWlWpWsW0W_XAWHW-XTWbXYYMYPYOYeY4ZFZXZZZjaXZoZpZ_aAa2aNaWanarbCbKbRbTbgbjblboazcFc4cNcOchcnc6dGdLcXdUcgdedsd3eGeLebecdoeoeuevezd9e6e7e8f6e-fDfPfjghfrfxf5f9e_gWgsftgxg9hAhIhQhThzh1iCiYiiikixj1j3j2jMjOjiicjgjyj4kDkYkhkliZk5k7lWlkkfjZjaiUlnlyl_mBmCk8mMlGmTm6m-l4nCnDl8l9nQmJntnwn2oDobpJpYpZpcpiAQAPANBRAUApA4B-A-BXBYBZBbBcBiBxArBwCRCTCUCkCtDZFKDbDeDrD1D7EEENEvEtFiE0EzFoE3FEFLFUFaFbF-GEGPGwGxHIHmH0H2JaIJITIfHtItI5I4JmJrI0J2J4JAJ6J9KTKVKqK6K9LKLPLaLfLnKwJ7LvLzMDMrMxNoMwNBMMNQNRNTNjOaNnN-OzOjOxNEO0PKPWOePePcPhQdRaPwPyPzOEQAQeQoQ2Q5Q6RGRnRpRwR6R7SCSWSvS7R2TETGUGTLVJVKTQUQTdTlT1T7S6T_U-UBUCTDUSUYVWWQWSUZUoUtUuUyU4U5VOVYVXVeUgVgVsWmVyV_WIWzV6XCXDXQXyYGYHYLYTYaYgYlYzZJZTaaakajalbLbUbnbtb1b3b4cDcCcIcTcZcbcebpZ-csdfc5dqc-dJdOdQdkdrdudxdweBe3eMeYfEfFfJfmfnf4gOguhghlhmhqh_iqitjJjNiHjVjkjpkGkaiOiPkskukwjqk_lClElHlXlojelqmDmWmalTlSmbmmmrm3nRnXmRlLnfn5n7n-oeo_pGpSpkpmBpBsB2B4B8CEDJCLCcCuC9C-DODSDhDoDzEAEGEgFWEyFTGCFtGIGJGbGiGhGgIHFuGtHfHeGrGqHkHsIAIBIXIhIpH1IvI8IIJ0JFJjJuI3KBKFKMKLKNKRJbKZKlKmK8LELeLwMTMSMWMoM8NCMLNYNZNiNsODOIOLPDPCO9O8PqOyP9QIQTQrRNRVRcReRjSESISHSOSeTbUcTuT6URUfVDVFWCX0YqYrVcWdWnXgWvV2V1W9WEXEXFXIXKYCXmX-YXYYYbYjYnYvZMZnZ0Z8aBaKaJaRZca6bAbQbdcSbhcWbsb6cPdzfdgbcYcvc7dFd4dWeUesd2e5fBfUfcfgfhfofpfqgAgIgpgzg4g-hDhXhbhdhxh4h9h-ini_kFjCjsjrkxj0kElMkMkNkSlYk0k6lDj9lFl5kzk1mIlAmGmPmQmlnrnGnHninknyn1n8oAoNoQoSoYocogoiopotnnpMoHAHAeA6CBBGBjB5CXDQDTDXDcDqDpDtDvD4EHE9GBGYHNGaG3IaHTHSIGI6I_JQJ8KKKfKnLNLuKEL-MYNNMdMcNuM2M1OiQVOBORObPUQPRMPtQEQjQyQ1RHRIRSRZRfRiRmSaSZRTTFTsTtSsTyUmVSVlWAW1YwY1ZEZ5Z6ZfaTaUaua_bPbZbub-b_cycwdcd_eIdVfGfQfZfwf2f1gmhNhehihjhphsh7iajIjSkglOlakVkUhClllpl7mjnFngnunzoKoToUohofoyo6BUBkCqDMDPDUDmEJFkF0E_G-HLH9IxISKdKeLAMfNbNzN3N5N6PAPHPNPMPjRbRPRdOtOsSmSnRhS2S5WuWwS9TNTPTTTiUIVzU3WZXaX2YVY5Zlahaia7bMYsbJbzb5dMePfRfWfXfufyfze1f0gRgehFhRhVhhhvh2iVhPiei6jKjPjwkokplsn4mxlrnonqoBoPoVoZokpCAZBrDkD-EaEiFYFIGUGyHDHlKPKjKrLSLqMOMaMbM7NJMUNyNwOmQZO1N_QYNvQwSUTBThUhT3T8T9U0WWVaWyYiW3XBXWXqYNYRYWYcYoYuY0Y_ZVbabYcMdAelbfcaeQcpb0b2effLfNfTfVfbhHhKhahZjllxiykblgk-k9m7m8nhnvoEoLoWoaADBOBeCfDBDuEKFHGKHQHYHZHgHwH7IYKSL4L3MeMlPEMgRBRDRERRRqStTYTZWTW5W2XMY7aMaybEbvdRd7f3g7g_hwiMkqnjnmnxoFAnAtCMCQDgDlDnDwEXG1IDInJ-KIKbKoLiMtNlOYPYPoQxRtSRRLUNUPUkWOYmYtc1adacbFZbdSdhfYhBhLhUhYhnhyi8kAkInsn9oOA2DFDRD3EIG_KDKgKuNDNLOfOgP4QtRoRJQLRWUAUFVkUnVmWPXiZHapaqdIdZkZlNlPlznJoJoRnenpn3n6n_oCnBodnZB0C5CHDaD_FQDfFxILIdQzQ4RlUxVEWLWxYkY6Y8Y3aEc9dleifChEhonlldD0D5EBFgBoGLGMKUKaKhMzQ3Q_PIRKUqZCcic0fIfKfMhMh3h8kQDdFFGHM_OSQnRUUJTJVwcUg8hfmLoXEDFDFqJUKGKsK0U8WhWjYdZtfsjzDYFsEFMGRkVoZDZGe9YZfehGhWhkC0D2F8LyOHOJR4VBV7YhbBb7cKccBWM-Xlhuh5lVD6L9OweDO4RgfviEjXGVD8G6GGKcROjoUMYxaYh0lihOl0mNKQKOhJKpBMDiHBRCKXRYPghSGlSBcHhrj6KkTXS1hck3HWYJRQYfYpUUVHVRNG";
  const ONE_BY_ONE = 7993;            // so many shortcuts this order needs, one node after the other
  function orderOf(C) {
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", list = range(ORDER.length / 2, (i) => 64 * A.indexOf(ORDER[2 * i]) + A.indexOf(ORDER[2 * i + 1]));
    return list.length === C.n ? list : range(C.n);                   // every order is right
  }
  // Runs a generator in short slices, so that the page stays free. `tell` gets what it yields.
  function slices(work, tell, done) {
    const go = () => {
      const end = performance.now() + 8;
      let q;
      do q = work.next(); while (!q.done && performance.now() < end);
      if (q.done) done(q.value); else { tell(q.value); setTimeout(go, 8); }
    };
    go();
  }
  // The hierarchy of the city. The first figure that needs it builds it.
  const HIGH = { result: null, work: null, waiting: [] };
  function* contractCity(C) {
    const K = new Contraction(C.time.g);
    for (const [i, v] of orderOf(C).entries()) { const list = K.shortcuts(v); K.remove(v); K.add(list); if (i % 8 === 7) yield i + 1; }
    return K.result();
  }
  function ready(H) {
    HIGH.result = HIGH.result || H;
    for (const [, f] of HIGH.waiting.splice(0)) f(HIGH.result);
  }
  // The same without slices, for a page that goes to the printer before the hierarchy is there.
  function hierarchyNow(C) {
    let q = { done: HIGH.result };
    const work = HIGH.work || contractCity(C);
    while (!q.done) q = work.next();
    if (!HIGH.result) ready(q.value);
  }
  function theHierarchy(C, tell, done) {
    if (HIGH.result) { done(HIGH.result); return; }
    HIGH.waiting.push([tell, done]);
    if (HIGH.waiting.length > 1) return;
    slices((HIGH.work = contractCity(C)), (i) => { for (const [f] of HIGH.waiting) f(i); }, ready);
  }

  /* ------------------------------------------------------- the city as lines */
  const mix = (c, share) => `color-mix(in srgb, ${c} ${share}%, var(--fig))`;
  const GROUND = [[mix("var(--vz-c5)", 24), 0.9], [mix("var(--vz-edge)", 42), 0.9], [mix("var(--vz-edge)", 74), 1.5], [mix("var(--vz-c3)", 62), 2.6]];
  // Water, streets, avenues and highways, in each box [x, y, scale]. The water is a pattern of thin lines, as on an old map.
  // A small map has no streets.
  function ground(C, boxes, small) {
    const ends = [], kind = [], put = (k, a, b, c, d) => { for (const [bx, by, q] of boxes) { ends.push(bx + a * q, by + b * q, bx + c * q, by + d * q); kind.push(k); } };
    const rand = rng(5), gap = C.SP * 0.5, R = C.roads;
    for (const l of C.lakes) {
      const edge = (a) => [l.x + Math.cos(a) * l.r(a), l.y + Math.sin(a) * l.r(a)];
      for (let i = 0; i < 44; i++) put(0, ...edge((i / 44) * TAU), ...edge(((i + 1) / 44) * TAU));
      for (let y = l.y - l.big; y < l.y + l.big; y += gap) {
        let a = null, b = null;
        for (let x = l.x - l.big; x < l.x + l.big; x += 1.5) if (far(x - l.x, y - l.y) < l.r(Math.atan2(y - l.y, x - l.x)) - gap * 0.6) { if (a == null) a = x; b = x; }
        if (a != null && b - a > 4 * gap) put(0, a + (b - a) * 0.22 * rand(), y, b - (b - a) * 0.22 * rand(), y);
      }
    }
    for (const side of [-0.72, -0.24, 0.24, 0.72]) for (let y = 0; y < C.H; y += 9) { const z = Math.min(C.H, y + 9); put(0, C.river(y) + side * C.RW, y, C.river(z) + side * C.RW, z); }
    for (const pass of small ? [1, 2] : [0, 1, 2]) for (let i = 0; i < R.length; i += 3) if (R[i + 2] === pass) put(pass + 1, C.x[R[i]], C.y[R[i]], C.x[R[i + 1]], C.y[R[i + 1]]);
    return { ends, kind };
  }

  /* =========================================================== the race on the map */
  const blend = (from, to, n) => range(n, (i) => `color-mix(in srgb, ${to} ${Math.round((100 * i) / (n - 1))}%, ${from})`);
  const AHEAD = 6, BEHIND = 5;        // so many colours for the forward and for the backward search, from early to late
  const TRACE = [...blend("var(--vz-c1)", "var(--vz-c5)", AHEAD).map((c) => [c, 1.7]), ...blend("var(--vz-c0)", "var(--vz-c3)", BEHIND).map((c) => [c, 1.7]), ["var(--fig)", 7], ["var(--fg)", 3], ["var(--vz-c5)", 6], ["var(--vz-c0)", 6], [mix("var(--vz-c5)", 72), 1.4], [mix("var(--vz-c0)", 72), 1.4]];
  const CASING = AHEAD + BEHIND, ROUTE = CASING + 1, DOT = ROUTE + 1, JUMP = DOT + 2;
  const SEARCH = 0.86;                // the search has this part of the time, and the route comes after it
  const RACERS = {
    dijkstra: { name: ["Dijkstra"], run: (C, G, s, t) => astar(G.g, s, t, null) },
    astar: { name: ["A*", "straight line"], full: "A* with the straight-line bound", run: (C, G, s, t) => astar(G.g, s, t, straight(C, G, t)) },
    alt: { name: ["ALT", "8 landmarks"], run: (C, G, s, t) => astar(G.g, s, t, triangle(landmarks(C, G, 8), t)) },
    bidir: { name: ["Dijkstra", "from both ends"], run: (C, G, s, t) => bidirectional(G.g, G.rev, s, t) },
    ch: { name: ["Contraction hierarchy"], run: (C, G, s, t) => (HIGH.result ? upwards(HIGH.result, s, t) : { order: [], side: [], parent: [], length: 0, path: [], meet: -1 }) },
  };
  const RACES = { intro: ["dijkstra", "astar"], all: ["dijkstra", "astar", "alt", "bidir"], ch: ["dijkstra", "ch"] };

  /* The settled nodes as roads that light up. Each node is settled at a moment, and the line from its parent in the
     search tree to it grows in the time between the two. In a hierarchy these lines are shortcuts, so the nodes get
     dots. The route comes when the search is over. */
  function trace(C, runs, boxes, high) {
    const N = Math.max(...runs.map((r) => r.order.length)), ends = [], kind = [], from = [], to = [];
    runs.forEach((r, i) => {
      const [bx, by, k] = boxes[i], X = (v) => bx + C.x[v] * k, Y = (v) => by + C.y[v] * k, when = [new Float32Array(C.n), new Float32Array(C.n)], P = r.path;
      const put = (a, b, c, t0, t1) => { ends.push(X(a), Y(a), X(b), Y(b)); kind.push(c); from.push(t0); to.push(t1); };
      const moment = (j) => (SEARCH * j) / N, dirOf = (j) => (r.side ? r.side[j] : 0);
      r.order.forEach((v, j) => {
        const dir = dirOf(j), p = r.parent[dir][v], share = j / N;
        when[dir][v] = moment(j);
        if (p >= 0) put(p, v, high[i] ? JUMP + dir : dir ? AHEAD + Math.floor(BEHIND * share) : Math.floor(AHEAD * share), when[dir][p], when[dir][v]);
      });
      if (high[i]) r.order.forEach((v, j) => put(v, v, DOT + dirOf(j), moment(j), moment(j)));
      r.end = moment(r.order.length);
      const q = 0.1 / Math.max(1, P.length - 1);
      for (const c of [CASING, ROUTE]) for (let j = 0; j + 1 < P.length; j++) put(P[j], P[j + 1], c, r.end + j * q, r.end + (j + 1) * q);
    });
    return { N, lines: { ends, kind, from, to } };
  }

  const inWords = (n) => (n < 13 ? "no,one,two,three,four,five,six,seven,eight,nine,ten,eleven,twelve".split(",")[n] : comma(n));
  // Sets a caption only when it changes. One that stays for many steps is then read out only once.
  const captions = (ui) => { let last = null; return (text) => { if (text !== last) ui.setCaption((last = text)); }; };
  /* Each caption `say` stays long enough to be read. `hold` is the time of a step, in intervals of the player. If several steps share a caption,
     the last of them waits for the rest of the time. */
  function readable(frames, interval) {
    for (let i = 0, j = 0; i < frames.length; i = j) {
      let time = 0;
      for (; j < frames.length && frames[j].say === frames[i].say; j++) time += frames[j].hold || 1;
      const last = frames[j - 1];
      last.hold = (last.hold || 1) + Math.max(0, (900 + 36 * last.say.length) / interval - time);
    }
    return frames;
  }
  /* The longest text of a list gets its place at once. Otherwise, the buttons below the caption would move while a film plays, or when the reader
     switches to another one. */
  function roomy(caption) {
    let says = [], wide = 0;
    const reserve = () => {
      const probe = V.h("div", { class: "viz-caption", "aria-hidden": "true" });
      Object.assign(probe.style, { position: "absolute", visibility: "hidden", width: `${caption.offsetWidth}px` });
      caption.after(probe);
      const most = Math.max(0, ...[...new Set(says)].map((s) => { probe.textContent = s; return Math.ceil(probe.getBoundingClientRect().height); }));
      probe.remove();
      if (most > caption.offsetHeight) caption.style.minHeight = `${most}px`;
    };
    // With a new width, viz-core.js starts again from the present caption. That happens in the next frame, so this comes in the one after it.
    new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - wide) < 1) return; wide = e.contentRect.width; requestAnimationFrame(() => requestAnimationFrame(reserve)); }).observe(caption);
    return (list) => { says = list; reserve(); };
  }

  register("route-race", (fig, { mode }) => {
    const keys = RACES[mode] || RACES.all, four = keys.length === 4, C = theCity(), W = 872, FRAMES = 52, high = keys.map((q) => q === "ch");
    let weights = mode === "intro" ? "len" : "time", G = C[weights], ready = !high[1] || !!HIGH.result, built = 0;
    let [s, t] = mode === "intro" ? [C.at(0.5, 0.45), C.at(0.95, 0.4)] : four ? [C.at(0.52, 0.47), C.at(0.05, 0.06)] : [C.at(0.06, 0.86), C.at(0.93, 0.13)];
    const ui = frame(fig, { title: four ? "Four searches for the same route" : high[1] ? "The same route with and without a hierarchy" : "Two searches for the same route" });
    const MW = four ? 300 : 424, k = MW / C.W, MH = C.H * k, top = four ? 4 : 34;
    const boxes = keys.map((_, i) => (four ? [i % 2 ? W / 2 + 7 : W / 2 - 7 - MW, top + (i >> 1) * (MH + 14), k] : [i ? W - MW : 0, top, k]));
    const board = new Board(ui, W, Math.round(top + (four ? 2 * MH + 14 : MH) + 4), { min: 640, grow: 1.12 });
    if (!ready) V.onPaper(() => { if (ready) return; hierarchyNow(C); ready = true; run(); finish(); });
    const roads = new Lines(board, GROUND), wave = new Lines(board, TRACE, { fade: 0.022 });
    roads.set(ground(C, boxes));
    let runs = [], N = 1;
    function solve() {
      runs = keys.map((key) => RACERS[key].run(C, G, s, t));
      const q = trace(C, runs, boxes, high);
      N = q.N;
      wave.set(q.lines);
    }
    const clock = (i) => (i / (FRAMES - 1)) * 1.12, caption = captions(ui);
    // The captions of chapter 20, which compares Dijkstra's algorithm with a query in the hierarchy.
    const WAITS = "Your browser is still preparing the city for the second search.", RATE = "Both searches settle nodes at the same rate.", SHORT = "On such a short route, the hierarchy doesn't save us any work.";
    const JUMPS = "jump over less important nodes until they ", meets = (d, how) => `The travel time is ${comma(d)} either way. In the hierarchy, the searches from s and t ${how}meet at the most important node of the route (ring).`;
    const work = () => { const q = runs[1].order.length / runs[0].order.length; return `${RATE} ${q < 1 ? `In the hierarchy, however, there's ${q <= 0.1 ? "hardly anything" : "less"} to do.` : SHORT}`; };
    const meeting = () => { const { order, side, parent } = runs[1]; return meets(runs[0].length, order.some((v, i) => { const u = parent[side[i]][v]; return u >= 0 && HIGH.result.middle.get(side[i] ? v * LOW + u : u * LOW + v) >= 0; }) ? JUMPS : ""); };
    if (high[1]) roomy(ui.caption)([WAITS, `${RATE} ${SHORT}`, meets(1760, JUMPS)]);
    function result() {
      const n = keys.map((_, i) => runs[i].order.length), times = (a, b) => (a / b < 20 ? (a / b).toFixed(1) : Math.round(a / b)), len = weights === "len", best = len ? "shortest" : "fastest";
      if (four) return `All four searches find the ${best} route. ALT settles **${times(n[0], n[2])} times fewer nodes** than Dijkstra's algorithm, and the straight line ${times(n[0], n[1])} times fewer. Two searches from both ends meet at the ring.`;
      if (high[1]) return meeting();
      return `Both searches find the ${best} route, but A* settles **${times(n[0], n[1])} times fewer nodes**. ${!len ? "The bound must assume that we can drive at highway speed everywhere, which makes it rather weak." : n[0] > 2.5 * n[1] ? "Many roads lead almost straight to the target, which makes the straight line a good bound." : "On this route, the roads make a detour that the straight line knows nothing about."}`;
    }
    function draw(_, i, instant) {
      const u = clock(i), before = clock(i - 1), list = [], count = (r, c) => Math.max(0, Math.min(r.order.length, Math.round((c / SEARCH) * N)));
      board.clock(u, instant ? 0 : 0.1);
      runs.forEach((r, j) => {
        const [bx, by] = boxes[j], left = j % 2 === 0, over = u >= r.end && ready, name = RACERS[keys[j]].name, my = by + MH / 2;
        const number = { t: "text", k: `c${j}`, s: comma(count(r, u)), c: `is-num ${over ? "is-ok" : ""}`, ...(instant ? {} : { from: count(r, before), time: 0.1 }) };
        if (four) {
          const at = { x: left ? bx - 14 : bx + MW + 14, a: left ? "end" : "start" };
          list.push({ k: `n${j}`, t: "text", ...at, y: my - 27, s: name[0], c: "is-strong", f: 15 }, { k: `m${j}`, t: "text", ...at, y: my - 8, s: name[1] || "", f: 12 }, { ...number, ...at, y: my + 17, f: 20 }, { k: `u${j}`, t: "text", ...at, y: my + 37, s: "nodes", f: 12 });
        } else if (high[j] && !ready) list.push({ k: `n${j}`, t: "text", x: bx + 4, y: 15, s: name[0], c: "is-strong", f: 14.5, a: "start" }, { k: "wait", t: "text", x: bx + MW - 4, y: 15, s: `${Math.floor((100 * built) / C.n)} % of the city prepared`, a: "end", f: 12 });
        else list.push({ k: `n${j}`, t: "text", x: bx + 4, y: 15, s: RACERS[keys[j]].full || name[0], c: "is-strong", f: 14.5, a: "start" }, { ...number, x: bx + MW - 50, y: 15, f: 17, a: "end" }, { k: `u${j}`, t: "text", x: bx + MW - 4, y: 15, s: "nodes", a: "end", f: 12 });
        if (over && r.side && r.meet >= 0) list.push({ k: `r${j}`, t: "dot", x: bx + C.x[r.meet] * k, y: by + C.y[r.meet] * k, r: four ? 9 : 11, c: "is-ok is-ring", z: 0, g: 0.4, start: [bx + C.x[r.meet] * k, by + C.y[r.meet] * k] });
        for (const [q, v, tone] of [["s", s, "is-c5"], ["t", t, "is-c0"]]) list.push({ k: `${q}${j}`, t: "dot", x: bx + C.x[v] * k, y: by + C.y[v] * k, r: four ? 8.5 : 10, s: q, f: 12, c: `is-f is-grab ${tone}`, z: 0.8, g: 0.35, say: q === "s" ? "the start s" : "the target t" });
      });
      board.draw(list, instant);
      caption(tell(i));
    }
    const tell = (i) => (!ready ? WAITS : i === FRAMES - 1 ? result() : high[1] ? work() : four ? "All of the searches settle nodes at the same rate, which means that the one with the least work finishes first." : `${RATE} The one with less work therefore finishes first.`);
    solve();
    const player = new Player(fig, { frames: range(FRAMES), interval: 100, say: (f, i) => tell(i), apply: draw });
    const finish = () => player.go(FRAMES - 1, true);
    const run = () => { solve(); player.setFrames(range(FRAMES)); if (!ready) return; if (reduced.matches) finish(); else player.play(); };
    // Both ends of the route can be dragged on each map, and a click moves the target.
    let moved = 0;
    board.drag((key, x, y, phase) => {
      const [bx, by] = boxes[+key.slice(1)], v = C.nearest((x - bx) / k, (y - by) / k);
      moved = performance.now();
      if (phase === "start" || v === s || v === t || !ready) return;
      if (key[0] === "s") s = v; else t = v;
      solve();
      player.pause();
      player.touched = true;
      player.go(FRAMES - 1, true);
    });
    board.svg.addEventListener("click", (e) => {
      const [x, y] = board.at(e), i = boxes.findIndex(([bx, by]) => x >= bx && x <= bx + MW && y >= by && y <= by + MH), v = i < 0 ? s : C.nearest((x - boxes[i][0]) / k, (y - boxes[i][1]) / k);
      if (v === s || performance.now() - moved < 250) return;
      t = v;
      player.touched = true;
      run();
    });
    const tool = tools(ui);
    tool.button("Another route", () => { do { s = Math.floor(Math.random() * C.n); t = Math.floor(Math.random() * C.n); } while (far(C.x[s] - C.x[t], C.y[s] - C.y[t]) < 0.4 * C.W); player.touched = true; run(); }, "is-primary");
    if (!high[1]) tool.toggle("Weights", [["len", "lengths"], ["time", "travel times"]], weights, (q) => { weights = q; G = C[q]; player.touched = true; run(); });
    if (ready) { if (reduced.matches) finish(); else player.playWhenVisible(); return; }
    onView(fig, () => theHierarchy(C, (n) => { built = n; draw(0, 0, true); }, () => { ready = true; run(); }), 0);
  });

  /* ================================================== how good is the lower bound? */
  register("alt-bound", (fig) => {
    const C = theCity(), W = 872, H = 392, k = 0.955, box = [2, 4, k], RX = 652, BANDS = [0, 20, 40, 60, 80, 95, 100], SHADES = 32;
    let weights = "time", G = C[weights], count = 1, kind = "marks", view = "bound", s = C.at(0.06, 0.86), t = C.at(0.56, 0.34), fresh = -1;
    const ui = frame(fig, { title: "The bound and the true distance" });
    const board = new Board(ui, W, H, { min: 660, grow: 1.12 });
    const roads = new Lines(board, GROUND.map(([c, w], i) => [i ? c : mix("var(--vz-c5)", 14), w])), wave = new Lines(board, TRACE, { fade: 0.03 });
    // The light of a node is the share of the true distance that its bound has: from grey to yellow.
    const palette = range(SHADES, (i) => { const v = i / (SHADES - 1); return `color-mix(in srgb, ${V.kit.ramp(0.12 + 0.88 * v)} ${Math.round(26 + 74 * v)}%, var(--vz-edge))`; });
    const cloud = new Points(board, [box[0], box[1], C.W * k, C.H * k], { palette, size: 4.6, under: true });
    const X = C.x.map((x) => x / C.W), Y = C.y.map((y) => y / C.H), X_ = (v) => box[0] + C.x[v] * k, Y_ = (v) => box[1] + C.y[v] * k;
    roads.set(ground(C, [box]));
    let shown = null;                 // the colours that the reader sees now
    function draw(instant) {
      const marks = landmarks(C, G, 8).slice(0, count), h = kind === "line" ? straight(C, G, t) : triangle(marks, t), truth = astar(G.rev, t, -1, null).dist;
      const run = astar(G.g, s, t, h), all = astar(G.g, s, t, null).order.length, share = new Float32Array(C.n), bands = new Array(6).fill(0);
      let sum = 0;
      for (let v = 0; v < C.n; v++) {
        const q = v === t ? 1 : h(v) / truth[v];
        share[v] = q;
        if (v === t) continue;
        sum += q;
        let b = 5;
        while (q * 100 < BANDS[b]) b--;
        bands[b]++;
      }
      const mean = Math.round((100 * sum) / (C.n - 1)), dim = view === "search";
      const now = { c: Array.from(share, (q) => Math.min(SHADES - 1, Math.floor(q * SHADES))), size: Array.from(share, (q) => (dim ? 0.42 : 0.55 + 0.5 * q)) };
      if (dim) now.c = now.c.map(() => 0);
      // A new landmark sends its light over the map: a node changes when the distance from the landmark comes to it.
      if (fresh >= 0 && shown && !instant) {
        const from = marks[fresh].from, most = from.reduce((a, b) => Math.max(a, b), 0);
        cloud.set({ x: X, y: Y, ...now, at: Array.from(from, (d) => 0.9 * (d / most)), was: shown });
        board.clock(0);
        board.clock(1.15, 1.5);
      } else cloud.set({ x: X, y: Y, ...now }, { instant: true });
      shown = now;
      if (dim) {
        const q = trace(C, [run], [box], [false]);
        wave.set(q.lines);
        board.clock(instant ? 1.2 : 0);
        if (!instant) board.clock(1.2, 1.8);
      } else wave.set({ ends: [], kind: [], from: [], to: [] });
      const list = [];
      marks.forEach((l, i) => { if (kind === "marks") list.push({ k: `l${i}`, t: "cell", x: X_(l.v), y: Math.max(13, Math.min(H - 13, Y_(l.v))), w: 27, h: 19, r: 7, s: `L${i + 1}`, f: 11.5, c: "is-f is-c1", z: 0.7, g: i === fresh ? 1 : 0.12, start: [X_(l.v), Y_(l.v), 4, 4] }); });
      list.push({ k: "s", t: "dot", x: X_(s), y: Y_(s), r: 10, s: "s", f: 12, c: "is-f is-grab is-c5", z: 0.8, g: 0.3, say: "the start s" }, { k: "t", t: "dot", x: X_(t), y: Y_(t), r: 10, s: "t", f: 12, c: "is-f is-grab is-c0", z: 0.8, g: 0.3, say: "the target t" });
      // The shares of the nodes on the right.
      const old = draw.last || { mean: 0, bands: [0, 0, 0, 0, 0, 0] }, move = instant ? {} : { time: 0.9, ease: "out" };
      list.push({ k: "mean", t: "text", x: RX, y: 34, s: `${mean}\u202f%`, a: "start", c: "is-num", f: 32, ...(instant ? {} : { from: old.mean, time: 0.9, ease: "out" }) }, { k: "m1", t: "text", x: RX, y: 63, s: `of the true ${weights === "time" ? "travel time" : "distance"},`, a: "start", f: 12.5 }, { k: "m2", t: "text", x: RX, y: 80, s: "on average over all nodes", a: "start", f: 12.5 });
      list.push({ k: "h1", t: "text", x: RX, y: 118, s: "bound / truth", a: "start", c: "is-strong", f: 12.5 }, { k: "h2", t: "text", x: W - 4, y: 118, s: "share of the nodes", a: "end", f: 11.5 });
      bands.forEach((n, i) => {
        const y = 142 + (5 - i) * 24, p = (100 * n) / (C.n - 1), mid = (BANDS[i] + BANDS[i + 1]) / 200, w = Math.max(1.5, 1.08 * p);
        list.push({ k: `b${i}`, t: "text", x: RX + 62, y, s: `${BANDS[i]}–${BANDS[i + 1]}\u202f%`, a: "end", c: "is-code", f: 11.5 }, { k: `a${i}`, t: "area", x: RX + 70, y: y - 7, w, h: 14, r: 4, c: "bd-solid is-v", tone: palette[Math.floor(mid * SHADES)], ...move }, { k: `p${i}`, t: "text", x: RX + 77 + w, y, s: `${Math.round(p)}\u202f%`, a: "start", c: "is-num", f: 11.5, ...move });
      });
      list.push({ k: "n1", t: "text", x: RX, y: 314, s: "nodes settled from s to t", a: "start", c: "is-strong", f: 12.5 });
      [["A*", run.order.length, "is-c5"], ["Dijkstra", all, "is-c7"]].forEach(([name, n, c], i) => {
        const y = 340 + i * 26, w = Math.max(2, (98 * n) / all);
        list.push({ k: `q${i}`, t: "text", x: RX + 62, y, s: name, a: "end", f: 12 }, { k: `w${i}`, t: "area", x: RX + 70, y: y - 7, w, h: 14, r: 4, c: `bd-solid ${c}`, ...move }, { k: `z${i}`, t: "text", x: RX + 77 + w, y, s: comma(n), a: "start", c: "is-num", f: 11.5, ...move });
      });
      draw.last = { mean, bands };
      board.draw(list, instant);
      more.disabled = count >= 8 || kind === "line";
      const what = weights === "time" ? "travel time" : "distance", by = count === 1 ? "a single landmark" : `${count} landmarks`;
      if (dim) ui.setCaption(`With ${kind === "line" ? "the straight line" : by}, A* settles **${comma(run.order.length)} nodes** on its way from s to t, compared to ${comma(all)} for Dijkstra's algorithm. Wherever the bound is weak, the search spreads out.`);
      else ui.setCaption(kind === "line" ? `On average, the straight line gives us **${mean} %** of the true ${what}. ${weights === "time" ? "Since it must assume highway speed on every street, most of the map remains dark." : "It's a good bound where the roads lead straight to the target, and a weak one behind the lakes and the river."}`
        : `With ${by}, we get **${mean} %** of the true ${what} on average. ${count === 1 ? "The bound is exact for nodes whose shortest way to L1 goes through t, and for those on the shortest way from L1 to t." : count < 8 ? `The new one, L${count}, is as far away from ${count === 2 ? "L1" : "the others"} as possible.` : "By now, almost every node has a landmark behind it or behind the target."}`);
      fresh = -1;
    }
    let moved = 0;
    const put = (key, x, y) => { const v = C.nearest((x - box[0]) / k, (y - box[1]) / k); if (v === s || v === t) return; if (key === "s") s = v; else t = v; draw(true); };
    board.drag((key, x, y, phase) => { moved = performance.now(); if (phase !== "start") put(key, x, y); });
    board.svg.addEventListener("click", (e) => { const [x, y] = board.at(e); if (performance.now() - moved > 250 && x < box[0] + C.W * k) put("t", x, y); });
    const tool = tools(ui);
    const more = tool.button("Add a landmark", () => { fresh = count++; draw(); }, "is-primary");
    tool.button("Start again", () => { count = 1; fresh = 0; kind = "marks"; bound.set(kind); draw(); });
    const bound = tool.toggle("Bound", [["marks", "landmarks"], ["line", "straight line"]], kind, (q) => { kind = q; draw(); });
    tool.toggle("Weights", [["time", "travel times"], ["len", "lengths"]], weights, (q) => { weights = q; G = C[q]; draw(); });
    tool.toggle("Show", [["bound", "the bound"], ["search", "nodes that A* settles"]], view, (q) => { view = q; draw(); });
    draw(true);
  });

  /* ======================================================== eight landmarks at once */
  register("alt-simd", (fig) => {
    const C = theCity(), G = C.time, L = landmarks(C, G, 8), W = 872, H = 408, LX = 186, LW = 54, CW = 49, k = 0.375, box = [W - C.W * k - 2, 14, k], LINE = [W - C.W * k + 5, 228, 14.6];
    let v = C.at(0.252, 0.483), t = C.at(0.8, 0.22);
    const ROWS = { tf: [58, "t_from", "d(L, t)"], from: [90, "from", "load_si256"], a: [126, "a", "sub_epi32"], to: [168, "to", "load_si256"], tt: [200, "t_to", "d(t, L)"], b: [236, "b", "sub_epi32"], m: [282, "m", "max_epi32"], x4: [326, "x", "extracti128, max_epi32"], x2: [358, "x", "shuffle_epi32, max_epi32"], x1: [390, "x", "shuffle_epi32, max_epi32"] };
    const ui = frame(fig, { title: "A lane for every landmark" });
    const board = new Board(ui, W, H, { min: 760, grow: 1.1 });
    const roads = new Lines(board, GROUND.map(([c, w]) => [c, w * 0.8]));
    roads.set(ground(C, [box], true));
    let D;
    function compute() {
      const tf = L.map((l) => l.from[t]), tt = L.map((l) => l.to[t]), from = L.map((l) => l.from[v]), to = L.map((l) => l.to[v]), a = tf.map((d, i) => d - from[i]), b = to.map((d, i) => d - tt[i]), m = a.map((d, i) => Math.max(d, b[i]));
      const fold = (x, p) => x.map((d, i) => Math.max(d, x[p[i]])), x4 = range(4, (i) => Math.max(m[i], m[i + 4])), x2 = fold(x4, [2, 3, 0, 1]), x1 = fold(x2, [1, 0, 3, 2]), best = m.indexOf(Math.max(...m));
      D = { tf, tt, from, to, a, b, m, x4, x2, x1, best, h: Math.max(x1[0], 0), truth: astar(G.rev, t, -1, null).dist[v] };
    }
    compute();
    const SAY = [
      "The distances between the target t and the 8 landmarks are only loaded once per query. What we want now is the bound for a single node v.",
      "A load of 256 bits brings us the distances from all 8 landmarks to v. They fill the first half of the cache line of v.",
      "With one subtraction, we get the first bound, d(L, t) − d(L, v), for all of the landmarks at once. The negative ones tell us nothing.",
      "The distances from v to the landmarks are in the second half of the same cache line, which makes this load cheap.",
      "Another subtraction gives us the second bound, d(v, L) − d(t, L).",
      "The larger of the two bounds remains in every lane. What we still need is the largest of these 8 numbers.",
      "To find it, we fold the register: the upper four lanes are compared with the lower four, and the larger numbers remain.",
      "A shuffle swaps the two halves and we take the maximum again. The pale lanes are only copies.",
    ];
    const tell = (i) => SAY[i] || (Math.max(...D.m) < 0 ? `All of the bounds are negative and tell us nothing. This leaves us with **h(v) = 0**, although the true distance is ${comma(D.truth)}.` : `After the last fold, the largest bound is in lane 0. We get **h(v) = ${comma(D.h)}** from landmark L${D.best + 1}, while the true distance is ${comma(D.truth)}.`);
    const lane = (i) => LX + i * LW, X = (n) => box[0] + C.x[n] * k, Y = (n) => box[1] + C.y[n] * k;
    function draw(_, i, instant) {
      const list = [], end = i === 8, low = [D.best, D.best % 4, D.best % 2, 0];
      const name = (key, on) => { const [y, n, op] = ROWS[key]; list.push({ k: `n${key}`, t: "text", x: LX - 34, y: y - 6, s: n, a: "end", c: `is-code ${on ? "is-cur" : ""}`, f: 13 }, { k: `o${key}`, t: "text", x: LX - 34, y: y + 8, s: op, a: "end", c: "is-tick", f: 10 }); };
      const cell = (key, j, val, c, more = {}) => list.push({ k: `${key}${j}`, t: "cell", x: lane(j), y: ROWS[key][0], w: CW, h: 27, r: 7, s: val < 0 ? `−${-val}` : val, f: 12.5, c: `is-mono ${c}`, z: 0.2, g: 0, ...more });
      list.push({ k: "line", t: "text", x: LINE[0] - 7, y: LINE[1] - 24, s: "the cache line of v", a: "start", c: "is-strong", f: 12 }, { k: "bytes", t: "text", x: W - 4, y: LINE[1] - 24, s: "64 bytes", a: "end", f: 11.5 });
      for (let j = 0; j < 16; j++) { const half = j >> 3, on = i === 1 + 2 * half; list.push({ k: `c${j}`, t: "area", x: LINE[0] - 7 + j * LINE[2], y: LINE[1] - 9, w: LINE[2] - 2.2, h: 18, r: 3.5, c: `${on ? "bd-solid" : "bd-flat"} is-c5`, o: on ? 1 : i > 2 * half + 1 ? 0.75 : 0.5 }); }
      list.push({ k: "h0", t: "text", x: LINE[0] - 7 + 4 * LINE[2], y: LINE[1] + 23, s: "from: d(L, v)", f: 11.5, c: i === 1 ? "is-cur" : "" }, { k: "h1", t: "text", x: LINE[0] - 7 + 12 * LINE[2], y: LINE[1] + 23, s: "to: d(v, L)", f: 11.5, c: i === 3 ? "is-cur" : "" });
      L.forEach((l, j) => {
        const won = end && j === D.best;
        list.push({ k: `L${j}`, t: "cell", x: lane(j), y: 18, w: 30, h: 19, r: 7, s: `L${j + 1}`, f: 11.5, c: `is-f ${won ? "is-ok" : "is-c1"}`, g: won ? 0.8 : 0, z: 0.3 });
        if (i === 1 || i === 3 || won) list.push({ k: `d${j}`, t: "line", x: X(l.v), y: Y(l.v), x2: X(v), y2: Y(v), c: won ? "is-ok is-bold" : "is-c5", o: won ? 1 : 0.6, start: i === 3 ? [X(v), Y(v)] : [X(l.v), Y(l.v)], time: 0.5 });
        if (i === 0 || won) list.push({ k: `e${j}`, t: "line", x: X(l.v), y: Y(l.v), x2: X(t), y2: Y(t), c: won ? "is-ok is-dash" : "is-c0", o: won ? 1 : 0.6 });
        list.push({ k: `p${j}`, t: "dot", x: X(l.v), y: Y(l.v), r: won ? 7 : 5, c: `is-f ${won ? "is-ok" : "is-c1"}`, z: 0.3, g: won ? 0.8 : 0 });
        cell("tf", j, D.tf[j], "is-c0", { o: i <= 2 ? 1 : 0.45 });
        cell("tt", j, D.tt[j], "is-c0", { o: i === 0 || i === 3 || i === 4 ? 1 : 0.45 });
        if (i >= 1) cell("from", j, D.from[j], "is-c5", { o: i <= 2 ? 1 : 0.45, start: [LINE[0] + j * LINE[2], LINE[1], 12, 18], delay: 0.03 * j });
        if (i >= 2) cell("a", j, D.a[j], i >= 5 && D.m[j] === D.a[j] ? "is-cur" : D.a[j] < 0 ? "is-slot" : "", { o: i >= 5 && D.m[j] !== D.a[j] ? 0.4 : 1, start: [lane(j), ROWS.from[0]] });
        if (i >= 3) cell("to", j, D.to[j], "is-c5", { o: i <= 4 ? 1 : 0.45, start: [LINE[0] + (j + 8) * LINE[2], LINE[1], 12, 18], delay: 0.03 * j });
        if (i >= 4) cell("b", j, D.b[j], i >= 5 && D.m[j] === D.b[j] && D.a[j] !== D.b[j] ? "is-cur" : D.b[j] < 0 ? "is-slot" : "", { o: i >= 5 && D.m[j] !== D.b[j] ? 0.4 : 1, start: [lane(j), ROWS.to[0]] });
        if (i >= 5) cell("m", j, D.m[j], won ? "is-ok" : "is-cur", { o: i >= 7 && !won ? 0.6 : 1, start: [lane(j), D.m[j] === D.a[j] ? ROWS.a[0] : ROWS.b[0]] });
      });
      [["x4", 6, D.x4, 4, D.m, 4], ["x2", 7, D.x2, 2, D.x4, 2], ["x1", 8, D.x1, 1, D.x2, 1]].forEach(([key, from, x, width, above, half], q) => {
        if (i < from) return;
        const up = ROWS[["m", "x4", "x2"][q]][0];
        x.forEach((val, j) => {
          const copy = j >= width, src = copy ? j : above[j] >= above[j + half] ? j : j + half;       // the winner comes from the upper or from the lower half
          cell(key, j, val, copy ? "is-slot" : end && j === low[q + 1] ? `is-ok ${key === "x1" ? "is-f" : ""}` : "is-cur", { o: copy ? 0.45 : 1, start: [lane(src), up], hop: src === j ? 0 : 14, g: end && key === "x1" && !copy ? 0.9 : 0 });
        });
      });
      for (const [key, at] of [["tf", 0], ["from", 1], ["a", 2], ["to", 3], ["tt", 0], ["b", 4], ["m", 5], ["x4", 6], ["x2", 7], ["x1", 8]]) if (i >= at) name(key, i === at);
      list.push({ k: "v", t: "dot", x: X(v), y: Y(v), r: 8.5, s: "v", f: 11.5, c: "is-f is-c5 is-grab", z: 0.7, g: 0.3, say: "the node v" }, { k: "t", t: "dot", x: X(t), y: Y(t), r: 8.5, s: "t", f: 11.5, c: "is-f is-c0 is-grab", z: 0.7, g: 0.3, say: "the target t" });
      if (end) list.push({ k: "h", t: "text", x: lane(4) - 14, y: ROWS.x1[0], s: `h(v) = ${comma(D.h)}`, a: "start", c: "is-strong is-ok", f: 15 }, { k: "tr", t: "text", x: lane(4) + 108, y: ROWS.x1[0] + 1, s: `d(v, t) = ${comma(D.truth)}`, a: "start", f: 13 });
      board.draw(list, instant);
      ui.setCaption(tell(i));
    }
    const player = new Player(fig, { frames: range(9), interval: 2300, say: (f, i) => tell(i), apply: draw });
    board.drag((key, x, y, phase) => {
      if (phase === "start") { player.pause(); player.touched = true; return; }
      const n = C.nearest((x - box[0]) / k, (y - box[1]) / k);
      if (n === v || n === t) return;
      if (key === "v") v = n; else t = n;
      compute();
      player.go(player.i, true);
    });
    player.playWhenVisible();
  });

  /* =============================================================== small road maps */
  // The place of a number next to a road, above it or at its side.
  const beside = (x, y, x2, y2, q = 13, at = 0.5) => { const d = far(x2 - x, y2 - y) || 1, nx = (y2 - y) / d, ny = (x - x2) / d, s = ny > 0.01 ? -q : q; return [x + at * (x2 - x) + s * nx, y + at * (y2 - y) + s * ny]; };
  // The part of a line between two dots with the radius r.
  const between = (x, y, x2, y2, r) => { const d = far(x2 - x, y2 - y) || 1, a = r / d; return { x: x + a * (x2 - x), y: y + a * (y2 - y), x2: x2 - a * (x2 - x), y2: y2 - a * (y2 - y) }; };
  const walk = (path) => path.join(" → ");

  /* The map of the A* example. Each road is at least twice as long as the straight line between its ends, so
     h(v) = floor(2 * straight line from v to t) is a lower bound. */
  const TOWN = {
    pos: [[0, 1], [0, 5], [2, 3], [3, 5.6], [3.5, 0.5], [5, 2.5], [6.5, 5.2], [8, 1], [8, 3.5], [10.5, 5.5], [11, 2.5]],
    edges: [[0, 2, 6], [0, 4, 8], [1, 2, 6], [1, 3, 7], [2, 3, 8], [2, 4, 6], [2, 5, 8], [3, 6, 8], [4, 5, 6], [4, 7, 13], [5, 6, 7], [5, 8, 7], [6, 8, 5], [6, 9, 9], [7, 8, 5], [7, 10, 7], [8, 10, 9], [9, 10, 7]],
    s: 2, t: 10,
  };
  TOWN.g = both(11, TOWN.edges);
  const townBound = () => TOWN.pos.map(([x, y]) => Math.floor(2 * far(x - 11, y - 2.5)));

  /* -------------------------------------------------------------- A* step by step */
  const ASTAR = `Node u = key_node(heap.pop());
if (done[u]) continue;
done[u] = 1;
if (u == target) break;
// for each edge from u to v with the weight w:
Dist d = dist[u] + w;
if (d < dist[v]) { dist[v] = d; heap.push(make_key(d + h(v), v)); }`;

  // The steps of the C++ code on the small map, with the heap as a sorted list.
  function townSteps(h) {
    const { g, s, t } = TOWN, dist = infinite(g.n), parent = nobody(g.n), done = new Uint8Array(g.n), frames = [], star = h.some((x) => x > 0);
    let heap = [], ids = 0, settled = 0;
    const put = (v) => heap.push({ id: ids++, v, g: dist[v], h: h[v] });
    const snap = (say, line, more) => { heap.sort((a, b) => a.g + a.h - b.g - b.h || a.v - b.v); frames.push({ heap: heap.slice(), dist: [...dist], parent: [...parent], done: [...done], say, line, u: -1, ...more }); };
    dist[s] = 0;
    put(s);
    const seen = new Set(), first = (what) => !seen.has(what) && seen.add(what), nodes = (q) => `${q.length > 1 ? "nodes" : "node"} ${and(q)}`;
    snap(star ? `A key is the sum of **g(v)**, the distance from the start (blue), and **h(v)**, a lower bound for the rest of the way (turquoise). At first, the heap only contains node ${s}.` : "With h(v) = 0 for all nodes, the key of a node is simply its distance from the start. This is Dijkstra's algorithm.", []);
    while (heap.length) {
      const q = heap.shift(), u = q.v;
      if (done[u]) { snap(`Node ${u} has already been settled. This is its old key, which we skip.`, [1, 2], { u, out: q }); continue; }
      done[u] = 1;
      settled++;
      if (u === t) {
        snap(star ? `Node ${t} is the target, and we can stop after only **${settled} nodes**. All of the remaining keys are larger, which rules out a shorter path through any of these nodes.` : `Node ${t} is the target, but by now all of the **${settled} nodes** have been settled. Without a bound, the search has looked at the whole map.`, [4], { u, out: q, path: chain(parent, t) });
        break;
      }
      const near = heap.some((k) => k.g < q.g && !done[k.v]);
      snap(settled === 1 ? `Node ${u} has the only key and is settled.` : star && near && first("near") ? `Node ${u} has the smallest key, although some of the other nodes are closer to the start. Their bounds are larger because they're farther away from the target.`
        : !star && first("blind") ? `Node ${u} is closest to the start and comes next. The algorithm has no way of knowing that this node leads away from the target.` : `Node ${u} has the smallest key and is settled.`, [1, 3], { u, out: q });
      const fresh = [], better = [];
      for (let e = g.offset[u]; e < g.offset[u + 1]; e++) { const v = g.target[e], d = dist[u] + g.weight[e]; if (d < dist[v]) { (dist[v] < Infinity ? better : fresh).push(v); dist[v] = d; parent[v] = u; put(v); } }
      const all = [...fresh, ...better];
      const e = all.reduce((a, b) => (dist[b] + h[b] < dist[a] + h[a] ? b : a), all[0]);
      snap(!all.length ? (first("none") ? `The roads of node ${u} don't give us a shorter way to any other node.` : `There's no shorter way through node ${u} either.`) : settled === 1 ? `We reach ${inWords(all.length)} other nodes, whose keys go into the heap.${star ? ` For node ${e}, the sum is ${dist[e]} + ${h[e]} = ${dist[e] + h[e]}.` : ""}`
        : all.includes(t) ? "We've reached the target, but its distance isn't final until it comes out of the heap." : `From node ${u}, ${fresh.length ? `we reach ${nodes(fresh)}` : ""}${better.length ? `${fresh.length ? ", and " : ""}the way to ${nodes(better)} becomes shorter. The old key stays in the heap` : ""}.`, [6, 7], { u, news: all });
    }
    return frames;
  }

  register("astar-steps", (fig) => {
    const W = 872, H = 414, X = (v) => 46 + TOWN.pos[v][0] * 40.5, Y = (v) => 44 + TOWN.pos[v][1] * 58, BX = 612, UNIT = 7.9, TOP = 88, ROW = 32;
    const SIDE = [[0, -28], [0, 28], [-40, 0], [0, 28], [0, -28], [15, -27], [0, 28], [0, -28], [16, 27], [0, 28], [2, -28]];
    let mode = "astar";
    const ui = frame(fig, { title: "From s = 2 to t = 10", split: true, tabs: [["dijkstra", "Dijkstra"], ["astar", "A*"]], tab: mode, onTab: (q) => { mode = q; player.setFrames(townSteps(mode === "astar" ? townBound() : new Array(11).fill(0))); player.play(); } });
    const board = new Board(ui, W, H, { min: 700, grow: 1.12 }), code = new CodePanel(ui.side, ASTAR, "c++");
    function draw(f, i, instant) {
      const star = mode === "astar", h = star ? townBound() : null, list = [], path = f.path || [], onPath = (a, b) => path.some((v, j) => path[j + 1] === a && v === b);
      for (const [a, b] of TOWN.edges) list.push({ k: `r${a}-${b}`, t: "line", x: X(a), y: Y(a), x2: X(b), y2: Y(b), c: "is-road" });
      f.parent.forEach((p, v) => { if (p >= 0) { const on = onPath(p, v); list.push({ k: `e${p}-${v}`, t: "line", x: X(p), y: Y(p), x2: X(v), y2: Y(v), c: `is-wide ${on ? "is-ok" : "is-c5"}`, o: on ? 1 : f.done[v] ? 0.95 : 0.42, start: [X(p), Y(p)], time: 0.55, g: on ? 0.5 : 0 }); } });
      for (const [a, b, w] of TOWN.edges) { const [x, y] = beside(X(a), Y(a), X(b), Y(b), 12); list.push({ k: `w${a}-${b}`, t: "text", x, y, s: w, c: "is-tick", f: 11.5 }); }
      if (f.out) list.push({ k: `k${f.out.id}`, t: "dot", x: X(f.out.v), y: Y(f.out.v), r: 14, s: f.out.v, f: 13, c: "is-cur", hop: 24, time: 0.6 });
      TOWN.pos.forEach((_, v) => {
        const x = X(v), y = Y(v), seen = f.dist[v] < Infinity, [dx, dy] = SIDE[v];
        list.push({ k: `v${v}`, t: "dot", x, y, r: 15, s: v, f: 13, c: v === f.u ? `is-f ${f.path ? "is-ok" : "is-cur"}` : f.done[v] ? "is-f is-c5" : seen ? "is-c5" : v === TOWN.t ? "is-c0" : "", g: v === f.u ? 0.9 : 0, z: f.done[v] ? 0.5 : 0.2, delay: f.out && v === f.u ? 0.35 : 0 });
        if (star) list.push({ k: `h${v}`, t: "text", x: x + dx + (seen ? 7 : -3.8 * String(h[v]).length), y: y + dy, s: h[v], a: "start", c: "is-num is-c1", f: 12.5 });
        if (seen) list.push({ k: `g${v}`, t: "text", x: x + dx + (star ? -7 : 3.8 * String(f.dist[v]).length), y: y + dy, s: f.dist[v], a: "end", c: "is-num is-c5", f: 12.5 });
        if (seen && star) list.push({ k: `p${v}`, t: "text", x: x + dx, y: y + dy, s: "+", f: 11.5 });
      });
      list.push({ k: "s", t: "text", x: X(TOWN.s) - 4, y: Y(TOWN.s) - 27, s: "s", c: "is-strong is-c5", f: 15 }, { k: "t", t: "text", x: X(TOWN.t) + 25, y: Y(TOWN.t), s: "t", c: "is-strong is-c0", f: 15 });
      // the heap, with the smallest key on top
      list.push({ k: "name", t: "text", x: BX - 32, y: 20, s: "the heap", a: "start", c: "is-strong", f: 14 }, { k: "q1", t: "area", x: BX - 32, y: 40, w: 12, h: 12, r: 3.5, c: "bd-solid is-c5" }, { k: "q2", t: "text", x: BX - 14, y: 46, s: "g: distance from s", a: "start", f: 12 });
      if (star) list.push({ k: "q3", t: "area", x: BX + 118, y: 40, w: 12, h: 12, r: 3.5, c: "bd-solid is-c1" }, { k: "q4", t: "text", x: BX + 136, y: 46, s: "h: bound to t", a: "start", f: 12 });
      f.heap.forEach((q, r) => {
        const y = TOP + r * ROW, old = f.done[q.v] || q.g > f.dist[q.v], o = old ? 0.4 : 1, from = [X(q.v), Y(q.v), 6, 6], delay = f.news && f.news.includes(q.v) ? 0.12 * f.news.indexOf(q.v) : 0, more = { o, start: from, delay, time: 0.6, g: 0 };
        if (q.g) list.push({ k: `a${q.id}`, t: "cell", x: BX + (q.g * UNIT) / 2, y, w: q.g * UNIT - 2, h: 22, r: 6, s: q.g, f: 12, c: "is-f is-c5 is-mono", ...more });
        if (q.h) list.push({ k: `b${q.id}`, t: "cell", x: BX + (q.g + q.h / 2) * UNIT, y, w: q.h * UNIT - 2, h: 22, r: 6, s: q.h, f: 12, c: "is-f is-c1 is-mono", ...more });
        list.push({ k: `k${q.id}`, t: "dot", x: BX - 20, y, r: 11.5, s: q.v, f: 12, c: "is-c5", ...more }, { k: `z${q.id}`, t: "text", x: BX + (q.g + q.h) * UNIT + 7, y, s: q.g + q.h, a: "start", c: "is-num", f: 13, ...more, start: null, o: old ? 0.45 : 1 });
      });
      if (f.path && f.heap.length) { const x = BX + f.dist[TOWN.t] * UNIT, y = TOP + Math.max(1, f.heap.length) * ROW; list.push({ k: "end", t: "line", x, y: TOP - 20, x2: x, y2: y - 4, c: "is-ok is-bold is-dash" }, { k: "endt", t: "text", x, y: y + 10, s: `d(s, t) = ${f.dist[TOWN.t]}`, c: "is-strong is-ok", f: 13 }); }
      if (!f.heap.length && !f.path) list.push({ k: "empty", t: "text", x: BX, y: TOP, s: "empty", a: "start", f: 12 });
      board.draw(list, instant);
      ui.setCaption(f.say);
      code.set(f.line);
    }
    const player = new Player(fig, { frames: townSteps(townBound()), interval: 1900, apply: draw });
    player.playWhenVisible();
  });

  /* --------------------------------------------------------------- reduced costs */
  /* The map from the side. Each node stands on a pole of the height h(v), so a road from u to v falls by
     h(u) - h(v), and its reduced cost is its length minus this fall. */
  register("reduced-costs", (fig) => {
    const W = 872, H = 412, TALL = 8, X0 = 44, Y0 = 370, X = (v) => X0 + TOWN.pos[v][0] * 64 + (5.6 - TOWN.pos[v][1]) * 15, GY = (v) => Y0 - (5.6 - TOWN.pos[v][1]) * 31;
    const PRESET = { weights: () => new Array(11).fill(0), reduced: townBound, bad: () => range(11, (v) => (v === 5 ? 16 : 0)) }, { g, s, t, edges } = TOWN, truth = astar(g, t, -1, null).dist;
    let view = "reduced", h = PRESET[view](), last = -1;
    const ui = frame(fig, { title: "Reduced costs w(u, v) − h(u) + h(v)", tabs: [["weights", "Weights"], ["reduced", "Reduced costs"], ["bad", "Inconsistent h"]], tab: view, onTab: (q) => { view = q; h = PRESET[q](); last = -1; draw(); } });
    const board = new Board(ui, W, H, { min: 700, grow: 1.12 }), Y = (v) => GY(v) - h[v] * TALL;
    // the ground below the poles
    const floor = new Lines(board, [[mix("var(--vz-edge)", 22), 0.8], [mix("var(--vz-edge)", 26), 4]]), ends = [], kind = [], ground = (x, y) => [X0 + x * 64 + (5.6 - y) * 15, Y0 - (5.6 - y) * 31], PLACE = { "4-7": [0.8, 12], "6-9": [0.66, 12] };
    for (let x = -0.5; x <= 11.5; x += 1) { ends.push(...ground(x, 0), ...ground(x, 6)); kind.push(0); }
    for (let y = 0; y <= 6; y += 1) { ends.push(...ground(-0.5, y), ...ground(11.5, y)); kind.push(0); }
    for (const [a, b] of edges) { ends.push(X(a), GY(a), X(b), GY(b)); kind.push(1); }
    floor.set({ ends, kind });
    const back = range(11).sort((a, b) => TOWN.pos[a][1] - TOWN.pos[b][1]);
    function draw(instant) {
      const run = astar(g, s, t, (v) => h[v]), wrong = run.length > 24, list = [], bad = [];
      const onPath = (a, b) => run.path.some((v, i) => i && ((run.path[i - 1] === a && v === b) || (run.path[i - 1] === b && v === a)));
      for (const v of back) { list.push({ k: `f${v}`, t: "dot", x: X(v), y: GY(v), r: 3.2, c: "is-f is-c1", o: 0.7 }); if (h[v]) list.push({ k: `h${v}`, t: "line", x: X(v), y: GY(v), x2: X(v), y2: Y(v), c: "is-c1 is-bold", o: 0.62, start: [X(v), GY(v)] }, { k: `n${v}`, t: "text", x: X(v), y: GY(v) + 14, s: h[v], c: "is-num is-c1", f: 12.5 }); }
      for (const [a, b] of edges) if (onPath(a, b)) list.push({ k: `p${a}-${b}`, t: "line", x: X(a), y: Y(a), x2: X(b), y2: Y(b), c: `is-road ${wrong ? "is-c3" : "is-c5"}` });
      for (const [a, b, w] of edges) {
        const [u, v] = h[a] >= h[b] ? [a, b] : [b, a], cost = w - h[u] + h[v], flat = h[u] === h[v], tone = cost < 0 ? "is-bad" : cost === 0 ? "is-ok" : "";
        if (cost < 0) bad.push([u, v]);
        list.push({ k: `r${a}-${b}`, t: "line", ...(u === a ? between(X(a), Y(a), X(b), Y(b), flat ? 0 : 16) : (({ x, y, x2, y2 }) => ({ x, y, x2, y2 }))(between(X(b), Y(b), X(a), Y(a), flat ? 0 : 16))), head: flat ? 0 : 10, c: `is-bold ${tone}`, g: cost < 0 ? 0.5 : 0 });
        const [at, q] = PLACE[`${a}-${b}`] || [0.5, a === 2 && b === 4 || a === 4 && b === 5 ? (Y(5) < Y(4) ? -13 : 12) : 12], [x, y] = beside(X(a), Y(a), X(b), Y(b), q, at);
        list.push({ k: `w${a}-${b}`, t: "text", x, y, s: cost < 0 ? `−${-cost}` : cost, c: `is-num ${tone}`, f: 13 });
      }
      for (const v of back) list.push({ k: `v${v}`, t: "dot", x: X(v), y: Y(v), r: 14.5, s: v, f: 13, c: `is-grab ${v === s ? "is-f is-c5" : v === t ? "is-f is-c0" : v === last ? "is-cur" : ""}`, z: 0.5, g: v === last ? 0.5 : 0, say: `node ${v} with the height ${h[v]}` });
      list.push({ k: "s", t: "text", x: X(s) - 24, y: Y(s) - 6, s: "s", c: "is-strong is-c5", f: 15 }, { k: "t", t: "text", x: X(t) + 24, y: Y(t), s: "t", c: "is-strong is-c0", f: 15 });
      board.draw(list, instant);
      const over = range(11).filter((v) => h[v] > truth[v]), route = walk(run.path), many = bad.length > 1;
      if (last < 0 && view === "weights") ui.setCaption(`All of the nodes have the height h(v) = 0, and the numbers are simply the lengths of the roads. The shortest path is ${route}. You can drag the nodes up and down.`);
      else if (last < 0 && view === "reduced") ui.setCaption("A road now costs its length minus its fall. Since no road falls by more than its length, h is **consistent**. On the shortest path, the costs add up to 24 − h(2) = 6.");
      else if (!bad.length) ui.setCaption(`No road falls by more than its length, which makes h **consistent**. A* finds the shortest path ${route}.`);
      else ui.setCaption(`${many ? `The **${bad.length} red roads** fall` : "The red road falls"} by more than ${many ? "their" : "its"} length, and h isn't consistent. ${over.length ? `Moreover, h(${over[0]}) is now larger than the true distance, ${truth[over[0]]}.` : "Even so, every h(v) is still a lower bound."} ${wrong ? `A* returns a path of length **${run.length}**, but the shortest one has the length 24.` : "The path of A* happens to be the shortest one, but we can't rely on it."}`);
    }
    board.drag((key, x, y, phase) => { const v = +key.slice(1), up = Math.max(0, Math.min(26, Math.floor((GY(v) - 18) / TALL), Math.round((GY(v) - y) / TALL))); if (phase === "start" && last === v) return; if (up === h[v] && last === v) return; last = v; if (phase !== "start") h[v] = up; draw(true); });
    draw(true);
  });

  /* ====================================================== the search from both ends */
  // s = 0, a = 1, b = 2, x = 3, t = 4, and a side street at each end.
  const ENDS = { pos: [[92, 128], [290, 42], [582, 42], [436, 158], [780, 128], [112, 236], [760, 236]], name: ["s", "a", "b", "x", "t", "c", "d"], edges: [[0, 1, 6], [1, 2, 4], [2, 4, 6], [0, 3, 9], [3, 4, 9], [0, 5, 7], [4, 6, 7], [5, 3, 8], [6, 3, 8]], s: 0, t: 4 };
  ENDS.g = both(7, ENDS.edges);
  const BOTH = `if (top_f + top_b >= mu) break;
Node u = key_node(heap[dir].pop());
// for each edge from u to v with the weight w:
Dist d = dist[dir][u] + w;
if (d < dist[dir][v]) { dist[dir][v] = d; heap[dir].push(make_key(d, v)); }
if (dist[1 - dir][v] != INF) mu = std::min(mu, d + dist[1 - dir][v]);`;

  function endSteps(naive) {
    const { g, s, t, name } = ENDS, n = g.n, dist = [infinite(n), infinite(n)], parent = [nobody(n), nobody(n)], done = [new Uint8Array(n), new Uint8Array(n)], heap = [new Heap(), new Heap()], frames = [];
    let mu = Infinity, meet = null;
    const top = (d) => (heap[d].size ? distOf(heap[d].top) : 0), route = ([a, b]) => [...chain(parent[0], a).reverse(), ...chain(parent[1], b)];
    const snap = (say, line, more) => frames.push({ dist: dist.map((d) => [...d]), parent: parent.map((p) => [...p]), done: done.map((d) => [...d]), top: [top(0), top(1)], mu, path: meet && route(meet), say, line, u: -1, ...more });
    dist[0][s] = dist[1][t] = 0;
    heap[0].push(0, s);
    heap[1].push(0, t);
    const seen = new Set(), first = (what) => !seen.has(what) && seen.add(what);
    snap(naive ? "The two searches take turns, one from s and the other one from t. The naive rule stops as soon as some node has been settled by both of them." : "The two searches take turns. We write top_f and top_b for the smallest keys in their heaps, and mu for the length of the shortest path that we've seen so far.", []);
    for (let dir = 0; heap[0].size && heap[1].size; dir ^= 1) {
      const sum = top(0) + top(1);
      if (!naive && sum >= mu) { snap(`The smallest keys now add up to ${sum}, which is as much as mu. Since any other path would be at least as long, we can **stop**. The shortest path doesn't go through x at all.`, [1], { end: "ok" }); break; }
      if (!naive && mu < Infinity) snap(first("check") ? `Can we stop now? The smallest keys add up to ${sum}, which is less than mu = ${mu}. There could still be a shorter path, and we go on.` : `The smallest keys add up to ${sum}, still less than mu = ${mu}. We go on.`, [1], { check: true });
      const key = heap[dir].pop(), u = nodeOf(key), who = dir ? "backward" : "forward", old = mu;
      if (distOf(key) !== dist[dir][u]) continue;
      done[dir][u] = 1;
      if (naive && done[1 - dir][u]) {
        const d = dist[0][u] + dist[1][u];
        snap(`Node ${name[u]} is the first one that both searches have settled. The naive rule stops here and answers **${d}**, although the path through a and b only has the length 16.`, [], { u, end: "bad", mu: d, path: [...chain(parent[0], u).reverse(), ...chain(parent[1], u).slice(1)] });
        return frames;
      }
      let link = null;
      for (let e = g.offset[u]; e < g.offset[u + 1]; e++) {
        const v = g.target[e], d = dist[dir][u] + g.weight[e];
        if (d < dist[dir][v]) { dist[dir][v] = d; parent[dir][v] = u; heap[dir].push(d, v); }
        if (d + dist[1 - dir][v] < mu) { mu = d + dist[1 - dir][v]; meet = dir ? [v, u] : [u, v]; link = [v, d, dist[1 - dir][v]]; }
      }
      if (naive) mu = Infinity, meet = null;
      const settles = `The ${who} search settles ${name[u]}`;
      snap(naive ? (frames.length < 3 ? `${settles}.` : "So far, no node has been settled by both of the searches.") : !link ? (mu < Infinity ? `${settles}, but this doesn't lead to a shorter path.` : `${settles}. We haven't seen a path to t yet.`) : old === Infinity ? `${settles} and looks at the road to ${name[link[0]]}, which the other search has already reached. This gives us a first path of length ${link[1]} + ${link[2]} = ${mu}.`
        : `${settles} and finds a shorter path through ${name[link[0]]}. It has the length ${link[1]} + ${link[2]} = ${mu}, which is the new value of mu.`, link && !naive ? [2, 4, 6] : [2, 4, 5], { u, dir, link: link && !naive ? [u, link[0]] : null });
    }
    return frames;
  }

  register("bidir-steps", (fig) => {
    const W = 872, H = 402, P = ENDS.pos, UNIT = 34, TX = 98, TY = 336, FREE = 20;
    let mode = "rule";
    const ui = frame(fig, { title: "The end of a bidirectional search", split: true, tabs: [["rule", "Stopping rule"], ["naive", "Naive rule"]], tab: mode, onTab: (q) => { mode = q; player.setFrames(endSteps(mode === "naive")); player.play(); } });
    const board = new Board(ui, W, H, { min: 680, grow: 1.12 }), code = new CodePanel(ui.side, BOTH, "c++");
    function draw(f, i, instant) {
      const list = [], on = (a, b) => f.path && f.path.some((v, j) => j && ((f.path[j - 1] === a && v === b) || (f.path[j - 1] === b && v === a))), tone = f.end === "bad" ? "is-bad" : "is-ok";
      for (const [a, b] of ENDS.edges) list.push({ k: `r${a}-${b}`, t: "line", x: P[a][0], y: P[a][1], x2: P[b][0], y2: P[b][1], c: `is-road ${on(a, b) ? tone : ""}` });
      for (const d of [0, 1]) f.parent[d].forEach((p, v) => { if (p >= 0) list.push({ k: `e${d}${p}-${v}`, t: "line", x: P[p][0], y: P[p][1], x2: P[v][0], y2: P[v][1], c: `is-wide ${d ? "is-c0" : "is-c5"}`, o: f.done[d][v] ? 1 : 0.5, start: P[p], time: 0.55 }); });
      if (f.link) list.push({ k: `m${f.link}`, t: "line", x: P[f.link[0]][0], y: P[f.link[0]][1], x2: P[f.link[1]][0], y2: P[f.link[1]][1], c: "is-ok is-wide", start: P[f.link[0]], time: 0.5, g: 0.6 });
      if (f.end) f.path.slice(1).forEach((v, j) => list.push({ k: `z${f.path[j]}-${v}`, t: "line", x: P[f.path[j]][0], y: P[f.path[j]][1], x2: P[v][0], y2: P[v][1], c: `is-wide ${tone}`, start: P[f.path[j]], delay: 0.18 * j, time: 0.25, g: 0.6 }));
      for (const [a, b, w] of ENDS.edges) { const [x, y] = beside(...P[a], ...P[b], 14); list.push({ k: `w${a}-${b}`, t: "text", x, y, s: w, c: "is-tick", f: 12.5 }); }
      P.forEach(([x, y], v) => {
        const a = f.done[0][v], b = f.done[1][v], two = f.dist[0][v] < Infinity && f.dist[1][v] < Infinity, low = v === 3 || v > 4 ? 1 : -1;
        list.push({ k: `v${v}`, t: "dot", x, y, r: 18, s: ENDS.name[v], f: 14.5, c: v === f.u ? `is-f ${f.end === "bad" ? "is-bad" : f.dir ? "is-c0" : "is-c5"}` : a && b ? "is-f is-c1" : a ? "is-f is-c5" : b ? "is-f is-c0" : "", g: v === f.u ? 1 : 0, z: a || b ? 0.5 : 0.2 });
        for (const d of [0, 1]) if (f.dist[d][v] < Infinity) list.push({ k: `d${d}${v}`, t: "text", x: x + (two ? (d ? 18 : -18) : 0), y: y + 31 * low, s: `${d ? "b" : "f"} ${f.dist[d][v]}`, c: `is-num ${d ? "is-c0" : "is-c5"}`, f: 13, start: [x + (two ? (d ? 18 : -18) : 0), y] });
      });
      // The track is as long as mu. The two tops grow from its ends, and we can stop when they touch.
      const known = f.mu < Infinity, long = known ? f.mu : FREE, w = long * UNIT, end = TX + w, [a, b] = f.top, met = !!f.end && f.end === "ok";
      if (mode === "rule") {
        list.push({ k: "track", t: "area", x: TX, y: TY - 14, w, h: 28, r: 8, c: known ? "is-ok" : "is-dash", time: 0.7 });
        if (a) list.push({ k: "fa", t: "cell", x: TX + (a * UNIT) / 2, y: TY, w: a * UNIT - 2, h: 24, r: 7, s: `top_f = ${a}`, f: 12.5, c: "is-f is-c5 is-mono", start: [TX, TY, 2, 24], time: 0.7, g: met ? 0.8 : 0.15 });
        if (b) list.push({ k: "fb", t: "cell", x: end - (b * UNIT) / 2, y: TY, w: b * UNIT - 2, h: 24, r: 7, s: `top_b = ${b}`, f: 12.5, c: "is-f is-c0 is-mono", start: [end, TY, 2, 24], time: 0.7, g: met ? 0.8 : 0.15 });
        list.push({ k: "l0", t: "text", x: TX - 10, y: TY, s: "s", c: "is-strong is-c5", f: 15, a: "end" }, { k: "l1", t: "text", x: end + 10, y: TY, s: "t", c: "is-strong is-c0", f: 15, a: "start", time: 0.7 });
        list.push({ k: "mu", t: "text", x: TX + w / 2, y: TY + 36, s: known ? `mu = ${f.mu}` : "mu = ∞ (no path so far)", c: known ? "is-strong is-ok" : "", f: known ? 14.5 : 12.5, time: 0.7 });
        if (known && !f.end && a + b < f.mu) list.push({ k: "gap", t: "text", x: TX + ((a + f.mu - b) / 2) * UNIT, y: TY, s: `${f.mu - a - b} left`, f: 12, time: 0.7 });
      } else {
        const wrong = f.end === "bad";
        list.push({ k: "u1", t: "text", x: TX, y: TY - 28, s: "answer of the naive rule", a: "start", f: 12.5 }, { k: "u2", t: "text", x: TX, y: TY + 24, s: "true length", a: "start", f: 12.5 });
        list.push({ k: "track", t: "area", x: TX, y: TY - 16, w: 18 * UNIT, h: 24, r: 7, c: wrong ? "is-bad" : "is-dash" }, { k: "true", t: "area", x: TX, y: TY + 36, w: 16 * UNIT, h: 20, r: 6, c: "bd-solid is-ok", o: wrong ? 1 : 0.35 }, { k: "z2", t: "text", x: TX + 16 * UNIT + 10, y: TY + 46, s: "16", a: "start", c: "is-num is-ok", f: 14 });
        if (wrong) list.push({ k: "fa", t: "cell", x: TX + 4.5 * UNIT, y: TY - 4, w: 9 * UNIT - 2, h: 20, r: 6, s: "9", c: "is-f is-c5 is-mono", start: [TX, TY - 4, 2, 20], time: 0.7 }, { k: "fb", t: "cell", x: TX + 13.5 * UNIT, y: TY - 4, w: 9 * UNIT - 2, h: 20, r: 6, s: "9", c: "is-f is-c0 is-mono", start: [TX + 18 * UNIT, TY - 4, 2, 20], time: 0.7 }, { k: "z1", t: "text", x: TX + 18 * UNIT + 10, y: TY - 4, s: "18", a: "start", c: "is-num is-bad", f: 14 });
      }
      board.draw(list, instant);
      ui.setCaption(f.say);
      code.set(f.line);
    }
    const player = new Player(fig, { frames: endSteps(false), interval: 2100, apply: draw });
    player.playWhenVisible();
  });

  /* ================================================================ the Manhattan distance */
  /* A city whose streets are a grid, and a way of light from A to B. A worker of its own draws it with WebGL 2 (city-worker.js).
     The page writes the formula and has a handle on each point, which the reader can drag or move with the arrow keys. Without
     WebGL 2, the same file draws a flat map in the page. */
  const STREETS = new URL("city-worker.js?v=6d4a305300", document.currentScript.src), KATEX = new URL("../katex/katex.min.js?v=607cb26db8", document.currentScript.src);
  const script = (src) => new Promise((done, fail) => { const e = document.createElement("script"); e.src = src; e.onload = done; e.onerror = fail; document.head.append(e); });
  let cityScript = null, katexScript = null;
  const loadCity = () => (cityScript ||= script(STREETS));
  // A published page comes with its formulas and without KaTeX (_scripts/formulas.mjs). This figure is the only one that writes new formulas.
  const loadKatex = () => (katexScript ||= window.katex ? Promise.resolve() : script(KATEX));
  register("manhattan-distance", (fig) => {
    fig.dataset.plain = "1";      // the renderer of the other figures has nothing to draw here
    const { h, s } = V, ui = frame(fig, { title: "Manhattan distance (L1 norm)" }), box = h("div", { class: "city" }), lines = [h("span"), h("span")], voice = h("div", { class: "bd-voice", "aria-live": "polite" });
    const at = { a: [1, 2], b: [4, 6] }, name = { a: "A", b: "B" }, pair = (p) => `(${p[0]}, ${p[1]})`, holds = {};
    let canvas = h("canvas", { "aria-hidden": "true" }), worker = null, handle = null, waiting = [], on = false, asked = 0, paper = null, sheet = null, last = "", typeset = !!window.katex;
    const tell = (m) => { if (handle) handle(m); else waiting.push(m); };
    if (!typeset) { for (const l of lines) l.textContent = "\u00a0"; loadKatex().catch(() => {}).then(() => { typeset = true; write(); }); }
    box.append(canvas);
    for (const k of ["a", "b"]) box.append((holds[k] = h("div", { class: "city-hold", tabindex: 0, role: "application" })));
    ui.stage.append(box, h("div", { class: "city-sum" }, ...lines), voice);
    ui.setCaption("This is the distance you'd travel on a grid, moving only horizontally or vertically (like city blocks). You can drag A and B.");

    /* --- the formula */
    function write(moved) {
      const [ax, ay] = at.a, [bx, by] = at.b, dx = Math.abs(bx - ax), dy = Math.abs(by - ay), bars = (k, t) => `\\htmlClass{city-${k}}{\\lvert ${t} \\rvert}`, is = (k, n) => `\\htmlClass{city-${k}}{${n}}`;
      const parts = window.katex ? [`d_{\\text{Manhattan}}(A, B) = ${bars("x", "x_2 - x_1")} + ${bars("y", "y_2 - y_1")}`, `= ${bars("x", `${bx} - ${ax}`)} + ${bars("y", `${by} - ${ay}`)} = ${is("x", dx)} + ${is("y", dy)} = ${dx + dy}`]
        : ["d(A, B) = |x₂ − x₁| + |y₂ − y₁|", `= |${bx} − ${ax}| + |${by} − ${ay}| = ${dx} + ${dy} = ${dx + dy}`];
      if (typeset) parts.forEach((t, i) => { if (lines[i].dataset.t === t) return; lines[i].dataset.t = t; if (window.katex) window.katex.render(t, lines[i], { throwOnError: false, strict: false, trust: (c) => c.command === "\\htmlClass" }); else lines[i].textContent = t; });
      for (const k of ["a", "b"]) holds[k].setAttribute("aria-label", `${name[k]} ${pair(at[k])}. The arrow keys move it.`);
      if (moved) voice.textContent = `${name[moved]} ${pair(at[moved])}. The distance is ${dx} + ${dy} = ${dx + dy}.`;
    }

    /* --- the worker, or the flat map in the page */
    // The picture is drawn in units that are CSS pixels on a usual page. In full screen everything grows with it. If the figure is
    // narrow (or a full screen is higher than wide), there are fewer streets, and the camera looks more from above.
    const set = (w, h, u = 1) => { for (const [key, v] of [["--w", w], ["--h", h], ["--u", u]]) ui.stage.style.setProperty(key, v); };
    function size() {
      const room = ui.stage.clientWidth || 691, full = document.fullscreenElement === fig, high = full ? innerHeight - (innerHeight > 540 ? 248 : 106) : Infinity, small = full ? room < 1.2 * high : room < 540;
      const nx = !small || room >= 452 ? 7 : room >= 400 ? 6 : 5, tall = small ? 390 : full ? (high < 400 ? 360 : 440) : Math.min(440, Math.round(0.579 * Math.max(660, room)));
      const w = Math.round(small ? 51 * (nx + 2.05) : full ? Math.min(2.4 * tall, Math.max(tall / 0.579, (tall * room) / high)) : Math.max(660, room));
      set(w, tall);
      const wide = box.clientWidth || w;
      set(w, tall, wide / w);
      return { type: "size", w, h: tall, nx, small, unit: wide / w, dpr: (Math.min(3, devicePixelRatio || 1) * wide) / w };
    }
    const fitted = () => { if (sheet) return; const m = size(), key = JSON.stringify(m); if (key !== last) { last = key; tell(m); } };
    const rgb = (v) => { const n = parseInt(v.trim().slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }, of = (key) => rgb(getComputedStyle(fig).getPropertyValue(key));
    const theme = () => ({ type: "theme", dark: document.documentElement.classList.contains("dark"), card: of("--fig"), x: of("--vz-cur"), y: of("--vz-c0") });
    const seen = () => tell({ type: "visible", on: on && !document.hidden });
    function begin(fn) {
      handle = fn;
      for (const m of [{ type: "calm", on: reduced.matches }, theme(), size(), { type: "points", n: asked, ...at }]) handle(m);
      seen(); waiting.forEach(handle); waiting = [];
    }
    function heard(m) {
      if (m.type === "ready") canvas.classList.add("is-on");
      else if (m.type === "points") {
        if (m.n !== asked) return;      // the reader has already pressed the next key
        Object.assign(at, { a: m.a, b: m.b });
        ["a", "b"].forEach((k, i) => Object.assign(holds[k].style, { left: `${100 * m.spots[i][0]}%`, top: `${100 * m.spots[i][1]}%` }));
        write();
      } else if (m.type === "error" && worker) { console.warn("manhattan-distance:", m.message); worker.terminate(); worker = handle = null; flat(); }
    }
    function flat() {
      const draw = () => {
        const map = s("svg", { "aria-hidden": "true" });
        canvas.replaceWith(map); begin(window.TiraCity.plain(map, heard));
        Promise.allSettled(['17px "KaTeX_Main"', 'italic 17px "KaTeX_Math"', '14px "Geist"'].map((f) => document.fonts.load(f))).then(() => tell({ type: "fonts" }));      // now the widths of the texts are right
      };
      if (window.TiraCity) draw(); else loadCity().then(draw, () => {});
    }

    /* --- the reader */
    const spot = (e) => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    box.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tell({ type: "pointer", at: spot(e) }); });
    box.addEventListener("pointerleave", () => tell({ type: "pointer", at: null }));
    for (const k of ["a", "b"]) {
      const e_ = holds[k];
      const ring = (yes) => tell({ type: "focus", key: yes ? k : "" });
      let held = false;
      const drop = () => { if (!held) return; held = false; e_.classList.remove("is-held"); tell({ type: "drop" }); };
      e_.addEventListener("pointerdown", (e) => { if (e.button) return; e_.setPointerCapture(e.pointerId); held = true; e_.classList.add("is-held"); ring(false); tell({ type: "grab", key: k, at: spot(e) }); });
      e_.addEventListener("pointermove", (e) => { if (held) tell({ type: "drag", at: spot(e) }); });
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) e_.addEventListener(t, drop);
      e_.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") tell({ type: "hover", key: k }); });
      e_.addEventListener("pointerleave", () => tell({ type: "hover", key: "" }));
      e_.addEventListener("focus", () => ring(e_.matches(":focus-visible")));
      e_.addEventListener("blur", () => ring(false));
      e_.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault(); e.stopPropagation();
        // The points are never on the same crossing, so an arrow key goes over the other point.
        const { nx } = size(), other = at[k === "a" ? "b" : "a"], go = (n) => [at[k][0] + n * d[0], at[k][1] + n * d[1]], q = pair(go(1)) === pair(other) ? go(2) : go(1);
        if (q[0] < 0 || q[1] < 0 || q[0] > nx || q[1] > 6) return;
        at[k] = q; write(k); tell({ type: "points", n: ++asked, ...at }); ring(true);
      });
    }

    /* --- the beginning */
    size(); write();
    if (/[?&]gpu=off\b/.test(location.search) || !canvas.transferControlToOffscreen || !window.Worker) flat();
    else {
      const file = (path) => new URL(`../${path}`, STREETS).href;
      worker = new Worker(STREETS);
      worker.onmessage = ({ data }) => heard(data);
      worker.onerror = (e) => { e.preventDefault(); heard({ type: "error", message: e.message || "the worker didn't start" }); };
      const off = canvas.transferControlToOffscreen(), w = worker;
      w.postMessage({ type: "init", canvas: off, fonts: [["Geist", file("fonts/geist-latin-wght-normal.woff2"), { weight: "100 900" }], ["KaTeX_Main", file("katex/fonts/KaTeX_Main-Regular.woff2")], ["KaTeX_Math", file("katex/fonts/KaTeX_Math-Italic.woff2"), { style: "italic" }]] }, [off]);
      begin((m) => w.postMessage(m));
    }
    const eye = new ResizeObserver(() => requestAnimationFrame(fitted));
    eye.observe(ui.stage); eye.observe(box); addEventListener("resize", fitted);
    new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; seen(); }, { rootMargin: "40px 0px" }).observe(box);
    document.addEventListener("visibilitychange", seen);
    new MutationObserver(() => tell(theme())).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    reduced.addEventListener("change", () => tell({ type: "calm", on: reduced.matches }));
    // On paper, it's a day in the same city, on white, and it always has the same size.
    V.onPaper(() => {
      if (sheet || !window.TiraCity || !canvas.isConnected) return;
      const c = h("canvas", { class: "is-on" });
      try { paper = window.TiraCity.engine(c, () => {}, true); } catch { return; }
      for (const m of [{ type: "theme", dark: false, card: [1, 1, 1], x: rgb("#2563eb"), y: rgb("#eb6834") }, { type: "size", w: 691, h: 400, nx: 7, small: false, unit: 1, dpr: 3 }, { type: "points", ...at }, { type: "draw" }]) paper(m);
      sheet = c; canvas.style.display = "none"; box.prepend(sheet); set(691, 400);
    }, true);
    addEventListener("afterprint", () => { if (!sheet) return; paper({ type: "end" }); sheet.remove(); sheet = paper = null; canvas.style.display = ""; size(); });
  });
  // The reader can print the page before the figure is in sight, and then there's no time to load the script.
  addEventListener("load", () => { if (document.querySelector('[data-viz="manhattan-distance"]')) (window.requestIdleCallback || setTimeout)(() => { loadKatex().catch(() => {}); loadCity().catch(() => {}); }, { timeout: 5000 }); });

  /* ======================================================== contraction hierarchies */
  // The map of chapter 20: a highway from 3 to 7, villages on both sides, and a country road through 8 and 9.
  const SMALL = {
    pos: [[0, 0.8], [0, 4.4], [1.6, 2.6], [3.2, 2.0], [5, 1.2], [6.8, 1.0], [8.6, 1.2], [10.4, 2.0], [5.2, 4.0], [8.4, 4.0], [12, 0.8], [12, 4.4]],
    edges: [[0, 2, 3], [1, 2, 4], [0, 1, 6], [2, 3, 3], [3, 4, 4], [4, 5, 4], [5, 6, 4], [6, 7, 4], [3, 8, 6], [8, 9, 6], [7, 9, 6], [7, 10, 3], [7, 11, 4], [10, 11, 5], [5, 8, 7]],
    order: [0, 10, 4, 6, 8, 9, 1, 11, 2, 3, 7, 5],
  };
  SMALL.g = both(12, SMALL.edges);
  const highway = (a, b) => b === a + 1 && a >= 3 && a <= 6;
  // Its nodes from above, on the left side of the board ...
  const onMap = (v) => [26 + SMALL.pos[v][0] * 32.5, 54 + (SMALL.pos[v][1] - 0.8) * 62];
  // ... and from the side. The nodes that are left lie on a sheet at the height `level`, and all others are at their own height.
  // Their distances from left to right are all the same, so that no node covers another one.
  const ACROSS = [1, 0, 2, 3, 5, 6, 8, 9, 4, 7, 11, 10];
  const fromSide = (v, level, step, own) => [492 + ACROSS[v] * 31.5, 352 - level * step - (own ? 0 : (4.4 - SMALL.pos[v][1]) * 6)];
  // An edge between two nodes. A shortcut is a curve that goes around its middle node.
  function link(k, P, a, b, mid, c, more) {
    const [x, y] = P(a), [x2, y2] = P(b), e = { k, t: "line", x, y, x2, y2, c, ...more };
    if (mid >= 0) { const d = far(x2 - x, y2 - y) || 1, nx = (y - y2) / d, ny = (x2 - x) / d, [mx, my] = P(mid), q = (mx - x) * nx + (my - y) * ny > 0 ? -Math.min(44, 0.24 * d) : Math.min(44, 0.24 * d); e.q = [(x + x2) / 2 + q * nx, (y + y2) / 2 + q * ny]; }
    return e;
  }
  // The place of its weight: beside the middle of the edge. Two weights stand further along, where no shortcut crosses them.
  const ALONG = { "m5-8": 0.7, "m5-7": 0.7 };
  const weightAt = (e) => {
    const t = ALONG[e.k] || 0.5, z = 2 * t - 1;
    if (!e.q) return beside(e.x + z * (e.x2 - e.x), e.y + z * (e.y2 - e.y), e.x2, e.y2, 11);
    const nx = e.q[0] - (e.x + e.x2) / 2, ny = e.q[1] - (e.y + e.y2) / 2, d = far(nx, ny) || 1, on = (a, b, c) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
    return [on(e.x, e.q[0], e.x2) + (15 * nx) / d, on(e.y, e.q[1], e.y2) + (15 * ny) / d];
  };
  const key2 = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  // The edges between the nodes that are left: [a, b, weight, middle node or -1], with a < b.
  function rest(K) { const list = []; for (let u = 0; u < K.n; u++) if (!K.gone[u]) K.out[u].forEach((a, v) => { if (u < v) list.push([u, v, ...a]); }); return list; }
  // A shortest path from u to w that avoids v and the nodes of `skip`, if it isn't longer than the limit.
  function detour(K, u, w, v, limit, skip) {
    const dist = infinite(K.n), parent = nobody(K.n), heap = new Heap();
    dist[u] = 0;
    heap.push(0, u);
    while (heap.size) {
      const key = heap.pop(), d = distOf(key), x = nodeOf(key);
      if (d > limit) return null;
      if (d > dist[x]) continue;
      if (x === w) return { length: d, path: chain(parent, w).reverse() };
      K.out[x].forEach((a, y) => { if (y !== v && !(skip && skip[y]) && d + a[0] < dist[y]) { dist[y] = d + a[0]; parent[y] = x; heap.push(dist[y], y); } });
    }
    return null;
  }
  // All pairs of neighbours of v, each with the way through v and maybe another one that is not longer.
  function pairs(K, v, skip) {
    const near = [...K.out[v].keys()].sort((a, b) => a - b), list = [];
    near.forEach((a, i) => near.slice(i + 1).forEach((b) => { const len = K.out[v].get(a)[0] + K.out[v].get(b)[0]; list.push({ v, a, b, len, other: detour(K, a, b, v, len, skip) }); }));
    return list;
  }
  const legs = (K, path) => path.slice(1).map((v, i) => [path[i], v, K.out[path[i]].get(v)[1]]);

  // The left side: the map, and in pale lines the roads that are already gone.
  function drawMap(list, { edges, here, node, pick, plain }) {
    for (const [a, b] of SMALL.edges) if (!here(a) || !here(b)) list.push({ ...link(`g${a}-${b}`, onMap, a, b, -1, ""), o: 0.5 });
    const lines = edges.map(([a, b, w, mid]) => [w, link(`m${a}-${b}`, onMap, a, b, mid, mid >= 0 ? "is-c1 is-wide" : highway(a, b) ? "is-road is-c3" : "is-road")]);
    for (const [, e] of lines) list.push(e);
    return () => {
      for (const [w, e] of lines) if (!plain || e.q) { const [x, y] = weightAt(e); list.push({ k: `w${e.k}`, t: "text", x, y, s: w, c: e.q ? "is-num is-c1" : "is-tick", f: e.q ? 12.5 : 11.5 }); }
      SMALL.pos.forEach((_, v) => { const [x, y] = onMap(v), q = node(v); list.push({ k: `n${v}`, t: "dot", x, y, r: here(v) ? 13 : 9, s: v, f: here(v) ? 12.5 : 10, z: here(v) ? 0.3 : 0, g: 0, say: `node ${v}`, ...q, c: `${pick && here(v) ? "is-pick" : ""} ${q.c}` }); });
    };
  }
  // The right side: the heights of the hierarchy on the left, and the sheet with the rest of the map.
  function drawSide(list, { edges, low, level, now, step, top, name = "rank", first = 0, node }) {
    const S = (v) => (level[v] < 0 ? fromSide(v, now, step) : fromSide(v, level[v], step, true)), X0 = 468, Y = (r) => 352 - r * step;
    list.push({ k: "axis", t: "text", x: X0 - 20, y: Y(top) - 19, s: name, f: 11.5 });
    for (let r = 0; r <= top; r++) list.push({ k: `t${r}`, t: "text", x: X0 - 20, y: Y(r), s: r + first, c: "is-tick", f: 11 }, { k: `u${r}`, t: "line", x: X0 - 8, y: Y(r), x2: 866, y2: Y(r), c: "is-hair is-grid" });
    for (const [a, b, , mid] of low) list.push(link(`h${key2(a, b)}`, S, Math.min(a, b), Math.max(a, b), mid, mid >= 0 ? "is-c1 is-bold" : "is-bold", { o: 0.75 }));
    SMALL.pos.forEach((_, v) => { if (level[v] >= 0) list.push({ k: `s${v}`, t: "dot", x: S(v)[0], y: S(v)[1], r: 12, s: v, f: 11.5, z: 0.3, g: 0, ...node(v) }); });
    if (level.some((q) => q < 0)) {
      const y = Y(now), corner = [[X0 + 4, y + 5], [X0 + 356, y + 5], [X0 + 390, y - 27], [X0 + 38, y - 27]];
      list.push({ k: `f${now}`, t: "path", d: `M${corner.map((p) => p.join(" ")).join("L")}Z`, c: "is-fill is-c5", o: 0.55 });
      corner.forEach(([x, y1], i) => list.push({ k: `b${i}`, t: "line", x, y: y1, x2: corner[(i + 1) % 4][0], y2: corner[(i + 1) % 4][1], c: "is-c5", o: 0.6 }));
      for (const [a, b, , mid] of edges) list.push(link(`h${a}-${b}`, S, a, b, mid, mid >= 0 ? "is-c1 is-bold" : highway(a, b) ? "is-c3 is-bold" : "is-bold"));
      SMALL.pos.forEach((_, v) => { if (level[v] < 0) list.push({ k: `s${v}`, t: "dot", x: S(v)[0], y: S(v)[1], r: 10, s: v, f: 10.5, z: 0.3, g: 0, ...node(v) }); });
    }
    return S;
  }
  // The two lengths of a pair, as bars below the map.
  function drawPair(list, { v, a, b, len, other }) {
    const X = 144, U = 10.4, row = (k, y, name, n, c, end) => list.push({ k: `pn${k}`, t: "text", x: X - 9, y, s: name, a: "end", c: "is-code", f: 11.5 }, { k: `pb${k}`, t: "area", x: X, y: y - 8, w: n * U, h: 16, r: 4, c, start: [X, y - 8, 2, 16], time: 0.4 }, { k: `pt${k}`, t: "text", x: X + n * U + 8, y, s: end, a: "start", c: "is-num", f: 13 });
    row(0, 320, walk([a, v, b]), len, "bd-solid is-c5", len);
    if (other) row(1, 346, walk(other.path), other.length, "bd-solid is-ok", other.length); else row(1, 346, `without ${v}`, len, "is-dash", "longer");
  }

  register("ch-contract", (fig) => {
    const W = 872, H = 372, STEP = 26;
    const ui = frame(fig, { title: "Contracting a small map" });
    const caption = captions(ui), board = new Board(ui, W, H, { min: 700, grow: 1.12 });
    let order = SMALL.order.slice();                                   // the reader can change it
    // In the order of the chapter, several nodes share a caption. All other orders have a single one.
    const STORY = [
      [[0, 10], "We can simply remove nodes 0 and 10 because the direct road between their neighbours (green) is shorter than the path through them (blue)."],
      [[4, 6], "Removing nodes 4 and 6 leaves two gaps in the highway (yellow). Since any way around would be longer, we close the gaps with shortcuts (turquoise)."],
      [[8], "Node 8 has three neighbours, giving us three pairs to check. The shortcut through node 4 (green) already takes care of one pair, but the other two need shortcuts of their own."],
      [[9], "Although node 9 has three neighbours as well, we don't need any more shortcuts: the paths over the existing ones (green) are always shorter."],
      [[1, 11, 2, 3, 7], "The rest is easy: by the time we get to the remaining nodes, they have only one neighbour left and no path can run through them."],
      [[5], "Node 5 in the middle of the highway comes last and ends up at the top. Every edge on the right now leads from a less important node to a more important one."]];
    const RULE = "If there's a path around the node (green) that isn't longer than the one through it (blue), we don't need a shortcut. Otherwise we add one (turquoise).";
    const needs = (n) => { const all = n === 1 ? "one shortcut" : `${inWords(n)} shortcuts`; return n > 4 ? `Your order needs ${all}. The one in the chapter gets by with four.` : n === 4 ? `Your order needs ${all}, just like the one in the chapter.` : `Your order needs only ${all}. That's better than the one in the chapter, which needs four.`; };
    function steps() {
      const K = new Contraction(SMALL.g), frames = [], level = new Array(12).fill(-1), low = [];
      let made = 0;
      const snap = (say, more) => frames.push({ edges: rest(K), level: [...level], low: low.slice(), n: low.n || 0, made, say, ...more });
      const given = order.every((v, i) => v === SMALL.order[i]), about = (v) => (given ? STORY.find(([nodes]) => nodes.includes(v))[1] : RULE);
      snap("On the right, the whole map still lies at the bottom. Whenever we contract a node, it stays behind while the rest of the map moves up.");
      order.forEach((v, r) => {
        const add = [];
        for (const p of pairs(K, v)) {
          if (!p.other) add.push([p.a, p.b, p.len]);
          snap(about(v), { v, pair: p, way: legs(K, [p.a, v, p.b]), other: p.other && legs(K, p.other.path), add: add.slice() });
        }
        for (const x of K.out[v].keys()) low.push([v, x, ...K.out[v].get(x)]);
        K.remove(v);
        for (const [a, b, len] of add) if (K.arc(a, b, len, v)) { K.arc(b, a, len, v); made++; }
        level[v] = r;
        low.n = r + 1;
        snap(given || r < 11 ? about(v) : needs(made), { v, out: true });
      });
      return readable(frames, 2100);
    }
    function draw(f, i, instant) {
      const list = [], here = (v) => f.level[v] < 0, near = f.pair ? [f.pair.a, f.pair.b] : [], node = (v) => ({ c: v === f.v ? "is-f is-cur" : near.includes(v) ? "is-cur" : here(v) ? "" : "is-slot", g: v === f.v ? 0.8 : 0 });
      list.push({ k: "name1", t: "text", x: 14, y: 14, s: "the map from above", a: "start", c: "is-strong", f: 14 }, { k: "name2", t: "text", x: 474, y: 14, s: "the map from the side", a: "start", c: "is-strong", f: 14 }, { k: "count", t: "text", x: 424, y: 14, s: plural(f.made, "shortcut"), a: "end", c: f.made ? "is-c1" : "", f: 13 });
      const nodes = drawMap(list, { edges: f.edges, here, node, pick: true });
      if (f.way) f.way.forEach(([a, b, mid], j) => list.push(link(`y${j}`, onMap, a, b, mid, "is-c5 is-wide", { start: onMap(a), delay: 0.2 * j, time: 0.25, g: 0.4 })));
      if (f.other) f.other.forEach(([a, b, mid], j) => list.push(link(`z${j}`, onMap, a, b, mid, "is-ok is-wide", { start: onMap(a), delay: 0.5 + 0.16 * j, time: 0.2, g: 0.5 })));
      if (f.add) f.add.forEach(([a, b], j) => { const fresh = j === f.add.length - 1 && !f.pair.other; list.push(link(`x${a}-${b}`, onMap, a, b, f.v, "is-c1 is-wide", { start: fresh ? onMap(a) : null, delay: fresh ? 0.6 : 0, time: 0.5, g: fresh ? 0.9 : 0.2 })); });
      nodes();
      drawSide(list, { edges: f.edges, low: f.low, level: f.level, now: f.n, step: STEP, top: 11, node: (v) => ({ c: v === f.v ? "is-f is-cur" : f.level[v] < 0 ? "" : "is-c7", g: v === f.v ? 0.7 : 0 }) });
      if (f.pair) drawPair(list, f.pair);
      board.draw(list, instant);
      caption(f.say);
    }
    const player = new Player(fig, { frames: steps(), interval: 2100, apply: draw });
    board.pick((key) => {
      const v = +key.slice(1), f = player.frames[player.i], done = order.slice(0, f.n);
      if (key[0] !== "n" || done.includes(v)) return;
      order = [...done, v, ...[...SMALL.order, ...[]].filter((x) => x !== v && !done.includes(x))];
      const frames = steps(), at = frames.findIndex((q) => q.v === v);
      player.setFrames(frames, true);
      player.go(at);
      player.play();
    });
    tools(ui).button("The order of the chapter", () => { order = SMALL.order.slice(); player.setFrames(steps()); player.play(); });
    roomy(ui.caption)([...STORY.map(([, text]) => text), RULE]);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ a query that only goes up */
  // The hierarchy of the small map: its edges [v, higher node, weight, middle node], and the graph with only these edges.
  let TOWER = null;
  function tower() {
    if (TOWER) return TOWER;
    const K = new Contraction(SMALL.g), level = [], low = [];
    SMALL.order.forEach((v, r) => {
      const add = pairs(K, v).filter((p) => !p.other);
      K.out[v].forEach((a, x) => low.push([v, x, ...a]));
      K.remove(v);
      for (const { a, b, len } of add) { K.arc(a, b, len, v); K.arc(b, a, len, v); }
      level[v] = r;
    });
    const up = csr(12, low.map((e) => e[0]), low.map((e) => e[1]), low.map((e) => e[2])), middle = new Map(low.map(([v, x, , m]) => [key2(v, x), m]));
    return (TOWER = { level, low, up, mid: (a, b) => middle.get(key2(a, b)) });
  }
  const above = (g, v) => range(g.offset[v + 1] - g.offset[v], (i) => [g.target[g.offset[v] + i], g.weight[g.offset[v] + i]]);

  const meetAt = (n, v, gives) => `The two searches have settled ${inWords(n)} nodes when they meet at node ${v}. We add up the distances and get ${gives}.`, OPEN = "a first value for mu, but there may still be a shorter path";
  function climbSteps(s, t) {
    const { up, mid } = tower(), dist = [infinite(12), infinite(12)], parent = [nobody(12), nobody(12)], done = [new Uint8Array(12), new Uint8Array(12)], heap = [new Heap(), new Heap()], frames = [], WHO = ["forward", "backward"];
    let mu = Infinity, top = -1, settled = 0, stop = [false, false], say = "", met = "", found = "the shortest path";
    const snap = (more) => frames.push({ dist: dist.map((d) => [...d]), parent: parent.map((p) => [...p]), done: done.map((d) => [...d]), key: heap.map((q) => (q.size ? distOf(q.top) : -1)), stop: [...stop], mu, s, t, say, u: -1, ...more });
    dist[0][s] = dist[1][t] = 0;
    heap[0].push(0, s);
    heap[1].push(0, t);
    // The caption changes only when the two searches meet, when one of them stops, and after the search.
    say = "The forward search (blue) and the backward search (orange) take turns. Both only go up and never look at the nodes below.";
    snap();
    for (let dir = 0; heap[0].size || heap[1].size; dir ^= 1) {
      const q = heap[dir];
      if (!q.size) continue;
      if (distOf(q.top) >= mu) {
        q.a.length = 0;
        say = stop[1 - dir] ? `Now we can stop the ${WHO[dir]} search as well, which means that mu is the length of the shortest path.` : `We can stop the ${WHO[dir]} search because all of its remaining nodes are at least mu away.`;
        stop[dir] = true;
        snap();
        continue;
      }
      const key = q.pop(), u = nodeOf(key);
      if (distOf(key) !== dist[dir][u]) continue;
      done[dir][u] = 1;
      settled++;
      const meet = dist[0][u] + dist[1][u] < mu;
      if (meet) {
        mu = dist[0][u] + dist[1][u];
        top = u;
      }
      for (const [v, w] of above(up, u)) { const d = dist[dir][u] + w; if (d < dist[dir][v]) { dist[dir][v] = d; parent[dir][v] = u; q.push(d, v); } }
      if (meet) {
        say = met ? `The two searches meet again at node ${u}. This path is shorter, giving us a smaller value for mu.` : meetAt(settled, u, heap.some((h) => h.size && distOf(h.top) < mu) ? OPEN : "a first value for mu");
        met = met || meetAt(settled, u, "mu, the length of the shortest path");
      }
      snap({ u, dir, meet });
    }
    let path = [...chain(parent[0], top).reverse(), ...chain(parent[1], top).slice(1)];
    // If the search ended with the first meeting, there was no time for a shorter path.
    const end = frames[frames.length - 1];
    if (end.meet && frames.filter((f) => f.meet).length === 1) { end.say = met; found = "this path"; }
    const jumps = path.slice(1).map((v, i) => mid(path[i], v)).filter((m) => m >= 0).sort((a, b) => a - b), n = jumps.length;      // on this map, never more than two
    const edges = ["", " One of its edges is a shortcut (turquoise).", " Two of its edges are shortcuts (turquoise)."][n], using = ["", ", using one shortcut (turquoise) on the way", ", using two shortcuts (turquoise) on the way"][n];
    say = path.length === 2 ? `In the hierarchy, ${found} is a single edge${n ? `: the shortcut from ${s} to ${t} (turquoise)` : ""}.`
      : top === t ? `In the hierarchy, ${found} only climbs, because the target is its highest node.${edges}` : top === s ? `In the hierarchy, ${found} only descends, because the start is its highest node.${edges}`
        : `In the hierarchy, ${found} climbs to node ${top} and then descends to the target${using}.`;
    snap({ path: path.slice() });
    say = n ? `Replacing the ${n > 1 ? "shortcuts" : "shortcut"} by real roads brings back the ${n > 1 ? "valleys at nodes" : "valley at node"} ${and(jumps)}. The path is still exactly as long as before.` : `There are no shortcuts to replace: ${path.length > 2 ? "all edges of this path are" : "this edge is a"} real road${path.length > 2 ? "s" : ""}.`;
    for (;;) {
      const i = path.findIndex((v, j) => j + 1 < path.length && mid(v, path[j + 1]) >= 0);
      if (i < 0) break;
      const a = path[i], b = path[i + 1], m = mid(a, b);
      path = [...path.slice(0, i + 1), m, ...path.slice(i + 1)];
      snap({ path: path.slice(), u: m, open: [a, m, b] });
    }
    snap({ path: path.slice(), end: true });
    return readable(frames, 2100);
  }

  register("ch-query", (fig) => {
    const W = 872, H = 384, STEP = 26, { level, low, mid } = tower();
    let s = 0, t = 11;
    const ui = frame(fig, { title: "A query in the hierarchy" });
    const caption = captions(ui), board = new Board(ui, W, H, { min: 700, grow: 1.12 });
    function draw(f, i, instant) {
      const list = [], tone = ["is-c5", "is-c0"], P = f.path, on = (v) => P && P.includes(v);
      const node = (v) => {
        const a = f.done[0][v], b = f.done[1][v], ends = v === f.s ? "is-f is-c5" : v === f.t ? "is-f is-c0" : "";
        return { c: v === f.u ? `is-f ${P ? "is-ok" : tone[f.dir]}` : P ? (on(v) ? "is-f is-ok" : ends || "is-slot") : a && b ? "is-f is-c1" : a ? "is-f is-c5" : b ? "is-f is-c0" : ends, g: v === f.u ? 1 : 0 };
      };
      list.push({ k: "name1", t: "text", x: 14, y: 14, s: "the map", a: "start", c: "is-strong", f: 14 }, { k: "name2", t: "text", x: 474, y: 14, s: "the hierarchy", a: "start", c: "is-strong", f: 14 });
      const nodes = drawMap(list, { edges: SMALL.edges.map(([a, b, w]) => [a, b, w, -1]), here: () => true, node, pick: true });
      const S = drawSide(list, { edges: [], low, level, now: 0, step: STEP, top: 11, node: (v) => ({ ...node(v), c: `is-pick ${node(v).c}`, say: `node ${v} in the hierarchy` }) });
      if (!P) for (const d of [0, 1]) f.parent[d].forEach((p, v) => { if (p >= 0) list.push(link(`e${d}${p}-${v}`, S, p, v, mid(p, v), `is-wide ${tone[d]}`, { start: S(p), time: 0.5, o: f.done[d][v] ? 1 : 0.45 })); });
      if (P) P.slice(1).forEach((v, j) => {
        const u = P[j], m = mid(u, v), fresh = f.open && (v === f.u || u === f.u), late = f.open ? 0 : 0.14 * j, more = { time: f.open ? 0.5 : 0.22, delay: late, g: 0.6 };
        list.push(link(`p${u}-${v}`, S, u, v, m, `is-wide ${m >= 0 ? "is-c1" : "is-ok"}`, { ...more, start: fresh ? S(u === f.u ? v : u) : S(u) }));
        list.push(link(`q${u}-${v}`, onMap, u, v, m, `is-wide ${m >= 0 ? "is-c1" : "is-ok"}`, { ...more, start: fresh ? onMap(u === f.u ? v : u) : onMap(u) }));
      });
      nodes();
      // the nodes of the side view come after the lines of the searches
      SMALL.pos.forEach((_, v) => { const j = list.findIndex((q) => q.k === `s${v}`); list.push(...list.splice(j, 1)); });
      if (!P) SMALL.pos.forEach((_, v) => {
        const both = f.dist[0][v] < Infinity && f.dist[1][v] < Infinity, [x, y] = S(v);
        for (const d of [0, 1]) if (f.dist[d][v] < Infinity) list.push({ k: `d${d}${v}`, t: "cell", x: x + (both ? (d ? 15 : -15) : 0), y: y - 22, w: 26, h: 16, r: 5, s: f.dist[d][v], f: 11, c: `${tone[d]} is-mono`, g: 0, z: 0.1, start: [x, y, 4, 4] });
      });
      // each search stops when its smallest key is not below mu
      if (!P) {
        const X = 144, U = 10;
        [0, 1].forEach((d) => {
          const y = 322 + 26 * d, k = f.key[d], end = X + Math.max(0, k) * U + 8, word = f.stop[d] ? "stopped" : k < 0 ? "no nodes left" : `smallest key ${k}`, line = X + f.mu * U;
          list.push({ k: `kn${d}`, t: "text", x: X - 9, y, s: d ? "backward" : "forward", a: "end", c: tone[d], f: 12.5 }, { k: `kb${d}`, t: "area", x: X, y: y - 8, w: Math.max(2, (k < 0 ? 0 : k) * U), h: 16, r: 4, c: `bd-solid ${tone[d]}`, o: k < 0 ? 0 : 1, time: 0.5 }, { k: `kt${d}`, t: "text", x: line > end - 5 && line < end + 6.6 * word.length ? line + 8 : end, y, s: word, a: "start", f: 12, time: 0.5 });   // not across the line of mu
        });
        if (f.mu < Infinity) list.push({ k: "mu", t: "line", x: X + f.mu * U, y: 308, x2: X + f.mu * U, y2: 360, c: "is-ok is-bold is-dash" }, { k: "mut", t: "text", x: X + f.mu * U, y: 372, s: `mu = ${f.mu}`, c: "is-strong is-ok", f: 13 });
      } else list.push({ k: "sum", t: "text", x: 219, y: 336, s: `length ${f.mu}`, c: "is-strong is-ok", f: 15 });
      board.draw(list, instant);
      caption(f.say);
    }
    const player = new Player(fig, { frames: climbSteps(s, t), interval: 2100, apply: draw });
    const run = () => { player.setFrames(climbSteps(s, t)); player.play(); };
    board.pick((key) => { const v = +key.slice(1); if (v === t) return; if (v === s) s = t; t = v; run(); });
    tools(ui).button("Swap the start and the target", () => { [s, t] = [t, s]; run(); });
    roomy(ui.caption)([meetAt(11, 10, OPEN)]);
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ a table of distances */
  register("ch-table", (fig) => {
    const W = 872, H = 428, { level, low, up, mid } = tower(), SOURCES = [0, 1, 2], TARGETS = [4, 5, 6, 7, 8, 9, 10, 11], CX = 404, CW = 60, BY = 62, RH = 25, SY = BY + 9 * RH + 14, DY = SY + 52;
    const space = (v) => { const run = astar(up, v, -1, null); return run.order.map((k) => [k, run.dist[k]]); };
    const rows = [], B = new Map();
    TARGETS.forEach((t, j) => space(t).forEach(([k, d]) => { if (!B.has(k)) { B.set(k, new Array(8).fill(Infinity)); rows.push(k); } B.get(k)[j] = d; }));
    rows.sort((a, b) => a - b);
    const D = SOURCES.map(() => new Array(8).fill(null)), frames = [];      // D[s][j]: [distance, the node k that gave it]
    const snap = (say, more) => frames.push({ D: D.map((r) => r.slice()), si: -1, k: -1, say, won: [], ...more });
    snap("We've already run the backward searches and put the distances into the matrix B, one column per target. A dot (∞) means that the search didn't reach the node.");
    SOURCES.forEach((v, si) => {
      const F = space(v), others = "The searches from nodes 1 and 2 lead to the same two rows. Only the distances that we add are different.";
      snap(si ? others : "Now we search from node 0 and reach five nodes, but only 3 and 5 have a row in B. We can forget about the others because no backward search ever gets there.", { si, F });
      for (const [k, d] of F.filter(([q]) => B.has(q))) {
        const won = [];
        B.get(k).forEach((b, j) => { if (b < Infinity && (!D[si][j] || d + b < D[si][j][0])) won.push(j); });
        const old = D[si].slice();
        for (const j of won) D[si][j] = [d + B.get(k)[j], k];
        snap(si ? others : "We add the distances of nodes 3 and 5 to their rows, all eight entries at once. A sum enters the table D if it's smaller than what was there before.", { si, F, k, d, won, old });
      }
    });
    snap("Handling eight targets at a time, we've computed all 24 distances in only six steps. The distance from 0 to 11 (dark green) is the one that we already know from the query.", { end: true });
    readable(frames, 2400);
    const ui = frame(fig, { title: "Filling a distance table" });
    const caption = captions(ui), board = new Board(ui, W, H, { min: 740, grow: 1.12 });
    const X = (j) => CX + j * CW, small = (v) => { const [x, y] = fromSide(v, level[v], 26, true); return [28 + (x - 492) * 0.77, 48 + (y - 66) * 0.76]; };
    const show = (b) => (b === Infinity ? "·" : b);
    function draw(f, i, instant) {
      const list = [], from = new Map(f.F || []), lit = (v) => from.has(v);
      // the hierarchy on the left, with the nodes that the search from the source reaches
      list.push({ k: "n0", t: "text", x: 14, y: 14, s: f.si < 0 ? "the hierarchy" : `the search from ${SOURCES[f.si]}`, a: "start", c: "is-strong", f: 14 });
      for (const [a, b, , m] of low) { const on = lit(a) && lit(b); list.push(link(`h${a}-${b}`, small, a, b, m, `${on ? "is-c5 is-bold" : ""}`, { o: on ? 0.9 : 0.55 })); }
      SMALL.pos.forEach((_, v) => { const [x, y] = small(v); list.push({ k: `s${v}`, t: "dot", x, y, r: 11, s: v, f: 11, c: v === f.k ? "is-f is-cur" : lit(v) ? "is-f is-c5" : TARGETS.includes(v) ? "is-c0" : "", o: f.si < 0 || lit(v) ? 1 : 0.55, g: v === f.k ? 0.9 : 0, z: 0.3 }); });
      (f.F || []).forEach(([k, d], j) => { const x = 28 + (j % 6) * 46, y = 306 + Math.floor(j / 6) * 48, has = B.has(k); list.push({ k: `F${f.si}-${k}`, t: "cell", x: x + 4, y: y + 28, w: 40, h: 40, r: 9, s: d, f: 14, sub: null, c: `is-mono ${k === f.k ? "is-f is-cur" : has ? "is-c5" : "is-slot"}`, start: [...small(k), 8, 8], delay: f.k < 0 ? 0.08 * j : 0, g: k === f.k ? 0.7 : 0 }, { k: `f${f.si}-${k}`, t: "text", x: x + 4, y: y - 1, s: `k = ${k}`, f: 11.5, c: k === f.k ? "is-cur" : "" }); });
      // B
      list.push({ k: "nb", t: "text", x: CX - 88, y: 14, s: "B: distances d(k, t)", a: "start", c: "is-strong", f: 14 });
      TARGETS.forEach((t, j) => list.push({ k: `T${t}`, t: "text", x: X(j), y: 38, s: `t = ${t}`, c: "is-c0", f: 12 }));
      rows.forEach((k, r) => {
        const y = BY + r * RH, on = k === f.k;
        list.push({ k: `K${k}`, t: "text", x: CX - 42, y, s: `k = ${k}`, a: "end", c: on ? "is-strong is-cur" : lit(k) ? "is-c5" : "", f: 12.5 });
        B.get(k).forEach((b, j) => list.push({ k: `B${k}-${j}`, t: "cell", x: X(j), y, w: CW - 5, h: RH - 3, r: 5, s: show(b), f: 12, c: `is-mono ${on ? "is-cur" : b === Infinity ? "is-slot" : ""}`, g: 0, z: 0.1, o: f.k >= 0 && !on ? 0.5 : 1 }));
      });
      // the row plus the distance of k, and the table
      if (f.k >= 0) {
        list.push({ k: `S${f.k}`, t: "text", x: CX - 42, y: SY, s: `+ ${f.d}`, a: "end", c: "is-strong is-cur", f: 14 });
        B.get(f.k).forEach((b, j) => list.push({ k: `S${f.si}-${f.k}-${j}`, t: "cell", x: X(j), y: SY, w: CW - 5, h: RH, r: 5, s: b === Infinity ? "·" : b + f.d, f: 12.5, c: `is-mono ${f.won.includes(j) ? "is-ok" : "is-slot"}`, g: 0, start: [X(j), BY + rows.indexOf(f.k) * RH], delay: 0.025 * j, time: 0.5 }));
      }
      list.push({ k: "nd", t: "text", x: CX - 88, y: DY - 26, s: "D: distances d(s, t)", a: "start", c: "is-strong", f: 14 });
      SOURCES.forEach((v, si) => {
        const y = DY + si * 28, on = si === f.si;
        list.push({ k: `V${v}`, t: "text", x: CX - 42, y, s: `s = ${v}`, a: "end", c: on ? "is-strong is-c5" : "is-c5", f: 12.5 });
        TARGETS.forEach((t, j) => {
          const now = f.D[si][j], fresh = on && f.won.includes(j), old = fresh ? f.old[j] : null;
          list.push({ k: `E${si}-${j}`, t: "cell", x: X(j), y, w: CW - 5, h: 25, r: 6, c: "is-slot", g: 0, z: 0 });
          if (old) list.push({ k: `D${si}-${j}-${old[1]}`, t: "cell", x: X(j), y, w: CW - 5, h: 25, r: 6, s: old[0], f: 12.5, c: "is-mono is-c2", g: 0 });
          if (now) list.push({ k: `D${si}-${j}-${now[1]}`, t: "cell", x: X(j), y, w: CW - 5, h: 25, r: 6, s: now[0], f: 12.5, c: `is-mono ${fresh || (f.end && si === 0 && j === 7) ? "is-f is-ok" : "is-c2"}`, g: fresh ? 0.35 : 0, start: [X(j), SY], delay: fresh ? 0.75 + 0.03 * j : 0, time: 0.4 });
        });
      });
      board.draw(list, instant);
      caption(f.say);
    }
    const player = new Player(fig, { frames, interval: 2400, apply: draw });
    roomy(ui.caption)(frames.map((f) => f.say));
    player.playWhenVisible();
  });

  /* ------------------------------------------------------------ contraction in rounds */
  // The small map: in each round, the nodes that come before all of their neighbours in the order.
  function smallRounds() {
    const K = new Contraction(SMALL.g), frames = [], level = new Array(12).fill(-1), low = [], place = [];
    let made = 0, r = 0;
    SMALL.order.forEach((v, i) => { place[v] = i; });
    const snap = (say, more) => frames.push({ edges: rest(K), level: [...level], low: low.slice(), n: r, made, now: [], say, place, ...more });
    const LATER = "We don't need any more shortcuts from here on. However, the rounds are now so small that most of the threads have nothing to do.";
    snap("The small numbers show the order. Which nodes come before all of their neighbours?", { hold: 2 });
    while (level.some((q) => q < 0)) {
      const now = range(12).filter((v) => level[v] < 0 && [...K.out[v].keys()].every((x) => place[x] > place[v])), skip = new Uint8Array(12), best = new Map();
      for (const v of now) skip[v] = 1;
      for (const v of now) for (const p of pairs(K, v, skip)) if (!p.other) {
        const k = key2(p.a, p.b), old = best.get(k);
        if (!old || p.len < old.len) best.set(k, p);
      }
      const add = [...best.values()].filter(({ a, b, len }) => { const e = K.out[a].get(b); return !e || e[0] > len; });
      snap(r ? LATER : "There are five (blue). Since no two are neighbours, we can give each one to a different thread.", { now });
      for (const v of now) { K.out[v].forEach((a, x) => low.push([v, x, ...a])); K.remove(v); level[v] = r; }
      for (const { a, b, len, v } of add) { K.arc(a, b, len, v); K.arc(b, a, len, v); made++; }
      r++;
      snap(level.every((q) => q >= 0) ? "We end up with the same four shortcuts as when we contracted the nodes one by one."
        : r > 1 ? LATER : "Two of the threads have found a shortcut from 3 to 5 because their witness searches skip all nodes of the round. We keep the shorter one, which goes through node 4.", { now, out: true, fresh: add });
    }
    return readable(frames, 2600);
  }

  // The same on the city. Each round keeps the lines that are left before it, for the drawing.
  function* cityRounds(C) {
    const K = new Contraction(C.time.g), place = new Int32Array(C.n), rounds = [];
    orderOf(C).forEach((v, i) => { place[v] = i; });
    for (let left = range(C.n); left.length; ) {
      const first = (m, v) => { for (const x of m[v].keys()) if (place[x] < place[v]) return false; return true; };
      const now = left.filter((v) => first(K.out, v) && first(K.in, v)), skip = new Uint8Array(C.n), found = [], ends = [], kind = [];
      for (const v of now) skip[v] = 1;
      for (const u of left) K.out[u].forEach((a, v) => { if (u < v || !K.out[v].has(u)) { ends.push(C.x[u], C.y[u], C.x[v], C.y[v]); kind.push(a[1] < 0 ? 0 : 1); } });
      for (const [i, v] of now.entries()) { found.push(...K.shortcuts(v, skip)); if (i % 8 === 7) yield C.n - left.length + i; }
      for (const v of now) K.remove(v);
      K.add(found.sort((a, b) => a[2] - b[2]));
      rounds.push({ now, ends, kind, before: C.n - left.length, added: K.added });
      left = left.filter((v) => !skip[v]);
    }
    return rounds;
  }

  register("ch-rounds", (fig) => {
    const W = 872, H = 384, small = smallRounds(), THREADS = 8;
    let tab = "small", city = null, done = 0, started = false, C = null, streets = null, web = null, cloud = null;
    const ui = frame(fig, { title: "Contracting the nodes in rounds", tabs: [["small", "Small map"], ["city", "City"]], tab, onTab: (q) => { tab = q; open(); } });
    const caption = captions(ui), board = new Board(ui, W, H, { min: 700, grow: 1.12 }), k = 0.905, box = [4, 8, k], CX = 618, CY = 178, CH = 126;
    function drawSmall(f, i, instant) {
      const list = [], here = (v) => f.level[v] < 0, on = (v) => f.now.includes(v), node = (v) => ({ c: on(v) ? "is-f is-cur" : here(v) ? "" : "is-slot", g: on(v) ? 0.7 : 0 });
      list.push({ k: "name1", t: "text", x: 14, y: 14, s: "the map from above", a: "start", c: "is-strong", f: 14 }, { k: "name2", t: "text", x: 474, y: 14, s: "the map from the side", a: "start", c: "is-strong", f: 14 }, { k: "count", t: "text", x: 424, y: 14, s: plural(f.made, "shortcut"), a: "end", c: f.made ? "is-c1" : "", f: 13 });
      const nodes = drawMap(list, { edges: f.edges, here, node, plain: true });
      if (f.fresh) for (const { a, b, v } of f.fresh) { const e = list.find((q) => q.k === `m${a}-${b}`); if (e) Object.assign(e, { start: onMap(a), time: 0.6, g: 0.9 }); }
      nodes();
      SMALL.pos.forEach((_, v) => { const [x, y] = onMap(v); if (here(v)) list.push({ k: `o${v}`, t: "cell", x, y: y + (v === 1 || v === 11 || v === 8 || v === 9 ? 23 : -23), w: 24, h: 15, r: 5, s: f.place[v], f: 11, c: `is-mono ${on(v) ? "is-cur" : "is-slot"}`, g: 0, z: 0 }); });
      drawSide(list, { edges: f.edges, low: f.low, level: f.level, now: f.n, step: 60, top: 4, name: "round", first: 1, node: (v) => ({ c: on(v) ? "is-f is-cur" : here(v) ? "" : "is-c7", g: on(v) ? 0.6 : 0 }) });
      list.push(...threads(219, 340, f.out ? 0 : f.now.length));
      board.draw(list, instant);
      caption(f.say);
    }
    // Eight threads, and how many of them have something to do.
    const threads = (x, y, n) => [{ k: "th", t: "text", x: x - 92, y, s: `${THREADS} threads`, a: "end", f: 12.5 }, ...range(THREADS, (j) => ({ k: `th${j}`, t: "area", x: x - 80 + j * 24, y: y - 9, w: 19, h: 18, r: 5, c: j < n ? "bd-solid is-ok" : "", g: 0 }))];

    function drawCity(f, i, instant) {
      const n = city.length, R = city[Math.min(i, n - 1)], end = i === n, list = [], most = city[0].now.length, bw = (W - 8 - CX) / n, gone = end ? C.n : R.before, at = new Uint8Array(C.n), round = drawCity.round;
      if (end) web.set({ ends: [], kind: [] }); else web.set({ ends: R.ends.map((q, j) => q * k + box[j % 2]), kind: R.kind });
      for (const v of R.now) at[v] = 1;
      const c = new Array(C.n), size = new Float32Array(C.n);
      for (let v = 0; v < C.n; v++) {
        if (end) { const q = round[v] / (n - 1); c[v] = 2 + Math.min(15, Math.floor(16 * q)); size[v] = 0.5 + 1.5 * q ** 1.5; }
        else { c[v] = at[v] ? 1 : 0; size[v] = round[v] < i ? 0 : at[v] ? 1.15 : 0.55; }
      }
      cloud.set({ x: drawCity.x, y: drawCity.y, c, size }, { instant: true });
      list.push({ k: "c1", t: "text", x: CX, y: 18, s: end ? `${n} rounds` : `round ${i + 1} of ${n}`, a: "start", c: "is-strong", f: 15 });
      list.push({ k: "c2", t: "text", x: CX, y: 46, s: `${comma(end ? C.n : R.now.length)}`, a: "start", c: "is-num is-c3", f: 22 }, { k: "c3", t: "text", x: CX + 14 + 13.5 * comma(end ? C.n : R.now.length).length, y: 48, s: end ? "nodes contracted" : R.now.length === 1 ? "node in this round" : "nodes in this round", a: "start", f: 12.5 });
      city.forEach((q, j) => { const hh = Math.max(1.5, (CH * q.now.length) / most); list.push({ k: `b${j}`, t: "area", x: CX + j * bw, y: CY + 12 - hh, w: Math.max(1.5, bw - 1.2), h: hh, r: 1.5, c: `bd-solid ${j === i ? "is-c3" : j < i ? "is-c5" : "is-c7"}`, o: j <= i ? 1 : 0.4, g: j === i ? 0.6 : 0 }); });
      list.push({ k: "base", t: "line", x: CX, y: CY + 13, x2: W - 8, y2: CY + 13, c: "is-axis" }, { k: "x1", t: "text", x: CX, y: CY + 27, s: "1", c: "is-tick", a: "start" }, { k: "x2", t: "text", x: W - 8, y: CY + 27, s: n, c: "is-tick", a: "end" }, { k: "x3", t: "text", x: (CX + W - 8) / 2, y: CY + 27, s: "nodes per round", f: 11.5 });
      const rows = [["contracted", `${comma(gone)} of ${comma(C.n)}`], [end ? "shortcuts in rounds" : "shortcuts so far", comma(end ? city[n - 1].added : i ? city[i - 1].added : 0)]];
      if (end) rows.push(["shortcuts one by one", comma(ONE_BY_ONE)]);
      rows.forEach(([a, b], j) => list.push({ k: `r${j}`, t: "text", x: CX, y: 240 + 24 * j, s: a, a: "start", f: 12.5 }, { k: `v${j}`, t: "text", x: W - 8, y: 240 + 24 * j, s: b, a: "end", c: "is-num", f: 13 }));
      if (!end) { list.push({ k: "th", t: "text", x: CX, y: 312, s: `${THREADS} threads, ${R.now.length >= THREADS ? "all of them busy" : `${THREADS - R.now.length} of them idle`}`, a: "start", f: 12.5 }); range(THREADS, (j) => list.push({ k: `th${j}`, t: "area", x: CX + j * 30.5, y: 326, w: 25, h: 18, r: 5, c: j < R.now.length ? "bd-solid is-ok" : "", g: 0 })); }
      board.draw(list, instant);
      caption(f.say);
    }
    const waiting = () => { board.draw([{ k: "wait", t: "text", x: W / 2, y: H / 2, s: `${Math.floor((100 * done) / C.n)} % of the city contracted`, f: 14 }], true); caption("Your browser is contracting the city, which takes a moment."); };
    // One caption for each part of the film. The first round with too few nodes for the threads starts the last part.
    function cityFrames() {
      const n = city.length, few = city.filter((q) => q.now.length < THREADS).length, thin = city.findIndex((q) => q.now.length < THREADS), { late, all } = drawCity;
      return readable(range(n + 1).map((i) => ({ say: i === n ? `The colour shows the round, from blue (first) to yellow (last). Of the 100 most important nodes, ${late} lie on an avenue or a highway, compared to ${all} % of all nodes.`
        : i === 0 ? "There are so many nodes in the first round (yellow) that all threads have plenty to do." : i < thin ? "Round by round, the streets give way to shortcuts (turquoise), until hardly anything else is left."
          : `Unfortunately, the rounds also become smaller. In ${few} of the ${n}, there aren't enough nodes for all ${inWords(THREADS)} threads.` })), 420);
    }
    function open() {
      const isCity = tab === "city";
      if (isCity && !streets) {
        C = theCity();
        streets = new Lines(board, GROUND.map(([c, w], q) => [q ? c.replace(/ (\d+)%/, (_, p) => ` ${Math.round(p * 0.4)}%`) : c, w]));
        web = new Lines(board, [[mix("var(--vz-edge)", 78), 1], [mix("var(--vz-c1)", 62), 0.9]]);
        cloud = new Points(board, [box[0], box[1], C.W * k, C.H * k], { palette: [mix("var(--fg)", 42), "var(--vz-c3)", ...range(16, (q) => V.kit.ramp(q / 15))], size: 4.4, under: true });
        drawCity.x = C.x.map((x) => x / C.W);
        drawCity.y = C.y.map((y) => y / C.H);
      }
      if (streets) { streets.set(isCity ? ground(C, [box]) : { ends: [], kind: [] }); if (!isCity) { web.set({ ends: [], kind: [] }); cloud.set({ x: drawCity.x, y: drawCity.y, c: new Array(C.n).fill(0), size: new Float32Array(C.n) }, { instant: true }); } }
      if (isCity && !city) {
        fig.style.minHeight = `${fig.offsetHeight}px`;      // there is no bar while the browser works, and the text below should not move
        player.setFrames([0]);
        waiting();
        if (started) return;
        started = true;
        slices(cityRounds(C), (n) => { done = n; if (tab === "city") waiting(); }, (list) => { city = list; drawCity.round = new Int32Array(C.n); list.forEach((q, r) => { for (const v of q.now) drawCity.round[v] = r; }); const big = new Uint8Array(C.n), R = C.roads; for (let i = 0; i < R.length; i += 3) if (R[i + 2]) big[R[i]] = big[R[i + 1]] = 1; drawCity.late = orderOf(C).slice(-100).filter((v) => big[v]).length; drawCity.all = Math.round((100 * big.reduce((a, b) => a + b, 0)) / C.n); if (tab === "city") open(); });
        return;
      }
      player.interval = isCity ? 420 : 2600;
      const frames = isCity ? cityFrames() : small;
      player.setFrames(frames);
      fig.style.minHeight = "";
      room(frames.map((f) => f.say));      // after setFrames, because a caption without the bar of the player has more space below it
      player.play();
    }
    const room = roomy(ui.caption);
    room(small.map((f) => f.say));
    const player = new Player(fig, { frames: small, interval: 2600, apply: (f, i, instant) => { if (tab === "small") drawSmall(f, i, instant); else if (city) drawCity(f, i, instant); else waiting(); } });
    player.playWhenVisible();
  });

  // The city, the small map and the hierarchy, for the figures of viz-hierarchy.js.
  V.roads = { theCity, theHierarchy, hierarchyNow, orderOf, astar, upwards, csr, Contraction, Heap, LOW, SMALL, inWords, readable, roomy };
})();
