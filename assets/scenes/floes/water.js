/* The water, and the light on it.
     Stream   two numbers for each place in the rivers: how far down the river it is, and in which lane. The lanes never cross: brook 0 to 7 have the lanes 0 to 8, and in the last river they lie side by side.
     PICTURE  one pass for the whole ground: the snow in the light that falls on it now, and the black water with its streaks, the sky in it, and the light of the floes. */
"use strict";
const CELL = 5, REACH = 14;                                // CELL: the width of a cell of the grid, in units of the plan. REACH: the grid knows the water so far beyond its banks, because the snow has bays
const Stream = {
  key: "",
  lay(P, nums) {
    const key = `${P.w}|${P.h}|${nums}`; if (key === this.key) return; this.key = key; const A = Land.area, nx = Math.round(A[2] / CELL), ny = Math.round(A[3] / CELL), n = nx * ny, far = new Float32Array(n).fill(1e9), psi = new Float32Array(n), along = new Float32Array(n), wet = new Uint8Array(n);
    const g2 = P.routes.map((o) => o.gate), parts = rivers(P, nums), first = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 4, 6, 0, 4, 0], many = [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 8];
    parts.forEach((q, k) => {
      const i = first[k], s0 = k < 8 ? -g2[i][2] : k < 12 ? g2[i][0] - g2[i][2] : k < 14 ? g2[i][1] - g2[i][2] : 0;      // along: the way to the last gate, so all rivers agree where they meet
      for (let j = 0; j < q.length; j++) {
        const [x, y, r] = q[j], a = q[Math.max(0, j - 1)], b = q[Math.min(q.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, R = r + REACH + 2 * CELL;
        for (let v = Math.max(0, Math.floor((y - R - A[1]) / CELL)); v <= Math.min(ny - 1, Math.ceil((y + R - A[1]) / CELL)); v++) for (let u = Math.max(0, Math.floor((x - R - A[0]) / CELL)); u <= Math.min(nx - 1, Math.ceil((x + R - A[0]) / CELL)); u++) {
          const dx = A[0] + (u + 0.5) * CELL - x, dy = A[1] + (v + 0.5) * CELL - y, d = Math.hypot(dx, dy) - r, at = v * nx + u; if (d >= far[at]) continue; far[at] = d; const side = tx * dy - ty * dx; along[at] = s0 + 4 * j + tx * dx + ty * dy; wet[at] = d < REACH ? 1 : 0; psi[at] = d < REACH ? first[k] + many[k] * (0.5 - 0.5 * clamp(side / (r + REACH), -1, 1)) : side > 0 ? first[k] : first[k] + many[k];
        } } });
    /* The stream lines: in the water, each lane number is the mean of its neighbours, and each bank has one number of its own */
    const list = []; for (let v = 1; v < ny - 1; v++) for (let u = 1; u < nx - 1; u++) if (wet[v * nx + u]) list.push(v * nx + u);
    for (let k = 0; k < 90; k++) for (const at of list) psi[at] += 1.72 * ((psi[at - 1] + psi[at + 1] + psi[at - nx] + psi[at + nx]) / 4 - psi[at]);
    for (let k = 0; k < 34; k++) for (const at of list) { let s = 0, m = 0; for (const b of [at - 1, at + 1, at - nx, at + nx]) if (wet[b]) { s += along[b]; m++; } if (m) along[at] += 0.8 * (s / m - along[at]); }
    /* The cells next to the water get its numbers too, so that nothing breaks at the border */
    for (let k = 0; k < 3; k++) { const add = []; for (let v = 1; v < ny - 1; v++) for (let u = 1; u < nx - 1; u++) { const at = v * nx + u; if (wet[at]) continue; let a = 0, m = 0; for (const b of [at - 1, at + 1, at - nx, at + nx]) if (wet[b]) { a += along[b]; m++; } if (m) add.push([at, a / m]); } for (const [at, a] of add) { along[at] = a; wet[at] = 1; } }
    const D = new Float32Array(4 * n); for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) { const at = v * nx + u, to = 4 * ((ny - 1 - v) * nx + u), gx = (psi[Math.min(at + 1, n - 1)] - psi[Math.max(at - 1, 0)]) / (2 * CELL), gy = (psi[Math.min(at + nx, n - 1)] - psi[Math.max(at - nx, 0)]) / (2 * CELL); D[to] = along[at]; D[to + 1] = psi[at]; D[to + 2] = Math.log2(1 / Math.max(Math.hypot(gx, gy), 1 / 160)); D[to + 3] = Math.min(far[at], 99); }
    this.nx = nx; this.ny = ny; this.psi = psi; this.wet = wet; const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, nx, ny); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RGBA, gl.FLOAT, D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    /* The grid is coarse, so it's drawn once into a finer map, with weights that leave no corners in the lines */
    const t = target("stream", nx * 3, ny * 3); into(t); use(program("finer", FULL_VS, `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { vec2 s = vec2(textureSize(uTex, 0)), q = vUV * s - .5, i = floor(q), f = q - i; vec4 c = vec4(0.); for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) { vec2 d = abs(vec2(x, y) - f), w = mix(max(2. - d, 0.) * max(2. - d, 0.) * max(2. - d, 0.) / 6., (4. - 6. * d * d + 3. * d * d * d) / 6., step(d, vec2(1.))); c += texelFetch(uTex, ivec2(clamp(i + vec2(x, y), vec2(0.), s - 1.)), 0) * w.x * w.y; } o = c; }`), { uTex: { tex } }); full(); gl.deleteTexture(tex); this.map = t;
  },
  /* The place in lane k (0.5 is the middle of brook 0) next to a point of a river, for the lines of light in step 5 */
  lane(x, y) { const A = Land.area, u = clamp((x - A[0]) / CELL - 0.5, 0, this.nx - 1.001), v = clamp((y - A[1]) / CELL - 0.5, 0, this.ny - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, p = (a, b) => this.psi[b * this.nx + a]; return mix(mix(p(i, j), p(i + 1, j), f), mix(p(i, j + 1), p(i + 1, j + 1), f), g); },
};

