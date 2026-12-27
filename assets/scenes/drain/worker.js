/* A* search with water. floor.js knows how far everything is, look.js has the light, and this file moves the floor and the water. The picture follows from the step and the time in it. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./floor.js" + VERSION, "./look.js" + VERSION);
const LONG = reach(...T0).d, LINE = Math.hypot(S[0] - T0[0], S[1] - T0[1]), LAST = LONG - SINK * LINE, PUDDLE = 0.55, HALFWAY = 6.4, BORDER = 0.34, EDGE = 0.20;
let bodies = {}, tex = {}, baked = false, age = 99, time = 0, calmness = 0, jump = null, now = null, told = false, drag = false; const goal = spring(T0.slice(), { half: 0.16 });
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); }, comma = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

/* What there is to see in step i after t seconds. level, far: how much water there is and how far it has run. long: how much of the path is lit. come, go: the water at s and at t */
function story(i, t) {
  const o = { sink: 0, level: PUDDLE, far: 99, water: 1, long: 0, come: 1, go: 0 };
  if (i === 0) o.level = PUDDLE * ease(0.1, 1.5, t);
  if (i === 1) { o.level = mix(PUDDLE, HALFWAY, 0.35 * smooth(0, 3.6, t) + 0.65 * clamp(t / 3.6)); }
  if (i === 2) { o.level = mix(HALFWAY, LONG, 0.35 * smooth(0, 3.4, t) + 0.65 * clamp(t / 3.4)); o.go = smooth(3.3, 3.7, t); o.long = (LONG + 0.2) * ease(3.7, 5.0, t); o.come = 1 - smooth(3.6, 4.4, t); }
  if (i === 3) { o.level = LONG; o.water = 1 - smooth(0, 0.9, t); o.long = o.water > 0 ? LONG + 0.2 : 0; o.come = 0; o.go = 1 - smooth(0, 0.6, t); o.sink = ease(0.7, 3.0, t); if (t > 0.9) o.level = -1; }
  if (i >= 4) {
    o.sink = 1; const run = i === 4 ? t : 99; o.level = LAST * (0.10 * smooth(0, 1, run) + 0.90 * smooth(0.9, 3.3, run)) + 1e-4; o.far = 6.35 * (0.25 * smooth(0.1, 1.5, run) + 0.75 * clamp((run - 0.1) / 1.4)) + 0.75 * smooth(1.4, 3.2, run) + (LONG + 0.05 - 7.1) * (0.3 * smooth(3.1, 4.5, run) + 0.7 * clamp((run - 3.1) / 1.4)); o.come = 1 - smooth(4.4, 5.2, run); o.go = smooth(4.4, 4.8, run);
    if (i === 5) o.long = (LONG + 0.2) * ease(0.3, 1.7, t); if (i === 6) { o.long = 99; o.far = 99; }
  } return o;
}
const LASTS = [1.6, 3.7, 5.1, 3.1, 5.3, 1.8, 0.1];
/* From any other step: the water disappears, the floor moves, and the water is back */
function blend(a, b, u) { const x = 1 - smooth(0, 0.35, u), y = smooth(0.62, 1, u), first = u < 0.48; return { ...(first ? a : b), sink: mix(a.sink, b.sink, ease(0.12, 0.88, u)), water: first ? a.water * x : b.water * y, long: first ? (x > 0.02 ? a.long : 0) : b.long, bright: first ? x : y, go: mix(a.go, b.go, u), come: mix(a.come, b.come, u) }; }

