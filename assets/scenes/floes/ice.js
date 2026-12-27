/* The floes, the gates and the numbers.
     A floe is a plate of ice with a light inside. Its outline is a broken polygon that touches its exact width on both sides. The slow part, its cracks, its snow and the hole of its number, is made once
     for each floe and number. In the picture, we see its upper side and, below it, a little of its front side, because we look down from the south. */
"use strict";
const THICK = 7, FACE = 23 - THICK / 2;                    // so many units of the front side are visible, and half of the length of the upper side
/* The colours of the numbers: from blue over turquoise and green to lemon, with even steps for the eye. A dark lemon would be olive, so it's always bright */
const HUES = ["", "#4f9cf9", "#2fb1ec", "#1ebede", "#24c7bd", "#34cd96", "#66d467", "#96d746", "#c9e23c", "#fae630"], TINTS = HUES.map((h) => (h ? linear(h) : [0, 0, 0]));
/* The colour of a floe while its light goes on or off, or while it comes and goes. Blue ice and half of a lemon light would give beige, so the light of the high numbers comes up through green */
const shining = (f) => { const [r, g, b] = f.tint, k = Math.min(f.light, f.show); return k >= 1 ? f.tint : [mix(Math.min(r, g * 0.38), r, smooth(0.62, 1, k)), g, b]; };

