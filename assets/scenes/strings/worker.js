/* Shortest paths with strings. net.js is the mechanical model, look.js has the materials and the shaders, and this file moves the hand, the camera,
   the light in the strings and the numbers, and draws.
   One picture: the shadows and the light of the strings go into small textures, the net is drawn upside down for its picture in the table, then wall and
   table fill the canvas, and the thin things, the balls, the cords and the numbers are drawn on it with the full resolution. */
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./net.js" + VERSION, "./look.js" + VERSION);
const { N, M, EDGES, PATHS, BALL, CORD, TOP, FIRST, SIZE, POINTS, LENGTH } = Net, HEIGHT = [0, 1.45, 3.5, 4.5, 6.5, TOP, TOP], RULER = -2.88;
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/* How high the hand holds the net in free play: so high that the lowest string is half a unit above the table, but not higher than in the last step. */
const HANG = each(N, (v) => { const { x } = Net.hang(v), d = PATHS[v].dist; let low = 0; EDGES.forEach(([a, b], e) => Net.chain([x[a], -d[a]], [x[b], -d[b]], LENGTH[e], 24).forEach((q) => (low = Math.max(low, -q[1])))); return v ? Math.min(TOP, low + 0.5) : TOP; });
let net = null, states = new Map(), step = 0, view = null, cam = null, points = null, cords = null, bare = null, thin = null, words = null;

/* ------------------------------------------------------------------------------------------------------------------------ the camera */
/* It has a long lens and rises with the net: at first it looks down at the table, at the end it stands in front of the net. up: the angle from above.
   tip: how much of this angle is a turn of the camera. The rest is a shift of the lens, as in pictures of buildings, so vertical lines stay vertical and
   each unit of the ruler has the same length. top, bottom: units above and below the foot of the net. across: units from the left to the right, x: the middle */
