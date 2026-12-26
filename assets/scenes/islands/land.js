/* The land: five islands, and a ridge under the water for each edge of the graph. It's a height field, and it is made once for each shape
   of the picture:
     shape    the islands and the ridges, smooth, with the distance to each crest and the owner of each place
     high     the same land with gullies, rock and snow drifts
     light    how much of the sun and of the sky reaches each place
     ground   the lit colour of the land, for the current theme
     view     what the camera sees in each pixel: the height of the land, and twice where the edge of a rock runs through the pixel
   One unit of the land is one pixel of a picture that is 1280 wide. Heights are in units of weight, so a crest at −4 is an edge of weight 4. */
"use strict";
const UNIT = 9.5, DEEP = -17, PARTS = 16;
/* a, b, weight, depth of the crest. 0–1 and 1–3 have the same weight, and the second one comes out a little later. */
const EDGES = [[0, 1, 2, 2], [0, 2, 4, 4], [1, 2, 1, 1], [1, 3, 2, 2.2], [2, 4, 7, 7], [3, 4, 5, 5]].map(([a, b, w, depth]) => ({ a, b, w, depth }));
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const LIGHT = unit([-0.66, 0.40, 0.64]);   // where the light comes from

/* ------------------------------------------------- where everything is */
function place() {
  /* A phone sees a world that is 900 wide, and all others see at least 1280 × 640. On a wide screen the world gets wider and not flatter: there's more
     sea at both sides, and the ridges are longer. */
  const tall = G.W < 1.3 * G.H, k = tall ? G.W / 900 : Math.min(G.W / 1280, G.H / 640), w = G.W / k, h = G.H / k, more = tall ? 0 : w - 1280, X = (x) => w / 2 + (x - (tall ? 450 : 640)) * (1 + Math.min(0.3, more / 2560));
  const a = ((tall ? 56 : 53) * Math.PI) / 180, f = h / 2 / Math.tan(((tall ? 17 : 16) * Math.PI) / 180);
  const F = [0, Math.cos(a), -Math.sin(a)], U = [0, Math.sin(a), Math.cos(a)], C = [0, -F[1] * f, -F[2] * f];
  /* to: from the land to the screen (CSS pixels). from: from the screen (pixels of the land's picture) to the place at height z */
  const to = (x, y, z) => { const q = y - C[1], r = z * UNIT - C[2], d = q * F[1] + r * F[2]; return [(w / 2 + (f * x) / d) * k, (h / 2 - (f * (q * U[1] + r * U[2])) / d) * k]; };
  const from = (sx, sy, z) => { const b = h / 2 - sy, d = [sx - w / 2, F[1] * f + U[1] * b, F[2] * f + U[2] * b], t = (z * UNIT - C[2]) / d[2]; return [d[0] * t, C[1] + d[1] * t]; };
  const spots = tall ? [[166, 0.45], [374, 0.17], [326, 0.69], [654, 0.175], [650, 0.695]] : [[190, 0.405], [498, 0.17], [474, 0.63], [946, 0.175], [964, 0.635]];
  const size = tall ? [78, 74, 80, 74, 77] : [80, 74, 82, 76, 79], top = [2.1, 2.3, 2, 2.2, 2.1];
  const nodes = spots.map(([x, y], i) => ({ at: from(X(x), y * h, top[i]), r: size[i], top: top[i] }));
  const bend = [[0.07, 0.02], [-0.07, 0.025], [0.05, -0.03], [0.05, 0.025], [-0.05, -0.02], [0.06, 0.02]];
  const edges = EDGES.map((e, j) => {
    const A = nodes[e.a].at, B = nodes[e.b].at, dx = B[0] - A[0], dy = B[1] - A[1], line = [];
    for (let i = 0; i <= PARTS; i++) { const t = i / PARTS, o = bend[j][0] * Math.sin(Math.PI * t) + bend[j][1] * Math.sin(2 * Math.PI * t); line.push([A[0] + dx * t - dy * o, A[1] + dy * t + dx * o]); }
    // the number stands in the middle between the two coasts. On a phone island 4 reaches farther to the west than island 2 to the east
    const t = (tall && j === 4 ? 0.462 : 0.5) * PARTS, i = Math.min(PARTS - 1, Math.floor(t)), mid = [0, 1].map((a) => mix(line[i][a], line[i + 1][a], t - i));
    return { ...e, line, mid, length: Math.hypot(dx, dy) };
  });
  /* The tide gauge is a straight staff that runs down into the water towards the camera, like a gauge on the wall of a harbour. In the picture
     it's upright, the marks have enough room for numbers, and the water line on it is real: s is the depth, and y the place in the picture. */
  const gx = X(tall ? 812 : 1172), g0 = from(gx, h * (tall ? 0.13 : 0.15), 0), g8 = from(gx, h * (tall ? 0.80 : 0.77), -8), staff = (s) => [mix(g0[0], g8[0], s / 8), mix(g0[1], g8[1], s / 8), -s];
  const line = (s) => { const [, y, z] = staff(s), q = y - C[1], r = z * UNIT - C[2]; return [(h / 2) * (q * F[1] + r * F[2]) - f * (q * U[1] + r * U[2]), q * F[1] + r * F[2]]; }, [a0, c0] = line(0), [a1, c1] = line(1);
  const gauge = { x: gx * k, y: (s) => to(...staff(s))[1], s: (y) => { const v = y / k; return (a0 - v * c0) / (v * (c1 - c0) - (a1 - a0)); }, line: [a0, a1 - a0, c0, c1 - c0] };
  /* In calm water the sun or the moon would be here in the picture, in the corner at the top left. The water shows it in many pieces. */
  const [mx, my] = tall ? [120, 118] : [66 + 0.25 * more, 92], mirror = unit([mx - w / 2, F[1] * f + U[1] * (h / 2 - my), -F[2] * f - U[2] * (h / 2 - my)]);
  const xs = nodes.map((n) => n.at[0]), ys = nodes.map((n) => n.at[1]), M = 235, org = [Math.min(...xs) - M, Math.min(...ys) - M], ext = [Math.max(...xs) + M - org[0], Math.max(...ys) + M - org[1]];
  return { tall, w, h, k, f, F, U, C, to, from, nodes, edges, gauge, mirror, org, ext, fat: clamp(0.72 / k + 0.28, 1, 1.9), steep: tall ? 1.3 : 1, rays: { uC: C, uFw: F.map((x) => x * f), uRt: [w / 2, 0, 0], uUp: U.map((x) => (x * h) / 2), uOrg: org, uExt: ext, uV: UNIT } };
}

