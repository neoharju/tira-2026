/* The bodies of the scene, made once: the stone of the canal and of the locks, the snow on its edges, one leaf of a gate, one boat, and the shapes of the
   letters. The kinds tell the shaders what a surface is made of. */
"use strict";
const DEEP = -2.6, LEAF = (INNER + 0.1) / Math.cos(0.33), CLOSED = 0.33, RISE = 0.22;      // CLOSED: the angle of a closed leaf, so that both meet in a flat V against the higher water
const BODIES = [[GATES[0] - 1.7, GATES[1] + 2.5], [GATES[2] - 1.7, GATES[4] + 2.5]], SPLAY = 1.15, NOTCH = [0.14, 2.12, 0.24];
/* The big stones behind the locks. Each carries a number: left, right, lower edge, upper edge */
const BLOCKS = [[GATES[0] - 1.45, GATES[1] + 1.45, 1.25, 3.3], [GATES[2] - 1.45, GATES[3], 2.15, 4.2], [GATES[3], GATES[4] + 1.45, 3.05, 5.1]], THICK = 1.35;
const breadth = (x) => { let d = 1e3; for (const [a, b] of BODIES) d = Math.min(d, Math.max(a - x, x - b, 0)); return mix(INNER, OUTER, clamp(d / SPLAY)); };
const BREADTH = `const vec4 BODY = vec4(${BODIES.flat().map((v) => v.toFixed(3)).join(", ")});
float breadth(float x) { float d = min(max(max(BODY.x - x, x - BODY.y), 0.), max(max(BODY.z - x, x - BODY.w), 0.)); return mix(${INNER.toFixed(3)}, ${OUTER.toFixed(3)}, clamp(d / ${SPLAY.toFixed(3)}, 0., 1.)); }`;
/* The height of the quay. It climbs on a short ramp in front of each gate */
const QUAY = { "-1": [[GATES[2] - 1.6, 1.1], [GATES[2] - 0.1, 2.0], [GATES[3] - 1.6, 2.0], [GATES[3] - 0.1, 2.9]], 1: [[GATES[1], 1.1], [GATES[1] + 1.45, 1.5], [GATES[2] - 1.45, 1.5], [GATES[2] - 0.1, 2.0], [GATES[3] - 1.6, 2.0], [GATES[3] - 0.1, 2.9], [GATES[4], 2.9], [GATES[4] + 1.45, 3.3]] };
const groundOf = (side, x) => { const Q = QUAY[side]; if (x <= Q[0][0]) return Q[0][1]; for (let i = 1; i < Q.length; i++) if (x < Q[i][0]) return mix(Q[i - 1][1], Q[i][1], (x - Q[i - 1][0]) / (Q[i][0] - Q[i - 1][0])); return Q[Q.length - 1][1]; };