const SHOTS = {
  wide: [[0.74, 1, 1.9, 1.7, 7.2, 0.3], [0.42, 1, 2.5, 1.35, 7.2, 0.25], [0.33, 0.85, 4.6, 1.25, 7.4, 0.2], [0.29, 0.6, 5.65, 1.3, 7.6, 0.15], [0.265, 0.2, 7.75, 1.36, 8.0, 0.15], [0.255, 0, 8.95, 1.38, 8.0, 0.2]],
  tall: [[0.98, 1, 2.5, 2.6, 5.9, -0.05], [0.72, 1, 2.5, 2.1, 6.3, -0.32], [0.52, 0.85, 3.9, 1.7, 6.3, -0.32], [0.42, 0.6, 4.9, 1.45, 6.3, -0.3], [0.30, 0.2, 7.8, 1.3, 6.4, -0.1], [0.27, 0, 9.0, 1.3, 7.0, 0.2]],
};
/* A curve through the values that never goes beyond them. */
function curve(xs, ys) {
  const n = xs.length, d = each(n - 1, (i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])), m = each(n, (i) => (i === 0 || i === n - 1 ? 0 : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => { if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1]; let i = 0; while (x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, u = 1 - t; return ys[i] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + ys[i + 1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u; };
}
const tableName = () => (G.W / G.H > 1.2 ? "wide" : "tall");
function shots() {
  const list = SHOTS[tableName()].map(([up, tip, top, bottom, across, x]) => { const S = Math.min(G.W / across, G.H / (top + bottom)); return [up, tip, 1 / S, bottom * S + (G.H - (top + bottom) * S) * 0.45, x]; });
  const f = each(5, (k) => curve(HEIGHT.slice(0, 6), list.map((s) => s[k]))); return (h) => f.map((g) => g(h));
}
function aim(h) {
  const [up, tip, unit, foot, x] = view(h), S = 1 / unit, far = 72, p = up * tip, s = Math.sin(up), c = Math.cos(up), sp = Math.sin(p), cp = Math.cos(p), { W, H } = G;
  const eye = [x, far * s, far * c], Y = [0, cp, -sp], Z = [0, -sp, -cp], tz = far * Math.cos(up - p), f = S * tz, lift = -far * Math.sin(up - p) / tz, sx = W / 2, sy = H - foot;
  const A = (2 * f) / W, B = (2 * sx) / W - 1, C = (2 * f) / H, D = 1 - (2 * sy) / H - C * lift, rows = [[A, 0, 0].map((q, i) => q + B * Z[i]), Y.map((q, i) => q * C + D * Z[i]), [0, 0, 0], Z];
  const m = new Float32Array(16); rows.forEach((r, j) => { for (let i = 0; i < 3; i++) m[4 * i + j] = r[i]; m[12 + j] = -dot(r, eye); });
  const flip = m.slice(); for (let j = 0; j < 4; j++) flip[4 + j] = -m[4 + j];
  const at = (q) => { const d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], z = dot(d, Z); return [sx + (f * d[0]) / z, sy - f * (dot(d, Y) / z - lift), z]; };
  const ray0 = [-sx / f, Y[1] * (sy / f + lift) + Z[1], Y[2] * (sy / f + lift) + Z[2]], rayX = [1 / f, 0, 0], rayY = [0, -Y[1] / f, -Y[2] / f];
  const onPlane = (px, py) => { const d = [0, 1, 2].map((i) => ray0[i] + rayX[i] * px + rayY[i] * py), t = -eye[2] / d[2]; return [eye[0] + d[0] * t, eye[1] + d[1] * t]; };   // the point of the net that is under the pointer
  return { S, f, eye, m, flip, at, ray0, rayX, rayY, onPlane, Z };
}
/* The camera goes with the hand, without any delay (from: null). In free play it stands still as long as the pointer has a node, and then it goes to the height of the
   new net. When the free play ends, the hand takes node 0 somewhere below, and the camera goes straight to the view of the new step and waits there (wait).
   gap makes each change between these soft. */
const height = { x: 0, from: null, wait: null, gap: spring(0, { half: 0.28 }) };
function follow(dt) {
  if (height.wait !== null && Math.abs(net.height() - height.wait) < 0.01) height.wait = null;
  const free = net.free || net.root || step === 6, from = !free ? height.wait : play.held ? height.from ?? TOP : HANG[net.root], goal = from ?? net.height(); if (from !== height.from) { height.gap.set(height.x - goal); height.from = from; }
  height.gap.to = 0; const on = height.gap.go(dt); height.x = goal + height.gap.x; return on;
}

/* ------------------------------------------------------------------------------------------------- the light in the strings */
/* blue: how far the light has come in a tight string. green: how far the news has come that the node at its end hangs. found: this node has its number. */
const light = { blue: Array(M).fill(0), green: Array(M).fill(0), flash: Array(M).fill(0), found: each(N, () => spring(0, { half: 0.12 })), root: 0 };
function shine(dt, now) {
  const { by, up, order } = PATHS[net.root], { blue, green, flash, found } = light; let on = false;
  if (light.root !== net.root) { light.root = net.root; blue.fill(0); green.fill(0); flash.fill(0); found.forEach((s) => s.set(0)); }
  for (const v of order.slice(1)) {
    const e = by[v], p = up[v], w = EDGES[e][2], fed = p === net.root ? net.height() > 0.02 : green[by[p]] >= 1, tight = net.gap(e) < (blue[e] > 0 ? 0.05 : 0.016), hangs = net.hangs(v), b = blue[e], g = green[e];
    if (now) { blue[e] = fed && tight ? 1 : 0; green[e] = blue[e] && hangs ? 1 : 0; flash[e] = 0; found[v].set(green[e]); continue; }
    blue[e] = clamp(b + (fed && tight ? dt / (0.16 + 0.13 * w) : -dt * 4)); green[e] = Math.min(blue[e], clamp(g + (blue[e] >= 1 && hangs ? dt / (0.22 + 0.17 * w) : -dt * 4)));
    const goes = blue[e] !== b || green[e] !== g; flash[e] += ((goes && blue[e] > 0 && green[e] < 1 ? 1 : 0) - flash[e]) * Math.min(1, dt * 9); if (flash[e] < 0.004 && !goes) flash[e] = 0;
    found[v].to = green[e] >= 1 ? 1 : 0; on = found[v].go(dt) || goes || flash[e] > 0 || on;
  }
  return on;
}

/* ---------------------------------------------------------------------------------------------------------------- the numbers */
const label = each(M, () => ({ at: 0.5, x: 0, y: 0, t: 0.5, tx: 0, ty: 0, side: 0 })), sizes = () => { const big = G.W > 700; return { weight: big ? 17 : 14, dist: big ? 19 : 15, rule: big ? 15 : 13 }; };
/* Each weight stays at the middle of its string, on the side where there is more room, and each distance stands on the line to the ruler, near its node. A number is a box as wide as its digit.
   While the net moves fast, a number rather stays where it is. pace: how fast the balls are, from 0 to 1. */
const wide = (s, size) => (s === 1 ? 0.2 : 0.33) * size, tall = 0.37, away = each(N, () => ({ x: 0, y: 0, tx: 0, ty: 0, k: -1 })), pace = { x: 0, P: null }, dots = new Float32Array(16 * POINTS);
const beside = (x, y, a, b, q) => Math.hypot(Math.max(0, Math.abs(q[0] - x) - a), Math.max(0, Math.abs(q[1] - y) - b));      // how far the point q is from a box
/* The line from a ball to the ruler: the place of its mark, and the height at which the line meets the ball. A ball that hangs a little nearer than the ruler has a level line too.
   Only the line of a ball that's far behind the ruler runs through the room. */
const level = (v, q) => { const m = cam.at([RULER, net.P[3 * v + 1], 0]), d = q[1] - m[1], R = BALL * cam.S; return [m[0] + 4.6, m[1], m[1] + d * smooth(0.35 * R, 0.9 * R, Math.abs(d))]; };
function place(dt, now, P2, S2) {
  const { weight, dist } = sizes(), r = CORD * cam.S, R = BALL * cam.S, k = 1 - Math.exp(-dt * 11), spots = [], lines = [], { order, dist: far0 } = PATHS[net.root]; let on = false;
  { const P = net.P, L = pace.P || P; let fast = 0; for (let v = 0; v < N; v++) fast = Math.max(fast, Math.hypot(P[3 * v] - L[3 * v], P[3 * v + 1] - L[3 * v + 1])); pace.P = P.slice(); pace.x = clamp((fast / Math.max(dt, 1e-3) - 0.05) / 0.6); }
  /* all strings as points on the screen, four for each piece: x, y, the string, the place in it. near: those in a window */
  let n = 0; for (let f = 0; f < M; f++) for (let j = 0; j < SIZE[f]; j++) { const A = S2[FIRST[f] + j], B = S2[FIRST[f] + j + 1]; for (let t = 0; t < 4; t++) { dots[n++] = mix(A[0], B[0], t / 4); dots[n++] = mix(A[1], B[1], t / 4); dots[n++] = f; dots[n++] = j + t / 4; } }
  const near = (x0, x1, y0, y1) => { const list = []; for (let i = 0; i < n; i += 4) if (dots[i] > x0 && dots[i] < x1 && dots[i + 1] > y0 && dots[i + 1] < y1) list.push(i); return list; };
  /* how much a box at x, y is in the way of the strings. own: the string to which it belongs, at the place i */
  const strings = (list, x, y, a, b, own, i) => { let c = 0; for (const o of list) { const dx = Math.max(0, Math.abs(dots[o] - x) - a), dy = Math.max(0, Math.abs(dots[o + 1] - y) - b), room = r + (dots[o + 2] === own && Math.abs(dots[o + 3] - i) < 2.5 ? 2.5 : 4); if (dx < room + 7 && dy < room + 7) { const d = Math.hypot(dx, dy); if (d < room) c = Math.max(c, (room - d) * 5 + 5); else if (own >= 0 && dots[o + 2] !== own) c = Math.max(c, (room + 7 - d) * 1.6); } } return c; };
  /* does a string pass between two points that have nearly the same height? */
  const between = (list, a, b) => { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]); for (const o of list) if (dots[o] > x0 && dots[o] < x1 && Math.abs(dots[o + 1] - mix(a[1], b[1], (dots[o] - a[0]) / (b[0] - a[0] || 1))) < 4) return true; return false; };
  for (const v of order.slice(1)) {
    const l = away[v]; if (!light.found[v].to && light.found[v].x < 0.01) { l.k = -1; continue; } let best = null; const a = wide(far0[v], dist), b = tall * dist, by = near(P2[v][0] - R - 75, P2[v][0] + R + 50, P2[v][1] - 30, P2[v][1] + 30), flat = level(v, P2[v]);
    /* above or below the line to the ruler, as near to the node as possible, on the left or on the right */
    for (let i = 0; i < 28; i++) {
      const left = i < 20, far = left ? i >> 1 : (i - 20) >> 1, low = i & 1, gap = R + 4 + rings[v].x * 5 + a + far * 5, x = P2[v][0] + (left ? -gap : gap), y = flat[2] + (low ? 0.64 : -0.62) * dist;
      let cost = far * 1.4 + (low ? 5 : 0) + (left ? 0 : 10) + (l.k === i ? -1 - 3 * pace.x : 0); if (best && cost >= best.cost) continue;      // the rest can only make it worse
      for (let u = 0; u < N; u++) if (u !== v) { const d = beside(x, y, a, b, P2[u]) - R; if (d < 4) cost += (4 - d) * 5; }
      for (const u of order.slice(1)) if (left && u !== v && P2[u][0] < P2[v][0] && x < P2[u][0] && Math.abs(P2[u][1] - P2[v][1]) < R) cost += 60;      // beyond another node it would belong to that one
      for (const s of spots) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < dist * 1.4) cost += (dist * 1.4 - d) * 6; }
      if (!best || cost < best.cost) cost += strings(by, x, y, a, b, -1, 0) + (between(by, [x, y], [P2[v][0] + (left ? -R : R), P2[v][1]]) ? 9 : 0);
      if (!best || cost < best.cost) best = { cost, i, x: x - P2[v][0], y: y - P2[v][1] };
    }
    if (now || l.k < 0) Object.assign(l, { x: best.x, y: best.y }); Object.assign(l, { k: best.i, tx: best.x, ty: best.y }); l.x += (l.tx - l.x) * k; l.y += (l.ty - l.y) * k; if (Math.hypot(l.x - l.tx, l.y - l.ty) > 0.05) on = true; else Object.assign(l, { x: l.tx, y: l.ty });
    spots.push([P2[v][0] + l.tx, P2[v][1] + l.ty]); lines.push([flat[0], P2[v][0] - R, flat[2]]);
  }
  if (step > 0) { const m = level(net.root, P2[net.root]); lines.push([m[0], P2[net.root][0] - R, m[2]]); }
  for (let e = 0; e < M; e++) {
    const l = label[e], n = SIZE[e], first = FIRST[e], a = wide(EDGES[e][2], weight), b = tall * weight, c = S2[first + (n >> 1)], reach = 0.2 * LENGTH[e] * cam.S + 40, by = near(c[0] - reach, c[0] + reach, c[1] - reach, c[1] + reach); let best = null;
    for (const t of EDGES[e][2] === 1 ? [0.5, 0.46, 0.54, 0.42, 0.58, 0.38, 0.62] : [0.5, 0.42, 0.58, 0.34, 0.66]) {
      const q = t * n, i = Math.min(n - 1, Math.floor(q)), p0 = S2[first + Math.max(0, i - 1)], p1 = S2[first + Math.min(n, i + 2)], A = S2[first + i], B = S2[first + i + 1], m = [mix(A[0], B[0], q - i), mix(A[1], B[1], q - i)], dx = p1[0] - p0[0], dy = p1[1] - p0[1], h = Math.hypot(dx, dy) || 1;
      for (const side of [1, -1]) for (const room of [4, 1.5, 2.5, 8]) {      // room: pixels between the string and its number
        const nx = (-dy / h) * side, ny = (dx / h) * side, far = r + room + a * Math.abs(nx) + b * Math.abs(ny), x = m[0] + nx * far, y = m[1] + ny * far; let cost = Math.abs(t - 0.5) * 60 + Math.abs(room - 4) * 0.6 + (l.side === side ? -3 - 11 * pace.x : 0); if (best && cost >= best.cost) continue;
        for (let v = 0; v < N; v++) { const d = beside(x, y, a, b, P2[v]) - R; if (d < 3.5) cost += (3.5 - d) * 6; }
        for (const s of spots) { const d = Math.hypot(s[0] - x, s[1] - y); if (d < weight * 2.1) cost += (weight * 2.1 - d) * 1.6 + Math.max(0, weight * 1.25 - d) * 5; }
        for (const [x0, x1, y0] of lines) if (x > x0 - weight * 0.4 && x < x1 + weight * 0.4) cost += Math.max(0, weight * 0.62 - Math.abs(y - y0)) * 4;
        if (!best || cost < best.cost) cost += strings(by, x, y, a, b, e, q);
        if (!best || cost < best.cost) best = { cost, t, side, x: nx * far, y: ny * far };
      }
    }
    if (now || !l.side) Object.assign(l, { at: best.t, x: best.x, y: best.y }); Object.assign(l, { t: best.t, side: best.side, tx: best.x, ty: best.y });
    l.at += (l.t - l.at) * k; l.x += (l.tx - l.x) * k; l.y += (l.ty - l.y) * k; if (Math.abs(l.at - l.t) > 1e-3 || Math.hypot(l.x - l.tx, l.y - l.ty) > 0.05) on = true; else Object.assign(l, { at: l.t, x: l.tx, y: l.ty });
    const q = l.at * n, i = Math.min(n - 1, Math.floor(q)), A = S2[first + i], B = S2[first + i + 1]; l.sx = mix(A[0], B[0], q - i) + l.x; l.sy = mix(A[1], B[1], q - i) + l.y; spots.push([l.sx, l.sy]);
  }
  return on;
}
/* Letters with any size. While the camera moves, the digits on the balls come from a few stored sizes. At rest each letter has exactly its size and lies on the pixels. */
function write(list, still) {
  const D = []; for (const t of list) {
    if ((t.alpha ?? 1) < 0.004) continue; const s = String(t.s), rung = t.zoom && !still ? 12 * 1.17 ** Math.ceil(Math.log((t.size * G.dpr) / 12) / Math.log(1.17)) / G.dpr : t.size, c = Type.get(s, { size: rung, weight: t.weight || 600 }), k = t.zoom && !still ? t.size / rung : 1;
    let x = t.x - (c.w / 2) * k, y = t.y - c.middle * k; if (still) { x = Math.round(x * G.dpr) / G.dpr; y = Math.round(y * G.dpr) / G.dpr; } D.push(x, y, c.w * k, c.h * k, c.u0, c.v0, c.u1, c.v1, ...t.color, t.alpha ?? 1, t.halo ?? 0, ...(t.ground || G.c.page));
  }
  if (!D.length) return; Type.ready(); gl.bindBuffer(gl.ARRAY_BUFFER, words.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW);
  use(program("words", `${HEAD}layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aUV; layout(location = 2) in vec4 aColor; layout(location = 3) in vec4 aMore; uniform vec2 uSize; out vec2 vUV; flat out vec4 vColor, vMore;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), p = (aBox.xy + aBox.zw * q) / uSize; vUV = mix(aUV.xy, aUV.zw, q); vColor = aColor; vMore = aMore; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`,
  `${HEAD}${FILM}uniform sampler2D uTex; in vec2 vUV; flat in vec4 vColor, vMore; out vec4 o;
void main() { float a = texture(uTex, vUV).r, h = vMore.x > 0. ? sat(textureLod(uTex, vUV, 2.).r * .9 + textureLod(uTex, vUV, 3.).r * 1.2) * vMore.x : 0.; o = vec4(srgb(vColor.rgb) * a + srgb(vMore.yzw) * h * (1. - a), a + h * (1. - a)) * vColor.a; if (o.a < .003) discard; }`), { uTex: { tex: Type.tex }, uSize: [G.W, G.H] });
  gl.bindVertexArray(words.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 16);
}