/* ------------------------------------------------------------- shaders */
const WORLD = `
uniform vec3 uC, uFw, uRt, uUp; uniform vec2 uOrg, uExt; uniform float uV;
vec3 ray(vec2 uv) { vec2 q = uv * 2. - 1.; return uFw + uRt * q.x + uUp * q.y; }
vec2 at(vec3 d, float z) { return uC.xy + d.xy * ((z * uV - uC.z) / d.z); }
vec2 map(vec2 p) { return (p - uOrg) / uExt; }`;

const SHAPE = `${HEAD}${NOISE}
in vec2 vUV; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
uniform vec4 uSeg[96], uNode[5], uEdge[6], uMid[6]; uniform vec2 uOrg, uExt; uniform float uSteep;
const float K = 2.4;
float slope(float n) { return (n > 0. ? .115 - .022 * n : .115 - .055 * n) * uSteep; }   // the sides that we look at are steeper
// how far the land has fallen at a distance x: first gently (a), and then between b and c it gets as steep as s
float fall(float x, float a, float b, float c, float s) { float w = c - b, t = sat((x - b) / w); return a * x + (s - a) * (w * t * t * t * (1. - .5 * t) + max(0., x - c)); }
float crestline(float n) { return 1. - abs(2. * n - 1.); }
void main() {
  vec2 p = uOrg + vUV * uExt; float bent = 1.;
  for (int i = 0; i < 5; i++) bent = min(bent, smoothstep(50., 130., distance(p, uNode[i].xy)));
  for (int i = 0; i < 6; i++) bent = min(bent, smoothstep(8., 70., distance(p, uMid[i].xy)));
  vec2 q = p + bent * ((vec2(noise(p / 120. + 3.1), noise(p / 120. + 47.7)) - .5) * 34. + (vec2(noise(p / 41. + 9.), noise(p / 41. + 71.)) - .5) * 11.);
  float S = 0., best = -99., id = 0., dTree = 999., dSkip = 999., dCrest = 999., order = -1., along = 0., hill = 0.; bool inA = false, inB = false;
  for (int e = 0; e < 6; e++) {
    float dd = 1e9, tt = 0.; vec2 off = vec2(0.);
    for (int i = 0; i < 16; i++) {
      vec4 s = uSeg[e * 16 + i]; vec2 a = q - s.xy, b = s.zw - s.xy; float h = sat(dot(a, b) / dot(b, b)); vec2 r = a - b * h; float d = dot(r, r);
      if (d < dd) { dd = d; tt = (float(i) + h) / 16.; off = r; }
      if ((s.y > q.y) != (s.w > q.y) && q.x < (s.z - s.x) * (q.y - s.y) / (s.w - s.y) + s.x) { if (e < 3) inA = !inA; if (e > 1) inB = !inB; }
    }
    // the crest is nearly level, it's lowest in the middle, and it climbs to the island at both ends
    float d = sqrt(dd), m = abs(2. * tt - 1.) / (1. - 2. * uEdge[e].y), w = uEdge[e].x, top = -w + .45 * min(m * m, 1.) + (w - .3) * smoothstep(.62, 1.22, m);
    float z = top - fall(sqrt(dd + 5.) - 2.2, .021, 15., 58., slope(off.y / max(d, 1.)));
    S += exp(K * z); if (z > best) { best = z; id = tt < .5 ? uEdge[e].z : uEdge[e].w; }
    dCrest = min(dCrest, d);
    if (uMid[e].z >= 0.) { if (d < dTree) { dTree = d; order = uMid[e].z; along = m; } } else dSkip = min(dSkip, d);
  }
  for (int i = 0; i < 5; i++) {
    vec2 o = q - uNode[i].xy; float d = length(o), a = atan(o.y, o.x), k = float(i), n = o.y / max(d, 1.);
    float r = uNode[i].z * (1. + .13 * sin(a * 2. + k * 1.7 + .6) + .08 * sin(a * 3. + k * 2.9) + .045 * sin(a * 5. + k * 4.1)), x = d / r;
    float z = x < 1. ? uNode[i].w * (1. - pow(x, 2.7)) : -fall(d - r, .062, 4., 46., slope(n));
    S += exp(K * z); if (z > best) { best = z; id = k; }
    // rocks around the snow field, more of them at the far side, so that nothing hides the number
    // On island 0 one rock would stand alone right above the number, like a part of it, so the place behind the number stays free there.
    hill = max(hill, smoothstep(.40, .62, x) * smoothstep(1.02, .80, x) * mix(.40, 1., smoothstep(-.5, .5, n)) * (i == 0 && n > 0. ? smoothstep(8., 40., abs(o.x)) : 1.));
  }
  float rocks = crestline(noise(p / 30. + 5.3)); rocks = mix(rocks * rocks, crestline(noise(p / 15. + 1.7)), .28);
  float z = log(S + exp(K * (${DEEP.toFixed(1)} + 2.4 * fbm(p / 150.)))) / K + 1.55 * hill * rocks * mix(.12, 1., smoothstep(7., 30., dCrest));   // each ridge has a pass through the rocks
  oA = vec4(z, dTree, dSkip, dCrest); oB = vec4(id, inA ? 1. : inB ? 2. : 0., order, along);
}`;

