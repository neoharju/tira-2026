/* The car. Its hull and its cabin are two smooth functions, smaller than 0 inside, so there's no modelled mesh: the GPU moves the points of a grid onto the surface
   once (Car.build), and later each pixel takes its normal from the function itself. So the light glides over the body without any facets.
   x: forwards from the rear axle, y: to the left, z: up, all in metres. */
"use strict";
const CAR_FAR = 2.72, HIGH = 1.45;      // the front axle, the roof
const SHAPE = `
/* Two surfaces melt into each other. The rounding has no end where it could be seen: it fades out, as on a real body */
float sm(float a, float b, float k) { return max(a, b) + k * log(1. + exp(-abs(a - b) / k)); }
float sn(float a, float b, float k) { return min(a, b) - k * log(1. + exp(-abs(a - b) / k)); }
float bell(float x) { return exp(-x * x); }
/* the upper edge of the body along its middle: the deck, and the bonnet that falls to the front */
float belt(float x) { return sn(.972 - .020 * x, .930 - .125 * (x - 2.10) - .030 * (x - 2.10) * (x - 2.10), .05); }
float hull(vec3 p) {
  float x = p.x, y = abs(p.y), z = p.z, y2 = p.y * p.y, t = (x - 1.33) / 2.13, t2 = t * t;
  float wide = .930 - .050 * t2 * t2 - .014 * t2 - .016 * t2 * t + (.030 * bell(x / .50) + .030 * bell((x - ${CAR_FAR}) / .50)) * bell((z - .52) / .32) - .62 * (z - .57) * (z - .57) - .026 / (1. + exp((z - .355) / .022));
  float side = y - wide;
  float back = -.800 + .105 * y2 + .030 * bell((z - .74) / .115) + .085 / (1. + exp((z - .290) / .028)) + .05 * (z - .62) * step(.62, z) * 0., rear = back - x;
  float nose = 3.46 - .235 * y2 - .16 * y2 * y2 - .95 * (z - .50) * (z - .50), front = x - nose;
  float top = z - (belt(x) - .040 * y2), low = .172 + .125 / (1. + exp((x + .52) / .07)) + .06 / (1. + exp((3.22 - x) / .06)) - z;
  float d = sm(sm(side, rear, .070), front, .075); d = sm(d, top, mix(.018, .040, smoothstep(-.62, .15, x))); return sm(d, low, .030);
}
/* the cabin: a windscreen, a rear window and two sides, and a roof that lies on them and falls to the tail. edge > 0: the roof */
float cabin(vec3 p, out float edge) {
  float x = p.x, z = p.z, y2 = p.y * p.y, u = x - 1.35, b = min(x - .95, 0.), ws = (x - 2.60) * .468 + (z - .868) * .884 + .150 * y2, g = x + .22, rw = -(x + .705) * .560 + (z - .982) * .828 + .100 * y2 + .085 * (g * g - .235);
  float side = (abs(p.y) - (.800 - .034 * u * u) + (z - .93) * .345) * .945, glass = sm(sm(ws, rw, .05), side, .040), roof = z - (${HIGH.toFixed(3)} - .036 * (x - .95) * (x - .95) + .010 * b * b * b - .052 * y2);
  edge = roof - glass; return sm(glass, roof, .032);
}
float cabin(vec3 p) { float e; return cabin(p, e); }
float wheels(vec3 p) { vec2 q = vec2(p.x - (p.x > 1.36 ? ${CAR_FAR} : 0.), p.z - .345); float r = length(q) - .345, w = abs(abs(p.y) - .81) - .11; return max(r, w); }
/* the cabin ends inside of the hull. Without this end its windows would go on down to the ground, in front of the car and behind it */
float upper(vec3 p) { return max(cabin(p), belt(clamp(p.x, -.7, 3.)) - .07 - p.z); }
float car(vec3 p) { return min(min(hull(p), upper(p)), wheels(p)); }
vec3 slope(vec3 p, int part) { const float e = .0035; vec2 k = vec2(1., -1.); return part == 0 ? normalize(k.xyy * hull(p + k.xyy * e) + k.yyx * hull(p + k.yyx * e) + k.yxy * hull(p + k.yxy * e) + k.xxx * hull(p + k.xxx * e)) : normalize(k.xyy * cabin(p + k.xyy * e) + k.yyx * cabin(p + k.yyx * e) + k.yxy * cabin(p + k.yxy * e) + k.xxx * cabin(p + k.xxx * e)); }
`;
/* From a point of the grid (on a box from -1 to 1) along a line from the inside of the car to the outside, until the function is 0. ao: how much of the sky and of the ground this point sees */
const CARVE_FS = `${HEAD}${SHAPE}uniform sampler2D uGrid; layout(location=0) out vec4 oPos; layout(location=1) out vec4 oNor;
float part_(vec3 p, int k) { return k == 0 ? hull(p) : upper(p); }
void main() {
  vec4 q = texelFetch(uGrid, ivec2(gl_FragCoord.xy), 0); int k = int(q.w + .5); float s = q.x * .5 + .5; vec3 a, b;
  if (k == 0) { a = vec3(mix(.20, 2.45, s), .40 * q.y, .56 + .08 * q.z); b = vec3(mix(-1.15, 3.85, s), 1.25 * q.y, .56 + .62 * q.z); }
  else { a = vec3(mix(.15, 1.45, s), .22 * q.y, .97 + .08 * q.z); b = vec3(mix(-1.25, 3.25, s), 1.08 * q.y, 1.08 + .62 * q.z); }
  float lo = 0., hi = 1.5; for (int i = 0; i < 30; i++) { float m = .5 * (lo + hi); if (part_(mix(a, b, m), k) < 0.) lo = m; else hi = m; }
  vec3 P = mix(a, b, .5 * (lo + hi)), N = slope(P, k), X = normalize(abs(N.z) < .9 ? cross(N, vec3(0., 0., 1.)) : cross(N, vec3(1., 0., 0.))), Y = cross(N, X); float sky = 0., ground = 0.; const int M = 64;
  for (int i = 0; i < M; i++) { float u = (float(i) + .5) / float(M), f = 2.399963 * float(i), r = sqrt(u); vec3 d = normalize(X * r * cos(f) + Y * r * sin(f) + N * sqrt(1. - u)); float t = .035, see = 1.;
    for (int j = 0; j < 18; j++) { vec3 h = P + N * .012 + d * t; if (h.z < 0.) break; float c = car(h); see = min(see, .5 + .5 * 9. * c / t); if (see < 0.) break; t += clamp(c, .03, .4); if (t > 3.) break; } see = clamp(see, 0., 1.); if (d.z > 0.) sky += see; else ground += see; }
  oPos = vec4(P, sky / float(M)); oNor = vec4(N, ground / float(M));
}`;
/* How much of the light from above comes to the ground near a car: the car stands in the middle of this picture. Each texel looks up in 48 directions, and more light comes from behind the street */
const FOOT = [-1.9, 4.7, 2.2], FOOT_FS = `${HEAD}${SHAPE}uniform vec3 uKey; in vec2 vUV; out vec4 o;
void main() {
  vec3 P = vec3(mix(${FOOT[0].toFixed(2)}, ${FOOT[1].toFixed(2)}, vUV.x), mix(-${FOOT[2].toFixed(2)}, ${FOOT[2].toFixed(2)}, vUV.y), 0.); float sum = 0., all = 0.; const int M = 72;
  for (int i = 0; i < M; i++) { float u = (float(i) + .5) / float(M), f = 2.399963 * float(i), r = sqrt(u); vec3 d = vec3(r * cos(f), r * sin(f), sqrt(1. - u)); float w = 1. + 2.6 * pow(max(0., dot(d, uKey)), 6.), t = .02, see = 1.;
    for (int j = 0; j < 22; j++) { vec3 h = P + d * t; float c = car(h); see = min(see, .5 + .5 * 8. * c / (t + .05)); if (see < 0. || h.z > 1.6) break; t += clamp(c, .03, .5); } sum += w * clamp(see, 0., 1.); all += w; }
  o = vec4(sum / all, 0., 0., 1.);
}`;