/* The camera stands south of the floor. It always shows all of the floor, however it's bent */
const RIM = [-8.34, -4, 0, 4, 8.34].flatMap((x) => [[x, 4.34, EDGE], [x, -4.34, -0.42]]).concat([-2, 2].flatMap((y) => [[-8.34, y, EDGE], [8.34, y, EDGE]]));
function camera(sink, t, jitter = [0, 0]) {
  const up = (mix(58, 50, sink) * Math.PI) / 180, far = 27, a = G.W / G.H, half = 4.6, at = [0, 0, mix(0, -0.55, sink)], eye = [at[0], at[1] - far * Math.cos(up), at[2] + far * Math.sin(up)], o = { eye, at, wide: (half * a) / far, high: half / far, near: 16, far: 40, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) };
  const c = lens(o); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y, z] of RIM) { const p = c.project([x, y, z + height(sink, t, clamp(x, -8, 8), clamp(y, -4, 4))]), u = (2 * p[0]) / G.W - 1, v = 1 - (2 * p[1]) / G.H; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const k = Math.max((x1 - x0) / 2 / 0.955, (y1 - y0) / 2 / 0.925); return lens({ ...o, wide: o.wide * k, high: o.high * k, shift: [-(x0 + x1) / 2 / k, -(y0 + y1) / 2 / k], jitter });
}
/* A wall: the outline at the distance r from its middle line has the same points for each r, so the profile can go up, round the edge and over the top */
function wall(w) {
  const outline = (r) => {
    const L = [], put = (x, y, n) => L.push([x + n[0] * r, y + n[1] * r, n[0], n[1]]), arc = (x, y, a, k, m) => { for (let i = 0; i <= m; i++) { const b = a + (k * i) / m; put(x, y, [Math.cos(b), Math.sin(b)]); } }, go = (P) => {
      for (let i = 0; i + 1 < P.length; i++) {
        const [a, b] = [P[i], P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [d[1], -d[0]], ends = [a, b].map((q, e) => { const o = P[i + (e ? 2 : -1)]; if (!o) return [q[0] + n[0] * r, q[1] + n[1] * r]; const m = Math.hypot(o[0] - q[0], o[1] - q[1]), f = e ? [(o[0] - q[0]) / m, (o[1] - q[1]) / m] : [(q[0] - o[0]) / m, (q[1] - o[1]) / m], g = [f[1], -f[0]], turn = e ? d[0] * f[1] - d[1] * f[0] : f[0] * d[1] - f[1] * d[0]; if (turn > 0) return [q[0] + n[0] * r, q[1] + n[1] * r]; const k = r / (1 + n[0] * g[0] + n[1] * g[1]); return [q[0] + (n[0] + g[0]) * k, q[1] + (n[1] + g[1]) * k]; });
        const m = Math.max(1, Math.round(l / 0.14)); for (let j = 0; j <= m; j++) L.push([mix(ends[0][0], ends[1][0], j / m), mix(ends[0][1], ends[1][1], j / m), ...n]);
        const o = P[i + 2]; if (o) { const m2 = Math.hypot(o[0] - b[0], o[1] - b[1]), f = [(o[0] - b[0]) / m2, (o[1] - b[1]) / m2], turn = Math.atan2(d[0] * f[1] - d[1] * f[0], d[0] * f[0] + d[1] * f[1]); if (turn > 0) arc(b[0], b[1], Math.atan2(n[1], n[0]), turn, 6); } else if (Math.abs(b[1]) > 3.9) { for (let j = 0; j <= 14; j++) L.push([b[0] + n[0] * r * (1 - j / 7), b[1] + n[1] * r * (1 - j / 7), ...d]); } else arc(b[0], b[1], Math.atan2(n[1], n[0]), Math.PI, 14);
      } }; go(w); go(w.slice().reverse()); L.push(L[0]); return L;
  };
  const b = 0.055, rows = [[THICK, -0.03, 1, 0], [THICK, HIGH - b, 1, 0], ...Array.from({ length: 5 }, (_, i) => { const a = ((i + 1) / 5) * (Math.PI / 2); return [THICK - b * (1 - Math.cos(a)), HIGH - b + b * Math.sin(a), Math.cos(a), Math.sin(a)]; }), [0.001, HIGH, 0, 1]];
  return sweep(rows.map(([r, h, c, s]) => outline(r).map(([x, y, nx, ny]) => [x, y, h, nx * c, ny * c, s])));
}
/* The edge of the floor, all the way round */
function rim() {
  const r0 = 0.18, b = 0.05, loop = (o) => { const L = [], r = r0 + o; [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], k) => { const c = [sx * (8 - r0), sy * (4 - r0)], a = (k * Math.PI) / 2; for (let i = 0; i <= 8; i++) { const t = a + (i / 8) * (Math.PI / 2); L.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t), Math.cos(t), Math.sin(t)]); } const e = L[L.length - 1], n = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)], long = k % 2 ? 2 * (4 - r0) : 2 * (8 - r0), d = [-n[1], n[0]], m = Math.round(long / 0.2); for (let i = 1; i < m; i++) L.push([e[0] + d[0] * long * (i / m), e[1] + d[1] * long * (i / m), ...n]); }); L.push(L[0]); return L; };
  const rows = [[0, -0.03, -1, 0], [0, EDGE - b, -1, 0], ...[1, 2, 3, 4].map((i) => { const a = (i / 4) * (Math.PI / 2); return [b * (1 - Math.cos(a)), EDGE - b + b * Math.sin(a), -Math.cos(a), Math.sin(a)]; }), ...[4, 3, 2, 1, 0].map((i) => { const a = (i / 4) * (Math.PI / 2); return [BORDER - b * (1 - Math.cos(a)), EDGE - b + b * Math.sin(a), Math.cos(a), Math.sin(a)]; }), [BORDER, -0.42, 1, 0]];
  return sweep(rows.map(([o, h, c, s]) => loop(o).map(([x, y, nx, ny]) => [x, y, h, nx * c, ny * c, s])).reverse());
}
function sweep(R) { const P = [], N = [], I = [], n = R[0].length; R.forEach((L) => L.forEach((q) => { P.push(q[0], q[1], q[2]); N.push(q[3], q[4], q[5]); })); for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j; I.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); } return { P: new Float32Array(P), N: new Float32Array(N), I: P.length / 3 > 65000 ? new Uint32Array(I) : new Uint16Array(I) }; }