/* ------------------------------------------------------------------ pieces */
const noise1 = (seed) => { const r = random(seed), v = Array.from({ length: 256 }, r); return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return mix(v[i & 255], v[(i + 1) & 255], u); }; };
/* A sheet of points f(u, v) with smooth normals */
function sheet(nu, nv, f, k = 0) {
  const G = [], P = [], N = [], S = [], I = []; for (let i = 0; i <= nu; i++) { G.push([]); for (let j = 0; j <= nv; j++) G[i].push(f(i / nu, j / nv)); }
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    let n = V.cross(V.sub(G[Math.min(i + 1, nu)][j], G[Math.max(i - 1, 0)][j]), V.sub(G[i][Math.min(j + 1, nv)], G[i][Math.max(j - 1, 0)])); if (V.len(n) < 1e-9) n = [0, 0, 1]; P.push(...G[i][j]); N.push(...V.unit(n)); S.push(i / nu, j / nv);
    if (i && j) { const a = (i - 1) * (nv + 1) + j - 1, b = a + nv + 1; I.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  return { P: new Float32Array(P), N: new Float32Array(N), S: new Float32Array(S), I: P.length / 3 > 65000 ? new Uint32Array(I) : new Uint16Array(I), k };
}
/* Flat pieces with four corners: their normal, their own coordinates and their kind */
class Slabs {
  constructor() { this.P = []; this.N = []; this.S = []; this.K = []; this.I = []; }
  put(corners, n, uv, k) { const a = this.P.length / 3; corners.forEach((c, i) => { this.P.push(...c); this.N.push(...n); this.S.push(...uv[i]); this.K.push(k); }); this.I.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  /* A wall over the line from p to q. It looks to the side of n */
  wall(p, q, z0, zp, zq, k, along = 0) { const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d); if (l < 1e-4) return along; const n = [d[1] / l, -d[0] / l, 0]; this.put([[...p, z0], [...q, z0], [...q, zq], [...p, zp]], n, [[along, z0], [along + l, z0], [along + l, zq], [along, zp]], k); return along + l; }
  mesh() { return body({ P: new Float32Array(this.P), N: new Float32Array(this.N), S: new Float32Array(this.S), K: new Float32Array(this.K), I: new Uint32Array(this.I) }); }
}

/* ------------------------------------------------------------------ the stone */
/* The edge of the water on one side, from left to right, with a recess for each open leaf */
function edgeLine() {
  const L = [[-40, OUTER]], [a, w, d] = NOTCH; for (const [n, [x0, x1]] of BODIES.entries()) {
    L.push([x0 - SPLAY, OUTER], [x0, INNER]); for (const g of n ? GATES.slice(2) : GATES.slice(0, 2)) L.push([g - a, INNER], [g - a, INNER + d], [g + w, INNER + d], [g + w, INNER]); L.push([x1, INNER], [x1 + SPLAY, OUTER]);
  }
  L.push([SECOND + 42, OUTER]); const cut = [...new Set([...QUAY[-1], ...QUAY[1], ...BLOCKS.flatMap((b) => [[b[0]], [b[1]]])].map((q) => q[0]))].sort((a, b) => a - b), out = [];
  for (let i = 0; i < L.length; i++) { out.push(L[i]); const b = L[i + 1]; if (b) for (const c of cut) if (c > L[i][0] + 1e-3 && c < b[0] - 1e-3) { const u = (c - L[i][0]) / (b[0] - L[i][0]); out.push([c, mix(L[i][1], b[1], u)]); } } return out;
}
/* kinds: 0 wall, 1 the stones along the edge, 2 upper side of a big stone, 3 its other sides, 10 + n: the front of the big stone n. Snow lies on the ground, see snows() */
function stones() {
  const s = new Slabs(), L = edgeLine();
  for (const side of [1, -1]) {
    let along = 0; for (let i = 0; i + 1 < L.length; i++) {
      const p = [L[i][0], side * L[i][1]], q = [L[i + 1][0], side * L[i + 1][1]], x = (p[0] + q[0]) / 2, zp = groundOf(side, p[0]), zq = groundOf(side, q[0]), wide = 1.0; let a = zp, c = zq; if (side > 0) for (const b of BLOCKS) if (x > b[0] && x < b[1]) { a = Math.max(a, b[2]); c = Math.max(c, b[2]); }
      along = side > 0 ? s.wall(p, q, DEEP, a, c, 0, along) : s.wall(q, p, DEEP, c, a, 0, along); if (q[0] - p[0] < 1e-3) continue;
      s.put([[...p, zp], [...q, zq], [q[0], q[1] + side * wide, zq - 0.35], [p[0], p[1] + side * wide, zp - 0.35]], [0, 0, 1], [[p[0], 0], [q[0], 0], [q[0], wide], [p[0], wide]], 1);
    }
  }
  BLOCKS.forEach(([x0, x1, z0, z1], n) => {
    const y0 = INNER, y1 = INNER + THICK; s.put([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 10 + n);
    const low = z0 - 1.2; s.put([[x0, y1, low], [x0, y0, low], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0], [[0, low], [THICK, low], [THICK, z1], [0, z1]], 3); s.put([[x1, y0, low], [x1, y1, low], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], [[0, low], [THICK, low], [THICK, z1], [0, z1]], 3);
    s.put([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, 0], [x1, 0], [x1, THICK], [x0, THICK]], 2);
  });
  return s.mesh();
}

/* ------------------------------------------------------------------ the snow */
/* It covers the ground in one piece, from a soft lip on the stones of the edge up to the dark. Where the ground climbs, the snow makes a slope of it. */
const noise2 = (seed) => { const r = random(seed), v = Array.from({ length: 4096 }, r), at = (i, j) => v[((j & 63) << 6) | (i & 63)]; return (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); }; };
function snows() {
  const L = edgeLine(), X = [], parts = [], lips = [], caps = [], rows = [0, 0.006, 0.02, 0.045, 0.08, 0.14, 0.25, 0.37, 0.55, 0.8, 1.15, 1.7, 2.5, 3.6, 5.2, 7.5, 11, 17], circle = (u) => Math.sqrt(Math.max(0, 1 - (1 - clamp(u)) ** 2));
  const edge = (x) => { for (let i = 0; i + 1 < L.length; i++) if (x >= L[i][0] && x < L[i + 1][0]) return mix(L[i][1], L[i + 1][1], (x - L[i][0]) / (L[i + 1][0] - L[i][0])); return OUTER; };
  for (const [a, b, d] of [[-24, 18, 0.10], [18, SECOND - 22, 1], [SECOND - 22, SECOND + 24, 0.10]]) for (let x = a; x < b; x += d) X.push(x); for (const [x] of L) if (x > -24 && x < SECOND + 24) X.push(x - 0.006, x + 0.006); X.sort((p, q) => p - q);
  /* calm(x): the edge without its small recesses */
  const T = []; for (let x = -30; x < SECOND + 32; x += 0.05) { let q = 0; for (let k = -30; k <= 30; k++) q += edge(x + k * 0.04); T.push(q / 61); } const calm = (x) => { const u = clamp((x + 30) / 0.05, 0, T.length - 2), i = Math.floor(u); return mix(T[i], T[i + 1], u - i); };
  for (const side of [1, -1]) {
    const U = []; for (let x = -30; x < SECOND + 32; x += 0.05) { let q = 0; for (let k = -30; k <= 30; k++) q += groundOf(side, x + k * 0.09); U.push(q / 61); } const hill = (x) => { const u = clamp((x + 30) / 0.05, 0, U.length - 2), i = Math.floor(u); return mix(U[i], U[i + 1], u - i); };
    const n1 = noise1(side + 31), n2 = noise1(side + 57), n3 = noise1(side + 83), n4 = noise2(side + 13), n5 = noise2(side + 29);
    /* height(x, y): the height of the snow. back: so far from the edge it begins */
    const back = (x) => 0.015 + 0.30 * n1(x * 0.62 + 90) ** 2 + 0.07 * n2(x * 2.4 + 90), height = (x, y) => {
      const e = y - edge(x) - back(x), d = Math.max(0, y - calm(x)), top = groundOf(side, x), H = 0.075 + 0.085 * n3(x * 0.8 + 70); let z = mix(top, hill(x), smooth(0.15, 1.6, e)) + H * circle(e / 0.07) + smooth(0.2, 2.8, d) * (0.42 * (n4(x * 0.33 + 40, d * 0.45) - 0.42) + 0.10 * (n5(x * 1.1 + 40, d * 1.3) - 0.5));
      if (side > 0) for (const [x0, x1, , z1] of BLOCKS) { const q = Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(INNER - y, y - INNER - THICK, 0)); z += Math.min(0.55, z1 - top) * Math.exp(-q / 0.42) * smooth(0.0, 0.5, e); } return e <= 0 ? top - 0.03 : z; };
    const m = sheet(X.length - 1, rows.length - 1, (u, v) => { const x = X[Math.round(u * (X.length - 1))], e = rows[Math.round(v * (rows.length - 1))], y = edge(x) + back(x) + e; return [x, side * y, height(x, y)]; });
    /* All normals look up. Behind the lip they come from the height itself, so nothing of the grid shows. */
    for (let i = 0; i < m.P.length; i += 3) { const x = m.P[i], y = side * m.P[i + 1], e = rows[(i / 3) % rows.length], w = smooth(0.09, 0.30, e), h = 0.02 + 0.08 * smooth(0.2, 1.0, e), q = m.N[i + 2] < 0 ? -1 : 1, n0 = [m.N[i] * q, m.N[i + 1] * q, m.N[i + 2] * q], n1 = w > 0 ? V.unit([(height(x - h, y) - height(x + h, y)) / (2 * h), (side * (height(x, y - h) - height(x, y + h))) / (2 * h), 1]) : n0; m.N.set(V.unit(n0.map((v, k) => mix(v, n1[k], w))), i); }
    parts.push(m); const near = 7, n = rows.length, I = []; for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j < near; j++) { const a = i * n + j, b = a + n; I.push(a, b, b + 1, a, b + 1, a + 1); } lips.push({ ...m, I: new Uint32Array(I) });      // lips: only the strip along the water, for the mirror
  }
  BLOCKS.forEach(([x0, x1, , z1], n) => {      // and a thick cap on each big stone
    const a = noise1(n + 111), b = noise1(n + 131), c = noise2(n + 151), y0 = INNER, y1 = INNER + THICK, l = n === 2 ? x0 + 0.02 : x0; caps.push(sheet(Math.round((x1 - x0) / 0.075), 22, (u, v) => {
      const ex = 0.5 - Math.abs(u - 0.5), x = mix(l - 0.03, x1 + 0.03, u), front = 0.035 + 0.10 * a(x * 0.9 + 20) - 0.17 * smooth(0.55, 0.9, b(x * 0.45 + 60)), y = mix(y0 - front, y1 + 0.04, v < 0.5 ? 4 * v * v * v : 1 - 4 * (1 - v) ** 3), e = Math.min(ex * (x1 - l + 0.06), y - y0 + front, y1 + 0.04 - y);
      return [x, y, z1 - 0.015 + (0.13 + 0.10 * a(x * 0.55 + 5) + 0.06 * (c(x * 1.2 + 9, y * 1.6) - 0.5)) * circle(e / 0.075)];
    }));
  });
  return { snow: body(join([...parts, ...caps])), lips: body(join([...lips, ...caps])) };
}

