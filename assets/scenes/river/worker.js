/* The river. net.js has the network and the landscape, shaders.js everything that the GPU computes, and this file has the state and the order of the passes.
   When the water runs evenly, only what the water carries and the pixels of the water are computed again. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./net.js" + VERSION, "./shaders.js" + VERSION);

const SPEED = 8, FRONT = 21, EMPTY = 3.5;      // units each second: the water, and the news of a change. How deep an empty lake is
const PLANS = [[0, 0, 0, 0, 0, 0], [4, 0, 4, 0, 4, 0], [4, 3, 1, 3, 4, 3], [4, 3, 1, 3, 4, 3]];
let L = WIDE, curves = [], cap = EDGES.map((e) => e[2]), shown = cap.slice(), flowNow = [0, 0, 0, 0, 0, 0], change = null, lists = {}, dense = 14, curveTex = null, gateMesh = null, some = null;
const land_ = {};      // three meshes: all tiles in the picture, the tiles near the water that flows, and the water itself
let dirty = "all", levelOld = true, levelAll = true, narrow = false, busy = [], settle = 0, omega = 1, idle = 0, land = 0, whole = 0, lastCam = null, opened = [], psi = null, drift = null, stillAt = -1, picked = -1, line = null, touch = [0, 0, 0, 0];
const fill = [0, 1, 2, 3, 4].map(() => spring(0, { half: 0.4 })), cut = spring(0, { half: 0.5 }), pick = spring(0, { half: 0.06 }), sway = spring([0, 0], { half: 0.35 });
const vec4s = (a) => Object.assign(a.flat(), { vec4: true }), faces = (f) => [f[0] + f[1], f[1], f[4], 0], front = (t) => (G.now - t) * FRONT - 2;

/* ------------------------------------------------------------------ the plan */
const near = (c, x, y) => { let m = 1e9; for (let i = 1; i < POINTS; i++) { const [ax, ay] = c.points[i - 1], [bx, by] = c.points[i], vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)); m = Math.min(m, Math.hypot(x - ax - vx * t, y - ay - vy * t)); } return m; };
const tilesWhere = (test) => { const [x0, y0, w, h] = L.domain, out = []; for (let y = y0; y < y0 + h; y += TILE) for (let x = x0; x < x0 + w; x += TILE) if (test(x + TILE / 2, y + TILE / 2)) out.push(x, y); return out; };
const tileMesh = (list) => { const m = mesh({ aTile: { at: 0, data: new Float32Array(list), size: 2, each: 1, dynamic: true } }); return { vao: m.vao, n: list.length / 2, put(l) { m.set("aTile", new Float32Array(l)); this.n = l.length / 2; return this; } }; };
const union = (all) => { const seen = new Set(), out = []; for (const l of all) for (let i = 0; i < l.length; i += 2) { const k = `${l[i]},${l[i + 1]}`; if (!seen.has(k)) { seen.add(k); out.push(l[i], l[i + 1]); } } return out; };
const lay = (t, name, fs, values, T) => { into(t); use(program(name, TILE_VS, fs), values); gl.bindVertexArray(T.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, T.n); };
const grid = (k) => [Math.round(L.domain[2] * k), Math.round(L.domain[3] * k)];