/* A tile of long thin streaks: r fine ones, g broad ones, b single crystals, a small ripples for the glitter of the moon. x is along the river */
const STREAKS = `${HEAD}${GRAIN}in vec2 vUV; out vec4 o;
float cell(vec2 p, vec2 n) { vec2 i = floor(p), f = p - i, u = f * f * (3. - 2. * f); vec2 a = mod(i, n), b = mod(i + 1., n); return mix(mix(hash1(a + n.y), hash1(vec2(b.x, a.y) + n.y), u.x), mix(hash1(vec2(a.x, b.y) + n.y), hash1(b + n.y), u.x), u.y); }
void main() { vec2 p = vUV; p.y += .012 * (cell(p * vec2(5., 7.), vec2(5., 7.)) - .5); float a = cell(p * vec2(7., 40.), vec2(7., 40.)), b = cell(p * vec2(13., 84.), vec2(13., 84.)), c = cell(p * vec2(29., 150.), vec2(29., 150.)), d = cell(p * vec2(4., 13.), vec2(4., 13.));
  vec2 k = vec2(40., 48.), q = vUV * k, id = mod(floor(q), k), r = hash2(id + 3.), e = (fract(q) - .2 - .6 * r) * vec2(.34, 1.); o = vec4(pow(smoothstep(.55, .92, a * .24 + b * .44 + c * .32), 1.4) * 1.5 * smoothstep(.36, .74, d), .55 * d + .45 * a, step(.80, hash1(id + 9.)) * smoothstep(.10, .02, length(e)), cell(p * vec2(17., 104.), vec2(17., 104.)) * .62 + cell(p * vec2(37., 171.), vec2(37., 171.)) * .38); }`;