/* ------------------------------------------------------------------ a leaf of a gate */
/* From the hinge along x, z = 0 is its upper edge, and -y is the side of the lower water: there one sees the frame, on the other side only the smooth plate.
   kinds: 0 plate, 1 frame, 2 the foot bridge on top, 3 its rail, 4 the snow on the bridge */
function leaf() {
  const L = LEAF, parts = [], add = (c, s, k, r = 0.016) => parts.push({ ...box(c, s, r, 1), k }), low = -3.4, pipe = (a, b, r, k) => parts.push({ ...tube([a, V.mix(a, b, 0.5), b], r, 8), k });
  add([L / 2, 0.055, low / 2 - 0.02], [L / 2 - 0.04, 0.020, -low / 2 - 0.03], 0, 0.008);
  add([0.09, 0, low / 2], [0.09, 0.135, -low / 2], 1, 0.07); add([L - 0.07, -0.01, low / 2], [0.07, 0.125, -low / 2], 1, 0.035);
  for (const [i, z] of [-0.075, -0.50, -0.96, -1.44, -1.94, -2.46, -3.0].entries()) { add([L / 2, -0.052, z], [L / 2 - 0.08, 0.090, i ? 0.026 : 0.050], 1, 0.012); add([L / 2, -0.140, z], [L / 2 - 0.08, 0.012, i ? 0.066 : 0.075], 1, 0.008); }      // each beam has the form of an I
  for (const u of [0.27, 0.5, 0.73]) add([L * u, -0.045, low / 2], [0.020, 0.075, -low / 2 - 0.03], 1, 0.010);
  add([L / 2, -0.045, 0.026], [L / 2 - 0.02, 0.185, 0.016], 2, 0.007);
  add([L / 2, -0.030, 0.052], [L / 2 - 0.05, 0.150, 0.020], 4, 0.018);
  const y = -0.205, x0 = 0.10, x1 = L - 0.07, high = 0.40; for (let i = 0; i <= 4; i++) { const x = mix(x0, x1, i / 4); pipe([x, y, 0.02], [x, y, high], 0.0125, 3); } for (const z of [high, high * 0.52]) pipe([x0, y, z], [x1, y, z], z === high ? 0.0155 : 0.0095, 3); return body(join(parts));
}