/* ------------------------------------------------------------------------------------------------------------------- the hand */
const grip = spring(0, { half: 0.16 }), rings = each(N, () => spring(0, { half: 0.09 })), play = { on: false, over: -1, held: false };
/* The net at rest in one step. A second net that nobody sees computes it, once for each step and each shape of the canvas. While nothing moves it's done
   in small portions, so that a jump or a way back doesn't have to wait for it. */
let ghost = null, job = null, later = 0, busy = false;
const keyOf = (i) => `${tableName()}|${Math.min(i, 5)}`;
function startGhost(i) { const table = tableName(); if (!ghost) ghost = Net.create(table); ghost.lay(table); if (i >= 5) ghost.hangUp(0, TOP, false); else if (i) ghost.lift(HEIGHT[i], 1 + 0.5 * HEIGHT[i]); job = { key: keyOf(i), end: ghost.time + 9 }; }
function workGhost(ms) { const t = performance.now(); while (!ghost.still && ghost.time < job.end) { ghost.run(0.02, 1.2); if (performance.now() - t > ms) return; } ghost.settle(0); states.set(job.key, ghost.save()); job = null; }
function restOf(i) { const key = keyOf(i); if (!states.has(key)) { if (!job || job.key !== key) startGhost(i); workGhost(Infinity); } return states.get(key); }
function prepare() {
  clearTimeout(later); const i = [1, 2, 3, 4, 5].find((k) => !states.has(keyOf(k))); if (i === undefined) return;
  later = setTimeout(() => { if (!busy) { if (!job || job.key !== keyOf(i)) startGhost(i); workGhost(5); } prepare(); }, busy ? 400 : 12);
}
function jump(i) { if (net.table !== tableName()) net.lay(tableName()); net.load(restOf(i)); settled(); }
function settled() { height.from = net.free || net.root || step === 6 ? HANG[net.root] : null; height.wait = null; height.gap.set(0); follow(0); shine(0, true); grip.set(step > 0 ? 1 : 0); rings.forEach((r, v) => r.set(step === 6 && v !== net.root ? 1 : 0)); label.forEach((l) => (l.side = 0)); }
const seconds = (d) => Math.min(5.2, 1.4 + 0.9 * Math.abs(d));