/* ------------------------------------------------------------------ outlines */
function shapeOf(n, seed) {
  const r = random(seed * 131 + n * 17), a = wide(n) / 2, b = FACE, of = (p, q) => p + (q - p) * r(), P = [], keep = (x, y) => P.push([x, Math.sign(y) * Math.min(Math.abs(y), Math.max(2, (FACE + THICK / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / a), POWER)), 1 / POWER) - THICK / 2))]);
  /* One or two corners have broken off, the others are only chipped */
  const big = Math.floor(r() * 4), second = (big + 1 + Math.floor(r() * 3)) % 4, cut = [0, 1, 2, 3].map((k) => (k === big ? [Math.min(a * 0.95, of(13, 24)), of(13, 19)] : k === second && r() < 0.75 ? [Math.min(a * 0.8, of(7, 15)), of(8, 14)] : [Math.min(a * 0.42, of(3, 7)), of(4, 8)]));
  const side = (k, s) => { const y0 = -b + cut[k][1], y1 = b - cut[k + 2][1], at = of(-3, 3), lean = Math.min(a * 0.09, of(0.8, 2.6)); return [[s * (a - (r() < 0.5 ? lean : 0.2)), y0], [s * a, at], [s * (a - (r() < 0.5 ? lean : 0.3)), y1]]; };
  const edge = (k, s) => { const x0 = -a + cut[k][0], x1 = a - cut[k + 1][0], m = Math.max(0, Math.round((x1 - x0) / 21)), E = [[x0, s * (b - of(0, 1.6))]]; for (let i = 1; i <= m; i++) E.push([x0 + ((x1 - x0) * (i + of(-0.3, 0.3))) / (m + 1), s * (b - of(0, r() < 0.3 ? 4.6 : 1.8))]); if (x1 - x0 > 2) E.push([x1, s * (b - of(0, 1.6))]); return E; };
  [...edge(0, -1), ...side(1, 1), ...edge(2, 1).reverse(), ...side(0, -1).reverse()].forEach((q) => keep(...q));
  /* cracks: from an edge into the floe, past the number */
  const C = [], crack = (x, y, dir, steps) => { for (let i = 0; i < steps && C.length < 14; i++) { const l = of(5, 11), q = [x + Math.cos(dir) * l, y + Math.sin(dir) * l]; C.push([x, y, ...q]); if (i === 1 && r() < 0.6) C.push([...q, q[0] + Math.cos(dir + 0.9) * 6, q[1] + Math.sin(dir + 0.9) * 6]); [x, y] = q; dir += of(-0.6, 0.6); } };
  if (n > 2) { crack(-a * of(0.62, 0.80), -b, of(1.2, 1.7), n > 4 ? 4 : 2); crack(a * of(0.55, 0.78), b, -of(1.2, 1.9), n > 4 ? 4 : 2); } if (n > 5) { crack(a, of(-9, -3), of(2.7, 3.3), 2); crack(-a, of(4, 10), of(-0.5, 0.2), 2); } if (n < 3) crack(-a * 0.3, -b * 0.9, of(1.1, 1.8), 1);
  return { P: P.slice(0, 24), C };
}
const TILE = `${HEAD}${GRAIN}uniform vec2 uPt[24]; uniform vec4 uCrack[16]; uniform float uPts, uCracks, uHalf, uSeed, uCap; uniform vec4 uCell; uniform sampler2D uLetters; uniform float uLetter; in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 n;
float letter(vec2 q) { vec2 c = vec2(q.x, q.y) * GLYPHS + .5, k = clamp(c, .012, .988); return texture(uLetters, vec2((uLetter + k.x) / 9., k.y)).r + length(c - k) / GLYPHS; }
float outline(vec2 q) {
  float d = dot(q - uPt[0], q - uPt[0]), s = 1.; int N = int(uPts); for (int i = 0, j = N - 1; i < N; j = i, i++) { vec2 e = uPt[j] - uPt[i], w = q - uPt[i], b = w - e * clamp(dot(w, e) / dot(e, e), 0., 1.); d = min(d, dot(b, b)); bvec3 c = bvec3(q.y >= uPt[i].y, q.y < uPt[j].y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) s = -s; }
  float chip = mix(.12, 1., smoothstep(0., 3.5, uHalf - abs(q.x))); return s * sqrt(d) + chip * (2.7 * pow(noise(q / 4.6 + uSeed), 2.) + .55 * noise(q / 2.3 + uSeed)); }
float cracks(vec2 q, out float side) { float d = 1e3; side = 0.; vec2 b = q + (vec2(noise(q / 3. + uSeed), noise(q / 3. + uSeed + 7.)) - .5) * 2.4; for (int i = 0; i < 16; i++) { if (float(i) >= uCracks) break; vec4 c = uCrack[i]; vec2 e = c.zw - c.xy, w = b - c.xy; float h = clamp(dot(w, e) / dot(e, e), 0., 1.), l = length(w - e * h); if (l < d) { d = l; side = sign(e.x * w.y - e.y * w.x); } } return d; }
/* the snow on the ice lies in drifts. It's melted around the number and blown away at the edge */
float dust(vec2 q, float sd, float num) { float a = noise(q / 13. + uSeed) * .6 + noise(q / 5. + uSeed + 3.) * .4, b = noise(vec2(q.x * .35 + q.y * .2, q.y) / 3.6 + uSeed); return smoothstep(.40, .64, a + (b - .5) * .30) * smoothstep(-1.4, -4.6, sd) * smoothstep(.8, 4.2, num); }
float tall(vec2 q) { float sd = outline(q), s, c = cracks(q, s), num = letter(vec2(q.x, q.y) / uCap) * uCap; return dust(q, sd, num) * 1.7 + (noise(q / 6. + uSeed) - .5) * 1.1 + (noise(q / 2.1 + uSeed) - .5) * .5 + s * .35 * exp(-c / 3.) - 1.2 * exp(-c * c / .5) - 1.6 * smoothstep(.6, -.6, num); }
void main() {
  vec4 a = vec4(0.), b = vec4(0.); vec2 one = uCell.zw * vec2(dFdx(vUV.x), dFdy(vUV.y));
  for (int k = 0; k < 4; k++) {
    vec2 q = uCell.xy + vec2(vUV.x, 1. - vUV.y) * uCell.zw + (vec2(k & 1, k >> 1) - .5) * .5 * one; float sd = outline(q), s, c = cracks(q, s), num = letter(q / uCap) * uCap, h = tall(q), e = .55;
    vec2 g = vec2(tall(q - vec2(e, 0.)) - tall(q + vec2(e, 0.)), tall(q - vec2(0., e)) - tall(q + vec2(0., e))) / (2. * e); vec3 N = normalize(vec3(g, 1.));
    float veil = noise(q / 9. + uSeed + 20.) * .6 + noise(q / 3.2 + uSeed + 30.) * .4, bright = exp(-c / .55) * .9 + exp(-c / 3.2) * .30, bubbles = smoothstep(.74, .92, noise(q / 1.25 + uSeed + 50.)) * .5;
    a += vec4(.5 + sd / 24., dust(q, sd, num), min(bright + bubbles * .4, 1.), veil) * .25; b += vec4(N.xy * .5 + .5, .5 + num / 16., .5 + .5 * s * exp(-c / 7.)) * .25; }
  o = a; n = b;
}`;