/* ------------------------------------------------------------------ a boat */
const hullWide = (s) => BEAM * (0.84 + 0.16 * smooth(0, 0.34, s)) * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (s - 0.40) / 0.60), 2.1)), 0.80), sheer = (s) => 0.36 + 0.03 * (1 - s) + 0.16 * smooth(0.30, 1, s) ** 1.3;
const HULL_GLSL = `float hullWide(float s) { return ${BEAM.toFixed(3)} * (.84 + .16 * smoothstep(0., .34, s)) * pow(max(0., 1. - pow(max(0., (s - .40) / .60), 2.1)), .80); }
float sheer(float s) { return .36 + .03 * (1. - s) + .16 * pow(smoothstep(.30, 1., s), 1.3); }`;
const DRAFT = 0.34, CABIN = { x: -0.72, a: 1.02, b: 0.435, z: 0.335, high: 0.36 }, BAR = [0.05, 0, 0.665];      // BAR: the bar of light under the front edge of the roof
/* kinds: 0 hull, 1 deck, 2 pale metal, 3 glass, 4 roof, 5 dark metal, 6 the bar of light, 7 the snow on the roof, 8 the hatch */
function vessel() {
  const parts = [], X = (s) => (s - 0.5) * HULL, side = (s, a) => hullWide(s) * Math.pow(a, 0.26) * (0.94 + 0.06 * a), up = (s, a) => mix(-DRAFT, sheer(s), Math.pow(a, 0.92)), rake = (s, a) => 0.07 * (a - 0.55) * smooth(0.72, 1, s);
  parts.push(sheet(64, 26, (u, v) => { const s = u ** 0.9, w = 2 * v - 1, a = Math.abs(w); return [X(s) + rake(s, a), Math.sign(w) * side(s, a), up(s, a)]; }, 0));
  parts.push(sheet(8, 12, (u, v) => [X(0), (2 * v - 1) * side(0, u), up(0, u)], 0));
  parts.push(sheet(56, 10, (u, v) => { const s = mix(0.012, 0.982, u), w = Math.max(0.003, hullWide(s) - 0.030), y = 2 * v - 1; return [X(s) + rake(s, 1), y * w, sheer(s) - 0.050 + 0.014 * (1 - y * y)]; }, 1));
  const R = [[0.006, -0.050], [0.020, -0.028], [0.020, 0.004], [0.010, 0.014], [-0.022, 0.014], [-0.032, 0.004], [-0.034, -0.055]];
  for (const q of [-1, 1]) parts.push(sheet(64, 6, (u, v) => { const s = u ** 0.9, w = hullWide(s), P = R[Math.round(v * 6)]; return [X(s) + rake(s, 1) + P[0] * smooth(0.9, 1, s), q * Math.max(0, w + P[0]), sheer(s) + P[1]]; }, 2));
  parts.push(sheet(12, 6, (u, v) => { const P = R[Math.round(v * 6)]; return [X(0) - P[0], (2 * u - 1) * hullWide(0), sheer(0) + P[1]]; }, 2));
  /* The cabin: a band of windows that leans back in front, and a thin flat roof that stands out over it */
  const N = 9, ring = (u, a, b, z, lean, back) => {
    const k = Math.round(u * 4 * (N + 1)) % (4 * (N + 1)), q = Math.floor(k / (N + 1)), j = k % (N + 1), front = q === 0 || q === 3, r = Math.min(front ? 0.27 : 0.13, a * 0.98, b * 0.98), t = (q + j / N) * (Math.PI / 2), sx = front ? 1 : -1, sy = q < 2 ? 1 : -1, x = sx * (a - r) + r * Math.cos(t), y = sy * (b - r) + r * Math.sin(t), nose = clamp((x / a) * 0.5 + 0.5);
    return [CABIN.x + x - lean * smooth(0.45, 1, nose) + back * smooth(0.3, 0, nose), y * (1 - 0.13 * nose * nose), CABIN.z + z]; };
  const { a, b, high: H } = CABIN, loft = (rows, k) => parts.push(sheet(4 * (N + 1), rows.length - 1, (u, v) => ring(u, ...rows[Math.round(v * (rows.length - 1))]), k));
  loft([[a, b, -0.02, 0, 0], [a, b, 0.050, 0.02, 0], [a - 0.014, b - 0.014, 0.058, 0.02, 0]], 5); loft([[a - 0.016, b - 0.016, 0.052, 0.03, 0.02], [a - 0.04, b - 0.040, H - 0.028, 0.39, 0.09]], 3);
  loft([[a - 0.04, b - 0.045, H - 0.034, 0.35, 0.05], [a + 0.010, b + 0.004, H - 0.030, 0.29, 0.0], [a + 0.018, b + 0.012, H - 0.020, 0.285, 0.0], [a + 0.012, b + 0.006, H - 0.008, 0.29, 0.0], [a - 0.02, b - 0.026, H, 0.305, 0.0]], 5); loft([[a - 0.02, b - 0.026, H, 0.305, 0.0], [a * 0.74, b * 0.72, H + 0.014, 0.235, 0.0], [a * 0.38, b * 0.38, H + 0.022, 0.118, 0.0], [0.004, 0.004, H + 0.024, 0, 0]], 4);
  /* Old snow on the roof. Its edge is uneven, because some of it has slid off */
  const n1 = noise1(41), n2 = noise1(43), n3 = noise2(47), x0 = CABIN.x - a, x1 = CABIN.x + a - 0.29, corner = (d, r) => (d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) : 0);
  parts.push(sheet(84, 26, (u, v) => {
    const l = x0 + 0.030, r = x1 - 0.075, x = mix(l, r, u < 0.5 ? 0.5 * (2 * u) ** 1.6 : 1 - 0.5 * (2 - 2 * u) ** 1.6), nose = clamp(((x - CABIN.x) / a) * 0.5 + 0.5), wide = (q) => (b - 0.012) * (1 - 0.13 * nose * nose) - corner(x - l, 0.15) - corner(r - x, 0.30) - 0.012 - 0.085 * smooth(0.42, 0.95, n1(x * 1.9 + q * 37 + 60)) - 0.018 * n2(x * 7.0 + q * 31 + 60), lo = -wide(0), hi = wide(1), y = mix(lo, hi, v < 0.5 ? 0.5 * (2 * v) ** 2.4 : 1 - 0.5 * (2 - 2 * v) ** 2.4), e = Math.max(0, Math.min(y - lo, hi - y, (x - l) * 1.4, (r - x) * 1.4)), lid = CABIN.z + H + 0.024 * (1 - Math.max(Math.abs(x - CABIN.x) / a, Math.abs(y) / b) ** 2);
    return [x, y, lid - 0.004 + (0.050 + 0.026 * n1(x * 1.3 + 9) + 0.030 * (n3(x * 3.1 + 20, y * 4.3 + 20) - 0.5)) * Math.sqrt(Math.max(0, 1 - (1 - clamp(e / 0.075)) ** 2))]; }, 7));
  /* The small things: a hatch, bollards, and a low rail at the bow and at the stern */
  const put = (m, k) => parts.push({ ...m, S: new Float32Array((m.P.length / 3) * 2), k }), pipe = (P, r) => put(tube(P, r, 7), 2), deck = (x) => sheer(x / HULL + 0.5) - 0.045; put(box([BAR[0] - 0.045, 0, BAR[2] - 0.012], [0.006, 0.17, 0.006], 0.004, 1), 6);
  put(box([0.53, 0, deck(0.53) + 0.010], [0.100, 0.125, 0.022], 0.014, 2), 8); put(box([0.53, 0, deck(0.53) + 0.030], [0.074, 0.098, 0.009], 0.007, 2), 5);
  for (const [x, y] of [[1.80, 0], [-2.03, 0.44], [-2.03, -0.44]]) { put(box([x, y, deck(x) + 0.045], [0.020, 0.020, 0.050], 0.016, 2), 2); put(box([x, y, deck(x) + 0.082], [0.014, 0.055, 0.012], 0.010, 2), 2); }
  const at = (s, q, h) => [X(s) + rake(s, 1), q * Math.max(0, hullWide(s) - 0.045), sheer(s) + h], bow = [], back = (y, h) => [X(0) + 0.045, y, sheer(0) + h], high = 0.215;
  for (let i = 0; i <= 28; i++) { const u = i / 14 - 1, s = 0.985 - 0.165 * Math.abs(u) ** 1.5; bow.push(at(s, Math.sign(u) || 1, high * smooth(1.0, 0.80, Math.abs(u)))); } pipe(bow, 0.0115); for (const s of [0.865, 0.93, 0.975]) for (const q of [-1, 1]) pipe([at(s, q, 0), at(s, q, high / 2), at(s, q, high)], 0.0085);
  const w = hullWide(0) - 0.05, tail = [[X(0) + 0.36, -w - 0.01, sheer(0.08)], [X(0) + 0.33, -w - 0.01, sheer(0.08) + high * 0.8], [X(0) + 0.22, -w, sheer(0.05) + high], ...[-0.98, -0.5, 0, 0.5, 0.98].map((k) => back(k * w, high)), [X(0) + 0.22, w, sheer(0.05) + high], [X(0) + 0.33, w + 0.01, sheer(0.08) + high * 0.8], [X(0) + 0.36, w + 0.01, sheer(0.08)]]; pipe(tail, 0.0115); for (const k of [-0.96, -0.33, 0.33, 0.96]) pipe([back(k * w, 0), back(k * w, high / 2), back(k * w, high)], 0.0085);
  return body(join(parts));
}