/* ---------------------------------------------------------------------------------------------------------------- one picture */
function buffers() {
  const instanced = (sizes) => { const vao = gl.createVertexArray(), buffer = gl.createBuffer(), all = sizes.reduce((a, b) => a + b, 0) * 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all, o); gl.vertexAttribDivisor(i, 1); o += 4 * n; }); gl.bindVertexArray(null); return { vao, buffer }; };
  cords = instanced([2]); thin = instanced([4, 4, 4]); words = instanced([4, 4, 4, 4]); bare = gl.createVertexArray();
  points = { tex: gl.createTexture(), data: new Float32Array(4 * POINTS) }; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, points.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POINTS, 1);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
}
/* The first picture draws everything once, also what isn't seen yet, so that no shader has to be compiled in the middle of a motion. */
let warm = false;
const strip = (vao, corners, n) => { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, corners, n); };
function picture(still) {
  const { P, X } = net, look = Look.MATERIAL[G.dark ? "dark" : "light"], c = G.c, { by, up, order } = PATHS[net.root], root = net.root, at = (v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
  /* the points of the strings, and their pieces from the back to the front. The ones behind the net come first (p[3]) */
  for (let i = 0; i < POINTS; i++) { points.data[4 * i] = X[3 * i]; points.data[4 * i + 1] = X[3 * i + 1]; points.data[4 * i + 2] = X[3 * i + 2]; }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, points.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, 1, gl.RGBA, gl.FLOAT, points.data);
  const parts = []; for (let e = 0; e < M; e++) for (let i = FIRST[e]; i < FIRST[e] + SIZE[e]; i++) { const o = 3 * i; parts.push([i, e, (X[o + 1] + X[o + 4]) * cam.Z[1] + (X[o + 2] + X[o + 5]) * cam.Z[2], X[o + 2] + X[o + 5] < -2 * BALL ? 1 : 0]); } parts.sort((a, b) => b[3] - a[3] || b[2] - a[2]);
  gl.bindBuffer(gl.ARRAY_BUFFER, cords.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(parts.flatMap((p) => [p[0], p[1]])), gl.DYNAMIC_DRAW); const pieces = parts.length;
  /* the glowing pieces as line lights: green from the held node to the place where the news is, then blue */
  const bright = (q) => { const m = Math.max(...q); return G.dark ? q : q.map((x) => (x / m) * 0.9); }, found = bright(c.ok.map((x, i) => mix(x, c.done[i], 0.35))), cur = bright(c.cur), from = [], to = [], tint = [], line = [];
  for (const v of order.slice(1)) { const e = by[v], A = at(up[v]), B = at(v), on = (t) => A.map((a, i) => mix(a, B[i], t)); for (const [a, b, q] of [[0, light.green[e], found], [light.green[e], light.blue[e], cur]]) if (b - a > 0.004) { const f = on(a), g = on(b), s = cam.at(f), t = cam.at(g); from.push(...f, 0); to.push(...g, 0); tint.push(...q, 0); line.push(s[0], s[1], t[0], t[1]); } }
  const lights = from.length / 4, fill = (a) => { const f = new Float32Array(32); f.set(a); return f; }, rim = 26, high = smooth(1.5, 3.5, height.x);
  const balls = each(N, (v) => Object.assign([...at(v), light.found[v].x], { v })).sort((a, b) => a[2] - b[2] || b[1] - a[1]), lit = [], cord = []; for (let e = 0; e < M; e++) { const dir = Net.TIGHT[e] ? (up[EDGES[e][1]] === EDGES[e][0] ? 1 : -1) : 1; cord.push(FIRST[e], SIZE[e], LENGTH[e], dir); lit.push(light.blue[e], light.green[e], light.flash[e], 0); }
  const all = { ...look, uView: cam.m, uEye: cam.eye, uRay0: cam.ray0, uRayX: cam.rayX, uRayY: cam.rayY, uSize: [G.W, G.H], uFocal: cam.f, uBall: new Float32Array(balls.flat()), uFrom: fill(from), uTo: fill(to), uTint: fill(tint), uLights: lights, uCord: new Float32Array(cord), uLit: new Float32Array(lit), uLine: fill(line), uUnit: cam.S, uCur: c.cur, uFound: c.ok, uFoundGlow: found, uPage: c.page, uRim: rim, uFade: [1 - high, rim], uRule: [RULER, net.P[3 * root + 1], 4.6 / cam.S, 0], uShow: grip.x * smooth(0.05, 0.5, net.height()) };
  const q = still ? 1 : G.q, pix = (t) => [G.W / t.w, G.H / t.h], strings = { uPoints: { tex: points.tex } };

  /* the ruler: its marks become green when a node hangs there */
  const marks = Array(8).fill(0); order.slice(1).forEach((v) => { const d = PATHS[root].dist[v]; marks[d] = Math.max(marks[d], light.found[v].x); });
  const ruler = { uInk: G.dark ? [0.62, 0.74, 0.92] : [0.10, 0.15, 0.24], uRuleLook: G.dark ? [0.07, 0.42] : [0.10, 0.45], uMarks: new Float32Array(marks) };

  /* the shadows: added up, half as fine as the canvas */
  const shade = target("shade", G.w * 0.6 * q, G.h * 0.6 * q); into(shade); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (const k of [0, 1, 2]) { const u = { ...all, ...strings, uPix: pix(shade), uFine: (0.55 * G.W) / shade.w / cam.S }; use(program(`shade${k}`, Look.SHADE_VS(k), Look.SHADE_FS(k)), u); gl.bindVertexArray(cords.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, pieces); use(program(`orb${k}`, Look.ORB_VS(k), Look.ORB_FS(k)), u); strip(bare, 4, N); }
  gl.disable(gl.BLEND);
  /* the light of the strings on wall, table and air */
  const glow = target("glow", G.w * 0.32, G.h * 0.32, { count: 3 }); into(glow); if (lights || !warm) { use(program("glow", FULL_VS, Look.GLOW_FS), { ...all, uPix: pix(glow) }); full(); } else gl.clear(gl.COLOR_BUFFER_BIT);
  const air = { tex: glow.all[2] };
  /* the net in the mirror of the table: seen from below it */
  const upside = target("upside", G.w * 0.6 * q, G.h * 0.6 * q); into(upside); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  { const u = { ...all, ...strings, uAir: air, uPix: pix(upside), uView: cam.flip, uEye: [cam.eye[0], -cam.eye[1], cam.eye[2]] }; use(program("ballM", Look.mirror(Look.BALL_VS), Look.mirror(Look.BALL_FS)), u); strip(bare, 4, N); use(program("cordM", Look.mirror(Look.CORD_VS), Look.mirror(Look.CORD_FS)), u); strip(cords.vao, 10, pieces); if (all.uShow > 0.004 || !warm) use(program("ruleM", Look.RULE_VS, Look.mirror(Look.RULE_FS)), { ...u, ...ruler }), strip(bare, 4, 1); }
  gl.disable(gl.BLEND);

  /* wall and table: smooth layers in a smaller picture, then the sharp edges with the full resolution. A net at rest gets the full size everywhere */
  const fine = still ? 1 : 0.5 * Math.max(0.64, G.q), layers = target("layers", G.w * fine, G.h * fine, { count: 2 }), lampT = { tex: glow.all[1] }; into(layers); use(program("room", FULL_VS, Look.ROOM_FS), { ...all, uPix: pix(layers), uShade: shade, uLampW: { tex: glow.all[0] }, uLampT: lampT, uAir: air, uNet: upside }); full();
  into(null); const now = { ...all, uPix: [G.W / G.w, G.H / G.h] }, wallL = { tex: layers.all[0] }, topL = { tex: layers.all[1] }, edge = { ...now, uWall: wallL, uTop: topL, uTexel: G.w / layers.w, uLampT: lampT, uAir: air };
  use(program("far", FULL_VS, Look.LAYER_FS), { uLayer: wallL }); full(); use(program("top", Look.OVAL_VS(false), Look.LAYER_FS), { ...edge, uLayer: topL }); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, 3 * Look.PARTS);
  use(program("edge", Look.OVAL_VS(true), Look.EDGE_FS), edge); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * Look.PARTS + 2);
  gl.enable(gl.BLEND); if (all.uShow > 0.004 || !warm) { gl.blendFunc(gl.ZERO, gl.SRC_COLOR); use(program("slot", Look.SLOT_VS, Look.SLOT_FS), now); strip(bare, 4, 1); } gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  /* the wire and the ring of the hand */
  const held = cam.at(at(root)), rad = (BALL * cam.f) / held[2], steel = G.dark ? [0.55, 0.66, 0.82] : [0.20, 0.26, 0.36], big = clamp(0.085 * cam.S, 5, 11), ring = [held[0], held[1] - rad - big * 0.86], drop = (1 - grip.x) * 70, T = [], hand = [];
  const halo = (v) => { const s = rings[v].x; if (s < 0.004) return []; const q = cam.at(at(v)), r = (BALL * cam.f) / q[2] + 5; return [[q[0], q[1], q[0], q[1], 1, 2 * r + 8, 0, r, ...c.cur, s * 0.8]]; };
  if (grip.x > 0.004) hand.push([ring[0], -20, ring[0], ring[1] - big - drop, 2, 2, 0, 0, ...steel, grip.x], [ring[0], ring[1] - drop, ring[0], ring[1] - drop, 3, 2 * big + 6, big * 0.2 + 0.5, big, ...steel, grip.x]);
  hand.push(...halo(root));
  const stroke = (L) => { if (!L.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, thin.buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L.flat()), gl.DYNAMIC_DRAW); use(program("thin", Look.THIN_VS, Look.THIN_FS), { uSize: [G.W, G.H], uPix: now.uPix, uRim: rim }); strip(thin.vao, 4, L.length); };

  /* The lines to the ruler are in the plane of the net. What still lies behind it comes before them, and the rest after them: first the balls with their digits, then the strings. The hand comes right before the ball that it holds */
  const deep = (v) => at(v)[2] < -BALL, nodes = each(N, (v) => v), back = [nodes.filter(deep).length, parts.filter((p) => p[3]).length], own = balls.findIndex((b) => b.v === root), part = (behind) => {
    const [ball, piece] = behind ? [0, 0] : back, [n, m] = behind ? back : [N - ball, pieces - piece], here = deep(root) === behind;
    const orbs = (from, to) => { if (to > from) use(program("ball", Look.BALL_VS, Look.BALL_FS), { ...now, ...strings, uAir: air, uFirst: from }), strip(bare, 4, to - from); }; orbs(ball, here ? own : ball + n); if (here) { stroke(hand); orbs(own, ball + n); }
    write(nodes.filter((v) => deep(v) === behind).map((v) => { const q = cam.at(at(v)); return { s: v, x: q[0], y: q[1], size: (1.12 * BALL * cam.f) / q[2], weight: 700, color: [0.93, 0.96, 1], halo: 0.55, ground: [0.006, 0.011, 0.024], zoom: true }; }), still);
    if (m) { use(program("cord", Look.CORD_VS, Look.CORD_FS), { ...now, ...strings, uAir: air }); gl.bindVertexArray(cords.vao); gl.bindBuffer(gl.ARRAY_BUFFER, cords.buffer); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 8 * piece); strip(cords.vao, 10, m); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); }
  }; part(true);
  /* the ruler and the lines to it */
  const show = all.uShow, zero = P[3 * root + 1], size = sizes(), text = [];
  if (show > 0.004 || !warm) use(program("rule", Look.RULE_VS, Look.RULE_FS), { ...now, ...ruler }), strip(bare, 4, 1);
  const across = (v, q, r, k) => { const m = level(v, q), x = q[0] - Math.sqrt(Math.max(0, r * r - (m[2] - q[1]) ** 2)) - 4; return [mix(x, m[0], k), mix(m[2], m[1], k), x, m[2]]; };
  if (show > 0.004) T.push([...across(root, held, rad, show), 0, 1.2, 0, 0, ...steel, 0.55 * show]);
  for (const v of order.slice(1)) { const k = light.found[v].x; if (k < 0.004) continue; const q = cam.at(at(v)), r = (BALL * cam.f) / q[2]; T.push([...across(v, q, r, k), 0, 1.3, 0, 0, ...c.ok, 0.7 * k]); text.push({ s: PATHS[root].dist[v], x: q[0] + away[v].x, y: q[1] + away[v].y, size: size.dist, weight: 700, color: c.ok, alpha: k, halo: 0.7 }); }
  T.push(...nodes.filter((v) => v !== root).flatMap(halo)); if (!warm) T.push([0, 0, 1, 0, 0, 1, 0, 0, ...steel, 0]);
  stroke(T);

  part(false);

  for (let e = 0; e < M; e++) text.push({ s: EDGES[e][2], x: label[e].sx, y: label[e].sy, size: size.weight, weight: 600, color: c.ink, halo: 0.75 });
  if (show > 0.004) for (let k = 0; k < 8; k++) { const y = zero - k, q = cam.at([RULER, y, 0]), a = show * smooth(0.06, 0.2, y); text.push({ s: k, x: cam.at([RULER - all.uRule[2], y, 0])[0] - 3 - size.rule * 0.5, y: q[1], size: size.rule, weight: marks[k] > 0.5 ? 700 : 500, color: marks[k] > 0.5 ? c.ok : c.soft, alpha: a, halo: 0.4 }); }
  write(text, still); gl.disable(gl.BLEND); warm = true;
}