/* The light of the floes. uFloe: middle, half of the width, how much light. uTint: its colour, and how much of the floe is there. Red light dies first in water, so the lemon light turns to green on its way and never to olive */
const SPILL = `uniform vec4 uFloe[16], uTint[16]; uniform float uFloes;
vec3 spill(vec3 tint, float d) { vec3 c = tint * exp(-d * vec3(.075, .026, .022)); return c + dot(tint, vec3(.25, .65, .10)) * vec3(-.02, .05, .13) * exp(-d * .03); }
`;
/* The light of the floes and of the gaps on the water is soft, so it's enough to compute it for every second unit of the plan. o: the light of the floes, and of the gaps. n: whether a floe is near enough to light a bank */
const LAMPS = `${HEAD}${PLACE}${SPILL}uniform vec3 uGap[7], uGate[7]; in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 n;
void main() {
  vec2 p = inPlan(vUV); vec3 g = vec3(0.); float gap = 0., near = 0.;
  for (int i = 0; i < 16; i++) { if (float(i) >= uFloes) break; vec4 q = uFloe[i]; if (q.w < .003) continue; float k = min(q.z * .8, 10.), r = max(length(max(abs(p - q.xy - vec2(0., 1.5)) - vec2(q.z, 20.) + k, 0.)) - k, 0.); if (r > 130.) continue; near = 1.; if (r < 120.) g += spill(uTint[i].rgb * vec3(.26, .80, 1.), r) * q.w * (.17 * exp(-r / 4.5) + .125 * exp(-r / 22.)); }
  for (int i = 0; i < 7; i++) { if (uGap[i].y < .004) continue; vec2 e = vec2(max(abs(p.x - uGate[i].x) - uGap[i].x * .5, 0.), p.y - uGate[i].y); float r = length(e * vec2(1., .8)); if (r > 60.) continue; gap += uGap[i].y * (.20 * exp(-r / 5.) + .045 * exp(-r / 17.)) * smoothstep(60., 34., r); }
  o = vec4(g, gap); n = vec4(near);
}`;
const PICTURE = `${HEAD}${GRAIN}${PLACE}${SPILL}uniform sampler2D uSight, uShape, uStream, uStreaks, uLamps, uNear; uniform vec3 uFocus; uniform float uClock, uUnit, uFlow, uSplit; uniform vec3 uMoonlight; in vec2 vUV; out vec4 o;
/* k: pixels of the streaks for each unit along the river and across it. The GPU can't find the right size of the texture itself where i jumps, so it's computed here */
vec4 streaks(vec2 s, float lane, float wide, vec2 k) { float i = floor(wide), f = smoothstep(.15, .85, wide - i), z = exp2(i - wide); vec2 a = vec2(s.x + .31 * i, lane * exp2(i) / 118. + .37 * i), b = vec2(s.x + .31 * i + .31, lane * exp2(i + 1.) / 118. + .37 * i + .37); return mix(textureLod(uStreaks, a, log2(uUnit * max(k.x, k.y * z))), textureLod(uStreaks, b, log2(uUnit * max(k.x, 2. * k.y * z))), f); }
/* Snow is made of small mirrors. Each of them shows the light only from one side, so they flash when a floe goes past */
float glint(vec2 p, vec2 to) { vec2 q = p / 1.7, i = floor(q), r = hash2(i + 11.), e = q - i - .28 - .44 * r; float k = hash1(i + 71.); return k < .90 ? 0. : 5. * smoothstep(.42, .10, length(e)) * pow(.5 + .5 * sin(atan(to.y, to.x + 1e-5) * 2. + r.x * 40.), 6.); }
void main() {
  vec4 L = texture(uSight, vUV), S = texture(uShape, vUV); vec2 p = inPlan(vUV); vec4 F = texture(uStream, onMap(p)); vec2 d0 = (p - .5 * uPlan) / (uPlan * vec2(.56, .62)), d1 = (p - uFocus.xy) / vec2(uPlan.x * .42, 190.);
  /* the moonlight gets lost towards the borders, and it's a little stronger where something happens. uFocus: this place, and how much stronger */
  float stage = exp(-pow(dot(d0, d0), 1.7) * .8) * smoothstep(0., uPlan.x * .13, min(p.x, uPlan.x - p.x)) * smoothstep(-14., 62., p.y) * smoothstep(0., 40., uPlan.y - p.y) * mix(1., .52 + .60 * exp(-dot(d1, d1)), uFocus.z); vec3 c = vec3(0.); float land = 1. - L.a;
  if (land > .004 && texture(uNear, vUV).r > .01) {                          // the walls of snow in the light of the floes
    float inside = exp(-max(F.a, 0.) / 7.) * .30; vec2 to = vec2(0.); vec3 g = vec3(0.); vec3 N = vec3(S.xy, sqrt(max(1. - dot(S.xy, S.xy), .02))); for (int i = 0; i < 16; i++) { if (float(i) >= uFloes) break; vec4 q = uFloe[i]; if (q.w < .003) continue; vec2 e = q.xy - p - vec2(0., S.z * ${LEAN.toFixed(2)}); vec3 v = vec3(sign(e) * max(abs(e) - vec2(q.z, 14.), 0.), 5. - S.z); float r2 = dot(v, v); if (r2 > 14400.) continue; float r = sqrt(r2); float face = max(dot(N, v / max(r, 1.)) * .85 + .15, 0.), low = exp(-max(S.z - 9., 0.) * .16); float much = q.w * (face * low * .85 + inside) * smoothstep(120., 60., r) / (1. + r2 / 900.); g += spill(uTint[i].rgb * vec3(.62, .95, 1.), r * .75) * much; to += v.xy / max(r, 1.) * much; }      // light on the walls, and light that goes into the snow and comes out near the edge
    c += g * land * vec3(.86, .92, .98) * (1. + glint(p, to)); }
  if (L.a > .004) {
    vec2 s = vec2((F.r - uClock) / 430., 0.); vec4 a = streaks(s, F.g, F.b, vec2(2.38, 4.34)), b = streaks(vec2((F.r - uClock * .82) / 290. + .5, 0.), F.g * 1.37 + .2, F.b, vec2(3.53, 5.95)); float fine = (a.r * .75 + b.r * .55) * uFlow, broad = a.g * .6 + b.g * .4, bank = smoothstep(4., -16., F.a);
    vec3 w = vec3(.0006, .0018, .0044) + vec3(.0036, .0092, .0190) * smoothstep(.34, .78, broad) * stage;      // black, and a little of the cold sky
    float ice = fine * mix(1.35, .55, bank) + a.b * .5; w += vec3(.13, .27, .47) * ice * .085 * stage * (.35 + .65 * S.w); float flash = smoothstep(.56, .82, .5 * (a.a + b.a)); w += uMoonlight * flash * smoothstep(.36, .74, broad) * S.w * stage * .30;      // the moon glitters on the ripples
    vec4 m = texture(uLamps, vUV); w += m.rgb * (.45 + .50 * broad + 2.3 * ice) + vec3(.46, .74, 1.) * m.a * (.6 + 1.3 * ice);
    c += w * L.a; }
  o = uSplit > .5 ? vec4(c, stage) : vec4(L.rgb * stage + c, 1.);
}`;
/* On a slow machine, PICTURE has fewer pixels while something moves. The snow itself never moves, so it stays as sharp as it is, and only the light on it and the water get softer */
const JOIN = `${HEAD}uniform sampler2D uTex, uSight; in vec2 vUV; out vec4 o; void main() { vec4 d = texture(uTex, vUV); o = vec4(texture(uSight, vUV).rgb * d.a + d.rgb, 1.); }`;
