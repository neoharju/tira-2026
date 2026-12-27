/* Figures for chapter 16: maximum flow. An edge is a pipe of glass. The width of the pipe is its capacity, and the width of
   the water in it is the amount that flows through it. flow, residual, ford-fulkerson, min-cut, flow-slow and matching are
   also on a Finnish page, where the nodes have the numbers 1 to n and the code is another one. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, reduced } = V;
  const { Board, Lines, Points, Program, graph, t, tools, facts, film, swap, replay, rng, shuffle, ramp, range, plural, comma, fixed, nb, onView, workerStage } = V.kit;
  const CUTOUT_WORKER = new URL("cutout-worker.js?v=35e6fb0178", document.currentScript.src).href;

  const FI = V.lang === "fi";
  const narrow = (fig) => fig.clientWidth < 560;
  const name = (v) => String(t(v, v + 1));
  const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${t("and", "ja")} ${xs[xs.length - 1]}`);
  const mix = (c, share, other = "var(--fig)") => `color-mix(in srgb, ${c} ${share}%, ${other})`;

  /* The class `Network` of the chapter. An edge { from, to, room } has its opposite edge directly after it, so the opposite
     edge of i is i ^ 1. `tell` gets everything that happens, for the films. */
  class Network {
    constructor(n) { this.edges = []; this.of = range(n, () => []); this.tell = () => {}; }
    add(a, b, capacity) {
      this.of[a].push(this.edges.length);
      this.edges.push({ from: a, to: b, room: capacity });
      this.of[b].push(this.edges.length);
      this.edges.push({ from: b, to: a, room: 0 });
      return this.edges.length / 2 - 1;
    }
    flow(e) { return this.edges[2 * e + 1].room; }
    send(i, added) { this.edges[i].room -= added; this.edges[i ^ 1].room += added; }
    // Which nodes can we reach from this node through edges with room?
    reachable(start) {
      const result = this.of.map(() => false), queue = [start];
      result[start] = true;
      for (const v of queue) {
        for (const i of this.of[v]) { const { to, room } = this.edges[i], open = room > 0 && !result[to]; if (open) { result[to] = true; queue.push(to); } this.tell("reach", { node: v, i, to, room, open }); }
      }
      return result;
    }
    // The first version: depth-first search takes any path with room.
    anyPath(source, sink) {
      const visited = this.of.map(() => false);
      const go = (node, most) => {
        if (node === sink) { this.tell("sink", { node, most }); return most; }
        visited[node] = true;
        this.tell("call", { node, most });
        for (const i of this.of[node]) {
          const { to, room } = this.edges[i], open = room > 0 && !visited[to];
          this.tell("look", { node, i, to, room, open, seen: visited[to] });
          if (!open) continue;
          const added = go(to, Math.min(most, room));
          if (added > 0) { this.send(i, added); this.tell("back", { node, i, added }); return added; }
        }
        this.tell("give up", { node });
        return 0;
      };
      return go(source, Infinity);
    }
    // The version with rounds: the paths go from each level to the next one.
    findLevels(source, sink) {
      const queue = [source], by = [];
      this.level = this.of.map(() => -1);
      this.level[source] = 0;
      for (const v of queue) for (const i of this.of[v]) { const { to, room } = this.edges[i]; if (room > 0 && this.level[to] === -1) { this.level[to] = this.level[v] + 1; by.push(i); queue.push(to); } }
      this.tell("levels", { by });
      return this.level[sink] !== -1;
    }
    addFlow(node, sink, most, way = []) {
      if (node === sink) { this.tell("path", { way, added: most }); return most; }
      while (this.tried[node] < this.of[node].length) {
        const i = this.of[node][this.tried[node]], { to, room } = this.edges[i];
        if (room > 0 && this.level[to] === this.level[node] + 1) {
          const added = this.addFlow(to, sink, Math.min(most, room), [...way, i]);
          if (added > 0) { this.send(i, added); return added; }
        }
        this.tried[node]++;
      }
      return 0;
    }
    maxFlow(source, sink) {
      let total = 0;
      while (this.findLevels(source, sink)) {
        this.tried = this.of.map(() => 0);
        this.tell("round", {});
        for (let added; (added = this.addFlow(source, sink, Infinity)) > 0;) { total += added; this.tell("added", { added, total }); }
        this.tell("over", {});
      }
      return total;
    }
  }
  const net = (n, edges) => { const N = new Network(n); for (const [a, b, c] of edges) N.add(a, b, c); return N; };

  // The network of the chapter, its flow in the text, and the places of its nodes, which are the same in all figures.
  const EDGES = [[0, 1, 4], [0, 2, 6], [1, 2, 8], [1, 3, 3], [2, 4, 4], [3, 4, 5]], FLOW = [4, 3, 1, 3, 4, 3];
  const places = (x, y, w, h) => [[x, y + h / 2], [x + 0.36 * w, y], [x + 0.36 * w, y + h], [x + 0.76 * w, y], [x + w, y + h / 2]];

  /* The straight way from p to q. on(u, v) is the point after the share u of the way, and v to the right of it. `low` is 1 if
     the right side of the way is its lower side, and otherwise −1. */
  function way(p, q) {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, x = (q[0] - p[0]) / d, y = (q[1] - p[1]) / d;
    return { d, on: (u, v = 0) => [p[0] + x * d * u - y * v, p[1] + y * d * u + x * v], low: x > 0.01 || (x > -0.01 && y < 0) ? 1 : -1 };
  }
  const line = (k, [x, y], [x2, y2], more) => ({ k, t: "line", x, y, x2, y2, g: 0, ...more });
  /* A pipe of glass between the middles of two nodes, as a list of shapes. The water in it lies on the lower side, and light
     runs along it in the direction of the flow. The small arrows in the pipe show this direction too. A pipe without
     `water` shows only its capacity. */
  function pipe(k, p, q, { wide, water = null, r = 0, arrows = [0.2, 0.8], g = 0.05, o = 1 }) {
    const l = way(p, q), a = r / l.d, low = l.low * (wide - water) / 2, wet = water > 0.05, h = Math.max(3.2, 0.27 * wide), streams = water > 13 ? [-0.27, 0.02, 0.3] : water > 7 ? [-0.2, 0.22, 0.22] : [0, 0, 0];
    const [from, to] = q[0] < p[0] ? [1, 0] : [0, 1], S = [
      line(`${k}g`, l.on(from), l.on(to), { w: wide, c: "is-glass", o }),
      ...(water == null ? [] : [line(`${k}w`, l.on(from, low), l.on(to, low), { w: Math.max(0.01, water), c: "is-water is-flow", o: wet ? o : 0, g: wet ? g : 0 })]),
      ...(water == null ? [] : streams).map((u, j) => line(`${k}s${j}`, l.on(0, low + u * water), l.on(1, low + u * water), { w: water > 7 ? 1.9 : 1.7, c: `is-stream is-s${j} is-flow`, o: wet && (!j || u !== streams[j - 1]) ? o : 0 })),
      ...[-1, 1].map((s) => line(`${k}r${s}`, l.on(from, s * (wide / 2 + 0.6)), l.on(to, s * (wide / 2 + 0.6)), { w: 1.4, c: "is-wall", o })),
    ];
    arrows.forEach((u, j) => S.push(...tip(`${k}a${j}`, l, a + (1 - 2 * a) * u, 0, h, { o })));
    return S;
  }
  // The point of a small arrow after the share u of a way, and v to its right.
  const tip = (k, l, u, v, h, more) => [-1, 1].map((s) => line(`${k}${s}`, l.on(u - (0.7 * h) / l.d, v + 0.85 * s * h), l.on(u + (0.7 * h) / l.d, v), { c: "is-arrow", ...more }));

  /* The network with its opposite edges. A pipe has two lanes here: one for the room that is left in its direction, and one
     for the way back, which is as wide as the water in the pipe. Together, both always have the width of the capacity. */
  class Residual {
    constructor({ at, unit, r, f = 16, gap = 11, plate = [27, 22] }) { Object.assign(this, { at, unit, r, f, gap, plate, u: at.length }); }
    // The middle of the lane of edge i: a way from its first node to its second one, and how far to the right the lane lies.
    lane(N, i) {
      const { from, to, room } = N.edges[i], cap = room + N.edges[i ^ 1].room, l = way(this.at[from], this.at[to]), w = Math.max(1.6, this.unit * room);
      return { l, w, room, a: (this.r + 2) / l.d, v: (this.unit * cap + this.gap) / 2 - w / 2 };
    }
    lanes(N, look = () => ({})) {
      return N.edges.flatMap((_, i) => {
        const { l, w, room, a, v } = this.lane(N, i), back = i % 2 === 1, { o = 1, tips = 1 } = look(i), h = Math.max(3.6, 0.27 * w);
        return [
          line(`l${i}`, l.on(0, v), l.on(1, v), { w, c: back ? "is-back" : "is-lane", o: o * (room ? 1 : 0.55) }),
          ...(back ? [] : [-1, 1].map((s) => line(`l${i}r${s}`, l.on(0, v + s * (w / 2 + 0.6)), l.on(1, v + s * (w / 2 + 0.6)), { w: 1.3, c: "is-wall", o: o * (room ? 1 : 0) }))),
          ...tip(`l${i}a`, l, a + 0.7 * (1 - 2 * a), v, h, { o: o * tips * (room ? 1 : 0.55) }),
        ];
      });
    }
    // The meaning of the two lanes, with the left end of the first one at (x, y). The second one is below it, or `step` to its right.
    key(x, y, step = 0) {
      return [["is-lane", t("edge", "kaari")], ["is-back", t("opposite edge", "vastakkainen kaari")]].flatMap(([c, s], j) => {
        const u = x + step * j, v = y + (step ? 0 : 21 * j);
        return [line(`key${j}`, [u, v], [u + 24, v], { w: 9, c }), ...(j ? [] : [-1, 1].map((s) => line(`key${j}${s}`, [u, v + 5.1 * s], [u + 24, v + 5.1 * s], { w: 1.3, c: "is-wall" }))), { k: `keyt${j}`, t: "text", x: u + 36, y: v, s, f: 13, a: "start" }];
      });
    }
    // Bright lines along the lanes of these edges, in their order. The new ones grow.
    light(N, edges, more = () => ({})) {
      return edges.map((i, j) => { const { l, v, a } = this.lane(N, i), p = l.on(a, v); return line(`g${i}`, p, l.on(1 - a, v), { c: "is-cur is-wide is-flow", g: 0.24, start: p, time: 0.42, ease: "io", ...more(i, j) }); });
    }
    // The room of each edge as a number on its lane.
    plates(N, look = () => ({})) {
      return N.edges.map((_, i) => {
        const { l, room, a, v } = this.lane(N, i), [x, y] = l.on(a + 0.34 * (1 - 2 * a), v);
        return { k: `m${i}`, t: "cell", x, y, w: this.plate[0], h: this.plate[1], r: 7, s: String(room), f: this.f - 2.5, g: 0, z: 0.55, ...look(i), c: `is-num ${look(i).c || (room ? "" : "is-slot")}` };
      });
    }
  }

  /* The line of a cut runs from the upper edge of the drawing to the lower one, and the first group is on its left. It goes
     through the middle of each edge between the two groups and through no other edge. "13" is the middle of the edge
     between 1 and 3, "t13" a point at the top above it, "b24" one at the bottom, "o1" the way over node 1 and "u3" the
     one under node 3. The keys are the nodes of the first group. */
  const CUTS = { 0: "t01 01 02 b02", "01": "t13 13 12 02 b02", "02": "t01 01 12 24 b24", "03": "t34 34 u3 13 o1 01 02 b02", "012": "t13 13 24 b24", "013": "t34 34 12 02 b02", "023": "t01 01 12 13 o3 34 24 b24", "0123": "t34 34 24 b24" };
  function cutLine(group, at, r, bottom, right, n = 52) {
    const mid = (s) => [0, 1].map((j) => (at[s[0]][j] + at[s[1]][j]) / 2), P = [];
    const top = { t01: (m) => m[0] - 0.4 * m[1], t13: (m) => m[0], t34: (m) => Math.min(right - 6, m[0] + 0.85 * m[1]) }, low = { b02: -0.42, b24: 0.3 };
    for (const w of CUTS[group].split(" ")) {
      const s = w.slice(1);
      if (/^\d/.test(w)) P.push(mid(w));
      else if (w[0] === "t") P.push([top[w](mid(s)), 3]);
      else if (w[0] === "b") { const m = mid(s); P.push([m[0] + low[w] * (bottom - m[1]), bottom]); }
      else { const [x, y] = at[s], u = r + 15, way = w[0] === "u" ? [[0, u]] : [[-1.12 * u, -0.66 * u], [0, -u], [1.12 * u, -0.66 * u]]; P.push(...(w === "o1" ? way.reverse() : way).map(([a, b]) => [x + a, y + b])); }
    }
    // A smooth curve through these points, and then n + 1 points on it with the same distance.
    const Q = [], d = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1, L = P.length;
    for (let i = 0; i + 1 < L; i++) {
      const p1 = P[i], p2 = P[i + 1], p0 = P[i - 1] || [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = P[i + 2] || [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
      const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), mix2 = (a, b, ta, tb, x) => [0, 1].map((j) => (a[j] * (tb - x) + b[j] * (x - ta)) / (tb - ta));
      for (let u = 0; u < 24; u++) {
        const x = t1 + ((t2 - t1) * u) / 24, a = mix2(p0, p1, 0, t1, x), b = mix2(p1, p2, t1, t2, x), c = mix2(p2, p3, t2, t3, x);
        Q.push(mix2(mix2(a, b, 0, t2, x), mix2(b, c, t1, t3, x), t1, t2, x));
      }
    }
    Q.push(P[L - 1]);
    const far = [0];
    for (let i = 1; i < Q.length; i++) far.push(far[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    let i = 0;
    return range(n + 1, (j) => {
      const x = (far[far.length - 1] * j) / n;
      while (i + 2 < Q.length && far[i + 1] < x) i++;
      const u = Math.min(1, (x - far[i]) / (far[i + 1] - far[i] || 1));
      return [Q[i][0] + u * (Q[i + 1][0] - Q[i][0]), Q[i][1] + u * (Q[i + 1][1] - Q[i][1])];
    });
  }
  // The floor on both sides of a line: small dots in two colours. A change runs over the floor like a wave.
  class Sides {
    constructor(board, w, h, step, look = {}) {
      Object.assign(this, { board, w, h, at: [], c: null });
      for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) this.at.push([x, y]);
      this.cloud = new Points(board, [0, 0, w, h], { palette: ["var(--vz-side-a)", "var(--vz-side-b)"], size: 4, ground: true, arc: 0, ...look });
    }
    // The points of the line, and the place where the wave begins.
    set(line, from, instant) {
      const P = [...line, [line[line.length - 1][0], this.h + 9], [-9, this.h + 9], [-9, -9], [line[0][0], -9]], inside = ([x, y]) => P.reduce((on, [a, b], i) => { const [c, d] = P[(i + 1) % P.length]; return b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b) ? !on : on; }, false);
      const c = this.at.map((p) => (inside(p) ? 0 : 1)), old = this.c, d = this.at.map(([x, y]) => (from ? Math.hypot(x - from[0], y - from[1]) : 0)), far = Math.max(...d) || 1, still = instant || !old;
      this.c = c;
      this.board.clock(still ? 1 : 0);
      this.cloud.set({ x: this.at.map((p) => p[0] / this.w), y: this.at.map((p) => p[1] / this.h), c, at: d.map((x) => 0.02 + (0.9 * x) / far), was: { c: old || c } });
      if (!still) this.board.clock(1, reduced ? 0 : 0.7);
    }
  }

  /* A flow in the network of the chapter. The reader changes the amount in each pipe, and the figure says where the numbers
     can't be right. */
  register("flow", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 392 : 372, R = small ? 21 : 27, U = small ? 2.7 : 3.7, AT = small ? places(38, 62, 334, 268) : places(72, 66, 566, 240);
    const ui = frame(fig, { title: t("A flow from the source to the sink", "Voiko virtaus olla tällainen?") });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    let now = [...FLOW], sel = 3, hold = null;
    const into = (v, f = now) => EDGES.reduce((s, q, e) => s + (q[1] === v ? f[e] : 0), 0), out = (v, f = now) => EDGES.reduce((s, q, e) => s + (q[0] === v ? f[e] : 0), 0);

    function draw(instant) {
      const L = [], more = [1, 2, 3].map((v) => into(v) - out(v)), wrong = more.some((x) => x !== 0), sum = into(4);
      EDGES.forEach(([a, b, c], e) => L.push(...pipe(`p${e}`, AT[a], AT[b], { wide: U * c, water: U * now[e], r: R })));
      // Water that can't go on runs out around its node.
      more.forEach((x, i) => { const [cx, cy] = AT[i + 1]; L.push({ k: `f${i}`, t: "dot", x: cx, y: cy, r: x > 0 ? R + 5 + 2.6 * x : R, c: "is-puddle bd-flat", g: 0, o: x > 0 ? 1 : 0 }); });
      AT.forEach(([x, y], v) => {
        const d = v > 0 && v < 4 ? more[v - 1] : 0;
        L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 17 : 20, c: d ? "is-bad" : "", g: d ? 0.2 : 0, z: 0.5 });
        if (v > 0 && v < 4) L.push({ k: `d${v}`, t: "cell", x: x + 0.86 * R + 8, y: y + (v === 2 ? 1 : -1) * (0.86 * R + 4), w: 32, h: 22, r: 7, s: d ? `${d > 0 ? "+" : "\u2212"}${Math.abs(d)}` : "", f: 14, c: "is-bad is-f", g: 0, z: 0.9, o: d ? 1 : 0 });
      });
      EDGES.forEach(([a, b, c], e) => {
        const [x, y] = way(AT[a], AT[b]).on(0.5), on = e === sel;
        L.push({ k: `m${e}`, t: "cell", x, y, w: small ? 44 : 50, h: small ? 25 : 28, r: 8, s: `${now[e]}/${c}`, f: small ? 14 : 15.5, c: `is-num is-grab ${on ? "is-cur" : now[e] === c ? "is-full" : ""}`, g: on ? 0.12 : 0, z: on ? 0.9 : 0.6, say: t(`pipe from ${a} to ${b}, ${now[e]} of ${c}`, `kaari ${a + 1} → ${b + 1}, ${now[e]} / ${c}`) });
        if (on) for (const [k, dy, can] of [["up", -1, now[e] < c], ["down", 1, now[e] > 0]]) {
          const v = y + dy * (small ? 28 : 31), ink = `is-sign ${can ? "is-on" : ""}`;
          L.push({ k, t: "dot", x, y: v, r: small ? 12.5 : 13, c: `is-pick ${can ? "is-cur is-f" : ""}`, g: 0, z: 0.9, say: k === "up" ? t("more water", "lisää virtausta") : t("less water", "vähemmän virtausta") }, line(`${k}h`, [x - 5, v], [x + 5, v], { c: ink }));
          if (k === "up") L.push(line("upv", [x, v - 5], [x, v + 5], { c: ink }));
        }
      });
      const [sx, sy] = small ? [AT[4][0] + 6, AT[4][1] + 64] : [AT[4][0] + 74, AT[4][1] - 4];
      L.push({ k: "sum", t: "text", x: sx, y: sy, s: wrong ? "?" : String(sum), f: small ? 34 : 44, c: `is-num is-strong ${wrong ? "" : sum === 7 ? "is-ok" : ""}` }, { k: "of", t: "text", x: sx, y: sy + (small ? 26 : 32), s: wrong ? t("no flow", "ei virtaus") : t("litres", "virtaus"), f: 13.5 });
      L.push({ k: "src", t: "text", x: small ? 5 : AT[0][0], y: AT[0][1] + R + 16, s: t("source", "alku"), f: 13, a: small ? "start" : "middle" }, { k: "snk", t: "text", x: AT[4][0], y: AT[4][1] + R + (small ? 14 : 16), s: t("sink", "loppu"), f: 13 });
      board.draw(L, instant);
      show([[t("leaves the source", "lähtee alkusolmusta"), out(0)], [t("arrives at the sink", "tulee loppusolmuun"), sum], [t("a flow", "virtaus"), wrong ? t("no", "ei") : t("yes", "kyllä"), wrong ? "is-bad" : "is-ok"]]);
      ui.setCaption(say(more, sum));
    }
    const litres = (n) => (n === 0 ? "no water" : plural(n, "litre"));
    function say(more, sum) {
      const i = more.findIndex((x) => x !== 0), v = i + 1;
      if (i >= 0) {
        const a = into(v), b = out(v);
        if (FI) return `Solmuun ${name(v)} tulee ${a}, mutta siitä lähtee ${b}. Virtauksessa näiden täytyy olla yhtä suuret.`;
        return a > b ? `Node ${v} gets ${litres(a)} but ${b ? `sends on only ${b}` : "sends nothing on"}. The rest can't just disappear, so this **isn't a flow**.` : `Node ${v} sends on ${litres(b)} but ${a ? `gets only ${a}` : "gets nothing"}. Water can't come out of nowhere, so this **isn't a flow**.`;
      }
      if (sum === 7) return t("This is a **flow**, since every node sends on as much water as it gets. No other flow brings more water to the sink. You can change the amount in every pipe.", "Jokaiseen solmuun tulee yhtä paljon kuin siitä lähtee, joten tämä on **virtaus**. Sen suuruus on 7, eikä suurempaa ole. Voit muuttaa jokaisen kaaren lukua.");
      if (sum === 0) return t("Empty pipes are a flow as well, although nothing arrives at the sink. You can fill them with + and −, or drag a number up.", "Kaikki kaaret ovat tyhjiä. Tämäkin on virtaus, mutta sen suuruus on 0. Voit lisätä virtausta painamalla + tai vetämällä lukua ylöspäin.");
      return t("This is a **flow** as well, since every node sends on what it gets. The pipes could bring more water to the sink, though.", `Jokaiseen solmuun tulee yhtä paljon kuin siitä lähtee, joten tämä on **virtaus**. Sen suuruus on ${sum}, mutta suurempikin on mahdollinen.`);
    }
    const change = (e, f) => { const x = Math.max(0, Math.min(EDGES[e][2], f)); sel = e; now = now.map((q, j) => (j === e ? x : q)); draw(); };
    board.pick((k) => { if (k === "up" || k === "down") change(sel, now[sel] + (k === "up" ? 1 : -1)); });
    // A number goes up and down with the mouse: eight units of the board are one litre.
    board.drag((k, x, y, phase) => {
      const e = +k.slice(1);
      if (phase === "start") { hold = { y, f: now[e] }; if (sel !== e) { sel = e; draw(); } }
      else if (phase === "move" && hold) { const f = Math.round(hold.f + (hold.y - y) / 8); if (Math.max(0, Math.min(EDGES[e][2], f)) !== now[e]) change(e, f); }
      else if (phase === "end") hold = null;
    });
    const T = tools(ui);
    T.button(t("Empty the pipes", "Tyhjennä kaaret"), () => { now = EDGES.map(() => 0); draw(); });
    T.button(t("Back to the start", "Alkuun"), () => { now = [...FLOW]; sel = 3; draw(); });
    draw(true);
  });

  /* One path at a time. A film shows the two paths of the text, and the reader can click the nodes of other paths. */
  register("residual", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 440 : 430, R = small ? 20 : 25, AT = small ? places(34, 50, 350, 280) : places(82, 52, 596, 248), ROW = small ? 402 : 390;
    const ui = frame(fig, { title: t("Looking for paths with room", "Löytyykö vielä täydennyspolku?") });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), G = new Residual({ at: AT, unit: small ? 2.5 : 3.4, r: R, gap: small ? 10 : 12, plate: small ? [24, 20] : [28, 22], f: small ? 16 : 17 });
    let player = null, both = true, shown = null;

    /* A step has the rooms of all edges, the nodes of the path so far and the edges between them, and the paths that are
       ready. `p` says what has just happened. */
    const start = () => ({ p: "start", rooms: net(5, EDGES).edges.map((q) => q.room), nodes: [0], edges: [], ready: [] });
    const netOf = (s) => { const N = net(5, EDGES); N.edges.forEach((q, i) => { q.room = s.rooms[i]; }); return N; };
    const usable = (N, i) => N.edges[i].room > 0 && (both || i % 2 === 0);
    const onward = (s, N = netOf(s)) => N.of[s.nodes[s.nodes.length - 1]].filter((i) => usable(N, i) && !s.nodes.includes(N.edges[i].to));
    const reach = (s) => { const N = netOf(s), q = [0]; for (const v of q) for (const i of N.of[v]) if (usable(N, i) && !q.includes(N.edges[i].to)) q.push(N.edges[i].to); return q; };
    // The steps after a click on node v: one more edge, and at the sink also the water that goes along the path.
    function go(s, v) {
      const N = netOf(s), i = onward(s, N).find((e) => N.edges[e].to === v);
      if (i == null) return [];
      const next = { ...s, p: "step", nodes: [...s.nodes, v], edges: [...s.edges, i] };
      if (v !== 4) return [next];
      const added = Math.min(...next.edges.map((e) => s.rooms[e]));
      for (const e of next.edges) N.send(e, added);
      const done = { p: "sent", rooms: N.edges.map((q) => q.room), nodes: [0], edges: [], ready: [...s.ready, { nodes: next.nodes, added }], last: { nodes: next.nodes, edges: next.edges, added, old: s.rooms } };
      return [{ ...next, p: "full", added, hold: 2.6 }, { ...done, hold: 3 }];
    }
    function film1() {
      const F = [{ ...start(), hold: 3 }];
      for (const v of [1, 2, 4, 2, 1, 3, 4]) F.push(...go(F[F.length - 1], v).map((s) => ({ hold: 1.3, ...s })));
      F.push({ ...F[F.length - 1], p: "end", last: null, hold: 3 });
      return F;
    }

    function draw(s, instant) {
      const N = netOf(s), L = [], from = shown && s.p === "sent" && !instant ? s.last.old : null, hot = s.p === "full" ? s.edges.filter((i) => s.rooms[i] === s.added) : [], path = s.p === "sent" ? s.last.edges : s.edges;
      const next = ahead(s, N), over = s.nodes.length === 1 && !reach(s).includes(4), hide = (i) => (both || i % 2 === 0 ? 1 : 0);
      shown = s;
      L.push(...G.lanes(N, (i) => ({ o: hide(i) })));
      if (s.p !== "sent") L.push(...G.light(N, path));
      L.push(...G.plates(N, (i) => ({ o: hide(i), c: hot.includes(i) ? "is-cur is-f" : path.includes(i) ? "is-cur" : "", g: hot.includes(i) ? 0.3 : 0, z: hot.includes(i) ? 1 : 0.55, ...(from && from[i] !== s.rooms[i] ? { from: from[i], time: 0.8 } : {}) })));
      AT.forEach(([x, y], v) => {
        const on = s.nodes.includes(v) || (s.p === "sent" && s.last.nodes.includes(v)), end = v === s.nodes[s.nodes.length - 1], ready = next.includes(v);
        L.push({ k: `h${v}`, t: "dot", x, y, r: R + (small ? 5 : 6), c: "is-ring is-cur bd-flat", g: 0, z: 0, o: ready && !over ? 0.75 : 0 });
        L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 17 : 20, c: `is-pick ${s.p === "end" ? "" : s.p === "sent" ? (on ? "is-ok" : "") : on ? `is-cur ${end ? "is-f" : ""}` : ""}`, g: end && s.p !== "end" && s.p !== "sent" ? 0.2 : 0, z: ready ? 0.8 : 0.5, say: `${t("node", "solmu")} ${name(v)}` });
      });
      // The paths that are ready, with their amounts.
      const CW = small ? 80 : 94, X = (j) => (small ? 60 : 118) + CW / 2 + j * (CW + 7);
      L.push({ k: "pt", t: "text", x: small ? 51 : 104, y: ROW, s: t("paths", "polut"), f: 13.5, a: "end" });
      if (!s.ready.length) L.push({ k: "none", t: "text", x: X(0) - CW / 2 + 4, y: ROW, s: t("none so far", "ei vielä yhtään"), f: 13.5, a: "start" });
      s.ready.slice(-(small ? 4 : 6)).forEach((q, j, all) => { const id = s.ready.length - all.length + j; L.push({ k: `r${id}`, t: "cell", x: X(j), y: ROW, w: CW, h: 42, r: 8, c: "is-ok", g: 0, z: 0.3, start: [AT[4][0], AT[4][1]], hop: 20 }, { k: `ra${id}`, t: "text", x: X(j), y: ROW - 8, s: q.nodes.map(name).join(" "), f: small ? 13 : 14, c: "is-num", start: [AT[4][0], AT[4][1] - 8], hop: 20 }, { k: `rb${id}`, t: "text", x: X(j), y: ROW + 10.5, s: `+${q.added}`, f: 13.5, c: "is-num is-ok", start: [AT[4][0], AT[4][1] + 10], hop: 20 }); });
      L.push(...G.key(...(small ? [262, 336] : [560, 306])).map((q) => (/^keyt?1$/.test(q.k) ? { ...q, o: both ? 1 : 0 } : q)));
      board.draw(L, instant);
      const sum = s.ready.reduce((x, q) => x + q.added, 0);
      show([[t("litres so far", "virtaus tähän mennessä"), sum, sum === 7 ? "is-ok" : ""]]);
      ui.setCaption(say(s));
    }
    const arrow = (nodes) => nodes.map(name).join("\u00a0→\u00a0");
    // The nodes that the path can go to from its last node.
    const ahead = (s, N = netOf(s)) => (s.p === "full" ? [] : onward(s, N).map((i) => N.edges[i].to));
    function say(s) {
      const last = s.nodes[s.nodes.length - 1], sum = s.ready.reduce((x, q) => x + q.added, 0), can = reach(s).includes(4), next = ahead(s);
      if (s.p === "full") { const rooms = s.edges.map((i) => s.rooms[i]); return t(`The narrowest edge of this path only has room for **${s.added}**. This limits how much water we can send.`, `Polun ${arrow(s.nodes)} kaarten kapasiteetit ovat ${list(rooms)}. Pienin niistä on **${s.added}**, joten polku lisää virtausta ${s.added}:llä.`); }
      if (s.p === "sent" && can) return t("Every edge of the path loses as much room as we've sent, and its opposite edge gains the same amount.", `Polun jokaisen kaaren kapasiteetti pienenee ${s.last.added}:llä, ja vastakkaisen kaaren kapasiteetti kasvaa ${s.last.added}:llä.`);
      if (!can && s.nodes.length === 1) {
        if (sum === 7) return t("There's no path with room any more. This is the **maximum flow**, since the pipes can't bring more water to the sink.", "Solmusta 1 ei pääse enää solmuun 5. **Maksimivirtaus on 7**.");
        return t(`We're stuck with ${plural(sum, "litre")}, although 7 are possible. With the opposite edges, we could correct this, and you can turn them on again.`, `Ilman vastakkaisia kaaria solmusta 1 ei pääse enää solmuun 5, ja virtaus jää ${sum}:ään. Voit ottaa ne takaisin käyttöön.`);
      }
      if (s.nodes.length === 1 && !both && !s.ready.length) return t("The opposite edges are off, which means that a path can't take any water back. You can click the nodes of a path, one after the other.", "Vastakkaiset kaaret ovat pois käytöstä, joten polku ei voi perua virtausta. Voit muodostaa polun valitsemalla sen solmut järjestyksessä.");
      if (s.nodes.length === 1) return s.ready.length ? t(`Is there another path with room? You can start with node ${list(next.map(name)).replace(" and ", " or ")}.`, `Löytyykö vielä uusi polku? Voit valita solmun ${list(next.map(name))}.`)
        : t("Every edge shows how much **room** it has. The thin opposite edges have none yet. You can click the nodes of a path from the source to the sink, one after the other.", `Jokaisen kaaren vieressä on vastakkainen kaari, jonka kapasiteetti on aluksi 0. Voit muodostaa polun valitsemalla sen solmut järjestyksessä.`);
      const i = s.edges[s.edges.length - 1], back = i % 2 === 1, [a, b] = back ? [last, s.nodes[s.nodes.length - 2]] : [];
      if (!next.length) return t(`This is a dead end, since no edge with room leads on from node ${last}. You can click an earlier node of the path to go back.`, `Solmusta ${name(last)} ei pääse eteenpäin. Voit palata valitsemalla polun aiemman solmun.`);
      if (back) return t(`This is an **opposite edge**, which takes water back from the edge ${a}\u00a0→\u00a0${b}. It can't take back more than there is in the pipe.`, `Tämä on **vastakkainen kaari**. Se peruu virtausta kaarelta ${name(a)}\u00a0→\u00a0${name(b)}, joten sen kapasiteetti on tämän kaaren virtaus.`);
      return t(`From node ${last}, the path can go on to node ${list(next.map(name)).replace(" and ", " or ")}, since ${next.length > 1 ? "these edges still have" : "this edge still has"} room.`, `Polku jatkuu solmuun ${name(last)}. Siitä pääsee solmuun ${list(next.map(name)).replace(" ja ", " tai ")}.`);
    }

    player = film(fig, film1(), 900, draw, say);
    // The steps of the reader come after the present one, so the line of the player is also the way back.
    const then = (steps) => { if (!steps.length) return; const old = player.frames.slice(0, player.i + 1); player.pause(); swap(player, [...old, ...steps], old.length); if (steps.length > 1) player.play(); };
    board.pick((k) => {
      const v = +k.slice(1), s = player.frames[player.i];
      if (k[0] !== "n") return;
      const now = s.p === "full" ? go({ ...s, nodes: s.nodes.slice(0, -1), edges: s.edges.slice(0, -1) }, 4)[1] : s, j = now.nodes.indexOf(v);
      if (j >= 0) { if (j < now.nodes.length - 1) then([{ ...now, p: j ? "step" : "start", nodes: now.nodes.slice(0, j + 1), edges: now.edges.slice(0, j) }]); return; }
      then(go({ ...now, last: null }, v));
    });
    const T = tools(ui);
    T.toggle(t("Opposite edges", "Vastakkaiset kaaret"), [["on", t("on", "käytössä")], ["off", t("off", "pois")]], "on", (v) => {
      both = v === "on";
      const s = player.frames[player.i];
      then([{ ...s, p: "start", nodes: [0], edges: [], last: null }]);
    });
    T.button(t("Back to the start", "Alkuun"), () => { player.pause(); swap(player, [{ ...start() }]); });
  });

  const FLOW_CODE = {
    cpp: { max: `
long long max_flow(int source, int sink) {
    long long total = 0;  §start
    while (true) {
        visited_.assign(edges_of_.size(), false);  §start
        long long added = add_flow(source, sink, infinity);  §start,total
        if (added == 0) {  §end
            return total;  §end
        }
        total += added;  §total
    }
}`, add: `
long long add_flow(int node, int sink, long long most) {  §call
    if (node == sink) {  §sink
        return most;  §sink
    }
    visited_[node] = true;  §call
    for (int i : edges_of_[node]) {  §look
        auto [to, room] = edges_[i];  §look
        if (room > 0 && !visited_[to]) {  §look
            long long added = add_flow(to, sink, std::min(most, room));  §go
            if (added > 0) {  §back
                edges_[i].room -= added;  §back
                edges_[i ^ 1].room += added;  §back
                return added;  §back
            }
        }
    }
    return 0;  §none
}` },
    python: FI ? { max: `
def construct(self, source, sink):
    self.flow = self.graph.copy()  §start
    total = 0  §start
    while True:
        self.seen = set()  §start
        add = self.add_flow(source, sink, float("inf"))  §start,total
        if add == 0:  §end
            break  §end
        total += add  §total
    return total  §end`, add: `
def add_flow(self, node, sink, flow):  §call
    if node in self.seen:
        return 0
    self.seen.add(node)  §call
    if node == sink:  §sink
        return flow  §sink
    for next_node in self.nodes:  §look
        if self.flow[(node, next_node)] > 0:  §look
            new_flow = min(flow, self.flow[(node, next_node)])  §go
            inc = self.add_flow(next_node, sink, new_flow)  §go
            if inc > 0:  §back
                self.flow[(node, next_node)] -= inc  §back
                self.flow[(next_node, node)] += inc  §back
                return inc  §back
    return 0  §none` } : { max: `
def max_flow(self, source, sink):
    total = 0  §start
    while True:
        self.visited = [False] * len(self.edges_of)  §start
        added = self.add_flow(source, sink, infinity)  §start,total
        if added == 0:  §end
            return total  §end
        total += added  §total`, add: `
def add_flow(self, node, sink, most):  §call
    if node == sink:  §sink
        return most  §sink
    self.visited[node] = True  §call
    for i in self.edges_of[node]:  §look
        to, room = self.edges[i]  §look
        if room > 0 and not self.visited[to]:  §look
            added = self.add_flow(to, sink, min(most, room))  §go
            if added > 0:  §back
                self.edges[i][1] -= added  §back
                self.edges[i ^ 1][1] += added  §back
                return added  §back
    return 0  §none` },
  };

  /* The program: depth-first search goes along edges with room, and on its way back it changes the numbers. */
  register("ford-fulkerson", (fig) => {
    const small = narrow(fig), W = small ? 420 : 640, H = small ? 404 : 396, R = small ? 20 : 25, AT = small ? places(34, 66, 350, 270) : places(62, 72, 516, 248), MOST = t("most", "flow"), ADDED = t("added", "inc");
    const ui = frame(fig, { title: t("The search for a path in the program", "Miten haku muuttaa kapasiteetteja?"), split: true });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), program = new Program(ui, FLOW_CODE), G = new Residual({ at: AT, unit: small ? 2.5 : 3.3, r: R, gap: small ? 10 : 12, plate: small ? [24, 20] : [27, 21], f: small ? 16 : 16.5 });
    // Where the small sign with `most` stands next to each node.
    const SIGN = [[0, -1], [0, -1], [0, 1], [0, -1], [0, -1]].map(([x, y], v) => [Math.max(38, Math.min(W - 38, AT[v][0] + x)), AT[v][1] + y * (R + 17)]);
    let shown = null;

    /* The steps of the film. One step shows a node, all edges that the program looks at there without going on (`no`), and
       the edge that it takes (`take`). */
    function film1() {
      const N = net(5, EDGES), F = [];
      let total = 0, path = [], now = null, found = null;
      const add = (s) => { F.push({ rooms: N.edges.map((q) => q.room), path: [...path], total, ...s }); return F[F.length - 1]; };
      const seen = () => [...new Set(F.slice(found).filter((s) => s.node != null).map((s) => s.node))];
      if (FI) N.of = N.of.map((l) => [...l].sort((i, j) => N.edges[i].to - N.edges[j].to));      // the Finnish program goes through the nodes in their order
      N.tell = (what, q) => {
        if (what === "call") now = add({ p: "at", ...q, no: [], take: null });
        else if (what === "look") { if (now.node !== q.node) now = add({ p: "again", node: q.node, no: [], take: null }); if (q.open) { now.take = q.i; path.push(q.i); } else now.no.push(q); }
        else if (what === "sink") add({ p: "sink", ...q, hold: 2 });
        else if (what === "back") { path.pop(); add({ p: "back", ...q, hold: 1.4 }); }
        else if (what === "give up") { path.pop(); if (now.node === q.node) now.none = true; else now = add({ p: "again", node: q.node, no: [], take: null, none: true }); }
      };
      add({ p: "start", hold: 3 });
      for (;;) {
        found = F.length;
        const added = N.anyPath(0, 4), nodes = [0];
        if (!added) break;
        for (const s of F.slice(found)) if (s.take != null) nodes.push(N.edges[s.take].to);
        total += added;
        add({ p: "total", added, nodes, hold: 2.6 });
      }
      add({ p: "end", reached: seen(), hold: 3 });
      return tell(F);
    }
    // The English captions. A step that is like an earlier one shares its caption.
    function tell(F) {
      let search = 1, back = false, none = false, seen = false;
      for (const s of F) {
        const at = s.p === "at" || s.p === "again";
        if (s.p === "start") s.en = "The first call is for node 0. The parameter `most` says how much can go along the path so far. At the start, there's no limit yet.";
        else if (s.p === "total") {
          search++;
          s.en = search === 2 ? "The first path is finished. The next search starts from the beginning, and no node is visited yet." : "The program can't know yet whether there's another path, and so one more search is necessary.";
        }
        else if (s.p === "end") s.en = `The last search never reaches the sink. This means that there's no path left, and we have the maximum flow, **${s.total}**.`;
        else if (s.none) { s.en = none ? "This call has no other edge with room either, and returns 0 as well." : "No edge with room leads to a new node from here. The call returns **0**, and the call before it tries its next edge."; none = true; }
        else if (search > 2) s.en = "This search also finds edges with room at first.";
        else if (search === 2 && !at) s.en = "Once more, the smallest room is returned. On the way back, every call changes its edge and the opposite edge.";
        else if (search === 2) {
          const now = s.take % 2 === 1;
          s.en = now ? "The first edge with room is an **opposite edge** here. For the program, it's an edge like any other." : back ? "The path goes on from there. Edges to visited nodes are skipped as well." : "The first edge is full now, and so the program takes the next one.";
          back ||= now;
        }
        else if (s.p === "sink") s.en = "This is the sink. We can send as much as the smallest room on the path, and the call returns this number.";
        else if (s.p === "back") s.en = "On the way back, every call takes this amount from its edge and adds it to the opposite edge.";
        else { s.en = seen ? "Edges without room are skipped. The value of `most` is always the smallest room that we've seen on the path so far." : `The program takes the first edge with room. It leads to node ${name(N0.edges[s.take].to)}, and this edge limits \`most\` to ${s.rooms[s.take]}.`; seen = true; }
      }
      return F;
    }
    const COUNT = (s) => (s === Infinity ? "\u221e" : String(s));

    function draw(s, instant) {
      const N = net(5, EDGES), L = [], from = shown && s.p === "back" && !instant ? shown.rooms : null, now = s.node ?? -1, no = (s.no || []).map((q) => q.i);
      N.edges.forEach((q, i) => { q.room = s.rooms[i]; });
      const way1 = s.p === "back" ? s.path : [...s.path, ...(s.take != null && !s.path.includes(s.take) ? [s.take] : [])], on = new Set([0, ...way1.map((i) => N.edges[i].to)].filter(() => s.p !== "start" && s.p !== "total" && s.p !== "end"));
      shown = s;
      L.push(...G.lanes(N));
      L.push(...G.light(N, way1));
      L.push(...G.plates(N, (i) => {
        const hit = s.p === "back" && (i === s.i || i === (s.i ^ 1)), bad = no.includes(i) && s.rooms[i] === 0;
        return { c: hit ? "is-ok is-f" : bad ? "is-bad" : way1.includes(i) ? "is-cur" : "", g: hit ? 0.24 : 0, z: hit ? 1 : 0.55, ...(from && from[i] !== s.rooms[i] ? { from: from[i], time: 0.5 } : {}) };
      }));
      AT.forEach(([x, y], v) => {
        const next = s.take != null && N.edges[s.take].to === v, done = s.p === "end" && s.reached.includes(v), path = s.p === "total" && s.nodes.includes(v);
        L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 17 : 19, c: path ? "is-ok" : done ? "is-done" : v === now ? (s.p === "sink" || s.p === "back" ? "is-ok is-f" : "is-cur is-f") : on.has(v) && !next ? "is-cur" : "", g: v === now ? 0.22 : 0, z: 0.5 });
      });
      if (now >= 0) {
        const back = s.p === "back" || s.p === "sink", zero = s.none, text = zero ? t("returns 0", "palauttaa 0") : s.p === "back" ? `${ADDED} = ${s.added}` : `${MOST} = ${COUNT(s.most ?? s.keep)}`;
        L.push({ k: "sign", t: "cell", x: SIGN[now][0], y: SIGN[now][1], w: small ? 74 : 82, h: 23, r: 8, s: text, f: small ? 12.5 : 13.5, c: `is-mono ${zero ? "is-bad" : back ? "is-ok" : "is-cur"}`, g: 0, z: 0.9 });
      }
      board.draw(L, instant);
      const top = s.p === "start" || s.p === "total" || s.p === "end";
      program.show(top ? "max" : "add");
      program.set(...{ start: ["start"], at: ["look", s.none ? "none" : "go"], again: ["look", s.none ? "none" : "go"], sink: ["sink"], back: ["back"], total: ["total"], end: ["end"] }[s.p]);
      show([[t("total", "total"), s.total, s.p === "end" ? "is-ok" : ""]]);
      ui.setCaption(say(s));
    }
    const edge = (N, i) => `${name(N.edges[i].from)}\u00a0→\u00a0${name(N.edges[i].to)}`;
    const N0 = net(5, EDGES);
    function say(s) {
      if (!FI) return s.en;
      if (s.p === "start") return "Jokainen haku alkaa solmusta 1. Parametri `flow` kertoo, paljonko polkua pitkin voi kulkea virtausta, joten se on aluksi ∞.";
      if (s.p === "total") return `Haku palauttaa arvon ${s.added}, joten virtaus on nyt ${s.total}. Sitten alkaa uusi haku, eikä yhtään solmua ole vielä käsitelty.`;
      if (s.p === "end") return `Haku pääsi vain solmuihin ${list([...s.reached].sort().map(name))}, joten se palauttaa arvon 0. Maksimivirtaus on **${s.total}**.`;
      if (s.p === "sink") return `Tämä on loppusolmu. Pienin kapasiteetti polulla oli ${s.most}, joten metodi palauttaa arvon **${s.most}**.`;
      if (s.p === "back") return `Paluumatkalla kaaren ${edge(N0, s.i)} kapasiteetti pienenee ${s.added}:llä ja vastakkaisen kaaren kapasiteetti kasvaa ${s.added}:llä.`;
      const full = s.no.filter((q) => q.room === 0), old = s.no.filter((q) => q.room > 0);
      const why = [full.length && `${full.length > 1 ? "kaarten" : "kaaren"} kapasiteetti solmuun ${list(full.map((q) => name(q.to)))} on 0`, old.length && `${old.length > 1 ? "solmut" : "solmu"} ${list(old.map((q) => name(q.to)))} on jo käsitelty`].filter(Boolean).join(", ja ");
      const reason = why ? `${why[0].toUpperCase()}${why.slice(1)}. ` : "";
      if (s.none) return `${reason}Haku ei pääse eteenpäin solmusta ${name(s.node)}, joten metodi palauttaa arvon **0**.`;
      const { to } = N0.edges[s.take], room = s.rooms[s.take], back = s.take % 2 === 1, least = Math.min(s.most ?? s.keep, room);
      return `${reason}${back ? `**Vastakkaisen kaaren** kapasiteetti solmuun ${name(to)}` : `Kaaren kapasiteetti solmuun ${name(to)}`} on ${room}, joten \`flow\` ${least === s.most ? `on edelleen ${least}` : `on seuraavaksi ${least}`}.`;
    }
    film(fig, film1(), 1500, draw, say).playWhenVisible();
  });

  /* Two groups of nodes, and a line between them. In the first view, the reader moves the nodes to the other group. In the
     second one, a search finds the groups after the last path. */
  register("min-cut", (fig) => {
    const small = narrow(fig), edge = (a, b) => `${name(a)}\u00a0→\u00a0${name(b)}`;
    if (fig.dataset.mode === "reach") { reached(); return; }
    const W = small ? 420 : 760, H = small ? 556 : 442, R = small ? 21 : 26, AT = small ? places(36, 64, 336, 250) : places(92, 60, 576, 214), LOW = small ? 352 : 316, U = small ? 2.7 : 3.6;
    const ui = frame(fig, { title: t("Cuts between the source and the sink", "Kuinka suuri leikkaus on?") });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), floor = new Sides(board, W, LOW, small ? 17 : 19);
    const ALL = [[0], [0, 1], [0, 2], [0, 3], [0, 1, 2], [0, 1, 3], [0, 2, 3], [0, 1, 2, 3]], BEST = 4;
    const across = (S, back) => EDGES.map((_, e) => e).filter((e) => S.includes(EDGES[e][back ? 1 : 0]) && !S.includes(EDGES[e][back ? 0 : 1])), sum = (S) => across(S).reduce((x, e) => x + EDGES[e][2], 0);
    let now = t(0, BEST), first = true;
    const seen = new Set([now]);

    function draw({ instant = false, from = null } = {}) {
      const L = [], S = ALL[now], cut = across(S), back = across(S, true), path = cutLine(S.join(""), AT, R, LOW, W), total = sum(S), found = seen.has(BEST);
      floor.set(path, from, instant);
      EDGES.forEach(([a, b, c], e) => {
        const on = cut.includes(e), m = way(AT[a], AT[b]).on(0.5);
        L.push(...pipe(`p${e}`, AT[a], AT[b], { wide: U * c, r: R }));
        if (on) { const flip = AT[b][0] < AT[a][0], [p, q] = flip ? [AT[b], AT[a]] : [AT[a], AT[b]]; L.push(line(`h${e}`, p, q, { w: U * c, c: "is-counted", start: m, time: 0.45, ease: "out" }), ...[0.2, 0.8].flatMap((u, j) => tip(`h${e}a${j}`, way(AT[a], AT[b]), R / way(AT[a], AT[b]).d + (1 - (2 * R) / way(AT[a], AT[b]).d) * u, 0, Math.max(3.2, 0.27 * U * c)))); }
      });
      path.slice(1).forEach((p, i) => L.push(line(`cut${i}`, path[i], p, { w: small ? 2.8 : 3.2, c: "is-cutline", g: 0.1 })));
      EDGES.forEach(([a, b, c], e) => {
        const [x, y] = way(AT[a], AT[b]).on(0.5), on = cut.includes(e);
        L.push({ k: `m${e}`, t: "cell", x, y, w: small ? 30 : 34, h: small ? 25 : 27, r: 8, s: String(c), f: small ? 15 : 16.5, c: `is-num ${on ? "is-c3 is-f" : ""}`, g: on ? 0.2 : 0, z: on ? 0.9 : 0.6 });
      });
      AT.forEach(([x, y], v) => L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 17 : 20, c: `${v > 0 && v < 4 ? "is-pick" : ""} ${S.includes(v) ? "is-c5" : ""}`, g: 0, z: 0.5, say: t(`node ${v}, ${S.includes(v) ? "first" : "second"} group`, `solmu ${v + 1}, ${S.includes(v) ? "alkusolmun" : "loppusolmun"} puolella`) }));
      L.push({ k: "src", t: "text", x: small ? 4 : AT[0][0], y: AT[0][1] + R + 16, s: t("source", "alku"), f: 13, a: small ? "start" : "middle" }, { k: "snk", t: "text", x: AT[4][0], y: AT[4][1] + R + 16, s: t("sink", "loppu"), f: 13 });
      // The capacities of the edges over the line, and their sum.
      const TY = small ? 392 : 382, TX = small ? 34 : 54, CW = 38, GAP = 24;
      cut.forEach((e, j) => {
        const [a, b, c] = EDGES[e], x = TX + CW / 2 + j * (CW + GAP);
        L.push({ k: `t${e}`, t: "cell", x, y: TY, w: CW, h: 34, r: 8, s: String(c), f: 18, c: "is-num is-c3 is-f", g: 0, z: 0.4, start: way(AT[a], AT[b]).on(0.5), hop: 14 });
        if (j) L.push({ k: `plus${j}`, t: "text", x: x - (CW + GAP) / 2, y: TY, s: "+", f: 18 });
      });
      const EX = TX + cut.length * (CW + GAP) - GAP / 2 + 6;
      L.push({ k: "eq", t: "text", x: EX, y: TY, s: "=", f: 18 }, { k: "sum", t: "text", x: EX + 20, y: TY - 1, s: String(total), f: 36, a: "start", c: `is-num is-strong ${now === BEST ? "is-ok" : ""}` });
      // One bar for each cut. It has a part for each of its edges.
      const BW = small ? 34 : 32, BX = small ? 28 : 378, BD = small ? 47.5 : 44, BY = small ? 530 : 418, BU = small ? 4.2 : 3.6;
      ALL.forEach((C, i) => {
        const x = BX + BW / 2 + i * BD, on = i === now, here = seen.has(i);
        L.push({ k: `f${i}`, t: "cell", x, y: BY - 9.5 * BU, w: BW, h: 19 * BU, r: 6, c: `is-pick is-slot is-flat`, g: 0, z: 0, o: here ? 0.35 : 0.9, say: t(`cut with the nodes ${list(C.map(name))} in the first group`, `leikkaus, jossa solmut ${list(C.map(name))} ovat alkusolmun puolella`) });
        let y = BY;
        if (here) {
          for (const e of across(C)) {
            const [a, b, c] = EDGES[e], h = c * BU;
            L.push({ k: `b${i}-${e}`, t: "cell", x, y: y - h / 2, w: BW - 4, h: h - 1.6, r: 3.5, c: `is-pick ${on ? "is-c3 is-f" : i === BEST ? "is-ok" : "is-c3 is-soft"}`, g: on ? 0.05 : 0, z: 0.2, start: on ? way(AT[a], AT[b]).on(0.5) : undefined, hop: on ? 10 : 0 });
            y -= h;
          }
          L.push({ k: `v${i}`, t: "text", x, y: y - 11, s: String(sum(C)), f: 14, c: `is-num ${on ? "is-strong" : ""} ${i === BEST ? "is-ok" : ""}` });
        } else L.push({ k: `q${i}`, t: "text", x, y: BY - 9.5 * BU, s: "?", f: 14 });
        L.push({ k: `l${i}`, t: "text", x, y: BY + 13, s: C.map(name).join("\u2009"), f: small ? 12 : 12.5, c: on ? "is-strong" : "" });
      });
      if (found) L.push(line("max", [BX - 6, BY - 7 * BU], [BX + 7 * BD + BW + 6, BY - 7 * BU], { c: "is-ok is-dash", start: [BX - 6, BY - 7 * BU], time: 0.7, ease: "io" }));
      board.draw(L, instant);
      show([[t("cuts so far", "leikkauksia nähty"), `${seen.size}/8`], [t("smallest so far", "pienin tähän mennessä"), Math.min(...[...seen].map((i) => sum(ALL[i]))), found ? "is-ok" : ""]]);
      ui.setCaption(say(S, cut, back, total));
    }
    function say(S, cut, back, total) {
      const names = list(cut.map((e) => edge(...EDGES[e]))), lead = back.length ? t(` The ${back.length > 1 ? "edges" : "edge"} ${list(back.map((e) => edge(...EDGES[e])))} ${back.length > 1 ? "lead" : "leads"} back and ${back.length > 1 ? "don't" : "doesn't"} count.`, ` ${back.length > 1 ? "Kaaret" : "Kaari"} ${list(back.map((e) => edge(...EDGES[e])))} ${back.length > 1 ? "johtavat" : "johtaa"} takaisin, joten ${back.length > 1 ? "niitä" : "sitä"} ei lasketa mukaan.`) : "";
      if (FI) {
        if (now === BEST) return `Leikkauksen kaaret ovat ${names}, ja niiden yhteispaino on **${total}**. Pienempää leikkausta ei ole, koska virtaus 7 on mahdollinen.${first ? " Voit siirtää solmut 2, 3 ja 4 viivan toiselle puolelle." : ""}`;
        return `Leikkauksen kaaret ovat ${names}, joten virtaus on enintään **${total}**.${lead}`;
      }
      if (first) return "Only the source is in the first group here. All of the water must cross the line, so no flow can be larger than the sum of these edges. You can click the nodes 1, 2 and 3 to change the groups.";
      if (now === BEST) return "This is the **smallest cut**. Since no flow can be larger than a cut, our flow with 7 litres must be the maximum flow.";
      return `This cut only tells us that no flow can be larger than **${total}**.${lead}`;
    }
    const go = (i, from) => { if (i === now) return; now = i; first = false; seen.add(i); draw({ from }); };
    board.pick((k) => {
      const v = +k.slice(1);
      if (k[0] === "n") { const S = ALL[now], next = S.includes(v) ? S.filter((x) => x !== v) : [...S, v].sort(); go(ALL.findIndex((C) => C.join() === next.join()), AT[v]); }
      else if (k[0] === "f" || k[0] === "b") { const i = +k[1], moved = [1, 2, 3].filter((x) => ALL[i].includes(x) !== ALL[now].includes(x)); if (moved.length) go(i, AT[moved[0]]); }
    });
    const T = tools(ui);
    T.button(t("Another cut", "Toinen leikkaus"), () => { const i = range(8).map((j) => (now + 1 + j) % 8).find((j) => !seen.has(j)) ?? (now + 1) % 8, moved = [1, 2, 3].filter((x) => ALL[i].includes(x) !== ALL[now].includes(x)); go(i, AT[moved[0]]); });
    V.onPaper(() => { if (!first) return; ALL.forEach((_, i) => seen.add(i)); now = BEST; first = FI; draw({ instant: true }); });
    draw({ instant: true });

    // The search of the chapter in the network after the last path.
    function reached() {
      const W = small ? 420 : 760, H = small ? 432 : 366, R = small ? 20 : 25, AT = small ? places(34, 62, 350, 264) : places(92, 62, 576, 242), LOW = small ? 358 : 354, TY = small ? 398 : 322;
      const ui = frame(fig, { title: t("The first group of the minimum cut", "Mihin solmuihin pääsee vielä?") });
      const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), floor = new Sides(board, W, LOW, small ? 17 : 19), G = new Residual({ at: AT, unit: small ? 2.5 : 3.4, r: R, gap: small ? 10 : 12, plate: small ? [24, 20] : [28, 22], f: small ? 16 : 17 });
      const N = net(5, EDGES), F = [{ p: "start", group: [0], light: [], hold: 3 }], light = [], group = [0];
      while (N.anyPath(0, 4) > 0);
      let at = null;
      N.tell = (what, q) => {
        if (at !== q.node) F.push({ p: "node", node: q.node, full: [], open: [], hold: 2.6 });
        at = q.node;
        const f = F[F.length - 1];
        if (q.open) { f.open.push(q); light.push(q.i); group.push(q.to); } else if (q.room === 0) f.full.push(q);
        Object.assign(f, { light: [...light], group: [...group].sort() });
      };
      const first = N.reachable(0), cut = EDGES.map((_, e) => e).filter((e) => first[EDGES[e][0]] && !first[EDGES[e][1]]);
      F.push({ p: "cut", group: [...group].sort(), light: [...light], hold: 3 });
      film(fig, F, 1300, draw, tell).playWhenVisible();
      function draw(s, instant) {
        const L = [], end = s.p === "cut", path = cutLine(s.group.join(""), AT, R, LOW, W), full = s.p === "node" ? s.full.map((q) => q.i) : [], stop = [...new Set(F.slice(0, F.indexOf(s) + 1).flatMap((f) => (f.full || []).map((q) => q.i)))];
        floor.set(path, s.node != null ? AT[s.node] : AT[1], instant);
        const over = (i) => end && i % 2 === 1 && cut.includes((i - 1) / 2);
        L.push(...G.lanes(N, (i) => ({ tips: over(i) ? 0 : 1 })));
        // At the end, the full pipes over the line show the direction of their water.
        if (end) for (const e of cut) { const { l, w, v, a } = G.lane(N, 2 * e + 1), m = way(l.on(1), l.on(0)); L.push(line(`h${e}`, l.on(0, v), l.on(1, v), { w, c: "is-counted", start: l.on(0.5, v), time: 0.45, ease: "out" }), ...[0.16, 0.84].flatMap((u, j) => tip(`h${e}a${j}`, m, a + u * (1 - 2 * a), -v, Math.max(3.6, 0.27 * w)))); }
        L.push(...G.light(N, s.light));
        path.slice(1).forEach((p, i) => L.push(line(`cut${i}`, path[i], p, { w: small ? 2.8 : 3.2, c: "is-cutline", g: end ? 0.1 : 0, o: end ? 1 : 0, delay: end && !instant ? 0.012 * i : 0 })));
        L.push(...G.plates(N, (i) => (over(i) ? { c: "is-c3 is-f", g: 0.2, z: 0.9, ...(([x, y]) => ({ x, y }))(G.lane(N, i).l.on(0.5, G.lane(N, i).v)) } : full.includes(i) ? { c: "is-bad is-f", g: 0.2, z: 0.9 } : stop.includes(i) && !end ? { c: "is-bad" } : s.light.includes(i) ? { c: "is-cur" } : {})));
        AT.forEach(([x, y], v) => L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 17 : 20, c: s.node === v || (s.p === "start" && v === 0) ? "is-cur is-f" : s.group.includes(v) ? "is-c5" : "", g: s.node === v ? 0.22 : 0, z: 0.5 }));
        if (!end) L.push(...G.key(...(small ? [96, TY, 96] : [578, 312])));
        cut.forEach((e, j) => {
          const TX = small ? 128 : 572, { l, v } = G.lane(N, 2 * e + 1);
          if (!end) return;
          L.push({ k: `t${e}`, t: "cell", x: TX + 62 * j, y: TY, w: 38, h: 34, r: 8, s: String(EDGES[e][2]), f: 18, c: "is-num is-c3 is-f", g: 0, z: 0.4, start: l.on(0.5, v), hop: 14 });
          L.push({ k: `s${e}`, t: "text", x: TX + 31 + 62 * j, y: TY, s: j ? "=" : "+", f: 18 });
          if (j) L.push({ k: "sum", t: "text", x: TX + 62 * j + 50, y: TY - 1, s: String(cut.reduce((x, c) => x + EDGES[c][2], 0)), f: 36, a: "start", c: "is-num is-strong is-ok" });
        });
        board.draw(L, instant);
        show([[t("reached", "saavutetut solmut"), s.group.map(name).join(" ")]]);
        ui.setCaption(tell(s));
      }
      function tell(s) {
        if (s.p === "start") return t("After the last path, we start one more search from the source. It only uses edges with room.", "Nämä ovat kapasiteetit viimeisen polun jälkeen. Haku alkaa solmusta 1 ja kulkee vain kaaria, joiden kapasiteetti on suurempi kuin 0.");
        if (s.p === "cut") return t("The nodes that we've reached are the first group. All of the edges that lead out of it are full, so this cut is exactly as large as our flow.", `Alkusolmusta pääsee solmuihin ${list(s.group.map(name))}. Niiden ulkopuolelle johtavat kaaret ${list(cut.map((e) => edge(...EDGES[e])))} ovat täynnä, joten viivan yli kulkee virtausta ${nb(cut.map((e) => EDGES[e][2]).join(" + "))}\u00a0=\u00a0**7**.`);
        const { node, open: [q], full: [w] } = s, back = q && q.i % 2 === 1;
        if (!q) return t(`From node ${node}, the only way on is the edge to node ${w.to}, and it's full. The search ends here.`, `Kaaren ${edge(node, w.to)} kapasiteetti on 0, joten haku päättyy tähän.`);
        return t(back ? `The search can also use an **opposite edge**. It leads from node ${node} to node ${q.to}, while the edge to node ${w.to} is full.` : `From node ${node}, we get to node ${q.to}, since this edge still has room. The edge to node ${w.to} is full.`, `Solmusta ${name(node)} pääsee solmuun ${name(q.to)}, koska ${back ? "**vastakkaisen kaaren**" : "kaaren"} kapasiteetti on ${q.room}. Kaaren kapasiteetti solmuun ${name(w.to)} on 0.`);
      }
    }
  });

  /* The same network twice. On the left, each path has as many edges as possible, so it goes through the middle. On the right,
     each path has as few edges as possible. */
  register("flow-slow", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 448 : 396, R = small ? 18 : 23, WIDE = small ? 17 : 23, VALUES = [5, 10, 20, 50, 100, 200, 500, 1000];
    const AT = small ? [[26, 106], [132, 32], [132, 180], [238, 106]] : [[64, 168], [190, 72], [190, 264], [316, 168]], SHIFT = small ? [0, 230] : [380, 0];
    const ui = frame(fig, { title: t("Good and bad paths for the same flow", "Montako täydennyspolkua tarvitaan?") });
    const board = new Board(ui, W, H, { min: 0 });
    let Z = 5, player = null;

    // The path with room that has the most edges, or the fewest.
    function path(N, most) {
      let best = null;
      const go = (v, way, seen) => {
        if (v === 3) { if (!best || (most ? way.length > best.length : way.length < best.length)) best = way; return; }
        for (const i of N.of[v]) { const { to, room } = N.edges[i]; if (room > 0 && !seen.includes(to)) go(to, [...way, i], [...seen, to]); }
      };
      go(0, [], [0]);
      return best;
    }
    // All paths of one side, one after the other: the nodes of the path, what it adds, and the flow after it.
    function run(most) {
      const N = net(4, [[0, 1, Z], [0, 2, Z], [1, 2, 1], [1, 3, Z], [2, 3, Z]]), all = [{ way: null, added: 0, total: 0, flows: [0, 0, 0, 0, 0] }];
      for (let way; (way = path(N, most));) {
        const added = Math.min(...way.map((i) => N.edges[i].room));
        for (const i of way) N.send(i, added);
        all.push({ way: [0, ...way.map((i) => N.edges[i].to)], added, total: all[all.length - 1].total + added, flows: range(5, (e) => N.flow(e)) });
      }
      return all;
    }
    function build() {
      const left = run(true), right = run(false), last = left.length - 1, F = [];
      const step = (k, hold) => F.push({ k, l: left[k], r: right[Math.min(k, right.length - 1)], hold, last, few: right.length - 1, before: F.length ? F[F.length - 1].k : 0 });
      step(0, 3.4); step(1, 3.2); step(2, 3.4); step(3, 1.3); step(4, 1);
      // Then faster and faster. The numbers of paths between two steps are odd, so the light swings to the other side each time.
      for (let k = 4, d = 1; k < last;) { if (k > 8) d = 2 * Math.floor(0.42 * k) + 1; k = Math.min(last, k + d); if (k < last) step(k, 0.5); }
      step(last, 3);
      return F;
    }
    function side(L, id, dx, dy, s, k, full, instant, before) {
      const P = AT.map(([x, y]) => [x + dx, y + dy]), E = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3]], done = s.total === 2 * Z;
      E.forEach(([a, b], e) => {
        const mid = e === 2, f = s.flows[e], [x, y] = way(P[a], P[b]).on(0.5), out = b === 3 ? 1 : -1, up = Math.min(a || 9, b) === 1 && !mid ? -1 : 1;
        L.push(...pipe(`${id}p${e}`, P[a], P[b], { wide: mid ? 5 : WIDE, water: mid ? 5 * f : (WIDE * f) / Z, r: R, arrows: mid ? [0.85] : [0.5] }));
        L.push({ k: `${id}m${e}`, t: "text", x: mid ? x + 10 : x + out * (small ? 10 : 14), y: mid ? y : y + up * (small ? 14 : 19), s: mid ? `${f}/1` : `${comma(f)}/${comma(Z)}`, f: small ? 12.5 : 14, a: mid ? "start" : out < 0 ? "end" : "start", c: `is-num ${f === (mid ? 1 : Z) && !mid ? "is-strong" : ""}` });
      });
      // The light of the present path. Its parts have the same names in each step, so they swing from one path to the other.
      if (s.way && !(done && id === "r" && k > full) && !(done && k === full && id === "l")) s.way.slice(1).forEach((v, i) => L.push(line(`${id}w${i}`, P[s.way[i]], P[v], { c: "is-cur is-wide is-flow", g: 0.2 })));
      P.forEach(([x, y], v) => L.push({ k: `${id}n${v}`, t: "dot", x, y, r: R, s: name(v), f: small ? 15.5 : 18, c: done && v === 3 ? "is-ok" : "", g: 0, z: 0.5 }));
      const TX = small ? 276 : dx + 64, TY = small ? dy + 40 : 22, paths = Math.min(k, full), old = Math.min(before, full);
      L.push({ k: `${id}h`, t: "text", x: small ? TX : P[1][0], y: TY - (small ? 4 : 0), s: id === "l" ? t("through the middle", "keskeltä") : t("shortest paths", "lyhimmät polut"), f: small ? 14 : 15.5, a: small ? "start" : "middle", c: "is-strong" });
      const at = small ? [[TX, dy + 66], [TX, dy + 128]] : [[dx + 108, 326], [dx + 272, 326]], anchor = small ? "start" : "middle", count = (n, from) => (instant || n === from ? {} : { from, time: 0.45 });
      [[t("paths", "polkuja"), paths, old, done ? (id === "r" ? "is-ok" : "is-bad") : ""], [t("litres", "virtaus"), s.total, id === "l" ? old : Math.min(2, before) * Z, ""]].forEach(([text, n, from, c], j) => {
        const [x, y] = at[j];
        L.push({ k: `${id}t${j}`, t: "text", x, y, s: text, f: 13.5, a: anchor }, { k: `${id}c${j}`, t: "text", x, y: y + (small ? 26 : 32), s: comma(n), f: small ? 27 : 34, a: anchor, c: `is-num is-strong ${c}`, ...count(n, from) });
      });
    }
    function draw(s, instant) {
      const L = [];
      side(L, "l", 0, 0, s.l, s.k, s.last, instant, s.before);
      side(L, "r", SHIFT[0], SHIFT[1], s.r, s.k, s.few, instant, s.before);
      board.draw(L, instant);
      ui.setCaption(say(s));
    }
    const arrow = (nodes) => nodes.map(name).join("\u00a0→\u00a0");
    function say(s) {
      if (s.k === 0) return t(`Both networks are the same, with four wide edges and a narrow one in the middle. ${small ? "At the top" : "On the left"}, the paths go through the middle, and ${small ? "at the bottom" : "on the right"}, they avoid it.`, `Neljän kaaren kapasiteetti on Z\u00a0=\u00a0${comma(Z)}, mutta keskimmäisen kaaren vain 1. ${small ? "Ylhäällä" : "Vasemmalla"} polut kulkevat keskeltä, ja ${small ? "alhaalla" : "oikealla"} niissä on mahdollisimman vähän kaaria.`);
      if (s.k === 1) return t("The path through the middle can only add **1**, while the path in the other network fills two edges at once.", `Polku ${arrow(s.l.way)} kulkee keskimmäistä kaarta, joten se lisää virtausta vain **1**:llä. Lyhyempi polku ${arrow(s.r.way)} lisää virtausta ${comma(s.r.added)}:llä.`);
      if (s.k === 2) return t("The next path takes this litre back from the middle and only adds **1** as well. In the other network, everything is already full.", `Polku ${arrow(s.l.way)} kääntää keskimmäisen kaaren suunnan, joten sekin lisää virtausta vain **1**:llä. Lyhimmillä poluilla maksimivirtaus on jo löytynyt.`);
      if (s.k < s.last) return t("The two paths through the middle take turns, and every one of them only adds 1.", `Keskeltä kulkevat kaksi polkua vuorottelevat, ja jokainen niistä lisää virtausta vain 1:llä.`);
      return t(`Through the middle, we needed **${comma(s.last)} paths** for the same flow. With the shortest paths, it's always ${s.few}, no matter how large Z is.`, `Keskeltä kulkevia polkuja tarvittiin 2Z\u00a0=\u00a0**${comma(s.last)}**. Lyhimpiä polkuja tarvittiin vain ${s.few}, eikä tämä määrä riipu Z:n arvosta.`);
    }
    player = film(fig, build(), 1000, draw, say);
    player.playWhenVisible();
    tools(ui).slider(t("Capacity Z", "Kapasiteetti Z"), { min: 0, max: VALUES.length - 1, value: 0, format: (i) => comma(VALUES[i]) }, (i) => { Z = VALUES[i]; replay(player, build()); });
  });

  const ROUND_CODE = {
    cpp: { max: `
long long max_flow(int source, int sink) {
    long long total = 0;
    while (find_levels(source, sink)) {  §round,end
        tried_.assign(edges_of_.size(), 0);  §round
        long long added = add_flow(source, sink, infinity);
        while (added > 0) {
            total += added;
            added = add_flow(source, sink, infinity);
        }
    }
    return total;  §end
}`, levels: `
bool find_levels(int source, int sink) {
    level_.assign(edges_of_.size(), -1);
    level_[source] = 0;
    std::vector<int> queue = {source};
    for (int k = 0; k < queue.size(); k++) {
        int node = queue[k];
        for (int i : edges_of_[node]) {
            auto [to, room] = edges_[i];
            if (room > 0 && level_[to] == -1) {  §wave
                level_[to] = level_[node] + 1;  §wave
                queue.push_back(to);  §wave
            }
        }
    }
    return level_[sink] != -1;  §last
}`, add: `
long long add_flow(int node, int sink, long long most) {
    if (node == sink) {
        return most;
    }
    while (tried_[node] < edges_of_[node].size()) {
        int i = edges_of_[node][tried_[node]];
        auto [to, room] = edges_[i];
        if (room > 0 && level_[to] == level_[node] + 1) {  §path
            long long added = add_flow(to, sink, std::min(most, room));  §path
            if (added > 0) {  §sent
                edges_[i].room -= added;  §sent
                edges_[i ^ 1].room += added;  §sent
                return added;  §sent
            }
        }
        tried_[node]++;  §over
    }
    return 0;  §over
}` },
    python: { max: `
def max_flow(self, source, sink):
    total = 0
    while self.find_levels(source, sink):  §round,end
        self.tried = [0] * len(self.edges_of)  §round
        added = self.add_flow(source, sink, infinity)
        while added > 0:
            total += added
            added = self.add_flow(source, sink, infinity)
    return total  §end`, levels: `
def find_levels(self, source, sink):
    self.level = [-1] * len(self.edges_of)
    self.level[source] = 0
    queue = [source]
    for node in queue:
        for i in self.edges_of[node]:
            to, room = self.edges[i]
            if room > 0 and self.level[to] == -1:  §wave
                self.level[to] = self.level[node] + 1  §wave
                queue.append(to)  §wave
    return self.level[sink] != -1  §last`, add: `
def add_flow(self, node, sink, most):
    if node == sink:
        return most
    while self.tried[node] < len(self.edges_of[node]):
        i = self.edges_of[node][self.tried[node]]
        to, room = self.edges[i]
        if room > 0 and self.level[to] == self.level[node] + 1:  §path
            added = self.add_flow(to, sink, min(most, room))  §path
            if added > 0:  §sent
                self.edges[i][1] -= added  §sent
                self.edges[i ^ 1][1] += added  §sent
                return added  §sent
        self.tried[node] += 1  §over
    return 0  §over` },
  };

  /* The version with rounds. Each node stands in the column of its level, and all columns have the same width, so the sink
     really moves away from the source. */
  register("levels", (fig) => {
    const PIPES = [[0, 4, 2], [0, 5, 2], [0, 6, 5], [1, 7, 5], [2, 6, 3], [2, 7, 5], [3, 1, 2], [3, 4, 1], [4, 2, 3], [5, 1, 5], [5, 2, 1], [6, 3, 1], [6, 5, 5]];
    // The rows of the nodes 0 to 7 in the three rounds: 0 is the first row and 2 the last one.
    const ROWS = [[1, 1, 0, 2, 0, 1, 2, 1], [1, 1, 2, 0.4, 0, 1.6, 1, 1], [1, 0.4, 1.6, 1.6, 0.4, 1.6, 0.4, 1]];
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 566 : 400, R = small ? 16 : 20, STEP = small ? 60 : 94;
    const place = (level, row) => (small ? [104 + 122 * row, 28 + STEP * level] : [52 + STEP * level, 78 + 82 * row]);
    const ui = frame(fig, { title: "Paths from level to level", split: true });
    const board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage), program = new Program(ui, ROUND_CODE);
    const N = net(8, PIPES), index = N.edges.map((q, i) => N.of[q.from].indexOf(i));

    // All steps come from one run of the program.
    const F = [];
    let round = -1, total = 0, paths = 0, level = null;
    const add = (s) => F.push({ rooms: N.edges.map((q) => q.room), tried: N.tried ? [...N.tried] : N.of.map(() => 0), level, round, total, paths, ...s });
    N.tell = (what, q) => {
      if (what === "levels") add({ p: "wave", to: [...N.level], by: q.by, level: level || [...N.level], round: Math.max(0, round), hold: 2.6 });
      else if (what === "round") { round++; level = [...N.level]; add({ p: "round", hold: 2.6 }); }
      else if (what === "path") add({ p: "path", way: q.way, added: q.added, hold: 1.9 });
      else if (what === "added") { total = q.total; paths++; add({ p: "sent", way: F[F.length - 1].way, added: q.added, hold: 1.9 }); }
      else if (what === "over") add({ p: "over", hold: 2.6 });
    };
    N.maxFlow(0, 7);
    F[F.length - 1].p = "end";
    F[F.length - 1].hold = 3;
    const seen = { wave: 0, round: 0, path: 0, sent: 0, over: 0, end: 0 };
    for (const s of F) {
      const n = ++seen[s.p], undo = s.p === "path" && s.way.find((i) => i % 2 === 1);
      s.en = {
        wave: n === 1 ? "Breadth-first search gives every node a **level**, which is its distance from the source."
          : n === 2 ? "Some edges are full now, and breadth-first search calculates the levels again. The sink is further away than before."
          : "The levels are calculated once more, and the way to the sink gets even longer.",
        round: n === 1 ? "Every node moves to the column of its level. In this round, a path may only go from one level to the next."
          : "Every node moves to the column of its new level, and the next round begins.",
        path: undo ? `This long path even uses an **opposite edge**, which takes water back from the edge ${N.edges[undo].to}\u00a0→\u00a0${N.edges[undo].from}.`
          : n === 1 ? "This path goes from level to level, and its narrowest edge decides how much we can send."
          : s.round ? "The paths are longer in this round, but the program finds them in the same way."
          : "There may be several paths like this. We use all of them before we calculate new levels.",
        over: n === 1 ? "There's no other path from level to level. The list `tried` says how many edges of a node have led nowhere, so that this round doesn't try them again."
          : "This round is over as well, and we need new levels.",
        end: `Breadth-first search can't even leave the source, since all of its edges are full. The maximum flow is **${s.total}**.`,
      }[s.p];
      if (s.p === "sent") s.en = n === 1 ? "After this path, at least one of its edges is full. It can't be used again in this round." : F[F.indexOf(s) - 1].en;
    }

    // A pale edge is a straight line or an arc that doesn't touch any other node.
    function arc(p, q, others) {
      const l = way(p, q), at = (b) => l.on(0.5, 2 * b), free = (b) => range(11, (j) => (j + 1) / 12).every((u) => { const c = at(b), x = [0, 1].map((k) => (1 - u) ** 2 * p[k] + 2 * u * (1 - u) * c[k] + u * u * q[k]); return others.every((o) => Math.hypot(o[0] - x[0], o[1] - x[1]) > R + 7); });
      return at([0, 14, -14, 26, -26, 38, -38, 50, -50, 64, -64, 80, -80].find(free) ?? 0);
    }
    const allowed = (s, i) => { const { from, to } = N.edges[i]; return s.rooms[i] > 0 && s.level[to] === s.level[from] + 1 && index[i] >= s.tried[from]; };
    const pos = (s) => s.level.map((l, v) => place(l, ROWS[s.round][v]));

    function draw(s, instant) {
      const L = [], P = pos(s), wave = s.p === "wave" || s.p === "end", far = s.level[7], on = s.p === "path" || s.p === "sent" ? s.way : [], was = F[F.indexOf(s) - 1], least = s.p === "path" ? on.filter((i) => s.rooms[i] === s.added) : [];
      // The columns of the levels.
      range(8, (l) => { const [x, y] = place(l, 0), [x2, y2] = place(l, 2), here = l <= far && !wave; L.push(small ? line(`c${l}`, [44, y], [404, y], { c: "is-column", o: here ? 1 : 0.35 }) : line(`c${l}`, [x, 40], [x, 280], { c: "is-column", o: here ? 1 : 0.35 }), { k: `cl${l}`, t: "text", x: small ? 24 : x, y: small ? y : 22, s: String(l), f: 13.5, c: `is-num ${l === far && !wave ? "is-ok is-strong" : ""}`, o: here ? 1 : 0.5 }); });
      if (!small) L.push({ k: "cl", t: "text", x: 12, y: 22, s: "level", f: 12.5, a: "start" });
      PIPES.forEach(([a, b], e) => {
        const i = [2 * e, 2 * e + 1].find((x) => allowed(s, x)), lit = i != null && !wave && s.p !== "over", [p, q] = lit ? [P[N.edges[i].from], P[N.edges[i].to]] : [P[a], P[b]], c = lit ? way(p, q).on(0.5) : arc(p, q, P.filter((_, v) => v !== a && v !== b));
        L.push({ k: `e${e}`, t: "line", x: p[0], y: p[1], x2: q[0], y2: q[1], q: c, c: lit ? "is-lit" : "is-behind", g: 0 });
        if (lit) { const l = way(p, q), h = 4.4; L.push(...tip(`e${e}a`, l, 1 - (R + 7) / l.d, 0, h, { c: "is-lit" })); }
      });
      if (wave) s.by.forEach((i) => { const { from, to } = N.edges[i], c = arc(P[from], P[to], P.filter((_, v) => v !== from && v !== to)); L.push({ k: `w${i}`, t: "line", x: P[from][0], y: P[from][1], x2: P[to][0], y2: P[to][1], q: c, c: "is-cur is-flow", g: 0.16, o: 1, delay: instant ? 0 : 0.24 * s.to[from] }); });
      on.forEach((i, j) => { const { from, to } = N.edges[i], l = way(P[from], P[to]), a = (R + 2) / l.d; if (s.p === "path") L.push(line(`g${j}`, l.on(a), l.on(1 - a), { c: "is-cur is-wide is-flow", g: 0.22, start: l.on(a), time: 0.3, delay: instant ? 0 : 0.16 * j })); });
      PIPES.forEach((_, e) => {
        const i = [2 * e, 2 * e + 1].find((x) => on.includes(x)) ?? [2 * e, 2 * e + 1].find((x) => allowed(s, x));
        if (i == null || wave || s.p === "over") return;
        const { from, to } = N.edges[i], [x, y] = way(P[from], P[to]).on(0.47), hit = on.includes(i);
        L.push({ k: `m${i}`, t: "cell", x, y, w: small ? 20 : 23, h: small ? 18 : 20, r: 6, s: String(s.rooms[i]), f: small ? 13 : 14, g: least.includes(i) ? 0.2 : 0, z: hit ? 0.8 : 0.4, c: `is-num ${s.p === "sent" && hit ? (s.rooms[i] ? "is-ok" : "is-bad") : least.includes(i) ? "is-cur is-f" : hit ? "is-cur" : ""}`, ...(s.p === "sent" && hit && !instant ? { from: was.rooms[i], time: 0.5 } : {}) });
      });
      P.forEach(([x, y], v) => {
        const reached = wave && s.to[v] >= 0, hit = on.some((i) => N.edges[i].from === v || N.edges[i].to === v);
        L.push({ k: `n${v}`, t: "dot", x, y, r: R, s: String(v), f: small ? 15.5 : 17, c: s.p === "end" ? (v === 0 ? "is-cur is-f" : "is-off") : reached ? "is-cur" : hit ? (s.p === "sent" ? "is-ok" : "is-cur") : "", g: 0, z: 0.5, delay: reached && !instant ? 0.24 * s.to[v] : 0 });
        if (reached) L.push({ k: `b${v}`, t: "cell", x: x + R + 5, y: y - R - 1, w: 20, h: 18, r: 6, s: String(s.to[v]), f: 13, c: "is-num is-cur is-f", g: 0, z: 0.9, start: [x, y], delay: instant ? 0 : 0.24 * s.to[v] + 0.1 });
      });
      [["source", 0], ["sink", 7]].forEach(([text, v]) => L.push({ k: `name${v}`, t: "text", x: small ? P[v][0] + (v ? R + 9 : -R - 9) : P[v][0], y: small ? P[v][1] : P[v][1] + R + 14, s: text, f: 13, a: small ? (v ? "start" : "end") : "middle" }));
      // The list `tried`.
      const TX = small ? 28 : 128, TD = small ? 46 : 74, TY = small ? 520 : 334;
      L.push({ k: "tt", t: "text", x: small ? 10 : 34, y: small ? TY - 30 : TY, s: "tried", f: 14, a: "start", c: "is-mono" });
      N.of.forEach((edges, v) => {
        const x = TX + TD * v + (small ? 8 : 0), full = s.tried[v] === edges.length && !wave, up = was && was.tried[v] < s.tried[v] && !wave;
        L.push({ k: `t${v}`, t: "cell", x, y: TY, w: small ? 38 : 46, h: 30, r: 7, s: wave ? "" : String(s.tried[v]), f: 16, c: `is-num ${wave ? "is-slot" : up ? "is-c3 is-f" : full ? "is-done" : ""}`, g: 0, z: 0.2 }, { k: `ti${v}`, t: "text", x, y: TY + 25, s: String(v), f: 12.5 });
      });
      board.draw(L, instant);
      program.show(s.p === "wave" ? "levels" : s.p === "round" || s.p === "end" ? "max" : "add");
      program.set(s.p);
      show([["round", s.p === "end" ? "–" : s.p === "wave" ? s.round + (F.indexOf(s) ? 2 : 1) : s.round + 1], ["paths", s.paths], ["total", s.total, s.p === "end" ? "is-ok" : ""]]);
      ui.setCaption(s.en);
    }
    film(fig, F, 1000, draw, (s) => s.en).playWhenVisible();
  });

  /* A person as a list of shapes, with the feet at (x, y). Without a bicycle, the person is grey. */
  function person(k, x, y, h, { s, c = "", more = {} }) {
    const neck = y - h + 17, hip = y - 0.45 * (h - 17), arm = 0.62 * (h - 17), limb = c || "is-limb";
    return [
      line(`${k}l`, [x - 4.6, hip - 3], [x - 5.6, y - 3], { w: 6.4, c: limb }), line(`${k}r`, [x + 4.6, hip - 3], [x + 5.6, y - 3], { w: 6.4, c: limb }),
      line(`${k}a`, [x - 9.5, neck + 4], [x - 12.5, neck + arm], { w: 5, c: limb }), line(`${k}b`, [x + 9.5, neck + 4], [x + 12.5, neck + arm], { w: 5, c: limb }),
      { k: `${k}h`, t: "dot", x, y: neck - 9, r: 7.6, c: c ? `${c} is-f` : "is-limb", g: 0, z: 0.3 },
      { k: `${k}c`, t: "cell", x, y: (neck + hip) / 2, w: 21, h: hip - neck + 3, r: 8, s, f: 13.5, c: `is-num ${c ? `${c} is-f` : "is-limb"}`, g: 0, z: 0.4 },
      { k, t: "cell", x, y: y - h / 2, w: 34, h: h + 6, r: 9, c: "is-pick is-clear is-flat", g: 0, z: 0, ...more },
    ];
  }
  // A bicycle that stands at (x, y), with wheels of the radius r.
  function bicycle(k, x, y, r, { s, c = "", more = {} }) {
    const at = (a, b) => [x + a * r, y + b * r], [A, B, S, H, F] = [at(-1.3, -1), at(-0.25, -0.95), at(-0.62, -2.05), at(0.82, -2.05), at(1.3, -1)], limb = c || "is-limb";
    return [
      ...[A, F].map(([a, b], j) => ({ k: `${k}w${j}`, t: "dot", x: a, y: b, r: r - 1.4, c: `is-wheel ${limb}`, g: 0, z: 0.2 })),
      ...[[A, B], [B, S], [S, H], [H, B], [A, S], [H, F], [S, at(-0.72, -2.45)], [H, at(0.74, -2.62)]].map(([p, q], j) => line(`${k}f${j}`, p, q, { w: 2.5, c: limb })),
      line(`${k}s`, at(-1.04, -2.5), at(-0.42, -2.5), { w: 4.4, c: limb }), line(`${k}b`, at(0.74, -2.62), at(1.12, -2.74), { w: 3.4, c: limb }),
      { k, t: "cell", x, y: y - 1.4 * r, w: 4.9 * r, h: 2.9 * r + 4, r: 8, c: "is-pick is-clear is-flat", g: 0, z: 0, ...more },
      { k: `${k}n`, t: "text", x: x + 0.05 * r, y: y - 3 * r - 8, s, f: 15, c: "is-num is-strong" },
    ];
  }

  /* People and bicycles, or two groups of nodes on the Finnish page. In the first view, the reader forms the pairs. The
     second one is a film of the program, which finds them with a maximum flow. */
  register("matching", (fig) => {
    const flow = fig.dataset.mode === "network" || fig.dataset.mode === "flow", small = narrow(fig), W = small ? 420 : 760, H = small ? 400 : 396, R = 21;
    const FITS = FI ? [[0, 1], [1, 1], [2, 0], [2, 2], [3, 1], [3, 2]] : [[0, 0], [0, 1], [1, 0], [2, 1], [2, 2], [3, 0], [3, 1]], START = FI ? [1, null, 0, 2] : [0, null, 1, null];
    const TALL = [56, 43, 71, 57], WHEEL = small ? [10, 13, 16] : [12, 16, 20], PY = range(4, (i) => 96 + 88 * i), BY = [136, 234, 340], COLOR = ["is-c0", "is-c1", "is-c2", "is-c3"];
    const PX = flow ? (small ? 118 : 222) : small ? 62 : 196, BX = flow ? (small ? 300 : 530) : small ? 338 : 560;
    const left = (p) => String(FI ? p + 1 : p), right = (b) => String(FI ? b + 5 : b), pair = (p, b) => `${left(p)}\u2013${right(b)}`;
    // The points where the edges begin and end: the middle of a node, or the side of a person or a bicycle.
    const pIn = (p) => (FI ? [PX, PY[p] - 28] : [PX - 20, PY[p] - 0.5 * TALL[p]]), pOut = (p) => (FI ? [PX, PY[p] - 28] : [PX + 21, PY[p] - 0.5 * TALL[p]]);
    const bIn = (b) => (FI ? [BX, BY[b] - 22] : [BX - 2.4 * WHEEL[b] - 7, BY[b] - 1.2 * WHEEL[b]]), bOut = (b) => (FI ? [BX, BY[b] - 22] : [BX + 2.4 * WHEEL[b] + 7, BY[b] - 1.2 * WHEEL[b]]);
    const people = (p, c, more) => (FI ? [{ k: `p${p}`, t: "dot", x: PX, y: PY[p] - 28, r: R, s: left(p), f: 17, c: `is-pick ${c}`, g: 0, z: 0.4, ...more }] : person(`p${p}`, PX, PY[p], TALL[p], { s: left(p), c, more }));
    const bikes = (b, c, more) => (FI ? [{ k: `b${b}`, t: "dot", x: BX, y: BY[b] - 22, r: R, s: right(b), f: 17, c: `is-pick ${c}`, g: 0, z: 0.4, ...more }] : bicycle(`b${b}`, BX, BY[b], WHEEL[b], { s: right(b), c, more }));
    const color = (p) => (FI ? "is-ok" : COLOR[p]), fitting = (p) => FITS.filter((q) => q[0] === p).map((q) => q[1]);

    if (flow) { network(); return; }
    const ui = frame(fig, { title: t("Bicycles for four people", "Kuinka monta paria löytyy?") }), board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    let mate = [...START], sel = null, news = { p: "start" };
    const owner = (b) => mate.indexOf(b), count = () => mate.filter((b) => b != null).length;

    function draw(instant) {
      const L = [], n = count();
      for (const [p, b] of FITS) {
        const on = mate[p] === b, near = sel && (sel[0] === "p" ? sel[1] === p : sel[1] === b);
        L.push(line(`e${p}-${b}`, pOut(p), bIn(b), { w: near ? 3 : 1.8, c: near ? "is-cur" : "is-limb is-thin" }));
        if (on) L.push(line(`m${p}`, pOut(p), bIn(b), { w: 8, c: color(p), g: 0.1, start: pOut(p), time: 0.35, ease: "out" }));
      }
      for (const [p, b] of FITS) L.push(line(`t${p}-${b}`, way(pOut(p), bIn(b)).on(0.1), way(pOut(p), bIn(b)).on(0.9), { w: small ? 17 : 20, c: "is-pick is-touch", say: `${t("edge", "kaari")} ${pair(p, b)}${mate[p] === b ? t(", a pair", ", pari") : ""}` }));
      range(4, (p) => L.push(...people(p, mate[p] == null ? "" : color(p), { say: t(`person ${p}, ${mate[p] == null ? "no bicycle" : `bicycle ${mate[p]}`}`, `solmu ${left(p)}`) })));
      range(3, (b) => { const p = owner(b); L.push(...bikes(b, p < 0 ? "" : color(p), { say: t(`bicycle ${b}, ${p < 0 ? "free" : `person ${p}`}`, `solmu ${right(b)}`) })); });
      if (sel) {
        const [side, i] = sel, x = side === "p" ? PX : BX, y = side === "p" ? PY[i] : BY[i];
        L.push(FI ? { k: "sel", t: "dot", x, y: y - (side === "p" ? 28 : 22), r: R + 6, c: "is-ring is-cur bd-flat", g: 0, z: 0 } : { k: "sel", t: "cell", x, y: y - (side === "p" ? TALL[i] / 2 - 1 : 1.5 * WHEEL[i] + 7), w: side === "p" ? 44 : 5.4 * WHEEL[i], h: side === "p" ? TALL[i] + 14 : 3 * WHEEL[i] + 28, r: 12, c: "is-ring is-cur is-flat", g: 0, z: 0 });
      }
      board.draw(L, instant);
      show([[t("pairs", "pareja"), n, n === 3 ? "is-ok" : ""], [t("possible", "mahdollista"), n === 3 ? "3" : "?", n === 3 ? "is-ok" : ""]]);
      ui.setCaption(say(n));
    }
    function say(n) {
      const open = FITS.filter(([p, b]) => mate[p] == null && owner(b) < 0), lonely = range(4).filter((p) => mate[p] == null);
      if (sel && !FI) {
        const all = sel[0] === "p" ? fitting(sel[1]).map(right) : FITS.filter((q) => q[1] === sel[1]).map((q) => left(q[0])), many = all.length > 1;
        return sel[0] === "p" ? `Person ${sel[1]} can ride the ${many ? "bicycles" : "bicycle"} ${list(all)}. You can click ${many ? "one of them" : "it"} to make a pair.` : `${many ? "The people" : "Only person"} ${list(all)} can ride the bicycle ${sel[1]}. You can click ${many ? "one of them" : "this person"} to make a pair.`;
      }
      if (sel && (sel[0] === "p" ? fitting(sel[1]) : FITS.filter((q) => q[1] === sel[1])).length === 1) { const [p, b] = FITS.find((q) => q[sel[0] === "p" ? 0 : 1] === sel[1]); return `Solmusta ${sel[0] === "p" ? left(p) : right(b)} on kaari vain solmuun ${sel[0] === "p" ? right(b) : left(p)}. Jos valitset sen, ne muodostavat parin.`; }
      if (sel) return sel[0] === "p" ? `Solmusta ${left(sel[1])} on kaari ${fitting(sel[1]).length > 1 ? "solmuihin" : "solmuun"} ${list(fitting(sel[1]).map(right))}. Valitse, minkä solmun kanssa se muodostaa parin.` : `Solmusta ${right(sel[1])} on kaari ${FITS.filter((q) => q[1] === sel[1]).length > 1 ? "solmuihin" : "solmuun"} ${list(FITS.filter((q) => q[1] === sel[1]).map((q) => left(q[0])))}. Valitse, minkä solmun kanssa se muodostaa parin.`;
      const first = news.p === "pair" ? (news.old != null ? t(`Person ${news.p2} gets the bicycle of person ${news.old}. `, `Solmu ${right(news.b)} vaihtoi paria, joten kaari ${pair(news.old, news.b)} poistui. `) : "") : "";
      if (n === 3) return first + t("There are only three bicycles, so **3 pairs** are the best that we can do.", `Paritus on ${list(mate.map((b, p) => (b == null ? null : pair(p, b))).filter(Boolean))}. Oikealla on vain kolme solmua, joten tämä on **maksimiparitus**.${news.p === "start" ? " Voit muodostaa myös muita pareja valitsemalla kaaria." : ""}`);
      if (n === 0) return t("Nobody has a bicycle yet. You can click an edge, or a person and then a bicycle.", "Paritus on tyhjä. Voit valita kaaren, jolloin sen solmut muodostavat parin.");
      if (open.length) return first + t(`Another pair is possible right away: ${list(open.map(([p, b]) => pair(p, b))).replace(" and ", " or ")}.`, `Paritukseen voi lisätä vielä kaaren ${list(open.map(([p, b]) => pair(p, b))).replace(" ja ", " tai ")}.`);
      return first + t(news.p === "start" ? "Two people have a bicycle, and nobody else can ride the free one. Still, **more pairs** are possible if somebody changes. You can click the edges." : `${lonely.length > 1 ? `The people ${list(lonely.map(left))} can't` : `Person ${left(lonely[0])} can't`} ride a free bicycle, but **more pairs** are possible if somebody changes.`, `Paritukseen ei voi lisätä kaarta, mutta suurempi paritus on mahdollinen, jos jokin pari vaihtuu.`);
    }
    function join(p, b) {
      const other = owner(b);
      if (mate[p] === b) { mate[p] = null; news = { p: "away" }; }
      else { if (other >= 0) mate[other] = null; mate[p] = b; news = { p: "pair", old: other >= 0 ? other : null, p2: p, b }; }
      sel = null; draw();
    }
    board.pick((k, e) => {
      if (k[0] === "t") {
        // Where the edges are close together, the click is for the nearest one.
        const mouse = e && e.clientX != null, [x, y] = mouse ? board.at(e) : [0, 0];
        const far = ([p, b]) => { const [a, c] = [pOut(p), bIn(b)], l = way(a, c); return Math.abs(((c[0] - a[0]) * (y - a[1]) - (c[1] - a[1]) * (x - a[0])) / l.d); };
        join(...(mouse ? FITS.reduce((best, q) => (far(q) < far(best) ? q : best)) : k.slice(1).split("-").map(Number)));
        return;
      }
      const side = k[0], i = +k[1];
      if (sel && sel[0] !== side) { const [p, b] = side === "b" ? [sel[1], i] : [i, sel[1]]; if (FITS.some((q) => q[0] === p && q[1] === b)) { join(p, b); return; } }
      sel = sel && sel[0] === side && sel[1] === i ? null : [side, i];
      draw();
    });
    const T = tools(ui);
    T.button(t("No pairs", "Tyhjennä"), () => { mate = [null, null, null, null]; sel = null; news = { p: "away" }; draw(); });
    T.button(t("Back to the start", "Alkuun"), () => { mate = [...START]; sel = null; news = { p: "start" }; draw(); });
    draw(true);

    /* The film: the network is the one of the program, with its edges in the same order. */
    function network() {
      const ui2 = frame(fig, { title: t("The pairs as a flow", "Paritus maksimivirtauksena") }), board2 = new Board(ui2, W, H, { min: 0 }), show2 = facts(ui2.stage), RS = small ? 19 : 23;
      const SRC = 7, SNK = 8, S = [small ? 22 : 56, 200], E = [W - S[0], 200], EDGE = [...FITS.map(([p, b]) => [p, 4 + b, 1]), ...range(4, (p) => [SRC, p, 1]), ...range(3, (b) => [4 + b, SNK, 1])];
      const N = net(9, EDGE), F = [], flows = () => EDGE.map((_, e) => N.flow(e)), near = N.of.map((q) => [...q]);
      const step = (p, more) => F.push({ p, flows: flows(), way: [], ...more });
      const nodes = (w) => [SRC, ...w.map((i) => N.edges[i].to)];
      step("start", { hold: 3.2 });
      if (FI) {
        // The Finnish program looks for any path, with the nodes in the order of their numbers.
        N.of = near.map((q) => q.sort((i, j) => N.edges[i].to - N.edges[j].to));
        for (;;) {
          const before = N.edges.map((q) => q.room);
          if (!N.anyPath(SRC, SNK)) break;
          const used = N.edges.map((q, i) => i).filter((i) => N.edges[i].room < before[i]), w = [];
          for (let v = SRC; v !== SNK;) { const i = used.find((j) => N.edges[j].from === v); w.push(i); v = N.edges[i].to; }
          F.push({ p: "path", way: w, flows: EDGE.map((_, e) => before[2 * e + 1]), hold: 2 });
          step("sent", { way: w, hold: 1.8 });
        }
      } else {
        N.tell = (what, q) => { if (what === "path") step("path", { way: q.way, hold: 2.6 }); else if (what === "added") step("sent", { way: F[F.length - 1].way, hold: 2 }); };
        N.maxFlow(SRC, SNK);
      }
      step("end", { hold: 3 });
      const ends = ([a, b]) => [a === SRC ? S : a < 4 ? pOut(a) : bOut(a - 4), b === SNK ? E : b < 4 ? pIn(b) : bIn(b - 4)];
      const got = (s) => FITS.filter((_, e) => s.flows[e] === 1), say = (s) => tell(s, got(s));
      film(fig, F, 1000, draw, say).playWhenVisible();
      function draw(s, instant) {
        const L = [], on = new Set(nodes(s.way)), WIDE = small ? 6 : 7, pairs = got(s), hot = s.p === "path";
        EDGE.forEach((q, e) => { const [a, b] = ends(q), dot = FI ? R : 0; L.push(...pipe(`w${e}`, a, b, { wide: WIDE, water: WIDE * s.flows[e], r: q[0] === SRC || q[1] === SNK ? Math.max(dot, RS / 2) : dot, arrows: [q[0] < 4 ? 0.22 : 0.55] })); });
        if (hot) s.way.forEach((i, j) => { const { from, to } = N.edges[i], back = i % 2 === 1, [a, b] = ends(back ? [to, from] : [from, to]), [p, q] = back ? [b, a] : [a, b]; L.push(line(`g${j}`, p, q, { c: `${back ? "is-c3" : "is-cur"} is-wide is-path`, g: 0.24, start: p, time: 0.34, delay: instant ? 0 : 0.26 * j })); });
        range(4, (p) => { const has = pairs.find((q) => q[0] === p), lit = hot && on.has(p); L.push(...people(p, lit ? "is-cur" : has ? color(p) : "", { delay: lit && !instant ? 0.26 * nodes(s.way).indexOf(p) : 0 }).map((q) => ({ ...q, c: q.c.replace("is-pick", "") }))); });
        range(3, (b) => { const has = pairs.find((q) => q[1] === b), lit = hot && on.has(4 + b); L.push(...bikes(b, lit ? "is-cur" : has ? color(has[0]) : "", { delay: lit && !instant ? 0.26 * nodes(s.way).indexOf(4 + b) : 0 }).map((q) => ({ ...q, c: q.c.replace("is-pick", "") }))); });
        for (const [k, [x, y], text] of [["src", S, t("source", "alku")], ["snk", E, t("sink", "loppu")]]) L.push({ k, t: "dot", x, y, r: RS, c: hot ? "is-cur" : "", g: 0, z: 0.4 }, { k: `${k}t`, t: "text", x: small ? (k === "src" ? 3 : W - 3) : x, y: y + RS + (small ? 27 : 15), s: text, f: 13, a: small ? (k === "src" ? "start" : "end") : "middle" });
        board2.draw(L, instant);
        show2([[t("flow", "virtaus"), s.flows.slice(FITS.length, FITS.length + 4).reduce((x, y) => x + y, 0), s.p === "end" ? "is-ok" : ""], [t("pairs", "pareja"), pairs.length, s.p === "end" ? "is-ok" : ""]]);
        ui2.setCaption(say(s));
      }
      function tell(s, pairs) {
        const names = list(pairs.map(([p, b]) => pair(p, b)));
        if (s.p === "start") return t("All edges of this network have the capacity 1. A person therefore can't get two bicycles, and a bicycle can't go to two people.", "Alkusolmusta on kaari jokaiseen vasemman ryhmän solmuun, ja jokaisesta oikean ryhmän solmusta on kaari loppusolmuun. Jokaisen kaaren kapasiteetti on 1.");
        if (s.p === "end") return t("There's no other path with room, so this is the largest matching. The edges in the middle with water are our pairs.", `Uutta polkua ei löydy, joten maksimivirtaus on ${pairs.length}. Maksimiparitus on **${names}**.`);
        const v = nodes(s.way), who = v[1], skipped = F.indexOf(s) < 4 ? range(who).filter((p) => !s.flows[FITS.length + p]) : [], back = s.way.find((i) => i % 2 === 1);
        if (s.p === "sent") return t(pairs.length > 1 ? "With every litre that arrives at the sink, there's one more pair." : "One litre arrives at the sink, and the edge in the middle is our first pair.", `Virtaus kasvaa 1:llä. Paritus on nyt ${names}.`);
        if (back != null) { const q = N.edges[back]; return t(`Person ${who} takes the bicycle of person ${q.to}. The path goes **back** along this pair, and person ${q.to} gets another bicycle.`, ""); }
        if (skipped.length) return t(`Person ${list(skipped.map(left))} can only ride a bicycle that's already taken. The next path goes through person ${who} instead.`, `Solmusta ${left(skipped[0])} on kaari vain solmuun ${right(fitting(skipped[0])[0])}, joka on jo varattu. Seuraava polku kulkee kaarta ${left(who)}\u00a0→\u00a0${right(v[2] - 4)}.`);
        return t("The first path goes through a person and a bicycle to the sink.", `Polku kulkee alkusolmusta kaarta ${left(who)}\u00a0→\u00a0${right(v[2] - 4)} loppusolmuun.`);
      }
    }
  });

  /* A node with a limit is a node with a pipe inside. The flow comes from the program of the chapter, in which each node i
     has the entrance 2i and the exit 2i + 1. */
  register("split-node", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 420 : 396, R = small ? 16 : 19, BIG = small ? 21 : 26, U = small ? 2.5 : 3.3, GAP = small ? 66 : 88;
    const AT = small ? [[27, 194], [130, 66], [130, 322], [290, 66], [392, 194]] : [[52, 194], [238, 74], [238, 314], [494, 74], [656, 194]];
    const ui = frame(fig, { title: "A node with a limit" }), board = new Board(ui, W, H, { min: 0 });
    let limits = [9, 9, 2, 9, 9], program = false, player = null;

    // limited_flow of the chapter. It gives the amount in each pipe and through each node.
    function limited(limits) {
      const N = new Network(10);
      limits.forEach((c, i) => N.add(2 * i, 2 * i + 1, c));
      for (const [a, b, c] of EDGES) N.add(2 * a + 1, 2 * b, c);
      const total = N.maxFlow(0, 9);
      return { total, inside: range(5, (i) => N.flow(i)), flows: EDGES.map((_, e) => N.flow(5 + e)) };
    }
    const film1 = () => {
      const old = limited([99, 99, 99, 99, 99]);
      return [{ p: "old", ...old, hold: 3.4 }, { p: "open", total: 0, inside: [0, 0, 0, 0, 0], flows: EDGES.map(() => 0), hold: 3.4 }, { p: "flow", ...limited(limits), hold: 3 }];
    };
    function draw(s, instant) {
      const L = [], open = s.p !== "old", inner = (v) => v > 0 && v < 4, side = (v, out) => (inner(v) && open ? [AT[v][0] + (out ? 0.5 : -0.5) * GAP, AT[v][1]] : AT[v]), r = (v) => (inner(v) && open ? R : BIG);
      // The two halves of a node are in one shell.
      for (const v of [1, 2, 3]) L.push({ k: `shell${v}`, t: "cell", x: AT[v][0], y: AT[v][1], w: open ? GAP + 2 * R + 14 : 2 * BIG, h: open ? 2 * R + 14 : 2 * BIG, r: open ? R + 7 : BIG, c: "is-shell is-flat", g: 0, z: 0, o: open ? 1 : 0 });
      EDGES.forEach(([a, b, c], e) => L.push(...pipe(`p${e}`, side(a, true), side(b, false), { wide: U * c, water: U * s.flows[e], r: R })));
      for (const v of [1, 2, 3]) L.push(...pipe(`i${v}`, side(v, false), side(v, true), { wide: Math.max(0.6, U * limits[v]), water: U * Math.min(limits[v], s.inside[v]), r: R, arrows: open ? [0.5] : [], o: open ? 1 : 0 }));
      EDGES.forEach(([a, b, c], e) => {
        const [x, y] = way(side(a, true), side(b, false)).on(e === 2 ? 0.45 : 0.5);
        L.push({ k: `m${e}`, t: "cell", x, y, w: small ? 38 : 46, h: small ? 22 : 25, r: 7, s: `${s.flows[e]}/${c}`, f: small ? 13 : 14.5, c: `is-num ${s.flows[e] === c ? "is-full" : ""}`, g: 0, z: 0.5 });
      });
      AT.forEach((p, v) => {
        const over = !open && s.inside[v] > limits[v];
        for (const out of inner(v) ? [false, true] : [false]) {
          const [x, y] = side(v, out), text = program ? (inner(v) ? String(2 * v + (out ? 1 : 0)) : `${2 * v},\u2009${2 * v + 1}`) : String(v);
          L.push({ k: `n${v}${out ? "b" : ""}`, t: "dot", x, y, r: r(v), s: out && !open ? "" : text, f: inner(v) && open ? (small ? 15 : 17) : program ? (small ? 13 : 15) : small ? 17 : 20, c: over ? "is-bad" : program ? "is-c1" : "", g: over && !out ? 0.2 : 0, z: 0.5 });
        }
        if (!inner(v)) return;
        // What goes through the node, and its limit.
        const full = s.p === "flow" && s.inside[v] === limits[v], d = v === 2 ? 1 : -1;
        L.push({ k: `lim${v}`, t: "cell", x: p[0], y: p[1] + d * ((open ? R + 7 : BIG) + 18), w: small ? 46 : 52, h: small ? 23 : 25, r: 8, s: `${s.inside[v]}/${limits[v]}`, f: small ? 14 : 15.5, c: `is-num ${over ? "is-bad is-f" : full ? "is-c3 is-f" : ""}`, g: over || full ? 0.12 : 0, z: 0.6 });
        if (v === 2) for (const [k, dx, text] of [["in", -1, "entrance"], ["out", 1, "exit"]]) L.push({ k, t: "text", x: p[0] + dx * (small ? 58 : 70), y: p[1] + R + 25, s: text, f: 13, o: open ? 1 : 0 });
      });
      for (const [k, v, text] of [["src", 0, "source"], ["snk", 4, "sink"]]) L.push({ k, t: "text", x: small && !v ? 1 : AT[v][0], y: AT[v][1] + BIG + (small && !v ? 28 : 16), s: text, f: small && !v ? 12.5 : 13, a: small && !v ? "start" : "middle" });
      const [sx, sy] = small ? [352, 316] : [718, 190];
      L.push({ k: "sum", t: "text", x: sx, y: sy, s: s.p === "open" ? "?" : String(s.total), f: small ? 36 : 44, c: `is-num is-strong ${s.p === "flow" ? "is-ok" : ""}` }, { k: "of", t: "text", x: sx, y: sy + (small ? 28 : 32), s: "litres", f: 13.5 });
      board.draw(L, instant);
      ui.setCaption(say(s));
    }
    function say(s) {
      if (s.p === "old") { const bad = [1, 2, 3].find((v) => s.inside[v] > limits[v]); return bad ? `The pipes could bring ${plural(s.total, "litre")} to the sink, but node ${bad} would get more water than its limit allows.` : "The pipes bring this much water to the sink, and no node gets more than its limit allows."; }
      if (s.p === "open") return "Every node opens into an **entrance** and an **exit**. The edge between them has the limit of the node as its capacity, and all of the water must go through it.";
      const full = [1, 2, 3].filter((v) => s.inside[v] === limits[v]);
      if (s.total === 7) return "The maximum flow is as large as without limits. You can make the limits smaller.";
      if (s.total === 0) return `Nothing arrives at the sink, since ${full.length > 1 ? `the nodes ${list(full)} don't` : `node ${full[0]} doesn't`} let any water through.`;
      return `Now there are only limits at the edges, and the maximum flow is **${s.total}**. ${full.length > 1 ? `The nodes ${list(full)} let as much water through as they can.` : `Node ${full[0]} lets as much water through as it can.`}`;
    }
    player = film(fig, film1(), 1000, draw, say);
    player.playWhenVisible();
    const T = tools(ui);
    for (const v of [1, 2, 3]) T.slider(`Node ${v}`, { min: 0, max: 9, value: limits[v] }, (x) => { limits = limits.map((c, i) => (i === v ? x : c)); swap(player, film1()); });
    T.toggle("Numbers", [["node", "of the nodes"], ["program", "in the program"]], "node", (v) => { program = v === "program"; swap(player, film1(), program ? 2 : player.i); });
  });

  // Small pictures of the instruments, with the middle at (x, y) and the size z (1 is about 30 units).
  function instrument(k, j, x, y, z, c) {
    const at = (a, b) => [x + a * z, y + b * z], l = (n, a, b, w) => line(`${k}${n}`, at(...a), at(...b), { w: w * z, c });
    if (j === 0) return [l("a", [-14, -7], [14, -7], 3), l("b", [-14, 8], [14, 8], 1.6), ...range(6, (i) => l(`k${i}`, [-14 + 5.6 * i, -7], [-14 + 5.6 * i, 8], 1.5)), ...[1, 2, 4].map((i) => l(`s${i}`, [-14 + 5.6 * i, -5], [-14 + 5.6 * i, 1.5], 4))];
    if (j === 1) return [l("a", [-11, -2], [11, -2], 3.4), l("b", [-11, 9], [11, 9], 2.4), l("c", [-11, -2], [-11, 9], 2), l("d", [11, -2], [11, 9], 2), ...[[-11, -3.7], [-3.7, 3.7], [3.7, 11]].flatMap(([a, b], i) => [l(`v${i}`, [a, -1], [(a + b) / 2, 8], 1.2), l(`w${i}`, [(a + b) / 2, 8], [b, -1], 1.2)]), l("s", [-13, -12], [3, -4], 2), l("t", [13, -12], [-3, -4], 2)];
    if (j === 2) return [{ k: `${k}a`, t: "dot", ...(([a, b]) => ({ x: a, y: b }))(at(-7, 6)), r: 7.4 * z, c, g: 0, z: 0.2 }, { k: `${k}b`, t: "dot", ...(([a, b]) => ({ x: a, y: b }))(at(-1, 0.4)), r: 5.2 * z, c, g: 0, z: 0.2 }, l("n", [0, -1], [12, -12], 2.8), l("h", [11, -11], [14, -14], 4.6)];
    return [l("a", [-10, -12], [-10, 11], 2.6), l("b", [-10, -12], [2, -8], 2.6), l("c", [2, -8], [11, -11], 2.6), l("d", [11, -11], [-10, 11], 2.6), ...[-6, -2, 2, 6].map((u, i) => l(`s${i}`, [u, -10.6 + (i === 1 ? 1.4 : i === 2 ? 2 : i === 3 ? 0.6 : 0)], [u, 7.5 - 4.2 * i], 1))];
  }

  /* The line divides what the band does from what it doesn't do, and each pipe over the line costs something. */
  register("projects", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, H = small ? 552 : 456, PW = small ? 62 : 80, PH = small ? 28 : 34, U = small ? 1.9 : 2.5, X = W / 2, NAMES = ["piano", "drums", "guitar", "harp"], NEEDS = [[0, 1], [1, 2], [3]], PAY = [8, 6, 4], RENT = [5, 4, 3, 7];
    const CX = small ? [94, 256] : [172, 462], IX = small ? [169, 332] : [300, 578], CY = small ? [82, 172, 262] : [84, 172, 260], IY = small ? [57, 133, 211, 287] : [58, 134, 210, 286], S = [small ? 16 : 44, 172], E = [W - S[0], 172], LOW = small ? 322 : 326, TW = small ? 44 : 56, TH = small ? 45 : 52;
    const ui = frame(fig, { title: "Concerts and instruments for a band" }), board = new Board(ui, W, H, { min: 0 }), floor = new Sides(board, W, LOW, small ? 17 : 19);
    const CHOICES = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]];
    let pay = [...PAY], rent = [...RENT], play = [0], have = [0, 1], sel = null, hold = null, first = true;
    const seen = new Set([1]), needed = (c) => [...new Set(c.flatMap((i) => NEEDS[i]))].sort(), total = () => pay.reduce((a, b) => a + b, 0);
    const lost = (c, h) => pay.reduce((s, x, i) => s + (c.includes(i) ? 0 : x), 0) + h.reduce((s, j) => s + rent[j], 0), profit = (c) => total() - lost(c, needed(c));
    const missing = () => play.flatMap((i) => NEEDS[i].filter((j) => !have.includes(j)).map((j) => [i, j])), same = (a, b) => a.join() === b.join();

    // The program of the chapter: the minimum cut says which concerts are the best choice.
    function best() {
      const N = new Network(9);
      pay.forEach((x, i) => { N.add(7, i, x); for (const j of NEEDS[i]) N.add(i, 3 + j, Infinity); });
      rent.forEach((x, j) => N.add(3 + j, 8, x));
      const cut = N.maxFlow(7, 8), group = N.reachable(7);
      return { cut, play: range(3).filter((i) => group[i]) };
    }
    function draw(instant, from = null) {
      const L = [], C = range(3, (i) => [CX[play.includes(i) ? 0 : 1], CY[i]]), I = range(4, (j) => [IX[have.includes(j) ? 0 : 1], IY[j]]), broken = missing(), sum = lost(play, have), plates = [], stops = [];
      floor.set(range(2, (i) => [X, i ? LOW : 0]), from, instant);
      // The pipe of an amount. If it leads over the line, it is lit, and its number stands on the line.
      const money = (k, p, q, c, over, r) => {
        const l = way(p, q), [x, y] = over ? l.on((X - p[0]) / (q[0] - p[0])) : l.on(k[0] === "a" ? (small ? 0.455 : 0.56) : small ? 0.465 : 0.355);
        L.push(...pipe(k, p, q, { wide: Math.max(0.6, U * c), r, arrows: c ? [k[0] === "a" ? 0.8 : 0.2] : [] }));
        if (over && c) L.push(line(`h${k}`, p, q, { w: U * c, c: "is-counted", start: [x, y], time: 0.5, ease: "out" }), ...tip(`h${k}t`, l, k[0] === "a" ? 0.82 : 0.16, 0, Math.max(3.2, 0.27 * U * c)));
        plates.push([k, x, y, c, over]);
      };
      C.forEach((p, i) => money(`a${i}`, S, p, pay[i], !play.includes(i), PW / 2));
      I.forEach((p, j) => money(`b${j}`, p, E, rent[j], have.includes(j), TW / 2));
      // The bands with the capacity infinity.
      NEEDS.forEach((js, i) => js.forEach((j) => {
        const bad = play.includes(i) && !have.includes(j), back = !play.includes(i) && have.includes(j), l = way(C[i], I[j]), a = PW / 2 / l.d, b = TW / 2 / l.d, [x, y] = l.on(a + 0.5 * (1 - a - b));
        L.push(line(`n${i}${j}`, C[i], I[j], { w: small ? 6 : 7.5, c: bad ? "is-bad" : "is-band", o: back ? 0.4 : 1 }), { k: `ni${i}${j}`, o: back || bad ? 0 : 1, t: "text", x, y: y - (small ? 9 : 11), s: "\u221e", f: small ? 14 : 16 });
        if (bad) stops.push([`ms${i}${j}`, X, l.on((X - C[i][0]) / (I[j][0] - C[i][0]))[1]]);
      }));
      L.push(line("line", [X, 3], [X, LOW], { w: 3.2, c: "is-cutline", g: 0.1 }));
      // Two numbers on the line never cover each other.
      const row = [...plates.filter((q) => q[4]), ...stops].sort((a, b) => a[2] - b[2]), gap = small ? 23.5 : 27;
      for (let r = 0; r < 6; r++) for (let i = 1; i < row.length; i++) { const d = (gap - row[i][2] + row[i - 1][2]) / 2; if (d > 0) { row[i - 1][2] -= d; row[i][2] += d; } }
      // The signs that change the chosen number stand beside it on the line, and above and below it everywhere else.
      const pick = plates.find((q) => q[0] === sel), D = 25, side = pick && pick[4] && !small, signs = !pick ? [] : [["up", 1, pick[3] < 9], ["down", -1, pick[3] > 0]].map(([k, d, can]) => [k, pick[1] + (side ? (D + 2) * d : 0), pick[2] - (side ? 0 : D * d), can]);
      const under = (x, y) => signs.some(([, u, v]) => Math.abs(u - x) < 21 && Math.abs(v - y) < 21);
      for (const [k, x, y] of stops) L.push({ k, t: "cell", x, y, w: small ? 25 : 30, h: small ? 22 : 25, r: 7, s: "\u221e", f: 18, c: "is-bad is-f", g: 0.16, z: 0.8, o: under(x, y) ? 0 : 1 });
      for (const [k, x, y, c, over] of plates) {
        const on = sel === k;
        L.push({ k: `m${k}`, t: "cell", x, y, w: small ? (over ? 25 : 21) : 30, h: small ? 22 : 25, r: 7, s: String(c), f: small ? 14 : 15.5, c: `is-num is-grab ${over ? "is-c3 is-f" : on ? "is-cur" : ""}`, g: over ? 0.18 : 0, z: on ? 1 : 0.8, o: !on && under(x, y) ? 0 : 1, say: `${k[0] === "a" ? `payment of the concert ${k[1]}` : `rent of the ${NAMES[k[1]]}`}, ${c}` });
      }
      for (const [k, x, y, can] of signs) {
        const ink = `is-sign ${can ? "is-on" : ""}`;
        L.push({ k, t: "dot", x, y, r: small ? 12 : 11, c: `is-pick ${can ? "is-cur is-f" : ""}`, g: 0, z: 1, say: k === "up" ? "more" : "less" }, line(`${k}h`, [x - 4.6, y], [x + 4.6, y], { c: ink }));
        if (k === "up") L.push(line("upv", [x, y - 4.6], [x, y + 4.6], { c: ink }));
      }
      I.forEach(([x, y], j) => {
        const on = have.includes(j), bad = broken.some((q) => q[1] === j);
        L.push({ k: `it${j}`, t: "cell", x, y, w: TW, h: TH, r: 10, c: bad ? "is-bad" : on ? "is-c5" : "", g: 0, z: 0.5, delay: instant ? 0 : 0.07 }, ...instrument(`i${j}`, j, x, y - (small ? 7 : 7.5), small ? 0.76 : 0.92, on ? "is-ink" : "is-limb").map((q) => ({ ...q, delay: instant ? 0 : 0.07 })), { k: `in${j}`, t: "text", x, y: y + TH / 2 - (small ? 9 : 10), s: NAMES[j], f: small ? 12 : 13, c: on ? "is-strong" : "", delay: instant ? 0 : 0.07 }, { k: `i${j}`, t: "cell", x, y, w: TW, h: TH, r: 10, c: "is-pick is-clear is-flat", g: 0, z: 0, say: `${NAMES[j]}, ${on ? "rented" : "not rented"}` });
      });
      C.forEach(([x, y], i) => L.push({ k: `c${i}`, t: "cell", x, y, w: PW, h: PH, r: PH / 2, s: `concert ${i}`, f: small ? 12.5 : 14.5, c: `is-pick ${broken.some((q) => q[0] === i) ? "is-bad" : play.includes(i) ? "is-c5" : ""}`, g: 0, z: 0.5, say: `concert ${i}, ${play.includes(i) ? "we play it" : "we don't play it"}` }));
      for (const [k, [x, y], text] of [["src", S, "source"], ["snk", E, "sink"]]) L.push({ k, t: "dot", x, y, r: small ? 14 : 20, g: 0, z: 0.4 }, { k: `${k}t`, t: "text", x: small ? (k === "src" ? 3 : W - 3) : x, y: y + (small ? 60 : 34), s: text, f: 13, a: small ? (k === "src" ? "start" : "end") : "middle" });
      L.push({ k: "yes", t: "text", x: small ? X - 12 : X - 16, y: 15, s: "we do it", f: 13.5, a: "end" }, { k: "no", t: "text", x: small ? X + 12 : X + 16, y: 15, s: "we don't", f: 13.5, a: "start" });
      sums(L, sum, broken, plates);
      board.draw(L, instant);
      ui.setCaption(say(sum, broken));
    }
    function sums(L, sum, broken, plates) {
      const Y1 = small ? 350 : 362, Y2 = small ? 394 : 412, CW = small ? 28 : 32, D = small ? 42 : 48, x0 = small ? 74 : 98, inf = broken.length > 0, on = plates.filter((q) => q[4]), all = total();
      L.push({ k: "lt", t: "text", x: small ? 60 : 78, y: Y1, s: "we lose", f: 13.5, a: "end" }, { k: "et", t: "text", x: small ? 60 : 78, y: Y2, s: "left", f: 13.5, a: "end" });
      on.forEach(([k, x, y, c], j) => { const u = x0 + CW / 2 + D * j; L.push({ k: `t${k}`, t: "cell", x: u, y: Y1, w: CW, h: small ? 27 : 30, r: 7, s: String(c), f: 16, c: "is-num is-c3 is-f", g: 0, z: 0.3, start: [x, y], hop: 12 }); if (j) L.push({ k: `p${j}`, t: "text", x: u - D / 2, y: Y1, s: "+", f: 16 }); });
      const n = on.length + (inf ? 1 : 0), ex = x0 + D * n - (D - CW) + 13;
      if (inf) L.push({ k: "tinf", t: "cell", x: x0 + CW / 2 + D * on.length, y: Y1, w: CW, h: small ? 27 : 30, r: 7, s: "\u221e", f: 19, c: "is-bad is-f", g: 0.1, z: 0.3 }, ...(on.length ? [{ k: `p${on.length}`, t: "text", x: x0 + D * on.length + CW / 2 - D / 2, y: Y1, s: "+", f: 16 }] : []));
      L.push({ k: "eq", t: "text", x: ex, y: Y1, s: "=", f: 16 }, { k: "sum", t: "text", x: ex + 15, y: Y1 - 0.5, s: inf ? "\u221e" : String(sum), f: 24, a: "start", c: `is-num is-strong ${inf ? "is-bad" : ""}` });
      const gain = all - sum;
      const sub = `${all} \u2212 ${inf ? "\u221e" : sum} =`, sf = small ? 19 : 22;
      L.push({ k: "g1", t: "text", x: x0, y: Y2, s: sub, f: sf, a: "start", c: "is-num" }, { k: "g2", t: "text", x: x0 + 0.6 * sf * sub.length + 14, y: Y2 - 1, s: inf ? "?" : gain < 0 ? `\u2212${-gain}` : String(gain), f: small ? 32 : 38, a: "start", c: `is-num is-strong ${inf ? "" : gain > 0 ? "is-ok" : gain < 0 ? "is-bad" : ""}` });
      // What is left for each choice, as far as the reader has seen it.
      const vals = CHOICES.map(profit), BX = small ? 34 : 414, BD = small ? 50 : 44, BW = small ? 30 : 28, unit = Math.min(small ? 7 : 8, 34 / Math.max(...vals.map(Math.abs), 1)), up = Math.max(...vals, 0) * unit, ZERO = small ? 464 : 388, now = CHOICES.findIndex((c) => same(c, play)), pure = same(have, needed(play)), top = Math.max(...vals);
      L.push(line("zero", [BX - BW / 2 - 6, ZERO], [BX + 7 * BD + BW / 2 + 6, ZERO], { c: "is-axis" }));
      CHOICES.forEach((c, i) => {
        const x = BX + BD * i, v = vals[i], here = seen.has(i), cur = i === now && pure, h = Math.max(2.4, Math.abs(v) * unit);
        L.push({ k: `f${i}`, t: "cell", x, y: ZERO - 7, w: BW + 8, h: small ? 88 : 90, r: 7, c: `is-pick ${cur ? "is-slot" : "is-clear"} is-flat`, g: 0, z: 0, say: c.length ? `the ${c.length > 1 ? "concerts" : "concert"} ${list(c.map(String))}${here ? `, ${v} left` : ""}` : "no concert" });
        if (here) L.push({ k: `v${i}`, t: "cell", x, y: ZERO + (v > 0 ? -h / 2 : v < 0 ? h / 2 : 0), w: BW - 6, h, r: 3, c: `is-pick ${v > 0 ? "is-ok is-f" : v < 0 ? "is-bad is-f" : "is-limb"}`, g: cur ? 0.08 : 0, z: 0.2 }, { k: `vt${i}`, t: "text", x, y: ZERO + (v < 0 ? -11 : -h - 11), s: v < 0 ? `\u2212${-v}` : String(v), f: 14, c: `is-num ${cur ? "is-strong" : ""} ${v === top && v > 0 ? "is-ok" : ""}` });
        else L.push({ k: `vq${i}`, t: "text", x, y: ZERO - 12, s: "?", f: 14 });
        L.push({ k: `vl${i}`, t: "text", x, y: ZERO + (small ? 50 : 49), s: c.length ? c.join("\u2009") : "none", f: 12.5, c: cur ? "is-strong" : "" });
      });
    }
    function say(sum, broken) {
      const all = total(), gain = all - sum, extra = have.filter((j) => !needed(play).includes(j)), top = Math.max(...CHOICES.map(profit));
      const it = (js) => (js.length > 1 || js[0] === 1 ? "them" : "it");      // "drums" is a plural
      if (broken.length) { const [i, j] = broken[0]; return `The concert ${i} needs the ${NAMES[j]}, but we don't rent ${it([j])}. The edge between them has the capacity **∞** and leads over the line, which never happens in a minimum cut.`; }
      if (extra.length) return `We rent the ${list(extra.map((j) => NAMES[j]))}, although no concert that we play needs ${it(extra)}. This only makes the cut larger.`;
      if (first) return "We only play the concert 0 here. The **cut** is everything that we lose, which means the payments of the other concerts and the rent of two instruments. You can click the concerts.";
      if (gain === top) return gain > 0 ? "This is the **minimum cut**, so no other choice leaves us more money." : "Nothing is left here, but no other choice is better.";
      if (!play.length) return "Without a concert, there's no rent, but we lose all of the payments and earn nothing.";
      return gain > 0 ? "There's some money left with this choice. The cut could still be smaller, though." : gain === 0 ? "The rent is as high as the payments here, so nothing is left." : `The cut is larger than all of the payments together, so we'd lose money with ${play.length > 1 ? "these concerts" : "this concert"}.`;
    }
    const mark = () => { const i = CHOICES.findIndex((c) => same(c, play)); if (same(have, needed(play))) seen.add(i); };
    function choose(c, from) { const old = needed(play), extra = have.filter((j) => !old.includes(j)); play = [...c].sort(); have = [...new Set([...needed(play), ...extra])].sort(); first = false; sel = null; mark(); draw(false, from); }
    const change = (k, x) => { const q = k[0] === "a" ? pay : rent, v = Math.max(0, Math.min(9, x)); sel = k; if (q[+k[1]] === v) { draw(); return; } q[+k[1]] = v; first = false; draw(); };
    const amount = (k) => (k[0] === "a" ? pay : rent)[+k[1]];
    board.pick((k) => {
      const i = +k[1];
      if (k === "up" || k === "down") { change(sel, amount(sel) + (k === "up" ? 1 : -1)); return; }
      if (k[0] === "c") choose(play.includes(i) ? play.filter((x) => x !== i) : [...play, i], [CX[play.includes(i) ? 0 : 1], CY[i]]);
      else if (k[0] === "i") { have = have.includes(i) ? have.filter((j) => j !== i) : [...have, i].sort(); first = false; sel = null; mark(); draw(); }
      else { have = needed(play); choose(CHOICES[+k.slice(1)], [X, 172]); }
    });
    board.drag((key, x, y, phase) => {
      const k = key.slice(1);
      if (phase === "start") { hold = { y, v: amount(k), old: sel === k, moved: false }; if (sel !== k) { sel = k; draw(); } }
      else if (phase === "move" && hold) { const v = Math.max(0, Math.min(9, Math.round(hold.v + (hold.y - y) / 8))); if (v !== amount(k)) { hold.moved = true; change(k, v); } }
      else if (phase === "end") { if (hold && hold.old && !hold.moved) { sel = null; draw(); } hold = null; }
    });
    const T = tools(ui);
    T.button("The best choice", () => { have = needed(play); choose(best().play, [X, 172]); });
    T.button("Back to the start", () => { pay = [...PAY]; rent = [...RENT]; play = [0]; have = [0, 1]; sel = null; first = true; seen.clear(); seen.add(1); draw(); });
    V.onPaper(() => { if (!first) return; CHOICES.forEach((_, i) => seen.add(i)); play = [0, 1]; have = [0, 1, 2]; first = false; draw(true); });
    draw(true);
  });

  /* ------------------------------------------------------------- pictures */
  /* The pictures of the bonus section, painted by formulas. A shape is a distance: how many pixels a place is away from the
     border of the shape, and less than 0 inside of it. */
  const PW = 112, PH = 64;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), blend = (a, b, u) => a + (b - a) * u, step = (a, b, v) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  const rgb = (hex) => [1, 3, 5].map((i) => +`0x${hex.slice(i, i + 2)}` / 255), tint = (a, b, u) => a.map((v, i) => blend(v, b[i], u));
  const oval = (x, y, cx, cy, rx, ry, turn = 0) => { const c = Math.cos(turn), s = Math.sin(turn), u = ((x - cx) * c + (y - cy) * s) / rx, v = ((y - cy) * c - (x - cx) * s) / ry, k = Math.hypot(u, v), m = Math.hypot(u / rx, v / ry); return m < 1e-6 ? -Math.min(rx, ry) : (k * (k - 1)) / m; };
  const limb = (x, y, ax, ay, bx, by, r, q = r) => { const dx = bx - ax, dy = by - ay, u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)); return Math.hypot(x - ax - dx * u, y - ay - dy * u) - blend(r, q, u); };
  const melt = (a, b, k) => { const u = clamp(0.5 + (b - a) / (2 * k)); return blend(b, a, u) - k * u * (1 - u); };
  // A curved limb: the points a, b, c of a curve, and its radius as a function of the way (0 … 1). Gives the distance and the way.
  function bow(x, y, [ax, ay], [bx, by], [cx, cy], r) {
    let best = 1e9, at = 0, px = ax, py = ay;
    for (let i = 1; i <= 14; i++) {
      const u = i / 14, qx = blend(blend(ax, bx, u), blend(bx, cx, u), u), qy = blend(blend(ay, by, u), blend(by, cy, u), u), dx = qx - px, dy = qy - py, w = clamp(((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy)), s = (i - 1 + w) / 14, d = Math.hypot(x - px - dx * w, y - py - dy * w) - r(s);
      if (d < best) { best = d; at = s; }
      px = qx; py = qy;
    }
    return [best, at];
  }
  const dice = (x, y, s = 0) => { let v = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s + 11, 1274126177); v = Math.imul(v ^ (v >>> 13), 1103515245); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const cloud = (x, y, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j); return blend(blend(dice(i, j, s), dice(i + 1, j, s), u), blend(dice(i, j + 1, s), dice(i + 1, j + 1, s), u), v); };
  // How the light from (lx, ly) falls on a round body with the distance d: brighter where its side looks to the light.
  const lit = (body, x, y, lx, ly, deep) => { const e = 0.7, d = body(x, y), gx = body(x + e, y) - body(x - e, y), gy = body(x, y + e) - body(x, y - e), m = Math.hypot(gx, gy) || 1; return ((gx * lx + gy * ly) / m) * step(-deep, 0.5, d); };

  /* A fox sits in the snow. The white tip of its tail looks like the snow. */
  const FOX = (() => {
    const C = Object.fromEntries(Object.entries({ top: "#14213d", low: "#6f93b8", far: "#42607f", near: "#1b2f49", snow: "#e6eef8", shade: "#a9bfdc", fur: "#dc7429", sun: "#f8ab58", deep: "#8f4019", white: "#f0f0f2", black: "#221a20" }).map(([k, v]) => [k, rgb(v)]));
    const head = (x, y) => melt(oval(x, y, 47, 21.5, 7.8, 6.6), limb(x, y, 43, 23, 32.8, 26, 4, 1.4), 2.5), ear = (x, y) => limb(x, y, 50.2, 16.5, 53.2, 7.4, 3.4, 0.4);
    const trunk = (x, y) => melt(melt(limb(x, y, 49.5, 26, 53, 38, 6.4, 8.8), limb(x, y, 55, 34, 64, 46, 8, 10.5), 4), oval(x, y, 66, 47.5, 10.5, 9.6), 3);
    const leg = (x, y) => Math.min(limb(x, y, 50, 40, 48, 55, 4.4, 2.2), limb(x, y, 47.6, 56, 45, 56.6, 1.9, 1.5)), leg2 = (x, y) => Math.min(limb(x, y, 54.5, 42, 54, 55, 3.8, 2.1), limb(x, y, 53.6, 56, 51.4, 56.8, 1.8, 1.4)), paw = (x, y) => limb(x, y, 66, 55.8, 58.6, 56.4, 2.4, 1.8);
    const tail = (x, y) => bow(x, y, [73, 53], [91, 62.5], [101, 46.5], (u) => blend(3.2, 6.4, Math.sin(Math.min(1, u * 1.35) * 1.57)) * (u > 0.7 ? Math.sqrt(1 - ((u - 0.7) / 0.32) ** 2) : 1));
    const body = (x, y) => Math.min(head(x, y), ear(x, y), trunk(x, y), leg(x, y), leg2(x, y), paw(x, y), tail(x, y)[0]);
    const fir = (x, y, cx, top, low, w) => { const u = (y - top) / (low - top); return u < 0 ? 9 : Math.abs(x - cx) - w * (0.16 + 0.62 * u + 0.3 * u * ((u * 5.5) % 1)); };
    return {
      name: "Fox", inside: body,
      paint(x, y) {
        const edge = 38 + 1.6 * Math.sin(x / 15 + 1) + 0.8 * Math.sin(x / 5.3);
        let c = tint(C.top, C.low, step(-4, 40, y + 5 * cloud(x / 19, y / 9, 3)));
        for (const [cx, top, w] of [[6, 13, 8], [22, 17, 7], [35, 10, 8], [62, 15, 8], [78, 9, 9], [95, 15, 8], [109, 11, 8]]) c = tint(c, C.far, 0.8 * clamp(0.5 - fir(x, y, cx, top, 42, w)));
        for (const [cx, top, w] of [[-2, 6, 11], [14, 20, 8], [27, 25, 6], [88, 21, 8], [104, 2, 12]]) c = tint(c, C.near, clamp(0.5 - fir(x, y, cx, top, 43, w)));
        const fx = Math.floor(x / 5), fy = Math.floor(y / 5), flake = Math.hypot(x - 5 * fx - 1 - 3 * dice(fx, fy, 1), y - 5 * fy - 1 - 3 * dice(fx, fy, 2));
        if (dice(fx, fy, 7) < 0.36) c = tint(c, C.snow, blend(0.35, 0.95, dice(fx, fy, 5)) * clamp(1.2 - flake));
        const snow = tint(tint(C.snow, C.shade, clamp(0.75 * cloud(x / 13, y / 4.5, 5) - 0.12 + 0.45 * step(50, 66, y))), C.shade, 0.85 * clamp(0.5 - oval(x, y, 74, 58.6, 32, 3.4) / 2.5));
        c = tint(c, snow, clamp(0.5 - (edge - y)));
        const fur = (d, base, deep = 7) => { const l = lit(d, x, y, -0.62, -0.78, deep); return tint(tint(base, C.sun, 0.62 * clamp(l)), C.deep, 0.7 * clamp(-l)); };
        const put = (d, colour, much = 1) => { if (d < 0.5) c = tint(c, colour(), much * clamp(0.5 - d)); }, hair = 0.10 * (cloud(x * 0.9 + y * 0.5, y * 0.35, 8) - 0.5);
        const [dt, u] = tail(x, y);
        put(dt, () => tint(fur((a, b) => tail(a, b)[0], C.fur), tint(tint(C.white, C.shade, 0.6 * clamp(-lit((a, b) => tail(a, b)[0], x, y, -0.62, -0.78, 6))), C.far, 0.62 * step(-1.7, -0.2, dt)), step(0.6, 0.68, u + 0.5 * hair)));
        put(limb(x, y, 44.8, 16, 45.4, 8.6, 2.8, 0.5), () => tint(tint(C.fur, C.deep, 0.3), C.black, step(11.5, 9, y)));
        put(leg2(x, y), () => tint(C.deep, C.black, step(45, 50, y)));
        put(trunk(x, y), () => tint(fur(trunk, C.fur, 9), C.white, step(1.2, -1.2, oval(x, y, 44.6, 34, 5.2, 10, 0.12))));
        put(paw(x, y), () => C.black);
        put(leg(x, y), () => tint(fur(leg, C.fur, 4), C.black, step(44, 49, y)));
        put(ear(x, y), () => tint(fur(ear, C.fur, 4), C.black, step(11.5, 8.6, y)));
        put(limb(x, y, 50.4, 15.4, 52, 11.6, 1.1, 0.3), () => tint(C.fur, C.deep, 0.85));
        put(head(x, y), () => tint(fur(head, C.fur, 6), C.white, step(1, -1, limb(x, y, 34, 27.4, 48, 28, 1.6, 4))));
        put(oval(x, y, 32.4, 25, 1.5, 1.2), () => C.black);
        put(oval(x, y, 42.8, 20.8, 1.35, 1.05, 0.2), () => C.black);
        return c.map((v) => v + (body(x, y) < 0 ? hair : 0));
      },
    };
  })();

  /* A blackbird sings on a branch in the evening. The branch is as dark as the bird. */
  const BIRD = (() => {
    const C = Object.fromEntries(Object.entries({ top: "#0f2244", mid: "#1c5c88", rose: "#4fa9bd", low: "#c2ecdf", sun: "#f3fbff", hill: "#0c2438", hill2: "#154460", bark: "#101b27", barklit: "#3f7690", bird: "#0f1a27", rim: "#cdeee8", wing: "#2b465c", beak: "#f7a92c", leaf: "#11303a" }).map(([k, v]) => [k, rgb(v)]));
    const trunk = (x, y) => melt(melt(oval(x, y, 61, 37, 14, 10, 0.16), oval(x, y, 49.5, 23.2, 7.1, 6.4, 0.1), 5), limb(x, y, 68, 34.5, 77, 32, 5.4, 3), 3), tail = (x, y) => Math.max(limb(x, y, 74, 32.6, 92, 25.8, 2.6, 3.4), x + 0.25 * y - 99.5);
    const beak = (x, y) => Math.min(limb(x, y, 43.6, 21.6, 36.8, 19, 1.5, 0.4), limb(x, y, 43.6, 23.8, 37.6, 25.4, 1.3, 0.4)), legs = (x, y) => Math.min(limb(x, y, 57, 43, 55.5, 47.5, 1.1, 1.3), limb(x, y, 63, 43, 62.5, 48, 1.1, 1.3));
    const bark = (x, y) => Math.min(bow(x, y, [116, 41], [78, 52.5], [18, 42.5], (u) => blend(4, 1.1, u))[0], limb(x, y, 44, 44.6, 30, 53, 1.1, 0.5), limb(x, y, 96, 43, 104, 55, 1.3, 0.5), limb(x, y, 27, 43, 17, 36, 0.9, 0.4));
    const leaf = [[29, 54.5, 2.2], [24.5, 49, -0.4], [15.5, 34.5, 0.7], [18, 43.5, 3.3], [105.5, 57, 1.1], [101, 52, 2.4], [38, 50.5, 2.7], [21.5, 37.5, -0.9]], leaves = (x, y) => Math.min(...leaf.map(([a, b, w]) => oval(x, y, a + 2.4 * Math.cos(w), b + 2.4 * Math.sin(w), 3.1, 1.35, w)));
    const body = (x, y) => Math.min(trunk(x, y), tail(x, y), beak(x, y), legs(x, y));
    return {
      name: "Bird", inside: body,
      paint(x, y) {
        const v = y + 5 * (cloud(x / 26, y / 5, 2) - 0.5), far = Math.hypot(x - 20, y - 46);
        let c = v < 22 ? tint(C.top, C.mid, step(-6, 24, v)) : v < 40 ? tint(C.mid, C.rose, step(20, 42, v)) : tint(C.rose, C.low, step(38, 58, v));
        c = tint(c, C.mid, 0.42 * step(0.55, 0.8, cloud(x / 21 + 3, y / 2.7, 4)) * step(52, 30, y));
        c = tint(c, C.low, 0.75 * Math.exp(-far / 15));
        c = tint(c, C.sun, clamp(0.5 - (far - 7.6)));
        c = tint(c, C.hill2, clamp(0.5 - (55.5 + 2.4 * Math.sin(x / 13) + 1.2 * Math.sin(x / 5.1 + 2) - y)));
        c = tint(c, C.hill, clamp(0.5 - (59.4 + 1.8 * Math.sin(x / 17 + 4) + 0.7 * Math.sin(x / 3.7) - y)));
        const put = (d, colour, much = 1) => { if (d < 0.5) c = tint(c, colour(), much * clamp(0.5 - d)); }, glow = (f, base, light, much, deep = 3) => tint(base, light, much * clamp(lit(f, x, y, -0.86, 0.42, deep)));
        put(leaves(x, y), () => glow(leaves, C.leaf, C.barklit, 0.8));
        put(bark(x, y), () => glow(bark, C.bark, C.barklit, 0.7, 2));
        put(legs(x, y), () => C.bark);
        put(tail(x, y), () => glow(tail, C.bird, C.wing, 0.9));
        put(beak(x, y), () => C.beak);
        put(trunk(x, y), () => glow(trunk, C.bird, C.rim, 0.55, 3.4));
        put(oval(x, y, 65, 34.6, 11.6, 5.7, 0.02), () => tint(tint(C.wing, C.bird, 0.35 + 0.65 * step(0.45, 0.62, ((x * 0.5 + y * 0.87) / 2.6) % 1)), C.bird, step(31, 38.5, y)));
        put(oval(x, y, 47.5, 22, 1.9, 1.9), () => C.beak);
        put(oval(x, y, 47.5, 22, 0.95, 0.95), () => C.bird);
        return c;
      },
    };
  })();
  /* The fish of the chapter in larger: it is as bright as the surface of the water, and its eye is as dark as the deep. */
  const FISH = (() => {
    const C = Object.fromEntries(Object.entries({ top: "#d8fbf6", high: "#48b9c9", mid: "#12617f", low: "#071c33", gold: "#ffc850", pale: "#fff3c2", back: "#ef8f34", fin: "#ffab45", band: "#a5481f", eye: "#0a1a2e", weed: "#0d3b45", sand: "#0f2c40" }).map(([k, v]) => [k, rgb(v)]));
    const trunk = (x, y) => melt(oval(x, y, 48, 33, 28, 13.2), limb(x, y, 66, 33, 83, 33, 8, 2.6), 4), fan = (x, y) => Math.max(Math.min(limb(x, y, 83, 32, 97.5, 21.5, 2, 4.2), limb(x, y, 83, 34, 97.5, 44.5, 2, 4.2), limb(x, y, 83, 33, 91, 33, 2.4, 5.5)), oval(x, y, 78, 33, 24, 20));
    const top = (x, y) => Math.max(oval(x, y, 49, 21.5, 17, 7.4, 0.06), y - 27), low = (x, y) => Math.min(limb(x, y, 45, 44, 53, 51.5, 3.4, 1.2), limb(x, y, 64, 41.5, 71, 47, 2.6, 0.9));
    const body = (x, y) => Math.min(trunk(x, y), fan(x, y), top(x, y), low(x, y));
    return {
      name: "Fish", inside: body,
      paint(x, y) {
        const wave = 6.2 + 1.7 * Math.sin(x / 6.5) + 1.1 * Math.sin(x / 2.9 + 1), v = y + 4 * (cloud(x / 15, y / 7, 6) - 0.5);
        let c = v < 26 ? tint(C.high, C.mid, step(6, 27, v)) : tint(C.mid, C.low, step(24, 60, v));
        const ray = cloud((x + 0.55 * y) / 6.5, 0.5, 9) * cloud((x + 0.42 * y) / 3.1, 0.5, 10);
        c = tint(c, C.high, 0.62 * step(0.18, 0.7, ray) * step(58, 6, y));
        c = tint(c, C.sand, clamp(0.5 - (60.4 + 1.3 * Math.sin(x / 9) - y)));
        for (const [cx, h, s] of [[6, 30, 1], [12, 20, 4], [104, 26, 2], [109, 36, 6], [97, 14, 3]]) c = tint(c, C.weed, 0.92 * clamp((y - 64 + h) / 7) * clamp(2 - Math.abs(x - cx - 2.2 * Math.sin(y / 5 + s))));
        c = tint(c, C.top, clamp(0.5 - (y - wave) / 1.6));
        const put = (d, colour, much = 1) => { if (d < 0.5) c = tint(c, colour(), much * clamp(0.5 - d)); };
        const rib = 0.5 + 0.5 * Math.sin((Math.atan2(y - 33, x - 78) * 26));
        put(top(x, y), () => tint(C.fin, C.back, 0.55 * (0.5 + 0.5 * Math.sin(x * 1.25))));
        put(low(x, y), () => tint(C.pale, C.fin, 0.85 * step(43, 50, y)));
        put(fan(x, y), () => tint(C.fin, C.gold, 0.7 * rib));
        put(trunk(x, y), () => {
          const scale = Math.hypot(((x + 2.6 * (Math.floor(y / 3) % 2)) % 5.2) - 2.6, (y % 3) - 1.5);
          let skin = tint(tint(C.gold, C.back, 0.75 * clamp(lit(trunk, x, y, -0.3, -0.95, 12) * 1.1 - 0.05)), C.pale, 0.85 * step(35, 43, y));
          skin = tint(skin, C.back, 0.22 * step(1.7, 2.6, scale) * step(33, 38, x));
          skin = tint(skin, C.back, 0.75 * clamp(1.1 - Math.abs(Math.hypot((x - 24) * 0.8, y - 33) - 10.5)) * step(12, 9, Math.abs(y - 33)));
          return tint(skin, C.band, 0.9 * clamp(1.6 - Math.abs(x - 79) / 1.3));
        });
        put(limb(x, y, 20.4, 36.4, 24.5, 37.4, 0.55), () => C.band, 0.8);
        put(oval(x, y, 29, 29.6, 3.3, 3.3), () => C.pale);
        put(oval(x, y, 28.8, 29.6, 2.35, 2.35), () => C.eye);
        put(oval(x, y, 28.1, 28.8, 0.6, 0.6), () => C.pale);
        for (const [bx, by, r] of [[13, 24, 1.5], [16, 17, 1], [11.5, 13.5, 0.7]]) { put(Math.abs(Math.hypot(x - bx, y - by) - r) - 0.25, () => C.top, 0.8); }
        return c;
      },
    };
  })();

  /* The minimum cut of a picture with w × h pixels: the algorithm of Dinic on a grid. The lists of the class Network would
     be too slow here, so the room of the edges is in four arrays, one for each direction: right, down, left, up. The marked
     pixels of the object are the source, and those of the background are the sink. room(p, q) is the capacity between two
     neighbours. After new marks, the search goes on from the old flow, as long as no mark has changed its side. */
  class PixelCut {
    constructor(w, h, room) {
      const n = w * h;
      this.w = w; this.h = h; this.n = n;
      this.way = [1, w, -1, -w];
      this.first = range(4, () => new Uint8Array(n));
      for (let p = 0; p < n; p++) for (let k = 0; k < 2; k++) if (k ? p + w < n : p % w < w - 1) { const q = p + this.way[k]; this.first[k][p] = this.first[k + 2][q] = room(p, q); }
      this.level = new Int32Array(n); this.next = new Uint8Array(n); this.queue = new Int32Array(n); this.path = new Int32Array(n);
      this.side = new Int8Array(n);             // 1: the object, -1: the background
      this.start();
    }
    start() { this.room = this.first.map((a) => Int32Array.from(a)); this.flow = this.paths = this.rounds = this.looks = 0; this.open = false; this.done = false; }
    mark(p, side) { if (this.side[p] === side) return; if (this.side[p]) this.start(); this.side[p] = side; this.done = this.open = false; }
    // Breadth-first search from the whole object. Returns whether it comes to the background.
    levels() {
      const { level, queue, side, room, way, n } = this;
      let end = 0, last = -1;
      this.rounds++;
      for (let p = 0; p < n; p++) { level[p] = side[p] > 0 ? 0 : -1; if (side[p] > 0) queue[end++] = p; }
      for (let i = 0; i < end; i++) {
        const p = queue[i];
        if (last >= 0 && level[p] >= last) break;
        for (let k = 0; k < 4; k++) { this.looks++; if (!room[k][p]) continue; const q = p + way[k]; if (level[q] >= 0) continue; level[q] = level[p] + 1; if (side[q] < 0) last = level[q]; else queue[end++] = q; }
      }
      this.next.fill(0);
      this.at = 0; this.end = end;
      return last >= 0;
    }
    /* Finds paths until there are no more, or until it has looked at `most` edges. Then the next call goes on. */
    run(most = Infinity) {
      const { level, next, queue, side, room, way, path } = this, stop = this.looks + most;
      while (!this.done && this.looks < stop) {
        if (!this.open) { if (!this.levels()) { this.done = true; break; } this.open = true; }
        // The next marked pixel from which the round tries its paths.
        while (this.at < this.end && this.looks < stop) {
          const s = queue[this.at];
          if (level[s] !== 0) { this.at = this.end; break; }
          let p = s, depth = 0, found = false;
          for (;;) {
            if (side[p] < 0) { found = true; break; }
            let k = next[p];
            for (; k < 4; k++) { this.looks++; if (room[k][p] && level[p + way[k]] === level[p] + 1) break; }
            next[p] = k;
            if (k < 4) { path[depth++] = p; p += way[k]; continue; }
            if (!depth) break;
            p = path[--depth]; next[p]++;
          }
          if (!found) { this.at++; continue; }
          let least = Infinity;
          for (let i = 0; i < depth; i++) least = Math.min(least, room[next[path[i]]][path[i]]);
          for (let i = 0; i < depth; i++) { const a = path[i], k = next[a]; room[k][a] -= least; room[k ^ 2][a + way[k]] += least; }
          this.flow += least; this.paths++;
        }
        if (this.at >= this.end) this.open = false;
      }
      return this.done;
    }
    // After the last search, the pixels that it has reached are the object.
    object() { return Uint8Array.from(this.level, (l) => (l >= 0 ? 1 : 0)); }
  }

  // The colour and the width of an edge between two pixels whose colours have the difference 0 … 9. The width is its capacity.
  const ROOMS = [100, 50, 20, 10, 5, 3, 2, 2, 1, 1].map((c) => [`color-mix(in srgb, #8cc4f2 ${Math.round(5 + 95 * (c / 100) ** 0.6)}%, #0b1424)`, 0.6 + 1.3 * Math.sqrt(c / 100)]);

  /* The outline of an object is a minimum cut in the network of the pixels. */
  register("cut-out", (fig) => {
    const small = narrow(fig), W = small ? 420 : 760, U = small ? 3.7 : 6.4, X = (W - PW * U) / 2, Y = small ? 5 : 7, H = PH * U + 2 * Y, R = 1.2;
    const PICTURES = {
      // `least`: the share of the object that has to be inside of a good line. The beak of the bird has a colour of its own.
      fox: { of: FOX, strokes: [[1, [34, 25.4], [44, 23], [51, 25], [56, 38], [66, 48], [76, 55], [88, 57.5]]], look: [67.5, 36], least: 0.93,
        first: "The line is the **minimum cut** between the white stroke and the border of the picture. The white tip of the fox's tail looks like the snow, so it's still outside. You can draw over it.", then: "Now the tip of the tail belongs to the fox as well. The line around it is longer, which makes the minimum cut larger." },
      bird: { of: BIRD, strokes: [[1, [46.5, 25], [52, 25], [60, 35], [72, 35], [88, 28]]], look: [72.5, 45], least: 0.8,
        first: "The white stroke marks the bird. Its beak has another colour and is still outside of the line. You can draw over it.", then: "The line must now go around your stroke as well, and this makes the minimum cut larger." },
      fish: { of: FISH, strokes: [[1, [24, 34], [70, 33]]], look: [78.5, 30.5], least: 0.93,
        first: "The white stroke only marks the body of the fish, and the tail is still outside of the line. You can draw over the tail.", then: "Now the tail belongs to the fish as well. The line around it is longer, which makes the minimum cut larger." },
    };
    const EMPTY = "Nothing is marked as the object. The minimum cut is therefore 0, and everything belongs to the background.", FREE = "This is the minimum cut between your strokes. You can go on drawing to correct the line.";
    const ROOM = "Every line is an edge between two pixels. The more similar their colours are, the brighter the line is and the larger its capacity. The cut prefers dark places, where the edges are cheap.";
    const EXTRA = "A piece of the background is inside of the line. You can draw over it with the brush for the background.", missing = (p) => `A part of the ${p.of.name.toLowerCase()} is still outside of the line. You can draw over it with the brush for the object.`;
    const ui = frame(fig, { title: "Cutting an animal out of a picture" }), board = new Board(ui, W, H, { min: 0 }), show = facts(ui.stage);
    const LW = small ? 4 : 5, LH = small ? 3 : 4, LU = small ? [35, 31] : [53, 42];      // the magnifying glass: its pixels, and their distance
    let P = null, view = "colours", side = 1, now = null, held = null, wide = null, work = 0, end = 0, before = null, glass = null, forPaper = false, curPicId = "fox", wSolved = null;
    const gpu = workerStage(fig, board.wrap, CUTOUT_WORKER, {
      id: "cut-out", plain: true, hitClass: "own-hit is-cross",
      label: "Interactive image cut-out. Paint white strokes for the object and blue strokes for the background.",
      onMessage(m) {
        if (m.type === "solved") {
          wSolved = m;
          show([["minimum cut", comma(m.cut)], ["edges in the cut", comma(m.edges)], ["pixels of the object", comma(m.size)]]);
          if (!held) ui.setCaption(sayWorker(m));
        }
      },
      onFail() { load(curPicId); finish(); paint({ instant: true }); },
    });
    const useGPU = () => !!(gpu && gpu.alive && !forPaper);
    function sayWorker(m) {
      const pic = PICTURES[m.id] || PICTURES.fox;
      if (!m.hasObj) return EMPTY;
      if (view !== "colours") return ROOM;
      if (m.strokes === 1 && m.cut === m.before) return pic.first;
      if (m.extra > 50) return EXTRA;
      if (m.found < pic.least) return missing(pic);
      return m.cut > m.before ? pic.then : FREE;
    }
    if (gpu) {
      gpu.own.style.setProperty("--w", W);
      gpu.own.style.setProperty("--h", H);
      gpu.resize();
      const uvOf = (e) => {
        const r = gpu.own.getBoundingClientRect();
        return [clamp((e.clientX - r.left) / Math.max(1, r.width)), clamp((e.clientY - r.top) / Math.max(1, r.height))];
      };
      gpu.hit.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        try { gpu.hit.setPointerCapture(e.pointerId); } catch {}
        held = { gpu: true };
        const [u, v] = uvOf(e);
        gpu.tell({ type: "strokeStart", side, u, v });
      });
      gpu.hit.addEventListener("pointermove", (e) => {
        const [u, v] = uvOf(e);
        if (held && held.gpu) gpu.tell({ type: "strokeMove", u, v });
        else if (e.pointerType === "mouse") gpu.tell({ type: "hover", on: true, u, v });
      });
      for (const ev of ["pointerup", "pointercancel"]) gpu.hit.addEventListener(ev, () => {
        if (!held || !held.gpu) return;
        held = null;
        gpu.tell({ type: "strokeEnd" });
        if (wSolved) ui.setCaption(sayWorker(wSolved));
      });
      V.onPaper(() => { forPaper = true; if (!P) load(curPicId); finish(); paint({ instant: true }); }, true);
      addEventListener("afterprint", () => { forPaper = false; });
    }
    const beads = new Points(board, [X, Y, PW * U, PH * U], { palette: ["#070c17"], size: U, ground: true, arc: 0 });
    const net = new Lines(board, [...ROOMS.map(([c, w]) => [c, w * (small ? 0.55 : 1)]), ...ROOMS.map(([c, w]) => [mix(c, 34, "#070c17"), w * (small ? 0.55 : 1)]), ["var(--vz-outline)", small ? 1.6 : 2.6]], { light: 0, fade: 0.02 });
    const trace = new Lines(board, [["var(--vz-outline)", small ? 2 : 2.8]], { fade: 0.05 });

    // A picture with its colours, the capacities, and the cut. The three pictures are painted when they are needed.
    function load(id) {
      if (!PICTURES[id].net) {
        const { of } = PICTURES[id], n = PW * PH, px = new Float32Array(3 * n), kinds = new Map(), palette = [], c = new Int32Array(n);
        for (let p = 0; p < n; p++) {
          const x = p % PW, y = Math.floor(p / PW), q = of.paint(x + 0.5, y + 0.5).map((v, j) => clamp(v + 0.04 * (dice(x, y, 40 + j) - 0.5))), key = q.map((v) => Math.round(v * 28)).join();
          px.set(q, 3 * p);
          if (!kinds.has(key)) { kinds.set(key, palette.length); palette.push(q.map((v) => Math.round(255 * v))); }
          c[p] = kinds.get(key);
        }
        // The difference of two colours is a number from 0 to 9, as in the program.
        const far = (p, q) => Math.min(9, Math.round(8 * Math.hypot(px[3 * p] - px[3 * q], px[3 * p + 1] - px[3 * q + 1], px[3 * p + 2] - px[3 * q + 2])));
        const real = Uint8Array.from({ length: n }, (_, p) => (of.inside((p % PW) + 0.5, Math.floor(p / PW) + 0.5) < 0 ? 1 : 0));
        Object.assign(PICTURES[id], { c, palette, far, real, net: new PixelCut(PW, PH, (p, q) => Math.floor(100 / (1 + far(p, q) ** 2))) });
        PICTURES[id].start = PICTURES[id].strokes;
      }
      P = PICTURES[id];
      const css = ([r, g, b], s) => `rgb(${[r, g, b].map((v) => Math.round(v * s)).join(" ")})`;
      beads.colors(["#070c17", ...P.palette.map((q) => css(q, 0.5)), ...P.palette.map((q) => css(q, 1))]);
      reset(P.start);
    }
    // The strokes in the list are all that is marked, and the border of the picture is background.
    function reset(strokes) {
      const cut = P.net;
      P.strokes = [...strokes]; before = null;
      cut.side.fill(0);
      for (let p = 0; p < cut.n; p++) if (rim(p)) cut.side[p] = -1;
      cut.start();
      for (const [s, ...pts] of P.strokes) pts.forEach((q, i) => mark(s, pts[Math.max(0, i - 1)], q));
    }
    const rim = (p) => p < PW || p >= PW * (PH - 1) || p % PW === 0 || p % PW === PW - 1;
    function mark(s, [ax, ay], [bx, by]) {
      const dx = bx - ax, dy = by - ay, m = dx * dx + dy * dy;
      for (let y = Math.max(1, Math.floor(Math.min(ay, by) - R)); y <= Math.min(PH - 2, Math.max(ay, by) + R); y++) for (let x = Math.max(1, Math.floor(Math.min(ax, bx) - R)); x <= Math.min(PW - 2, Math.max(ax, bx) + R); x++) {
        const u = m ? clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / m) : 0;
        if (Math.hypot(x + 0.5 - ax - dx * u, y + 0.5 - ay - dy * u) < R) P.net.mark(y * PW + x, s);
      }
    }

    // The cut as closed lines: they go through the middles of the borders between the object and the background.
    function outline(on) {
      const next = new Map(), w1 = PW + 1, put = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }, loops = [];
      for (let p = 0; p < on.length; p++) if (on[p]) { const x = p % PW, y = Math.floor(p / PW), v = y * w1 + x; if (!on[p - PW]) put(v, v + 1); if (!on[p + 1]) put(v + 1, v + 1 + w1); if (!on[p + PW]) put(v + 1 + w1, v + w1); if (!on[p - 1]) put(v + w1, v); }
      for (const [start, ways] of next) while (ways.length) {
        const line = [];
        let a = start, last = 0;
        do {
          const q = next.get(a), turn = { 1: w1, [w1]: -1, [-1]: -w1, [-w1]: 1 }[last], i = Math.max(0, q.findIndex((b) => b - a === turn)), b = q.splice(i, 1)[0];
          line.push([((a % w1) + (b % w1)) / 2, (Math.floor(a / w1) + Math.floor(b / w1)) / 2]);
          last = b - a; a = b;
        } while (a !== start);
        const m = line.length, soft = (l) => l.map((q, i) => [0, 1].map((j) => (l[(i + m - 1) % m][j] + 2 * q[j] + l[(i + 1) % m][j]) / 4));
        loops.push(soft(soft(line)).map(([x, y]) => [X + U * x, Y + U * y]));
      }
      return loops.sort((a, b) => b.length - a.length);
    }
    function measure() {
      const on = P.net.object(), { far, real } = P;
      let edges = 0, size = 0, both = 0, all = 0;
      for (let p = 0; p < on.length; p++) {
        size += on[p]; all += real[p]; both += on[p] && real[p];
        if (p % PW < PW - 1 && on[p] !== on[p + 1]) edges++;
        if (p + PW < on.length && on[p] !== on[p + PW]) edges++;
      }
      now = { on, edges, size, cut: P.net.flow, found: both / all, extra: size - both, loops: outline(on), far };
      if (before == null) before = now.cut;
    }

    const FILL = (() => { const at = [], m = 1.45; for (let y = 0; y < 32; y++) for (let x = 0; x < 56; x++) at.push([m + (x * (PW - 2 * m)) / 55, m + (y * (PH - 2 * m)) / 31]); return at; })(), F = FILL.length, N = F + PW * PH;
    /* First come the dark points of the plate, then the background from its last pixel to its first one, and then the object.
       The beads of the background lie on each other like scales, so they are dull, and those of the object shine. */
    const px = new Float32Array(N), py = new Float32Array(N), pixel = new Int32Array(N);
    FILL.forEach(([x, y], i) => { px[i] = x / PW; py[i] = y / PH; });
    function sort() { let i = F; const put = (p) => { px[i] = ((p % PW) + 0.5) / PW; py[i] = (Math.floor(p / PW) + 0.5) / PH; pixel[i++] = p; }; for (let p = N - F - 1; p >= 0; p--) if (!now.on[p]) put(p); for (let p = 0; p < N - F; p++) if (now.on[p]) put(p); }
    function look(v) {
      const c = new Float32Array(N), size = new Float32Array(N);
      for (let i = 0; i < N; i++) if (i < F) size[i] = 2.9; else { const p = pixel[i]; c[i] = 1 + P.c[p] + (now.on[p] ? P.palette.length : 0); size[i] = v !== "colours" ? 0.42 : now.on[p] ? 0.97 : 1.5; }
      return { c, size };
    }
    // Draws all layers. `old`: the view before this one, which gives way in a wave from the object. `run`: a light runs around it.
    function paint({ old = null, run = false, instant = false } = {}) {
      const still = instant || reduced.matches || !(old || run), l0 = now.loops[0] || [[W / 2, H / 2]], mid = l0.reduce(([a, b], q) => [a + q[0] / l0.length, b + q[1] / l0.length], [0, 0]), at = old && !still ? new Float32Array(N) : null;
      const far = (x, y) => 0.06 + (0.8 * Math.hypot(X + U * PW * x - mid[0], Y + U * PH * y - mid[1])) / (0.8 * W);
      clearTimeout(end);
      sort();
      board.clock(still ? 1 : 0);
      if (at) for (let i = F; i < N; i++) at[i] = far(px[i], py[i]);
      beads.set({ x: px, y: py, ...look(view), ...(at ? { at, was: look(old) } : {}) }, { instant: true });
      lattice(at && ((p) => far(((p % PW) + 0.5) / PW, (Math.floor(p / PW) + 0.5) / PH)));
      const ends = [], from = [], to = [];
      if (run && !still && view === "colours") for (const l of now.loops) l.forEach((q, i) => { const b = l[(i + 1) % l.length]; ends.push(...q, ...b); from.push((0.95 * i) / l.length); to.push((0.95 * (i + 1)) / l.length); });
      trace.set({ ends, from, to });
      shapes(instant, ends.length > 0);
      if (!still) { board.clock(1, run ? 1.1 : 0.9); if (ends.length) end = setTimeout(() => { trace.set({ ends: [] }); shapes(true); }, 1150); }
      show([["minimum cut", comma(now.cut)], ["edges in the cut", comma(now.edges)], ["pixels of the object", comma(now.size)]]);
      if (!held) ui.setCaption(say());
    }
    // The edges between the pixels. The ones of the cut come last, so they are above the others.
    function lattice(at) {
      const ends = [], kind = [], from = [], to = [], late = [];
      if (view !== "colours") {
        const one = (p, q) => {
          const x = p % PW, y = Math.floor(p / PW), cut = now.on[p] !== now.on[q], h = q - p === 1, a = [X + U * (x + 0.5), Y + U * (y + 0.5)], b = [a[0] + (h ? U : 0), a[1] + (h ? 0 : U)], s = at ? at(p) : 0;
          (cut ? late : ends).push(...a, ...b);
          if (!cut) { kind.push(now.far(p, q) + (now.on[p] ? 0 : 10)); from.push(s); to.push(s + 0.05); }
        };
        for (let p = 0; p < PW * PH; p++) { if (p % PW < PW - 1) one(p, p + 1); if (p + PW < PW * PH) one(p, p + PW); }
        for (let i = 0; i < late.length; i += 4) { kind.push(20); from.push(0.9); to.push(0.97); }
      }
      net.set({ ends: [...ends, ...late], kind, ...(at ? { from, to } : {}) });
    }
    const round = (l) => (l.length < 3 ? l : [l[0], ...l.slice(1).flatMap((q, i) => [0.25, 0.75].map((u) => [blend(l[i][0], q[0], u), blend(l[i][1], q[1], u)])).slice(1, -1), l[l.length - 1]]);
    const path = (l, closed) => `M${l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}${closed ? "Z" : ""}`;
    function shapes(instant, hidden = false) {
      const L = [];
      if (view === "colours" && !hidden) now.loops.forEach((l, i) => L.push({ k: `b${i}`, t: "path", d: path(l, true), c: `is-casing ${small ? "is-slim" : ""}` }, { k: `o${i}`, t: "path", d: path(l, true), c: `is-outline is-flow ${small ? "is-slim" : ""}`, g: 0.3 }));
      if (view !== "colours") magnify(L);
      P.strokes.forEach(([s, ...pts], i) => { const q = round(round(round(pts))).map(([x, y]) => [X + U * x, Y + U * y]); L.push({ k: `s${i}`, t: "path", d: path(q.length > 1 ? q : [q[0], [q[0][0] + 0.1, q[0][1]]]), c: `is-stroke ${s > 0 ? "is-object" : "is-ground"} ${small ? "is-slim" : ""}` }); });
      if (wide) L.push({ k: "pen", t: "dot", x: wide[0], y: wide[1], r: R * U + 2, c: "is-pen-ring", g: 0 });
      L.push({ k: "pic", t: "area", x: X, y: Y, w: PW * U, h: PH * U, r: 0, c: `is-grab is-pen ${small ? "is-slim" : ""}`, grip: wide || [X + 60 * U, Y + 30 * U], say: wide ? `column ${Math.floor((wide[0] - X) / U)}, row ${Math.floor((wide[1] - Y) / U)}` : "the picture, ready for the brush" });
      board.draw(L, instant);
    }
    const corner = ([gx, gy]) => [Math.max(0, Math.min(PW - LW, Math.round(gx - LW / 2))), Math.max(0, Math.min(PH - LH, Math.round(gy - LH / 2)))];
    /* A few pixels in large, with the capacities of the edges between them. The glass lies in a corner of the picture and
       shows the place below the mouse. */
    function magnify(L) {
      const [x0, y0] = corner(glass || P.look), w = LU[0] * LW - (small ? 3 : 8), h = LU[1] * LH + (small ? 1 : 4), pad = small ? 8 : 10, spots = [0, 1, 2, 3].map((i) => [X + (i % 2 ? w / 2 + pad : PW * U - w / 2 - pad), Y + (i < 2 ? h / 2 + pad : PH * U - h / 2 - pad)]);
      // The glass takes the corner where it covers the least of the object, and not the place that it shows.
      const covers = ([a, b]) => { const l = (a - w / 2 - X) / U, t0 = (b - h / 2 - Y) / U, r = l + w / U, u = t0 + h / U; let n = x0 + LW > l && x0 < r && y0 + LH > t0 && y0 < u ? 1e5 : 0; for (let y = Math.max(0, Math.floor(t0)); y < Math.min(PH, u); y++) for (let x = Math.max(0, Math.floor(l)); x < Math.min(PW, r); x++) n += now.on[y * PW + x]; return n; };
      const [cx, cy] = spots.map((q) => [covers(q), q]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
      const at = (x, y) => [cx + LU[0] * (x - (LW - 1) / 2), cy + LU[1] * (y - (LH - 1) / 2)], plates = [];
      L.push({ k: "gp", t: "area", x: X + U * x0, y: Y + U * y0, w: U * LW, h: U * LH, r: 2, c: "is-glass-place" }, { k: "g", t: "cell", x: cx, y: cy, w, h, r: 12, c: "is-glass-plate", g: 0, z: 1 });
      const edge = (k, a, b, p, q) => { const c = Math.floor(100 / (1 + now.far(p, q) ** 2)), cut = now.on[p] !== now.on[q]; L.push(line(`ge${k}`, a, b, { w: (small ? 0.75 : 1) * (1 + 0.75 * Math.sqrt(c)), c: cut ? "is-room is-cut" : "is-room" })); plates.push({ k: `gn${k}`, t: "cell", x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: (small ? 7 : 7.6) * String(c).length + (small ? 3 : 5), h: small ? 12.5 : 14.5, r: 4, s: String(c), f: small ? 10.5 : 12, c: `is-room-plate is-num ${cut ? "is-cut" : ""}`, g: 0, z: 0 }); };
      for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const p = (y0 + y) * PW + x0 + x; if (x < LW - 1) edge(`h${x}-${y}`, at(x, y), at(x + 1, y), p, p + 1); if (y < LH - 1) edge(`v${x}-${y}`, at(x, y), at(x, y + 1), p, p + PW); }
      for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const p = (y0 + y) * PW + x0 + x, [a, b] = at(x, y); L.push({ k: `gd${x}-${y}`, t: "dot", x: a, y: b, r: small ? 6.5 : 9, tone: `rgb(${P.palette[P.c[p]].join(" ")})`, c: "is-pixel is-f", g: 0, z: 0.3 }); }
      L.push(...plates);
    }
    function say() {
      if (!P.strokes.some((s) => s[0] > 0)) return EMPTY;
      if (view !== "colours") return ROOM;
      if (P.strokes.length === 1 && P.strokes[0] === P.start[0]) return P.first;
      if (now.extra > 50) return EXTRA;
      if (now.found < P.least) return missing(P);
      return now.cut > before ? P.then : FREE;
    }

    // The search for the cut works in small pieces between the frames, so the brush never has to wait for it.
    function step1() {
      work = 0;
      if (!P.net.run(5e5)) { work = requestAnimationFrame(step1); return; }
      measure();
      paint({ instant: !!held, run: !held });
    }
    const plan = () => { if (!work) work = requestAnimationFrame(step1); };
    const finish = () => { cancelAnimationFrame(work); work = 0; P.net.run(); measure(); };

    board.drag((key, x, y, phase) => {
      const at = [clamp((x - X) / U, 0, PW), clamp((y - Y) / U, 0, PH)];
      if (phase === "start") { held = { keys: !!board.held, line: null }; }
      if (held && held.keys) {       // with the keyboard, the ring moves over the picture, and the brush comes down at its end
        wide = phase === "end" ? null : [X + U * at[0], Y + U * at[1]];
        if (phase === "end") { P.strokes.push([side, at]); mark(side, at, at); held = null; plan(); } else shapes(true);
        return;
      }
      if (phase === "start") { held.line = [side, at]; P.strokes.push(held.line); mark(side, at, at); }
      else if (held) {
        const last = held.line[held.line.length - 1];
        if (phase === "move" && Math.hypot(at[0] - last[0], at[1] - last[1]) < 0.8) return;
        if (phase === "move") { held.line.push(at); mark(side, last, at); }
      }
      if (phase === "end") held = null;
      if (view !== "colours") glass = at;
      shapes(true);
      plan();
    });
    board.svg.addEventListener("pointermove", (e) => {
      if (view === "colours" || held || e.pointerType !== "mouse") return;
      const [x, y] = board.at(e), old = corner(glass || P.look).join();
      glass = [clamp((x - X) / U, 0, PW), clamp((y - Y) / U, 0, PH)];
      if (corner(glass).join() !== old) shapes(true);
    });
    const T = tools(ui);
    const again = (o) => { finish(); paint(o); };
    T.toggle("Brush", [[1, "Object"], [-1, "Background"]], 1, (k) => { side = k; });
    T.toggle("Picture", Object.entries(PICTURES).map(([k, q]) => [k, q.of.name]), "fox", (k) => { curPicId = k; if (useGPU()) { gpu.tell({ type: "picture", id: k }); return; } glass = null; load(k); again({ run: true }); });
    T.toggle("View", [["colours", "Colours"], ["rooms", "Capacities"]], "colours", (k) => { if (k === view) return; const old = view; view = k; if (useGPU()) { gpu.tell({ type: "view", view: k }); if (wSolved) ui.setCaption(sayWorker(wSolved)); return; } paint({ old }); });
    T.button("Remove the last stroke", () => { if (useGPU()) { gpu.tell({ type: "undo" }); return; } if (!P.strokes.length) return; const b = before; reset(P.strokes.slice(0, -1)); before = b; again({ run: true }); });
    T.button("Back to the start", () => { if (useGPU()) { gpu.tell({ type: "reset" }); return; } reset(P.start); again({ run: true }); });
    if (!useGPU()) {
      load("fox");
      finish();
      paint({ instant: true });
      onView(fig, () => { if (P.strokes.length === 1 && !held) paint({ run: true }); }, 0.6);
    } else {
      board.draw([], true);
    }
    V.onPaper(() => { if (!P) { load(curPicId); finish(); } paint({ instant: true }); });
  });

})();