/* ------------------------------------------------------------------ letters */
/* For each letter a field with the distance to its outline, in heights of a letter. So a letter is sharp in every size, and its light knows how far away the letter is */
const LETTERS = "012567ABCDE", CELL = 192, CAP = 84;
function letters() {
  const n = LETTERS.length, c = new OffscreenCanvas(CELL * n, CELL), x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; let px = 118; x.font = `700 ${px}px Geist, system-ui, sans-serif`; px *= CAP / x.measureText("5").actualBoundingBoxAscent; x.font = `700 ${px}px Geist, system-ui, sans-serif`;
  [...LETTERS].forEach((s, i) => { const m = x.measureText(s), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft; x.fillText(s, i * CELL + CELL / 2 - w / 2 + m.actualBoundingBoxLeft, CELL / 2 + CAP / 2); });
  const D = x.getImageData(0, 0, CELL * n, CELL).data, out = new Float32Array(CELL * CELL * n), F = new Float64Array(CELL), Z = new Float64Array(CELL + 1), Q = new Int32Array(CELL), BIG = 1e20;
  const line = (g, at, step) => { for (let q = 0; q < CELL; q++) F[q] = g[at + q * step]; let k = 0; Q[0] = 0; Z[0] = -BIG; Z[1] = BIG; for (let q = 1; q < CELL; q++) { let s; do { const r = Q[k]; s = (F[q] - F[r] + q * q - r * r) / (q - r) / 2; } while (s <= Z[k] && --k > -1); k++; Q[k] = q; Z[k] = s; Z[k + 1] = BIG; } for (let q = 0, j = 0; q < CELL; q++) { while (Z[j + 1] < q) j++; const r = Q[j]; g[at + q * step] = F[r] + (q - r) * (q - r); } };
  for (let i = 0; i < n; i++) { const a = new Float64Array(CELL * CELL), b = new Float64Array(CELL * CELL); for (let y = 0; y < CELL; y++) for (let k = 0; k < CELL; k++) { const v = D[4 * (y * CELL * n + i * CELL + k) + 3] / 255, d = 0.5 - v, j = y * CELL + k; a[j] = v >= 1 ? 0 : v <= 0 ? BIG : Math.max(0, d) ** 2; b[j] = v >= 1 ? BIG : v <= 0 ? 0 : Math.max(0, -d) ** 2; }
    for (const g of [a, b]) { for (let k = 0; k < CELL; k++) line(g, k, CELL); for (let k = 0; k < CELL; k++) line(g, k * CELL, 1); } for (let y = 0; y < CELL; y++) for (let k = 0; k < CELL; k++) { const j = y * CELL + k; out[y * CELL * n + i * CELL + k] = (Math.sqrt(a[j]) - Math.sqrt(b[j])) / CAP; } }
  const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, CELL * n, CELL); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CELL * n, CELL, gl.RED, gl.FLOAT, out); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return tex;
}
const letterOf = (s) => LETTERS.indexOf(String(s));
/* glyph(g, q): the distance from q to the letter g. q is measured from the middle of the letter, in its heights */
const GLYPH = `uniform sampler2D uLetters;
float glyph(float g, vec2 q) { vec2 c = vec2(q.x, -q.y) * ${(CAP / CELL).toFixed(6)} + .5, k = clamp(c, .012, .988); return texture(uLetters, vec2((g + k.x) / ${LETTERS.length}., k.y)).r + length(c - k) * ${(CELL / CAP).toFixed(6)}; }`;