/* Pixels for one unit in the middle of the picture. In a low window, the height decides, so all lakes stay in the picture. */
const plan = () => (G.W < 560 ? TALL : WIDE), unit = () => Math.min(G.W, G.H * (plan().tall ? 0.72 : 1.94)) / plan().view, fine = () => clamp(2 * Math.round(unit() * (G.w / G.W) * 0.42), 8, 12);
function layout() {
  L = plan(); curves = EDGES.map((e, i) => curveOf(L, e, i)); dense = fine();
  const D = new Float32Array(POINTS * 6 * 4); curves.forEach((c, e) => c.points.forEach((p, i) => D.set([...p, 0], 4 * (e * POINTS + i))));
  if (curveTex) gl.deleteTexture(curveTex); curveTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, curveTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POINTS, 6); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, 6, gl.RGBA, gl.FLOAT, D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const by = (d) => L.nodes.map((_, n) => tilesWhere((x, y) => coast(L, n, x, y) < (n % 4 ? d : d + 2.8)));      // the coast of the lakes that are open to the edge is only roughly a distance
  const [x0, y0, wide, deep] = L.domain, beyond = []; if (!L.tall) for (let y = y0; y < y0 + deep; y += TILE) for (let k = 1; k < 13; k++) beyond.push(x0 - k * TILE, y, x0 + wide + (k - 1) * TILE, y); // left and right of the plan there's only water, and it goes on
  lists = { all: tilesWhere(() => true), beyond, bed: [], wide: [], side: curves.map((c) => tilesWhere((x, y) => near(c, x, y) < 10)), lake: L.nodes.map((_, n) => { const ends = curves.filter((_, e) => EDGES[e][0] === n || EDGES[e][1] === n); return tilesWhere((x, y) => { const d = coast(L, n, x, y); return d < (n % 4 ? 3.2 : 6) || (d < 9.5 && ends.some((c) => near(c, x, y) < 7.6)); }); }), coast: by(5.4), river: curves.map((c) => tilesWhere((x, y) => near(c, x, y) < 16)), gate: curves.map((c) => { const [gx, gy] = c.place(c.gate); return tilesWhere((x, y) => Math.hypot(x - gx, y - gy) < 10); }) };
  for (const k of ["allT", "wetT"]) if (lists[k]) gl.deleteVertexArray(lists[k].vao); lists.allT = tileMesh(lists.all); lists.wetT = tileMesh([0, 0]); some = tileMesh([0, 0]);
  show("ground", lists.all); flowing(); dirty = "all"; psi = drift = null; restart();
}
/* The tiles of a list that are in the picture, as a mesh */
function show(k, l) { const cam = camera(), out = [], m = 7 * unit(); for (let i = 0; i < l.length; i += 2) { const [x, y] = project(cam, [l[i] + 2, l[i + 1] + 2, 3]); if (x > -m && x < G.W + m && y > -m && y < G.H + m) out.push(l[i], l[i + 1]); } land_[k].set("aTile", new Float32Array(out)); land_[k].n = out.length / 2; }
/* The depth of a mesh, before its picture is drawn (see SPOT) */
function below(m, w, h, view) { const t = target("spot", w, h, { count: 0, depth: "map" }); into(t); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); use(program("spot", GROUND_VS, NOTHING_FS), view); m.draw(gl.TRIANGLES, m.n); gl.disable(gl.DEPTH_TEST); return t; }
/* Only the rivers and lakes that have water, had it before the change, or get it now are computed at all. The others are dry, and they stay as they are. */
function flowing() {
  const e = EDGES.map((_, i) => i).filter((i) => flowNow[i] > 0.03 || (change && change.from[i] > 0.03)), n = [0, 1, 2, 3, 4].filter((i) => !i || i === 4 || fill[i].x > 0.001 || fill[i].to > 0 || (change && change.wet[i]));
  for (const i of e) if (lists.wide[i] !== cap[i]) { lists.wide[i] = cap[i]; lists.bed[i] = tilesWhere((x, y) => near(curves[i], x, y) < cap[i] / 2 + 3.6); }
  busy = EDGES.map((_, i) => i).filter((i) => e.includes(i) || n.includes(EDGES[i][0])); const wet = union([...e.map((i) => lists.bed[i]), ...n.map((i) => lists.lake[i])]); lists.wetT.put(wet); show("water", union([wet, lists.beyond])); show("shore", union([...e.map((i) => lists.side[i]), ...n.map((i) => lists.coast[i]), ...busy.map((i) => lists.gate[i])])); narrow = !change;
}
/* The land collects 28 slightly shifted pictures. land counts them for the tiles near the water, whole for all tiles: a change of the water only touches the first ones. */
const restart = () => { land = whole = 0; idle = 0; }, again = (n) => { whole = Math.min(whole, n); };