/* A net at rest is drawn once, and one picture can get lost on its way to the screen. So the last picture is drawn twice more, a moment later. */
const spare = { left: 0, now: false, timer: 0 };
function rested(on, asked) { clearTimeout(spare.timer); if (on || asked) spare.left = 2; if (!on && spare.left) { spare.left--; spare.timer = setTimeout(() => { spare.now = true; G.wake(); }, 350); } }

Scene({
  build() { warm = false; buffers(); if (!net) net = Net.create(tableName()); view = shots(); cam = aim(height.x); },
  size() { view = shots(); if (net.table !== tableName()) jump(step); },
  step(i, instant) {
    const same = i === step && states.size > 0; step = i; play.held = false;
    if (instant) { if (!same) jump(i); return; }
    if (i < 6 || net.free || net.root) { if (i < 6 || !same) { if (net.free || net.root || height.wait !== null) height.wait = HEIGHT[i]; net.free = false; net.take(0); } }
    const to = HEIGHT[i], d = to - net.height(); if (Math.abs(d) > 0.01 || !net.still) net.lift(to, seconds(d), d < 0 && i < 5 ? restOf(i).X : null);
  },
  pointer(p) {
    if (step !== 6) { play.over = -1; return; }
    const q = each(N, (v) => { const s = cam.at([net.P[3 * v], net.P[3 * v + 1], net.P[3 * v + 2]]); return Math.hypot(s[0] - p.x, s[1] - p.y) - BALL * cam.S; }), v = q.indexOf(Math.min(...q)), near = p.on || p.down ? q[v] < 14 : false;
    if (p.down && !play.held && near && !play.was) {
      if (G.calm) { net.hangUp(v, HANG[v], true); net.settle(); settled(); }
      else { net.free = true; net.take(v); play.held = true; }
    }
    if (play.held && p.down) { const [x, y] = cam.onPlane(p.x, p.y); net.follow(clamp(x, -2.4, 3.2), clamp(y, BALL, TOP + BALL + 0.15)); }
    if (play.held && !p.down) { play.held = false; net.lift(HANG[net.root], seconds((HANG[net.root] - net.height()) * 0.8)); }
    play.was = p.down; play.over = near && !play.held ? v : -1;
  },
  draw(dt) {
    const asked = !spare.now; spare.now = false;
    let on = net.run(dt); on = follow(dt) || on; cam = aim(height.x); on = shine(dt) || on;
    grip.to = step > 0 ? 1 : 0; on = grip.go(dt) || on; rings.forEach((r, v) => { r.to = step === 6 && v !== net.root ? (play.over === v ? 1 : 0.45) : 0; on = r.go(dt) || on; });
    const P2 = each(N, (v) => cam.at([net.P[3 * v], net.P[3 * v + 1], net.P[3 * v + 2]])), S2 = each(POINTS, (i) => cam.at([net.X[3 * i], net.X[3 * i + 1], net.X[3 * i + 2]])); on = place(dt, !label[0].side, P2, S2) || on;
    picture(!on); rested(on, asked); busy = on; if (!on) prepare(); return on;
  },
});