const FLOE_VS = `${HEAD}layout(location=0) in vec4 aAt; layout(location=1) in vec4 aBody; layout(location=2) in vec4 aTint; uniform vec2 uPlan; uniform vec4 uCell; uniform vec2 uGrid; out vec2 vQ, vAt; flat out vec4 vBody, vTint; flat out vec2 vDown; flat out vec4 vTile;
/* aAt: middle, turn, half of the width. aBody: light, how much of it is there, its place in the tiles, and where it's cut off while its width changes. aTint: colour, and one more light when the pointer is on it */
void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float c = cos(aAt.z), s = sin(aAt.z); vec2 q = vec2(k.x * (aAt.w + 4.), k.y > 0. ? ${(FACE + THICK + 5).toFixed(1)} : ${(-FACE - 4).toFixed(1)}); vQ = q; vec2 p = aAt.xy - vec2(0., ${(THICK / 2).toFixed(1)}) + vec2(c * q.x - s * q.y, s * q.x + c * q.y); vAt = p; vDown = vec2(s, c); vBody = aBody; vTint = aTint; vTile = vec4(mod(aBody.z, uGrid.x), floor(aBody.z / uGrid.x), 1. / uGrid); p /= uPlan; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const FLOE_FS = `${HEAD}uniform sampler2D uIce, uForm, uShape; uniform vec4 uCell; uniform vec3 uMoonDir, uMoon, uSky; uniform float uUnit; uniform vec2 uPlan; in vec2 vQ, vAt; flat in vec4 vBody, vTint; flat in vec2 vDown; flat in vec4 vTile; out vec4 o;
vec2 on(vec2 q) { vec2 t = clamp((q - uCell.xy) / uCell.zw, .004, .996); return (vTile.xy + vec2(t.x, 1. - t.y)) * vTile.zw; }
/* While the number of a floe changes, the ice breaks off on both sides. veil makes this edge rough */
float broken(vec2 q, float veil) { return max(abs(q.x) - vBody.w, (abs(q.x) + abs(q.y) - vBody.w - ${(FACE - 9).toFixed(1)}) * .707) + max(veil - .30, 0.) * 6.; }
float edge(vec2 q) { vec4 t = textureLod(uIce, on(q), 0.); return max((t.r - .5) * 24., broken(q, t.a)); }
void main() {
  vec4 a = textureLod(uIce, on(vQ), 0.), b = textureLod(uForm, on(vQ), 0.); float px = uUnit * .75, sd = max((a.r - .5) * 24., broken(vQ, a.a)), low = 1e3, at = 0.; float was = sd; for (int i = 1; i <= 10; i++) { float t = float(i) / 10., d = edge(vQ - vDown * ${THICK.toFixed(1)} * t); low = min(low, d); if (d < 0. && at == 0.) at = t - .1 * clamp(d / min(d - was, -1e-3), 0., 1.); was = d; }
  float top = smoothstep(px, -px, sd), body = smoothstep(px, -px, min(sd, low)); if (body < .004) discard;
  float lamp = vBody.x * (1. + .35 * vTint.w), moon = texture(uShape, vec2(vAt.x, uPlan.y - vAt.y) / uPlan).w; vec3 C = vTint.rgb, N = normalize(vec3((b.rg - .5) * 2., .9)); float ndl = max(dot(N, uMoonDir), 0.), num = (b.b - .5) * 16.;
  /* the upper side: the ice shines from inside, most of all at its broken edge and in its cracks. The snow on it is white from the moon, and only a little of the light comes through */
  float veil = a.a, rim = exp(min(sd, 0.) / 1.25), bank = exp(min(sd, 0.) / 5.5), hot = max(C.r, .0), t = clamp(.12 + .95 * smoothstep(.25, .75, veil) + .45 * bank - .25, 0., 1.); vec3 deep = C * mix(.40, .84, smoothstep(.12, .55, hot)), pure = mix(C, vec3(dot(C, vec3(.3, .6, .1))) + .5, mix(.30, .62, smoothstep(.4, .9, hot))) * 1.12;
  vec3 ice = mix(deep, C, t) * (.86 + .34 * ndl) * (1. + .22 * (b.a - .5)); ice = mix(ice, pure, clamp(rim * .85 + a.b * .75, 0., 1.));
  vec3 white = vec3(.82, .89, .96), snow = white * (uMoon * ndl * (.35 + .65 * moon) * 1.65 + uSky * 1.6) * .8 + C * .78, lit = mix(ice, snow, a.g * .80);
  vec3 pale = vec3(.36, .55, .72) * (uMoon * (.25 + .95 * ndl) * (.45 + .55 * moon) + uSky * 1.6) * (.8 + .5 * veil) + vec3(.55, .70, .82) * uMoon * (rim * .55 + a.b * .35), cold = mix(pale, white * (uMoon * ndl * 1.35 * (.4 + .6 * moon) + uSky * 1.8), a.g * .8) + vec3(C.r * .1, C.g * .5, C.b) * .02;
  vec3 c = mix(cold, lit, lamp);
  /* the number is a hole in the ice, down to the black water. Its lower border catches the light */
  float hole = smoothstep(px, -px, num) * step(90., vBody.w); c = mix(c, vec3(.004, .012, .028) + C * .012, hole);
  /* the front side: clear, broken ice, where the light comes straight out. It gets darker towards the water, and lemon turns greener there, not darker */
  float grain_ = textureLod(uIce, on(vec2(vQ.x, vQ.y * .12)), 0.).a, down = clamp(at, 0., 1.); vec3 wet = mix(C, vec3(C.r * .42, C.g * .80, C.b * .8 + .05 * C.g), smoothstep(.15, 1., down) * .8), front = mix(vec3(.085, .150, .215) * (.7 + .8 * grain_), wet * (.50 + .85 * smoothstep(.3, .75, grain_)) + (C * .5 + .30) * exp(-max(sd, 0.) / .55) * .8, lamp); front *= mix(1.05, .60, smoothstep(.45, 1., down));
  o = vec4(mix(front, c, top), 1.) * body * vBody.y;
}`;

/* ------------------------------------------------------------------ gates */
const GATE_VS = `${HEAD}uniform vec2 uPlan; uniform vec4 uBox; out vec2 vP; void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vP = k * uBox.zw; vec2 p = (uBox.xy + vP) / uPlan; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
/* uGap: half of the gap, half of the river, how much light, how red. The arms slide out of the banks */
const ARM_FS = `${HEAD}${GRAIN}uniform vec4 uGap; uniform vec3 uMoon, uSky; uniform float uUnit, uSeed; in vec2 vP; out vec4 o;
void main() {
  float x = abs(vP.x), y = vP.y, px = uUnit * .75, right = step(0., vP.x), len = x - uGap.x, wall = uGap.y + 3.5 + 2. * noise(vec2(y / 3., uSeed + right * 9.));
  float arm = smoothstep(-px, px, len) * smoothstep(px, -px, abs(y) - 3.) * smoothstep(px, -px, x - wall), under = smoothstep(-px, px, len) * smoothstep(px, -px, abs(y - 3.) - 3.) * smoothstep(px, -px, x - wall), all = max(arm, under); if (all < .004) discard;
  float n = noise(vec2(vP.x / 7., y * 1.1 + uSeed)), rime = noise(vec2(vP.x / 17., uSeed + 5.)) * .7 + noise(vec2(vP.x / 6.3, uSeed + 9.)) * .3, cap = smoothstep(.5 + px, -.5 - px, y + 3. - .9 - 2.4 * smoothstep(.25, .85, rime) - 2.6 * smoothstep(16., 0., wall - x)), bank = smoothstep(12., 0., wall - x);
  vec3 steel = vec3(.0065, .0105, .0185) * (.6 + .9 * n) + uMoon * vec3(.26, .34, .42) * exp(-max(y + 3., 0.) / .34) * .55 + vec3(.004, .008, .016) * smoothstep(1., 3., y), snow = vec3(.80, .89, .97) * (uMoon * (.62 - .10 * y) + uSky * 1.4); vec3 c = mix(steel, snow, cap * mix(.80, 1., bank)), low = vec3(.0035, .0065, .0125);
  c = mix(low, c, arm); float near = exp(-max(len, 0.) / 7.), tip = smoothstep(2.4, 1.2, len); c += vec3(.42, .70, 1.) * uGap.z * (near * .22 * (.4 + .6 * arm) + tip * 1.5 * smoothstep(5.2, 3., y));
  o = vec4(c, 1.) * all;
}`;
/* The line of light in the gap: it's exactly as long as the gap is wide */
const BEAM_FS = `${HEAD}uniform vec4 uGap; uniform float uUnit; in vec2 vP; out vec4 o;
void main() { float x = max(abs(vP.x) - uGap.x, 0.), y = abs(vP.y), core = max(.62, .55 * uUnit), w = exp(-x * x / (core * core * 1.4)), k = uGap.z; vec3 c = vec3(.80, .93, 1.) * exp(-y * y / (core * core)) * w * 3.4 + vec3(.34, .66, 1.) * (exp(-length(vec2(x * 1.6, y)) / 2.2) * .55 + exp(-length(vec2(x * 1.2, y)) / 7.) * .16); o = vec4(c * k, 0.); }`;
/* A small red lamp on the right bank of the last gate */
const LAMP_FS = `${HEAD}uniform vec4 uGap; uniform vec3 uRed; uniform float uUnit; in vec2 vP; out vec4 o;
void main() { float r = length(vP), px = uUnit * .75, body = smoothstep(px, -px, r - 5.6), glass = smoothstep(px, -px, r - 4.1), k = uGap.z; vec3 c = mix(vec3(.020, .030, .046), mix(vec3(.030, .040, .058), uRed * 1.5 + .05, k), glass); vec3 halo = uRed * vec3(1., .72, .60) * k * (.75 * exp(-max(r - 5., 0.) / 4.) + .20 * exp(-r / 14.)) * (1. - glass); o = vec4(c * body + halo, body * step(.001, uGap.w)); }`;