/* ----------------------------------------------------------------- the water */
/* What each river has now. A river changes when the news of the change has come to its middle. */
const values = () => EDGES.map((_, e) => (change ? mix(change.from[e], change.to[e], smooth(0, 1, (front(change.at[e]) - curves[e].gate) / 6)) : flowNow[e]));
/* The news runs from node to node along the rivers that change, and also upstream: when there's no room behind a node, the node before it must do something. */
function schedule(from, to) {
  const news = [0, 1e9, 1e9, 1e9, 1e9], at = EDGES.map(() => 0);
  for (let r = 0; r < 6; r++) EDGES.forEach(([a, b], e) => { if (Math.abs(from[e] - to[e]) < 0.01) return; const t = curves[e].len / FRONT; if (news[a] <= news[b]) { at[e] = news[a] + (a ? 0.3 : 0); news[b] = Math.min(news[b], at[e] + t); } else { at[e] = news[b] + 0.5; news[a] = Math.min(news[a], at[e]); } });
  return { at, news: news.map((n) => (n > 1e8 ? 0 : n)) };
}
const wetNodes = (f) => [true, ...[1, 2, 3].map((n) => EDGES.some((e, i) => (e[0] === n || e[1] === n) && f[i] > 0)), true];
function run(to, instant) {
  const from = values().map((v) => Math.round(v * 100) / 100), wet = wetNodes(to); settle = 260; land = Math.min(land, 3); idle = 0;
  if (instant) { restart(); change = null; flowNow = to.slice(); fill.forEach((s, n) => s.set(wet[n] ? 1 : 0)); levelOld = levelAll = true; psi = null; flowing(); return; }
  const s = schedule(from, to), last = Math.max(0.1, ...s.at.map((t, e) => (Math.abs(from[e] - to[e]) > 0.01 ? t + curves[e].len / FRONT : 0)));
  change = { from, to: to.slice(), at: s.at.map((t) => G.now + t), news: s.news.map((t) => G.now + t), wet, end: G.now + last + 0.8 }; flowNow = to.slice(); flowing();
}
const showCut = (instant) => { const m = maxFlow(cap), l = cutLine(L, curves, m.left); if (!line || instant) line = spring(l.flat(), { half: 0.25 }); else line.to = l.flat(); };

/* ---------------------------------------------------------------- the camera */
function camera() {
  const p = sway.x, tilt = ((L.tilt + p[1] * 3.5) * Math.PI) / 180, yaw = p[0] * 0.09, s = Math.sin(tilt), c = Math.cos(tilt), sy = Math.sin(yaw), cy = Math.cos(yaw), D = L.far, a = L.look;
  return { uCam: [a[0] + D * s * sy, a[1] + D * s * cy, a[2] + D * c], uRight: [cy, -sy, 0], uUp: [-c * sy, -c * cy, s], uFwd: [-s * sy, -s * cy, -c], uCentre: [G.W / 2, G.H / 2], uFocal: unit() * D };
}
const project = (cam, p) => { const v = p.map((x, i) => x - cam.uCam[i]), dot = (a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], d = dot(cam.uFwd); return [cam.uCentre[0] + (dot(cam.uRight) / d) * cam.uFocal, cam.uCentre[1] - (dot(cam.uUp) / d) * cam.uFocal]; };
const brimAt = (e, s) => { const c = curves[e], b = brimOf(L, EDGES[e], shown[e]); return mix(b[0], b[1], clamp((s - c.gate) / (c.mouth - c.gate))); };
/* The point of the plan under the pointer, at the height z */
const under = (cam, x, y, z) => { const u = (x - cam.uCentre[0]) / cam.uFocal, v = (y - cam.uCentre[1]) / cam.uFocal, r = [0, 1, 2].map((i) => cam.uFwd[i] + cam.uRight[i] * u - cam.uUp[i] * v), k = (z - cam.uCam[2]) / r[2]; return [cam.uCam[0] + r[0] * k, cam.uCam[1] + r[1] * k]; };