function build() {
  Kit.start(); baked = false; const nx = 200, ny = 100, P = new Float32Array((nx + 1) * (ny + 1) * 2), I = new Uint16Array(nx * ny * 6); let k = 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { P[2 * (j * (nx + 1) + i)] = -8 + (16 * i) / nx; P[2 * (j * (nx + 1) + i) + 1] = -4 + (8 * j) / ny; } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; for (const v of [a, a + 1, b + 1, a, b + 1, b]) I[k++] = v; }
  bodies.floor = mesh({ aPos: { at: 0, data: P, size: 2 } }, I); bodies.walls = body(join([...WALLS.map(wall), rim()]));
  /* for each tile: how far it is from s, how light its glass is, and how it's tilted */
  const R = random(7), D = new Float32Array(NX * NY * 4); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = LEFT + (i + 0.5) * TILE, y = LOW + (j + 0.5) * TILE; let q = [x, y]; if (inWall(x, y)) { let best = 9; for (let a = 0; a < 16; a++) for (let r = 0.03; r < 0.4; r += 0.03) { const u = x + r * Math.cos(a * 0.3927), v = y + r * Math.sin(a * 0.3927); if (r < best && !inWall(u, v)) { best = r; q = [u, v]; } } } D.set([reach(...q).d, R() * 0.6 + R() * 0.4, R() * 2 - 1, R() * 2 - 1], 4 * (j * NX + i)); }
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NX, NY, 0, gl.RGBA, gl.FLOAT, D); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); tex.tiles = { tex: t };
}
function bake() {
  const bars = { uBar: vec4s(BARS), uThick: THICK, uMoonDir: MOONLIGHT }; tex.field = target("field", 1024, 512, { format: "RGBA32F" }); into(tex.field); use(program("field", FULL_VS, FIELD_FS), { ...bars, uCorner: vec4s(Array.from({ length: 80 }, (_, i) => (CORNERS[i] && FAR.D[i] < 1e8 ? [...CORNERS[i], FAR.D[i], 0] : [0, 0, 1e7, 0]))), uS: S }); gl.uniform1i(program("field").u.uCorners, CORNERS.length); full();
  tex.plan = target("plan", 1024, 512, { format: "RGBA8" }); into(tex.plan); use(program("plan", FULL_VS, PLAN_FS), bars); full(); tex.waves = target("waves", 512, 512, { format: "RGBA8", mips: true, wrap: true }); into(tex.waves); use(program("waves", FULL_VS, WAVE_FS)); full(); smaller(tex.waves); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) { gl.bindTexture(gl.TEXTURE_2D, tex.waves.tex); gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8); } baked = true;
}
/* This distance from t keeps its height when the floor sinks, so most of the floor goes down and only the far end comes up a little */
const MIDDLE = (t) => Math.hypot(t[0], t[1], 1) + 2.0;
const height = (sink, t, x, y) => sink * SLOPE * (Math.hypot(x - t[0], y - t[1], Math.sqrt(SOFT)) - MIDDLE(t));

