/* The lines of light in step 5: the way of each floe from its brook through three gates to its place in the sorted river. The lines lie side by side and never cross,
   so at each of the three levels we can count eight places where a line goes through a gate. */
"use strict";
/* A thin yellow line looks like gold in front of black, so the light of 8 and 9 is a little greener here */
const THREADS = TINTS.map(([r, g, b], n) => (n > 7 ? [r * 0.80, g * 1.06, b + 0.03] : [r, g, b]));
const LANES = 5, PART = [96, 120, 150];                    // LANES: so far from the bank the outer lines stay. PART: so far in front of each gate the lines begin to part
/* The rivers turn so sharply at the gates that a line beside the middle would fold there. So each line gets a bend of its own: from p in the direction u to q in the direction v, in n parts.
   All of them have the same shape and lie in each other, so they never cross. BEND: so far in front of the gate it begins, and so far behind it it ends */
const BEND = [[78, 72], [112, 104], [112, 130]], bend = (p, u, q, v, n) => { const d = u[0] * v[1] - u[1] * v[0], w = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...w), a = (w[0] * v[1] - w[1] * v[0]) / d, b = (u[0] * w[1] - u[1] * w[0]) / d, ok = a > 0 && b > 0 && a < 2 * l && b < 2 * l, A = ok ? 0.74 * a : l / 3, B = ok ? 0.74 * b : l / 3; return Array.from({ length: n + 1 }, (_, k) => { const t = k / n, r = 1 - t, W = [r * r * r, 3 * r * r * t, 3 * r * t * t, t * t * t]; return [0, 1].map((c) => W[0] * p[c] + W[1] * (p[c] + A * u[c]) + W[2] * (q[c] - B * v[c]) + W[3] * q[c]); }); };
/* Where the line of floe i runs. Each river has as many lanes as floes, and the lanes of two rivers have to be side by side before the rivers meet */
function wayOf(P, nums, i, end) {
  const C = courses(P, nums)[i], g = P.routes[i].gate, share = [0, 2, 4, 8].map((m) => (m ? (2 * ((i % m) + 0.5)) / m - 1 : 0)), L = []; for (let s = 0; s <= end; s += 2) { const [x, y, r] = C[s], a = C[Math.max(0, s - 6)], b = C[Math.min(C.length - 1, s + 6)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let k = 0; for (let j = 0; j < 3; j++) k = mix(k, share[j + 1], smooth(g[j] - PART[j], g[j] - 24, s)); const o = -k * (r - LANES); L.push([x - ((b[1] - a[1]) / l) * o, y + ((b[0] - a[0]) / l) * o]); }
  const n = L.length, soft = (m) => L.map((_, j) => { const k = Math.min(m, j, n - 1 - j); let x = 0, y = 0, w = 0; for (let q = -k; q <= k; q++) { const v = k + 1 - Math.abs(q); x += L[j + q][0] * v; y += L[j + q][1] * v; w += v; } return [x / w, y / w]; }), S = soft(17), far = [], G = [P.gates[i >> 1], P.gates[4 + (i >> 2)], P.gates[6]];
  for (const j of [0, 1, 2]) { const m = Math.round(g[j] / 2), here = [G[j].x + share[j + 1] * (C[g[j]][2] - LANES), G[j].y], way = (k) => { const a = S[Math.max(0, k - 2)], b = S[Math.min(n - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, a = m - Math.round(BEND[j][0] / 2), b = Math.min(n - 1, m + Math.round(BEND[j][1] / 2)); const first = bend(S[a], way(a), here, [0, 1], m - a), then = bend(here, [0, 1], S[b], way(b), b - m); S.splice(a, b - a + 1, ...first, ...then.slice(1)); }
  let s = 0; S.forEach((p, j) => { if (j) s += Math.hypot(p[0] - S[j - 1][0], p[1] - S[j - 1][1]); far.push(s); });
  return { L: S.map((p, j) => [p[0], p[1], far[j]]), gate: g.map((q) => far[Math.round(q / 2)]), at: g.map((q) => S[Math.round(q / 2)]), start: far[Math.round(P.routes[i].start / 2)], end: s };
}
const WAY_VS = `${HEAD}layout(location=0) in vec4 aAt; layout(location=1) in vec2 aMore; uniform vec2 uPlan; uniform float uHalf; out vec2 vP; void main() { vP = vec2(aMore.x, aMore.y * uHalf); vec2 p = (aAt.xy + aAt.zw * vP.y) / uPlan; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const WAY_FS = `${HEAD}uniform vec3 uTint; uniform float uFront, uBegin, uK, uUnit; in vec2 vP; out vec4 o;
void main() { float d = abs(vP.y), core = max(.72, .60 * uUnit), on = smoothstep(uFront, uFront - 8., vP.x), head = exp(-max(uFront - vP.x, 0.) / 30.); vec3 c = (uTint + .10) * (exp(-d * d / (core * core)) * (.95 + 1.5 * head) + exp(-d / 2.4) * (.13 + .30 * head)); o = vec4(c * on * uK * smoothstep(0., 22., vP.x - uBegin), 0.); }`;
const POINT_FS = `${HEAD}uniform vec3 uTint; uniform float uK, uUnit; in vec2 vP; out vec4 o; void main() { float r = length(vP), px = uUnit * .75; o = vec4(((uTint * .55 + .75) * smoothstep(px, -px, r - 2.3) * 2. + uTint * exp(-r / 3.2) * .55) * uK, 0.); }`;
const Trace = {
  key: "", start() { this.key = ""; this.v = gl.createVertexArray(); this.b = gl.createBuffer(); gl.bindVertexArray(this.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16); gl.bindVertexArray(null); },
  /* floes: where they lie in the last river */
  lay(P, nums, floes) {
    const key = `${P.w}|${P.h}|${nums}`; if (key === this.key) return; this.key = key; const D = []; this.lines = P.routes.map((o, i) => {
      const f = floes.find((q) => q.i === i); let end = o.n - 2; while (o.X[end] < f.x) end--; const w = wayOf(P, nums, i, end), first = D.length / 6; w.L.forEach((p, k) => { const a = w.L[Math.max(0, k - 1)], b = w.L[Math.min(w.L.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const e of [-1, 1]) D.push(p[0], p[1], -(b[1] - a[1]) / l, (b[0] - a[0]) / l, p[2], e); });
      return { ...w, i, n: nums[i], first, count: D.length / 6 - first }; });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW);
  },
  /* So far the line has come. trace goes from 0 to 4: a level for each of the first three units, and then the way along the last river */
  front(q, trace) { const S = [q.start + 24, q.gate[0] + 16, q.gate[1] + 16, q.gate[2] + 16, q.end], k = Math.min(3, Math.floor(trace)), e = trace - k; return mix(S[k], S[k + 1], e * e * (3 - 2 * e)); },
  draw(P, trace, k) {
    if (trace <= 0 || k < 0.004) return; into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const unit = P.w / Kit.w; for (const q of this.lines) { use(program("way", WAY_VS, WAY_FS), { uPlan: [P.w, P.h], uHalf: 9, uTint: shining({ tint: THREADS[q.n], light: k, show: 1 }), uFront: this.front(q, trace), uBegin: q.start + 24, uK: k, uUnit: unit }); gl.bindVertexArray(this.v); gl.drawArrays(gl.TRIANGLE_STRIP, q.first, q.count); } gl.disable(gl.BLEND);
  },
  /* The places where a line goes through a gate. They lie on the arms and on the lines of the gates */
  points(P, trace, k) { if (trace <= 0 || k < 0.004) return; into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const q of this.lines) { const f = this.front(q, trace); q.gate.forEach((s, j) => { const on = smooth(s - 4, s + 10, f); if (on > 0.01) Ice.box("point", POINT_FS, q.at[j][0], P.gates[[q.i >> 1, 4 + (q.i >> 2), 6][j]].y, 16, 16, { uPlan: [P.w, P.h], uUnit: P.w / Kit.w, uTint: TINTS[q.n], uK: on * k * (1 + 1.2 * Math.exp(-Math.max(0, f - s - 12) / 60)) }); }); } gl.disable(gl.BLEND); },
};