/* The place of a label in the plan, beside its river */
const sign = (e) => { const [u, side] = L.label[e], q = curves[e], s = q.len * u, p = q.place(s), n = q.normal(s), far = shown[e] / 2 + (L.tall ? 1.2 + 3.5 * Math.abs(n[0]) + 2.1 * Math.abs(n[1]) : 1.4 + 3 * Math.abs(n[0]) + 2.2 * Math.abs(n[1])); return [p[0] + n[0] * far * side, p[1] + n[1] * far * side, brimAt(e, s)]; };
/* Two plates for each river: middle, direction downstream, and then the offset to the side, half of the length, half of the thickness, the height of the upper edge. */
function gates(f) {
  const A = [], B = []; [...busy, ...EDGES.map((_, e) => e).filter((e) => !busy.includes(e))].forEach((e) => { const [a] = EDGES[e], c = curves[e], p = c.place(c.gate), n = c.normal(c.gate), t = [n[1], -n[0]], closed = shown[e] - f[e], half = closed < 0.03 ? 0 : closed / 4 + 0.2; for (const k of [-1, 1]) { A.push(...p, ...t); B.push(k * (f[e] / 2 + half), half, half ? 0.34 : 0, L.level[a] + 0.42); } });
  return { A: new Float32Array(A), B: new Float32Array(B) };
}
const HALTON = [[0, -0.167], [-0.25, 0.167], [0.25, -0.389], [-0.375, -0.056], [0.125, 0.278], [-0.125, -0.278], [0.375, 0.056], [-0.438, 0.389], [0.063, -0.463], [-0.188, -0.13], [0.313, 0.204], [-0.313, -0.352], [0.188, -0.019], [-0.063, 0.315], [0.438, -0.241], [-0.469, 0.093]];