/* Water has cut gullies into the steep sides. Each gully is a stripe that runs downhill, and the smaller ones follow the larger ones. */
const HIGH = `${HEAD}${NOISE}
in vec2 vUV; out vec4 o; uniform sampler2D uA; uniform vec4 uNode[5]; uniform vec2 uOrg, uExt;
float za(vec2 p) { return texture(uA, (p - uOrg) / uExt).x; }
// broken rock: each stone has a flat face with its own tilt
float stones(vec2 p) { vec2 i = floor(p), f = p - i; float a = 9., h = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), k = hash2(i + c), r = f - c - k; float d = dot(r, r) + .3 * k.x; if (d < a) { a = d; h = k.y - .5 + dot(r, k.yx - .5) * 1.5; } } return h; }
vec3 gully(vec2 p, vec2 dir) {
  vec2 i = floor(p), f = p - i; vec3 s = vec3(0.); float W = 0.;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 c = vec2(x, y), r = f - c - (hash2(i + c) - .5) * .9; float w = exp(-2.2 * dot(r, r)), a = 6.2832 * dot(r, dir); s += w * vec3(cos(a), -sin(a) * 6.2832 * dir); W += w; }
  return s / W;
}
void main() {
  vec2 p = uOrg + vUV * uExt; vec4 a = texture(uA, vUV); float e = 3.; vec2 g = vec2(za(p + vec2(e, 0.)) - za(p - vec2(e, 0.)), za(p + vec2(0., e)) - za(p - vec2(0., e))) / (2. * e);
  float steep = length(g), wild = smoothstep(5., 40., a.w), field = 0.;
  for (int i = 0; i < 5; i++) { float d = distance(p, uNode[i].xy) / uNode[i].z; wild *= smoothstep(.40, .85, d); field = max(field, 1. - smoothstep(.45, .8, d)); }
  // large spurs first, and then smaller gullies on their sides
  float amp = min(steep, .17) * wild, A = 5.2, f = 1. / 62.; vec3 s = vec3(0.); vec2 G = g;
  for (int i = 0; i < 5; i++) { vec2 d = vec2(-G.y, G.x) / max(length(G), 1e-4); vec3 h = gully(p * f + float(i) * 7.3, d); s += A * vec3(h.x, h.yz * f); G = g + amp * s.yz; A *= .43; f *= 1.9; }
  float bare = wild * smoothstep(.03, .10, steep), z = a.x + amp * s.x + (fbm(p / 9.) - .47) * .24 * bare;
  z += (stones(p / 15.) * .17 + stones(p / 7. + 9.) * .07) * bare; z += .016 * sin(z * 8.5 + 3. * noise(p / 40.)) * bare;   // stones, and ledges that old water has left
  z += (noise(p / vec2(23., 41.) + 3.) - .5) * .13 * max(field, smoothstep(34., 8., a.w) * smoothstep(3., 14., a.w) * .6);   // drifts of snow
  o = vec4(z, 0., 0., 1.);
}`;