const Car = {
  /* a grid on the faces of a box. The same number of parts on both sides of each edge, so the surface is closed */
  box(nx, ny, nz, faces, kind) {
    const Q = [], I = [], w = (t) => 0.55 * t + 0.45 * Math.sin((t * Math.PI) / 2), line = (n) => Array.from({ length: n + 1 }, (_, i) => w((2 * i) / n - 1)), L = [line(nx), line(ny), line(nz)];
    for (const [axis, side] of faces) { const a = (axis + 1) % 3, b = (axis + 2) % 3, at = Q.length / 4, m = L[b].length; for (const u of L[a]) for (const v of L[b]) { const q = [0, 0, 0]; q[axis] = side; q[a] = u; q[b] = v; Q.push(...q, kind); } for (let i = 0; i + 1 < L[a].length; i++) for (let j = 0; j + 1 < m; j++) { const k = at + i * m + j, t = [k, k + m, k + m + 1, k, k + m + 1, k + 1]; I.push(...(side > 0 ? t : t.reverse())); } }
    return { Q, I };
  },
  build(key) {
    /* fine grids for the picture, and coarse ones for the maps of depths and for the mirror */
    const top = [[2, 1], [1, 1], [1, -1], [0, 1], [0, -1]], all = [...top, [2, -1]], G4 = { hull: this.box(64, 26, 16, all, 0), cabin: this.box(48, 22, 10, top, 1), hull2: this.box(30, 12, 8, all, 0), cabin2: this.box(20, 10, 6, top, 1) }, Q = Object.values(G4).flatMap((g) => g.Q), n = Q.length / 4, W = 128, R = Math.ceil(n / W), data = new Float32Array(W * R * 4); data.set(Q);
    const grid = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, grid); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, R); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, R, gl.RGBA, gl.FLOAT, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    const t = target("carve", W, R, { format: "RGBA32F", near: true, count: 2 }), P = new Float32Array(W * R * 4), N = new Float32Array(W * R * 4); into(t); use(program("carve", FULL_VS, CARVE_FS), { uGrid: { tex: grid } }); full();
    gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, W, R, gl.RGBA, gl.FLOAT, P); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, W, R, gl.RGBA, gl.FLOAT, N); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.deleteTexture(grid); drop(t);
    let from = 0; for (const [k, g] of Object.entries(G4)) { const to = from + g.Q.length / 4; this[k] = mesh({ aPos: { at: 0, data: P.subarray(4 * from, 4 * to), size: 4 }, aNormal: { at: 1, data: N.subarray(4 * from, 4 * to), size: 4 } }, new Uint16Array(g.I)); from = to; }
    /* the wheel: r and height above the middle of the tyre, the outer side is up. The inside: a dark box that we see through the wheel houses */
    const four = (m, k) => { const n4 = m.P.length / 3, A = new Float32Array(4 * n4), B = new Float32Array(4 * n4); for (let i = 0; i < n4; i++) { A.set(m.P.subarray(3 * i, 3 * i + 3), 4 * i); A[4 * i + 3] = k; B.set(m.N.subarray(3 * i, 3 * i + 3), 4 * i); B[4 * i + 3] = 0.3; } return mesh({ aPos: { at: 0, data: A, size: 4 }, aNormal: { at: 1, data: B, size: 4 } }, m.I); };
    this.wheel = four(lathe([[0, 0.066], [0.045, 0.066], [0.06, 0.058], [0.236, 0.052], [0.252, 0.066], [0.258, 0.092], [0.276, 0.101], [0.306, 0.103], [0.332, 0.092], [0.343, 0.072], [0.345, 0.05], [0.345, -0.05], [0.343, -0.072], [0.330, -0.092], [0.300, -0.104], [0.2, -0.1], [0, -0.1]], 40), 0.4);
    this.wheel2 = four(lathe([[0, 0.066], [0.24, 0.054], [0.262, 0.095], [0.335, 0.090], [0.345, 0], [0.335, -0.095], [0, -0.1]], 14), 0.4);      // for the maps of depths and for the mirror
    /* a door mirror: a housing with a round front and a flat back (the glass), and an arm to the door. An implicit form again: each point of a ball moves out to the surface, and the slope of the function is the normal */
    const form = (at, r, p, n, m, sweep) => { const ball = lathe(Array.from({ length: n }, (_, i) => { const a = (i / (n - 1) - 0.5) * Math.PI; return [Math.cos(a), Math.sin(a)]; }), m), P = new Float32Array(ball.P.length), N = new Float32Array(ball.P.length), s = Math.sign(at[1]);
      for (let i = 0; i < P.length; i += 3) { const rx = ball.P[i] > 0 ? r[0] : r[3], v = [ball.P[i] * rx, ball.P[i + 1] * r[1], ball.P[i + 2] * r[2]], F = (k) => (k * v[0] / rx) ** 2 + Math.abs(k * v[1] / r[1]) ** p + Math.abs(k * v[2] / r[2]) ** p; let lo = 0.3, hi = 2; for (let j = 0; j < 30; j++) { const k = (lo + hi) / 2; if (F(k) < 1) lo = k; else hi = k; }
        const q = V.mul(v, lo), g = (x, w) => p * Math.sign(x) * Math.abs(x / w) ** (p - 1) / w; N.set(V.unit([2 * q[0] / (rx * rx), g(q[1], r[1]), g(q[2], r[2])]), i); P.set([at[0] + q[0] - sweep * (q[1] * s + r[1]), at[1] + q[1], at[2] + q[2] + 0.12 * q[1] * s], i); } return { P, N, I: ball.I }; };
    const pods = [1, -1].flatMap((s) => [form([2.015, s * 0.922, 0.918], [0.115, 0.112, 0.064, 0.026], 2.8, 15, 26, 0.22), form([2.005, s * 0.845, 0.865], [0.045, 0.085, 0.018, 0.035], 2.2, 7, 12, 0)]);
    this.pods = four(join(pods), 0.70); this.inside = four(box([1.36, 0, 0.44], [1.86, 0.66, 0.25], 0.05, 1), 0);
    const foot = target("foot", 160, 104, { format: "RGBA16F" }); into(foot); use(program("foot", FULL_VS, FOOT_FS), { uKey: key }); full(); this.foot = foot;
    /* the cone: a square foot, and a body that gets thinner to a round tip */
    this.cone = body(join([box([0, 0, 0.028], [0.30, 0.30, 0.028], 0.026, 2), lathe([[0.235, 0.056], [0.228, 0.075], [0.212, 0.10], [0.196, 0.15], [0.176, 0.26], [0.146, 0.46], [0.116, 0.66], [0.086, 0.86], [0.062, 1.02], [0.050, 1.12], [0.044, 1.18], [0.034, 1.215], [0.018, 1.232], [0, 1.236]], 28)]));
  },
};