Scene({
  longest: 0.15,
  build() { gateMesh = mesh({ aPlace: { at: 0, data: new Float32Array(48), size: 4, each: 1, dynamic: true }, aSize: { at: 1, data: new Float32Array(48), size: 4, each: 1, dynamic: true } }); const N = 16, V = new Float32Array((N + 1) * (N + 1) * 2), I = new Uint16Array(N * N * 6); for (let y = 0, i = 0; y <= N; y++) for (let x = 0; x <= N; x++) { V[i++] = x / N; V[i++] = y / N; } for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * (N + 1) + x; I.set((x + y) & 1 ? [a, a + 1, a + N + 2, a, a + N + 2, a + N + 1] : [a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1], i); i += 6; }
    for (const k of ["ground", "shore", "water"]) land_[k] = mesh({ aCell: { at: 0, data: V, size: 2 }, aTile: { at: 1, data: new Float32Array(2), size: 2, each: 1, dynamic: true } }, I);
    curveTex = null; lists = {}; this.lined = null; layout(); const t = target("tile", 512, 512, { format: "RGBA8", mips: true, wrap: true }); into(t); use(program("tile", FULL_VS, TILE_FS)); full(); smaller(t); },
  size() { if ((G.W < 560 ? TALL : WIDE) !== L || fine() !== dense) { layout(); run(change ? change.to : flowNow, true); if (line) showCut(true); } else { show("ground", lists.all); flowing(); } restart(); },
  theme() { dirty = "all"; restart(); },
  step(i, instant) {
    if (i < 4) { cap = EDGES.map((e) => e[2]); if (shown.some((c, e) => c !== cap[e])) { shown = cap.slice(); dirty = "all"; } run(PLANS[i], instant); } else run(maxFlow(cap).flow.reduce((a, b) => a + b) && cap.every((c, e) => c === EDGES[e][2]) ? PLANS[3] : maxFlow(cap).flow, instant);
    if (i >= 3) showCut(instant); cut.to = i >= 3 ? 1 : 0; if (instant) cut.set(cut.to); picked = -1; pick.to = 0;
  },
  pointer(p) {
    sway.to = p.on ? [p.x / G.W - 0.5, p.y / G.H - 0.5] : [0, 0]; idle = Math.min(idle, 25); const cam = camera();
    if (p.on) { let best = [1e9, 0]; L.nodes.forEach(([x, y], n) => { const [a, b] = project(cam, [x, y, L.level[n]]), d = Math.hypot(a - p.x, b - p.y); if (d < best[0]) best = [d, n]; }); const q = under(cam, p.x, p.y, L.level[best[1]]); touch = [...q, Math.min(60, 14 * Math.hypot(q[0] - touch[0], q[1] - touch[1])), 0]; }
    if (G.step !== 4) return; const k = unit(); let best = [1.9 * k, -1];
    curves.forEach((c, e) => c.points.forEach(([x, y, s]) => { if (s < c.gate || s > c.mouth) return; const [a, b] = project(cam, [x, y, brimAt(e, s)]), d = Math.hypot(a - p.x, (b - p.y) * 1.2) - (shown[e] / 2) * k; if (d < best[0]) best = [d, e]; }));
    const was = picked; picked = p.on ? best[1] : -1; pick.to = picked >= 0 ? 1 : 0; if (was !== picked) land = Math.min(land, 2);
    if (p.click && picked >= 0) { cap[picked] = cap[picked] >= 8 ? 1 : cap[picked] + 1; run(maxFlow(cap).flow, false); showCut(false); }
  },
  draw(dt) {
    let on = false, moved = false; idle += dt; const c = G.c;
    /* ---- the state */
    if (change) { on = moved = levelOld = true; [1, 2, 3].forEach((n) => { if (G.now >= change.news[n]) fill[n].to = change.wet[n] ? 1 : 0; }); if (G.now > change.end) { change = null; settle = Math.max(settle, 160); again(4); } } else { const w = wetNodes(flowNow); fill.forEach((s, n) => { s.to = w[n] ? 1 : 0; }); }
    for (const s of fill) if (s.go(dt)) on = moved = levelOld = true;
    if (cut.go(dt)) { on = moved = true; again(3); } if (pick.go(dt)) on = moved = true; if (line && line.go(dt)) { on = moved = true; this.lined = null; again(3); }
    if (sway.go(dt)) { on = true; land = Math.min(land, 6); again(6); }
    const grow = []; shown = shown.map((v, e) => { const d = cap[e] - v; if (!d) return v; grow.push(e); return Math.abs(d) < 0.02 ? cap[e] : v + d * (1 - Math.exp(-dt * 6)); }); if (grow.length && dirty !== "all") dirty = grow; if (dirty) { levelOld = true; settle = Math.max(settle, 60); on = moved = true; again(3); }
    /* ---- the plan */
    const f = values(), brims = EDGES.map((e, i) => brimOf(L, e, shown[i])), [sw, sh] = grid(7), [hw, hh] = grid(dense), [dw, dh] = grid(8), F = !!gl.getExtension("EXT_color_buffer_float");
    const base = { uDomain: L.domain, uTall: L.tall, uNode: vec4s(L.nodes.map((p, n) => [...p, L.lake[n], L.level[n]])) }, C = change, go = (n) => (C ? smooth(0, 5, (G.now - C.news[n]) * FRONT) : 1);
    const rivers = { uWay: vec4s(curves.map((q, e) => [q.len, q.gate, q.mouth, shown[e]])), uBrim: vec4s(brims.map((b, e) => [...b, shown[e]])), uEnds: vec4s(EDGES.map((e, i) => [e[0], e[1], ...BANKS[i]])), uPool: vec4s(L.level.map((z, n) => [z - (1 - fill[n].x) * EMPTY, go(n), L.rim[n], 0])), uOld: faces(C ? C.from : flowNow), uNew: faces(flowNow), uFlow: vec4s(EDGES.map((_, e) => [C ? C.from[e] : flowNow[e], flowNow[e], C ? front(C.at[e]) : 1e3, 0])) };
    const coord = target("coord", sw, sh, { count: 2, format: ["RGBA16F", F && gl.getExtension("OES_texture_float_linear") ? "RGBA32F" : "RGBA16F"] }), at = { tex: coord.all[0] }, lands = { tex: coord.all[1] }, height = target("height", hw, hh, { format: F ? "R32F" : "R16F", near: true }), wall = target("wall", hw, hh, { format: "R16F" }), surf = target("surf", hw, hh, { format: "RG16F" }), range = target("range", ...grid(3), { format: "RG16F", near: true }), shade = target("shade", hw, hh, { format: "RGBA8" }), level = target("level", sw, sh);
    const door = gates(f), slid = EDGES.map((_, e) => e).filter((e) => { const d = Math.abs((opened[e] ?? -9) - f[e]); return d > 0.14 || (d > 0.004 && (!change || Math.abs(f[e] - flowNow[e]) < 0.004 || Math.abs(f[e] - change.from[e]) < 0.004)); }); for (const e of slid) opened[e] = f[e]; if (dirty === "all") opened = f.slice(); let ground = null; gateMesh.set("aPlace", door.A); gateMesh.set("aSize", door.B);
    if (dirty || slid.length) {
      ground = dirty === "all" ? lists.allT : some.put(union([...(dirty || []).map((e) => lists.river[e]), ...slid.map((e) => lists.gate[e])]));
      if (dirty) lay(coord, "coord", COORD_FS, { ...base, ...rivers, uCurve: { tex: curveTex }, uTurn: vec4s(curves.map((q) => [...q.turn, 0, 0])), uOpen: L.open }, ground);
      lay(height, "height", HEIGHT_FS, { ...base, ...rivers, uCoord: at, uLand: lands, uHill: vec4s(L.hills), uSign: vec4s(EDGES.map((_, e) => [...sign(e).slice(0, 2), L.tall ? 5.2 : 4.6, L.tall ? 2.4 : 2.2])) }, ground);
      lay(wall, "wall", WALL_FS, { uDomain: L.domain, uHeight: height }, ground);
      use(program("gate", GATE_VS, GATE_FS), base); gl.bindVertexArray(gateMesh.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 12); moved = on = true;
    }
    if (levelOld || ground) {
      const every = levelAll || dirty === "all", wet = every ? [lists.allT] : ground ? [ground, lists.wetT] : [lists.wetT]; levelAll = false;
      lay(level, "level", LEVEL_FS, { ...base, ...rivers, uCoord: at, uLand: lands }, every ? lists.allT : lists.wetT); for (const T of wet) lay(surf, "surf", SURF_FS, { uDomain: L.domain, uHeight: height, uLevel: level }, T); for (const T of wet) lay(range, "range", RANGE_FS, { uDomain: L.domain, uSurf: surf }, T);
      if (ground) lay(shade, "shade", SHADE_FS, { ...base, uHeight: height, uWall: wall, uSun: this.sun() }, ground); settle = Math.max(settle, 40);
    }
    dirty = null; levelOld = false;
    const flow = target("flow", sw, sh), glow = target("glow", sw / 4, sh / 4, { mips: true });
    if (!psi) { psi = pair("psi", sw, sh, { format: F ? "RG32F" : "RG16F", near: true }); lay(psi.a, "guess", GUESS_FS, { ...base, ...rivers, uCoord: at, uLand: lands, uLevel: level }, lists.allT); lay(psi.b, "guess", GUESS_FS, { ...base, ...rivers, uCoord: at, uLand: lands, uLevel: level }, lists.allT); omega = 1; settle = 360; }
    if (settle > 0) {
      const n = G.calm ? settle : Math.min(settle, 9), r2 = 0.9965 ** 2; for (let i = 0; i < n; i++) { lay(psi.b, "psi", PSI_FS, { uDomain: L.domain, uPsi: psi.a, uLevel: level, uWall: wall, uOmega: omega }, lists.wetT); psi.swap(); omega = omega === 1 ? 1 / (1 - r2 / 2) : 1 / (1 - (r2 * omega) / 4); } settle -= n;
      lay(flow, "flow", FLOW_FS, { ...base, uPsi: psi.a, uLevel: level, uWall: wall }, lists.wetT); into(glow); use(program("glow", FULL_VS, GLOW_FS), { uFlow: flow, uTint: c.c1 }); full(); smaller(glow); on = moved = true;
    }
    const first = !drift; if (first) drift = pair("drift", dw, dh); const age = clamp(1 - (idle - 45) / 5), many = G.calm ? (stillAt !== G.step || first ? 90 : 0) : first ? 48 : 1; stillAt = G.step;
    for (let i = 0; i < many; i++) { const d = many > 1 ? 1 / 20 : dt * age; lay(drift.b, "drift", DRIFT_FS, { ...base, uOld: drift.a, uFlow: flow, uDt: d, uWave: Math.min(d, 1 / 60), uNow: G.now + i / 20, uSpeed: SPEED, uTouch: touch }, lists.wetT); drift.swap(); } touch[2] = 0; if (many > 1) G.now += many / 20;
    if (!narrow && !change && settle <= 0 && !dirty) flowing();      // the water has found its way, so the beds that are dry now aren't computed any more
    if (!G.calm && age > 0) on = true;
    /* ---- the picture */
    const cam = camera(), w = Math.round(G.w * G.q), h = Math.round(G.h * G.q), a = target("landA", w, h, { depth: true }), b = target("landB", w, h, { depth: true }), view = { ...base, ...cam, uCell: 1 / dense, uRange: range, uSurf: surf, uShade: shade, uGlow: glow, uSun: this.sun(), uPage: c.page, uSize: [G.W, G.H], uDark: G.dark, uCut: cut.x }, line_ = target("line", ...grid(5), { format: "RG16F" });
    if (line && !this.lined) { this.lined = true; into(line_); use(program("cut", FULL_VS, CUT_FS), { uDomain: L.domain, uTall: L.tall, uNode: base.uNode, uLine: vec4s([line.x]) }); full(); }
    if (moved) land = Math.min(land, 3); if (land < 28 || whole < 28) {
      this.turn = !this.turn; const [now, old] = this.turn ? [a, b] : [b, a], J = HALTON[land % 16].map((x) => (x * G.W) / w), last = lastCam || cam, part = whole >= 28, tiles = part ? land_.shore : land_.ground;
      const n = part ? land : Math.min(land, whole), keep = n / (n + 1), before = { uCam0: last.uCam, uRight0: last.uRight, uUp0: last.uUp, uFwd0: last.uFwd };
      if (part) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, now.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }      // the rest of the land stays as it is
      const spot = below(tiles, w, h, { ...view, uJitter: J });
      into(now); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthFunc(gl.ALWAYS); use(program("land", FULL_VS, LAND_FS), { ...view, uOld: old, uCutLine: line_, uCoord: at, ...before, uCur: c.cur, uOk: c.ok, uJitter: J, uKeep: keep, uPick: picked < 0 ? [-1, 0, 0, 0] : [picked, pick.x, curves[picked].gate + 0.4, curves[picked].mouth], uSpot: spot }); full(); gl.depthFunc(gl.LESS);
      use(program("plate", PLATE_VS, PLATE_FS), { ...view, uJitter: J, uOld: old, uKeep: keep, ...before }); gl.bindVertexArray(gateMesh.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, part ? 2 * busy.length : 12); gl.disable(gl.DEPTH_TEST); this.land = now; land++; if (!part) whole++; on = true;
    } lastCam = cam;
    const main = target("main", w, h, { depth: true }), px = unit() * (w / G.W);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.land.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, main.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const wet = below(land_.water, w, h, { ...view, uJitter: [0, 0] });
    into(main); use(program("water", FULL_VS, WATER_FS), { ...view, uSpot: wet, uLand: this.land, uFlow: flow, uDrift: drift.a, uTile: target("tile", 512, 512), uCoord: at, uBeds: lands, uCutLine: line_, uShallow: c.c1, uDeep: c.c5, uCur: c.cur, uOk: c.ok, uNow: G.now, uSpeed: SPEED, uLod: Math.log2(512 / px) }); full();
    const B = [2, 4, 8].map((k, i) => target(`bloom${i}`, w / k, h / k)); if (G.dark) B.forEach((t, i) => { into(t); use(program("down", FULL_VS, DOWN_FS), { uTex: i ? B[i - 1] : main, uOver: i ? 0 : 0.5 }); full(); });
    into(null); use(program("out", FULL_VS, OUT_FS), { uTex: main, uB1: B[0], uB2: B[1], uB3: B[2], uBloom: G.dark ? 0.5 : 0, uSize: [G.W, G.H], uPage: c.page }); full();
    this.text(cam, f); return on;
  },
  sun() { const v = G.dark ? [0.5, -0.78, 0.52] : [-0.62, -0.5, 0.64], l = Math.hypot(...v); return v.map((x) => x / l); },
  text(cam, f) {
    const T = [], small = G.W < 560, big = small ? 17 : 23, c = G.c, white = G.dark ? c.ink : [1, 1, 1], quiet = G.dark ? c.soft.map((v, i) => mix(v, c.ink[i], 0.35)) : c.soft;
    L.nodes.forEach((p, n) => { const [x, y] = project(cam, [...p, L.level[n] - (1 - fill[n].x) * 3]); T.push({ s: String(n), x, y, size: small ? 24 : 36, weight: 700, color: c.ink.map((v, i) => mix(v, white[i], smooth(0.3, 0.9, fill[n].x))) }); });
    EDGES.forEach((_, e) => {
      const [x, y] = project(cam, sign(e)), lit = f[e] > 0.05;
      T.push({ s: String(Math.round(f[e])), x: x - 1, y, size: big, weight: 700, align: "right", color: lit ? c.cur : quiet, halo: 0.6 }, { s: `/ ${Math.round(shown[e])}`, x: x + 4, y: y + big * 0.06, size: big * 0.74, weight: 500, align: "left", color: quiet, halo: 0.6 });
    });
    Type.put(T);
  },
});