Scene({
  build, longest: 0.12,
  size() { Kit.moved(); },
  step(i, instant) {
    instant = instant || G.calm; const before = this.at; this.at = i; told = false; drag = false; Kit.moved(); if (i !== 6) goal.to = T0.slice(); if (instant) { jump = null; age = 99; goal.set(T0.slice()); now = story(i, 99); return; }
    if (before !== undefined && i === before + 1 && !jump) { age = 0; return; } jump = { from: now || story(i, 99), t: 0 }; age = 99;
  },
  pointer(p) {
    if (G.step !== 6) return; const down = p.down || p.click; if (!down) { drag = false; return; } if (!p.on && !p.click) return; const c = camera(1, goal.x); let q = c.ground(p.x, p.y, 0); for (let k = 0; k < 12; k++) q = c.ground(p.x, p.y, height(1, goal.x, q[0], q[1])); if (!drag && (Math.abs(q[0]) > 8.4 || Math.abs(q[1]) > 4.4)) return; drag = true; goal.to = place(q[0], q[1]); told = false; if (G.calm) goal.set(goal.to); Kit.moved();
  },
  draw(dt) {
    let on = false; if (age < LASTS[G.step] + 0.4) { age += dt; on = true; } if (goal.go(dt)) on = true; let s = story(G.step, age); if (jump) { jump.t += dt / 1.5; on = true; if (jump.t >= 1) jump = null; else s = blend(jump.from, s, jump.t); } if (!jump || jump.t >= 1) now = s; const t = goal.x, free2 = G.step === 6;
    const r = reach(...t), line = Math.hypot(S[0] - t[0], S[1] - t[1]); if (free2 && !jump) s.level = r.d - SINK * line + 1e-4;
    if (free2 && !on && !told && Math.hypot(t[0] - T0[0], t[1] - T0[1]) > 0.02) { told = true; postMessage({ type: "say", text: `Only ${comma(count(t, SINK))} tiles are wet, and on the flat floor it would be ${comma(count(t, 0))}. Try another place.` }); }
    /* the waves calm down when nothing flows any more */
    const flows = on ? 1 : 0; calmness = G.calm ? 0 : clamp(calmness + (flows ? dt / 0.4 : -dt / 1.6)); if (calmness > 0 && !flows) on = true; time += dt * (0.25 + 0.75 * calmness) * (on ? 1 : 0); if (on) Kit.moved(); if (!baked) bake();
    const c = camera(s.sink, t, Kit.jitter), way2 = way(...t), bright = s.bright ?? 1, base = { ...c.set, uT: t, uSink: s.sink, uFall: SINK, uMid: MIDDLE(t), uField: tex.field, uTiles: tex.tiles, uLevel: s.level, uFar: s.far, uWay: line, uDeep: [0.004, 0.112, 0.246], uFront: [0.15, 0.90, 1.16], uPlan: tex.plan, uWaves: tex.waves, uMoonDir: MOONLIGHT, uMoon: [0.075, 0.150, 0.235], uSky: [0.0065, 0.0165, 0.032], uGoal: V.mul(V.mix(G.c.ok, [0.05, 1, 0.45], 0.4), 0.9), uLine: V.mul([0.74, 1.0, 0.98], 1.3), uShown: bright, uPath: vec4s(Array.from({ length: 16 }, (_, i) => [...(way2[i] || way2[way2.length - 1]), 0, 0])), uLong: s.long, uTime: time, uCalm: calmness, uWater: s.water, uIn: s.come * (0.35 + 0.65 * calmness), uOut: s.go, uS: S };
    Kit.begin(); gl.clearColor(...G.c.page, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.depthFunc(gl.LEQUAL); const p = use(program("floor", FLOOR_VS, FLOOR_FS), base); gl.uniform1i(p.u.uPoints, Math.min(16, way2.length)); bodies.floor.draw(); use(program("wall", WALL_VS, WALL_FS), base); bodies.walls.draw();
    Kit.open(); const more = Kit.show({ glow: 0.075, rim: 60, wide: 1.0 }); this.text(c, s, t); return on || more;
  },
  text(c, s, t) { const k = clamp(G.W / 1280, 0.85, 1.12), put = (n, [x, y], dx, dy) => { const p = c.project([x + dx, y + dy, height(s.sink, t, x, y) + 0.15]); return { s: n, x: p[0], y: p[1], size: Math.round(34 * k), weight: 700, color: [1, 1, 1], halo: 0.95 }; }; Type.put([put("s", S, -0.02, 0.66), put("t", t, 0, 0.80)]); },
});