/* ------------------------------------------------------------------ numbers */
const NUMBERS = "123456789", SLIM = [0.58, 0.82, 0.94, 1, 1, 1, 1, 1, 1], BOX = 192, CAPS = 84;
/* The distance to the outline of each number, so that it's sharp in every size. A 1 has to fit into the narrowest floe, so it's a slim one */
function letters() {
  const n = NUMBERS.length, c = new OffscreenCanvas(BOX * n, BOX), x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; let px = 118; x.font = `700 ${px}px Geist, system-ui, sans-serif`; px *= CAPS / x.measureText("5").actualBoundingBoxAscent; x.font = `700 ${px}px Geist, system-ui, sans-serif`;
  [...NUMBERS].forEach((s, i) => { const m = x.measureText(s), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft; x.setTransform(SLIM[i], 0, 0, 1, i * BOX + BOX / 2, 0); x.fillText(s, -w / 2 + m.actualBoundingBoxLeft - (i ? 0 : w * 0.10), BOX / 2 + CAPS / 2); });      // the stem of the 1 stands on the right side of it, so the whole number moves a little to the left
  x.setTransform(1, 0, 0, 1, 0, 0);
  const D = x.getImageData(0, 0, BOX * n, BOX).data, out = new Float32Array(BOX * BOX * n), F = new Float64Array(BOX), Z = new Float64Array(BOX + 1), Q = new Int32Array(BOX), BIG = 1e20;
  const line_ = (g, at, step) => { for (let q = 0; q < BOX; q++) F[q] = g[at + q * step]; let k = 0; Q[0] = 0; Z[0] = -BIG; Z[1] = BIG; for (let q = 1; q < BOX; q++) { let s; do { const r = Q[k]; s = (F[q] - F[r] + q * q - r * r) / (q - r) / 2; } while (s <= Z[k] && --k > -1); k++; Q[k] = q; Z[k] = s; Z[k + 1] = BIG; } for (let q = 0, j = 0; q < BOX; q++) { while (Z[j + 1] < q) j++; const r = Q[j]; g[at + q * step] = F[r] + (q - r) * (q - r); } };
  for (let i = 0; i < n; i++) { const a = new Float64Array(BOX * BOX), b = new Float64Array(BOX * BOX); for (let y = 0; y < BOX; y++) for (let k = 0; k < BOX; k++) { const v = D[4 * (y * BOX * n + i * BOX + k) + 3] / 255, d = 0.5 - v, j = y * BOX + k; a[j] = v >= 1 ? 0 : v <= 0 ? BIG : Math.max(0, d) ** 2; b[j] = v >= 1 ? BIG : v <= 0 ? 0 : Math.max(0, -d) ** 2; }
    for (const g of [a, b]) { for (let k = 0; k < BOX; k++) line_(g, k, BOX); for (let k = 0; k < BOX; k++) line_(g, k * BOX, 1); } for (let y = 0; y < BOX; y++) for (let k = 0; k < BOX; k++) { const j = y * BOX + k; out[y * BOX * n + i * BOX + k] = (Math.sqrt(a[j]) - Math.sqrt(b[j])) / CAPS; } }
  const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, BOX * n, BOX); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BOX * n, BOX, gl.RED, gl.FLOAT, out); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return tex;
}
const MARK_VS = `${HEAD}layout(location=0) in vec4 aAt; layout(location=1) in vec4 aMore; layout(location=2) in vec4 aColor; uniform vec2 uSize; out vec2 q; flat out vec4 vColor; flat out float vG; void main() { vec2 k = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * vec2(.62, .72); q = k; vG = aMore.x; vColor = aColor; vec2 p = (aAt.xy + aAt.w * vec2(k.x * cos(aAt.z) - k.y * sin(aAt.z), k.x * sin(aAt.z) + k.y * cos(aAt.z))) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const MARK_FS = `${HEAD}uniform sampler2D uLetters; in vec2 q; flat in vec4 vColor; flat in float vG; out vec4 o; vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() { vec2 c = q * ${(CAPS / BOX).toFixed(6)} + .5; float d = texture(uLetters, vec2((vG + clamp(c.x, .012, .988)) / 9., c.y)).r, w = max(fwidth(q.y), 1e-4) * .72, a = smoothstep(w, -w, d) * vColor.a; if (a < .004) discard; o = vec4(srgb(vColor.rgb) * a, a); }`;

const NAVY = [0.0022, 0.0085, 0.024];

/* ------------------------------------------------------------------ all of it */
const GRID = [4, 4];
const Ice = {
  start() {
    this.letters = letters(); this.key = ""; this.tiles = []; const v = gl.createVertexArray(), b = gl.createBuffer(), v2 = gl.createVertexArray(), b2 = gl.createBuffer(); for (const [a, c] of [[v, b], [v2, b2]]) { gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, c); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); } } gl.bindVertexArray(null); this.floes = { v, b }; this.marks = { v: v2, b: b2 };
  },
  size(P) { this.cap = Math.min(30, Math.max(26, 20 / P.k)); const s = Math.min(5, (1.3 * G.w) / P.w), key = `${s.toFixed(3)}|${this.cap.toFixed(2)}`; if (key === this.key) return; this.key = key; this.tiles = []; this.cell = [-54, -28, 108, 56]; this.cw = Math.round(this.cell[2] * s); this.ch = Math.round(this.cell[3] * s); },
  /* The tile of floe i with the number n. There's room for 16, and the one that nobody has used for the longest time makes room */
  tile(i, n) {
    const t = this.tiles.find((q) => q.i === i && q.n === n); if (t) { t.used = G.frame; return t.at; } let at = this.tiles.length; if (at >= GRID[0] * GRID[1]) { const old = this.tiles.reduce((a, q) => (q.used < a.used ? q : a)); at = old.at; this.tiles.splice(this.tiles.indexOf(old), 1); } this.tiles.push({ i, n, at, used: G.frame });
    const T = target("ice", this.cw * GRID[0], this.ch * GRID[1], { format: "RGBA8", count: 2 }), { P: O, C } = shapeOf(n, i + 1), p = program("tile", FULL_VS, TILE.replace(/GLYPHS/g, (CAPS / BOX).toFixed(6))); into(T); gl.viewport((at % GRID[0]) * this.cw, Math.floor(at / GRID[0]) * this.ch, this.cw, this.ch); gl.disable(gl.BLEND);
    use(p, { uPts: O.length, uCracks: C.length, uHalf: wide(n) / 2, uSeed: i * 7.31 + n * 3.7, uCap: this.cap, uCell: Object.assign(this.cell.slice(), { vec4: true }), uLetters: { tex: this.letters }, uLetter: n - 1 }); gl.uniform2fv(p.u.uPt, new Float32Array(O.flat())); if (C.length) gl.uniform4fv(p.u.uCrack, new Float32Array(C.flat())); full(); return at;
  },
  /* list: { x, y, turn, n, wide, light, show, over, i } */
  draw(P, list, light) {
    const D = []; for (const f of list) if (f.show > 0.003) D.push(f.x, f.y, (f.turn * Math.PI) / 180, f.wide / 2, f.light, f.show, this.tile(f.i, f.n), f.cut ?? 99, ...shining(f), f.over || 0); if (!D.length) return; into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, this.floes.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW); const T = target("ice", this.cw * GRID[0], this.ch * GRID[1], { format: "RGBA8", count: 2 });
    use(program("floe", FLOE_VS, FLOE_FS), { ...light, uPlan: [P.w, P.h], uCell: Object.assign(this.cell.slice(), { vec4: true }), uGrid: GRID, uIce: { tex: T.all[0] }, uForm: { tex: T.all[1] }, uShape: { tex: Land.shown.all[1] }, uUnit: P.w / Kit.w }); gl.bindVertexArray(this.floes.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 12); gl.disable(gl.BLEND);
  },
  box(name, fs, x, y, a, b, values) { use(program(name, GATE_VS, fs), { ...values, uBox: Object.assign([x, y, a, b], { vec4: true }) }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
  four: (...a) => Object.assign(a, { vec4: true }),
  /* half: half of the breadth of the river at each gate */
  arms(P, gaps, half, light) { into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); P.gates.forEach((g, i) => this.box("arm", ARM_FS, g.x, g.y, half[i] + 14, 14, { ...light, uPlan: [P.w, P.h], uUnit: P.w / Kit.w, uSeed: i * 3.3, uGap: this.four(gaps[i] / 2, half[i], Math.min(1, 0.25 + gaps[i] / 9), 0) })); gl.disable(gl.BLEND); },
  /* shine: how bright the line of each gate is */
  beams(P, gaps, shine) { into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); P.gates.forEach((g, i) => { if (gaps[i] > 0.05) this.box("beam", BEAM_FS, g.x, g.y, gaps[i] / 2 + 26, 26, { uPlan: [P.w, P.h], uUnit: P.w / Kit.w, uGap: this.four(gaps[i] / 2, 0, Math.min(1, gaps[i] / 5) * shine[i], 0) }); }); gl.disable(gl.BLEND); },
  lamp(P, half, k) { if (!(k > 0.004)) return; const g = P.gates[6]; into(Kit.main); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.box("lamp", LAMP_FS, g.x + half[6] + 14, g.y - 3, 46, 46, { uPlan: [P.w, P.h], uUnit: P.w / Kit.w, uRed: G.c.bad, uGap: this.four(0, 0, k, k) }); gl.disable(gl.BLEND); },
  /* The numbers lie on the finished picture, so they're as sharp as the screen */
  write(P, list) {
    const D = []; for (const f of list) if ((f.ink ?? f.show) > 0.004) D.push(f.x * P.k, (f.y - THICK / 2) * P.k, (0.35 * f.turn * Math.PI) / 180, this.cap * P.k, f.n - 1, 0, 0, 0, ...(f.ink_ || NAVY), f.ink ?? f.show); if (!D.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.marks.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW); into(null); use(program("mark", MARK_VS, MARK_FS), { uLetters: { tex: this.letters }, uSize: [G.W, G.H] }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.marks.v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 12); gl.disable(gl.BLEND);
  },
};