const COPY = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uT; void main() { vec2 e = .25 / vec2(textureSize(uT, 0)) * 2.; ivec2 i = ivec2(vUV * vec2(textureSize(uT, 0))), m = textureSize(uT, 0) - 1; float s = 0.; for (int y = -1; y <= 0; y++) for (int x = -1; x <= 0; x++) s += texelFetch(uT, clamp(i + ivec2(x, y), ivec2(0), m), 0).r; o = vec4(s * .25, 0., 0., 1.); }`;

const SKY = `${HEAD}${WORLD}
in vec2 vUV; out vec4 o; uniform sampler2D uH; uniform vec3 uL;
float h(vec2 p) { return textureLod(uH, map(p), 0.).r * uV; }
void main() {
  vec2 p = uOrg + vUV * uExt, dir = normalize(uL.xy); float z = h(p) + .7, high = uL.z / length(uL.xy), top = -9., s = 2.4, sky = 0.;
  for (int i = 0; i < 44; i++) { top = max(top, (h(p + dir * s) - z) / s); s *= 1.1; }
  for (int k = 0; k < 10; k++) { float a = float(k) * .62832 + .2, t = 0., r = 3.; vec2 d = vec2(cos(a), sin(a)); for (int i = 0; i < 6; i++) { t = max(t, (h(p + d * r) - z) / r); r *= 1.9; } sky += 1. - t / sqrt(1. + t * t); }
  o = vec4(1. - smoothstep(high - .09, high + .09, top), sky / 10., 0., 1.);
}`;

const GROUND = `${HEAD}${NOISE}
in vec2 vUV; out vec4 o; uniform sampler2D uHigh, uLight, uA; uniform vec2 uOrg, uExt; uniform float uV; uniform vec3 uL, uSun, uSky, uRock, uSnow, uIce; ivec2 top;
float hz(ivec2 i) { return texelFetch(uHigh, clamp(i, ivec2(0), top), 0).r; }
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy); top = textureSize(uHigh, 0) - 1; float px = uExt.x / float(top.x + 1), z = hz(i); vec2 p = uOrg + vUV * uExt; vec4 a = texture(uA, vUV); vec2 li = texture(uLight, vUV).rg;
  vec2 g = vec2(hz(i + ivec2(1, 0)) - hz(i - ivec2(1, 0)), hz(i + ivec2(0, 1)) - hz(i - ivec2(0, 1))) * uV / (2. * px); int w = int(7. / px + .5);
  float e = hz(i + ivec2(w, 0)), f = hz(i - ivec2(w, 0)), n = hz(i + ivec2(0, w)), s = hz(i - ivec2(0, w)); vec2 G = vec2(e - f, n - s) * uV / (2. * float(w) * px); float hollow = (e + f + n + s) * .25 - z;
  float rough = fbm(p / 6.), patchy = noise(p / 17.) * .6 + noise(p / 7.) * .4;
  // snow lies where it's not too steep, and it stays longest in the gullies. Below the old sea only the crests and the gullies are white with ice
  float close = smoothstep(36., 8., a.w + (patchy - .5) * 22.), cold = 1. - smoothstep(.50, .86, length(G) * (1. - .55 * close) + (rough - .5) * .5 + (patchy - .5) * .35 - hollow * 1.6);
  float old = smoothstep(-.5, .25, z + (patchy - .5) * .7), crest = cold * smoothstep(78., 40., a.w + (patchy - .5) * 30.), path = smoothstep(30., 12., a.w + (patchy - .5) * 20. + (rough - .5) * 10.), under = max(crest * .97, smoothstep(.05, .22, hollow - (rough - .5) * .20 - (patchy - .5) * .16) * .74 * smoothstep(.30, .56, noise(p / 74. + 2.6)) + .05);
  under = max(under, path * .94); cold = max(cold, path * .9);
  float pale = mix(under, cold, old); li.r = mix(mix(li.r, 1., .45 + .25 * close), li.r, old); g *= 1. + .9 * smoothstep(34., 10., a.w) * (1. - old);
  vec3 rock = uRock * (.55 + 1.0 * rough) * (1. + .5 * smoothstep(.55, .85, noise(p / 3.7))), ice = mix(uIce, uSnow, smoothstep(-.5, .25, z));
  // Where a ridge climbs to its island it can lie in the shadow. Water bends and scatters the light, so there it comes from above: one can follow
  // each ridge to both of its islands
  float climb = (1. - old) * smoothstep(34., 14., a.w) * smoothstep(.16, .60, length(G)); li.r = mix(li.r, 1., .8 * climb);
  vec3 N = normalize(vec3(-g * mix(1.15, .85, pale), 1.)); float d = mix(dot(N, uL), max(dot(N, uL), N.z * uL.z), .8 * climb), sun = max(d, 0.), soft = max(0., (d + .2) / 1.2);
  vec3 c = mix(rock, ice, pale) * (uSun * mix(sun, soft, .4 * pale) * li.r + uSky * li.g * (.45 + .55 * N.z));
  o = vec4(sqrt(sat(c)), pale);
}`;

const LOOK_VS = `${HEAD}${WORLD}
uniform sampler2D uH; uniform vec2 uGrid, uJit, uHalf; uniform vec3 uN, uUn; uniform float uF; out float vZ;
void main() {
  vec2 u = vec2(float(gl_VertexID >> 1), float(gl_InstanceID + (gl_VertexID & 1))) / uGrid; vZ = textureLod(uH, u, 0.).r;
  vec3 p = vec3(uOrg + u * uExt, vZ * uV) - uC; float d = dot(p, uN); gl_Position = vec4(p.x * uF / uHalf.x + uJit.x * d, dot(p, uUn) * uF / uHalf.y + uJit.y * d, (d * 4200. - 2. * 4000. * 200.) / 3800., d);
}`;
const LOOK_FS = `${HEAD}in float vZ; out vec4 o; void main() { o = vec4(vZ); }`;
/* Eight heights in each pixel become two: the front one, the one behind it, and the share of the front one. */
const EDGE = `${HEAD}out vec4 o; uniform sampler2D uP, uQ;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uP, i, 0), b = texelFetch(uQ, i, 0); vec4 u = max(a, b), d = min(a, b); float hi = max(max(u.x, u.y), max(u.z, u.w)), lo = min(min(d.x, d.y), min(d.z, d.w));
  if (hi - lo < .45) { float m = (dot(a, vec4(1.)) + dot(b, vec4(1.))) / 8.; o = vec4(m, m, 1., lo); return; }
  vec4 s = step(vec4(.5 * (hi + lo)), a), t = step(vec4(.5 * (hi + lo)), b); float n = dot(s, vec4(1.)) + dot(t, vec4(1.)); o = vec4((dot(a, s) + dot(b, t)) / n, (dot(a, 1. - s) + dot(b, 1. - t)) / (8. - n), n / 8., lo);
}`;
/* The fourth value is the lowest height around the pixel: the water behind a rock needs a colour too. */
const LOWEST = `${HEAD}out vec4 o; uniform sampler2D uT; uniform vec2 uStep;
void main() { ivec2 i = ivec2(gl_FragCoord.xy), m = textureSize(uT, 0) - 1; vec4 v = texelFetch(uT, i, 0); for (int k = -3; k <= 3; k++) v.w = min(v.w, texelFetch(uT, clamp(i + k * ivec2(uStep), ivec2(0), m), 0).w); o = v; }`;

/* ------------------------------------------------------------- the work */
const TREE = [2, 0, 3, 5];      // the edges in the tree, in the order in which they come out of the water

/* The land needs some large pictures. They're drawn in strips, so that a small GPU can do other work in between. */
function strips(t) { const n = 8; gl.enable(gl.SCISSOR_TEST); for (let i = 0; i < n; i++) { const y = Math.floor((t.h * i) / n); gl.scissor(0, y, t.w, Math.floor((t.h * (i + 1)) / n) - y); full(); gl.flush(); } gl.disable(gl.SCISSOR_TEST); }
function carve(L) {
  const rho = L.k * G.dpr * 1.2, big = Math.min(rho, 3000 / Math.max(...L.ext)), w = L.ext[0] * big, h = L.ext[1] * big;
  const seg = [], edge = [], mid = [], node = L.nodes.flatMap((n) => [...n.at, n.r, n.top]);
  // on a phone the islands 2 and 4 are so close that their sides lift the crest between them by 0.1, so there the ridge itself lies a little deeper
  L.edges.forEach((e, j) => { for (let i = 0; i < PARTS; i++) seg.push(...e.line[i], ...e.line[i + 1]); edge.push(e.depth + (L.tall && e.w === 7 ? 0.13 : 0), Math.min(0.42, 78 / e.length), e.a, e.b); mid.push(...e.mid, TREE.indexOf(j), 0); });
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  const shape = target("shape", w / 2, h / 2, { count: 2 }), box = { uOrg: L.org, uExt: L.ext };
  gl.bindTexture(gl.TEXTURE_2D, shape.all[1]); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
  into(shape); use(program("shape", FULL_VS, SHAPE), { ...box, uSeg: seg, uNode: node, uEdge: edge, uMid: mid, uSteep: L.steep }); strips(shape);
  const high = target("high", w, h, { format: "R32F", near: true }); into(high); use(program("high", FULL_VS, HIGH), { ...box, uA: shape, uNode: node }); strips(high);
  const low = target("low", w / 2, h / 2, { format: "R16F", mips: true }); into(low); use(program("copy", FULL_VS, COPY), { uT: high }); full(); smaller(low);
  const light = target("light", w / 2, h / 2, { format: "RGBA8" }); into(light); use(program("sky", FULL_VS, SKY), { ...L.rays, uH: low, uL: LIGHT }); strips(light);
  Object.assign(L, { shape, who: { tex: shape.all[1] }, high, low, light });
}

/* The colours of the land depend on the theme. */
const DAY = () => (G.dark
  ? { uSun: [0.335, 0.470, 0.590], uSky: [0.034, 0.072, 0.128], uRock: [0.042, 0.068, 0.100], uSnow: [0.78, 0.89, 0.98], uIce: [0.58, 0.80, 0.86] }
  : { uSun: [0.86, 0.87, 0.86], uSky: [0.300, 0.415, 0.560], uRock: [0.075, 0.102, 0.146], uSnow: [0.93, 0.95, 0.97], uIce: [0.72, 0.85, 0.88] });
function paint(L) {
  const g = target("ground", L.high.w, L.high.h, { format: "RGBA8", mips: true }); into(g);
  use(program("ground", FULL_VS, GROUND), { uOrg: L.org, uExt: L.ext, uV: UNIT, uL: LIGHT, uHigh: L.high, uLight: L.light, uA: L.shape, ...DAY() }); strips(g); smaller(g); L.ground = g;
}

/* The camera doesn't move, so what it sees is drawn once, with eight samples in each pixel. */
function look(L) {
  const nx = Math.round(L.ext[0] / 1.7), ny = Math.round(L.ext[1] / 1.7), S = [[1, -3], [-1, 3], [5, 1], [-3, -5], [-5, 5], [-7, -1], [3, 7], [7, -7]], p = program("look", LOOK_VS, LOOK_FS), two = [0, 1].map((i) => target(`look${i}`, G.w, G.h, { near: true, depth: true }));
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.bindVertexArray(empty);
  two.forEach((t, j) => {
    into(t); gl.clearBufferfv(gl.COLOR, 0, [DEEP, DEEP, DEEP, DEEP]);
    for (let c = 0; c < 4; c++) { const s = S[j * 4 + c]; gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(c === 0, c === 1, c === 2, c === 3); use(p, { ...L.rays, uH: L.low, uGrid: [nx, ny], uJit: [s[0] / 8 / G.w, s[1] / 8 / G.h], uHalf: [L.w / 2, L.h / 2], uN: L.F, uUn: L.U, uF: L.f }); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (nx + 1), ny); }
    gl.colorMask(true, true, true, true);
  });
  gl.disable(gl.DEPTH_TEST);
  const a = target("edgeA", G.w, G.h, { near: true }), b = target("edgeB", G.w, G.h, { near: true }), v = target("view", G.w, G.h, { near: true }), q = program("lowest", FULL_VS, LOWEST);
  into(a); use(program("edge", FULL_VS, EDGE), { uP: two[0], uQ: two[1] }); full();
  into(b); use(q, { uT: a, uStep: [1, 0] }); full(); into(v); use(q, { uT: b, uStep: [0, 1] }); full();
  [...two, a, b].forEach(drop); L.view = v;
}
