/* The sea and the picture:
     waves     two tiles with the slopes of 24 waves each. A long wave is faster than a short one, as in deep water
     caustic   a net of light rays goes through these waves, and where it gets denser the ground is brighter
     lace      a tile with foam and slow noise, made once
     coast     for each place the distance to the nearest coast, and the colour of the land there
     water     the surface with refraction, absorption, light on the ground, surf and the sky
     picture   land, water, the line of the coast and the light on the crests, sharp and in full size */
"use strict";
const TILE = [310, 104, 43];     // the size of the waves on the land

/* --------------------------------------------------------------- waves */
const WAVES = (() => {
  const r = random(7), out = [], wind = Math.atan2(-0.62, 0.78), total = [0, 0];
  for (let c = 0; c < 2; c++) for (let i = 0; i < 24; i++) {
    let m, n, l; do { const a = wind + (r() + r() - 1) * (c ? 1.5 : 0.75), q = (c ? 3 : 2.6) + r() ** 1.4 * (c ? 14 : 13); m = Math.round(Math.cos(a) * q); n = Math.round(Math.sin(a) * q); l = Math.hypot(m, n); } while (l < 2 || out.some((o) => o.c === c && o.m === m && o.n === n));
    const amp = (0.6 + 0.8 * r()) * l ** (c ? -0.35 : -0.25); total[c] += amp * amp / 2; out.push({ c, m, n, amp, phase: r() * 6.2832, speed: 5.4 * Math.sqrt((l * 6.2832) / TILE[c]) });
  }
  out.forEach((o) => { o.amp *= (o.c ? 0.070 : 0.062) / Math.sqrt(total[o.c]); }); return out;
})();
const WAVE = `${HEAD}in vec2 vUV; out vec4 o; uniform vec4 uW[48];
void main() { vec4 s = vec4(0.); for (int i = 0; i < 24; i++) { vec4 a = uW[i], b = uW[i + 24]; float x = 6.2831853 * dot(a.xy, vUV) + a.z, y = 6.2831853 * dot(b.xy, vUV) + b.z; s.xy += normalize(a.xy) * a.w * cos(x) * exp(sin(x) * .8 - .3); s.zw += normalize(b.xy) * b.w * cos(y); } o = s; }`;
const CAUSTIC_VS = `${HEAD}uniform sampler2D uT; out vec2 vP; void main() { vP = mix(vec2(-.2), vec2(1.2), vec2(float(gl_VertexID >> 1), float(gl_InstanceID + (gl_VertexID & 1))) / 180.); vec2 s = textureLod(uT, vP, 0.).zw; gl_Position = vec4((vP + s * .30) * 2. - 1., 0., 1.); }`;
const CAUSTIC_FS = `${HEAD}in vec2 vP; out vec4 o; void main() { vec2 a = dFdx(vP) * 320., b = dFdy(vP) * 320.; o = vec4(min(abs(a.x * b.y - a.y * b.x), 5.)); }`;
const LACE = `${HEAD}in vec2 vUV; out vec4 o;
vec2 h2(vec2 p, float n) { p = floor(mod(p + .5, n));   // + .5, because mod(9., 9.) can be 9. on a GPU
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973) + n * .017); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p, float n) { p *= n; vec2 i = floor(p), f = p - i, u = f * f * (3. - 2. * f); return mix(mix(h2(i, n).x, h2(i + vec2(1, 0), n).x, u.x), mix(h2(i + vec2(0, 1), n).x, h2(i + 1., n).x, u.x), u.y); }
float cell(vec2 p, float n) {
  p *= n; vec2 i = floor(p), f = p - i, at, to; float best = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), r = c + .5 + (h2(i + c, n) - .5) * .86 - f; float d = dot(r, r); if (d < best) { best = d; to = r; at = c; } }
  float wall = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = at + vec2(x, y), r = c + .5 + (h2(i + c, n) - .5) * .86 - f; if (dot(to - r, to - r) > 1e-5) wall += exp(-16. * dot(.5 * (to + r), normalize(r - to))); }
  return max(0., -log(wall) / 16.);   // a soft minimum: the holes of foam are round
}
void main() {
  vec2 w = vUV + (vec2(vn(vUV, 7.), vn(vUV + .37, 7.)) - .5) * .11 + (vec2(vn(vUV, 23.), vn(vUV + .71, 23.)) - .5) * .022;
  float s = .5 * vn(vUV, 5.) + .3 * vn(vUV + .2, 11.) + .2 * vn(vUV + .6, 23.), t = .6 * vn(vUV + .5, 4.) + .4 * vn(vUV + .1, 9.);
  o = vec4(sat(cell(w, 9.) * 2.), sat(cell(w + .3, 25.) * 2.), s, t);
}`;

/* --------------------------------------------------------------- coast */
const LEVEL = `
uniform vec4 uLevel;   // the sea, the left lake, the right lake
float level(float basin) { return basin < .5 ? uLevel.x : basin < 1.5 ? uLevel.y : uLevel.z; }`;
/* A place next to the coast knows the way to the coast from the height and the slope there. */
const SEED = `${HEAD}${LEVEL}in vec2 vUV; out vec4 o; uniform sampler2D uH, uWho; uniform vec2 uPx; float lv;
float g(vec2 u) { return textureLod(uH, u, 1.).r + lv; }
void main() {
  lv = level(textureLod(uWho, vUV, 0.).y); float c = g(vUV), l = g(vUV - vec2(uPx.x, 0.)), r = g(vUV + vec2(uPx.x, 0.)), d = g(vUV - vec2(0., uPx.y)), u = g(vUV + vec2(0., uPx.y)); vec2 s = vec2(r - l, u - d) * .5;
  o = min(min(l, r), min(d, u)) * c <= 0. || max(max(l, r), max(d, u)) * c <= 0. ? vec4(clamp(-c * s / max(dot(s, s), 1e-6), -1.5, 1.5), 0., 0.) : vec4(900.);
}`;
/* Then the way spreads, first in large steps and then in small ones (jump flooding). */
const JUMP = `${HEAD}out vec4 o; uniform sampler2D uT; uniform float uStep;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uT, 0) - 1; vec2 best = texelFetch(uT, p, 0).xy; float bd = dot(best, best);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; ivec2 q = p + ivec2(x, y) * int(uStep); if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, m))) continue; vec2 s = texelFetch(uT, q, 0).xy + vec2(x, y) * uStep; float d = dot(s, s); if (d < bd) { bd = d; best = s; } }
  o = vec4(best, 0., 0.);
}`;
/* The colour of a coast is the colour of its component. When two of them join, the new colour runs over the land of the smaller one from the
   place where they met: uRun holds this place, how far the colour has come, and the light at its front. */
const COAST = `${HEAD}${LEVEL}in vec2 vUV; out vec4 o; uniform sampler2D uT, uH, uWho; uniform vec2 uOrg, uExt; uniform vec4 uFrom[5], uTo[5], uRun[5], uRing[2];
vec4 one(vec2 uv) {
  ivec2 m = textureSize(uT, 0), i = clamp(ivec2(uv * vec2(m)), ivec2(0), m - 1); vec2 s = texelFetch(uT, i, 0).xy; vec2 u = (vec2(i) + .5 + (s.x > 400. ? vec2(0.) : s)) / vec2(m), p = uOrg + u * uExt; vec4 w = textureLod(uWho, u, 0.); int k = int(w.x + .5);
  float d = distance(p, uRun[k].xy), t = smoothstep(uRun[k].z + 7., uRun[k].z - 7., d); vec3 c = mix(uFrom[k].rgb, uTo[k].rgb, t); c += uRun[k].w * exp(-pow((d - uRun[k].z) / 16., 2.)) * (uTo[k].rgb * 1.6 + .25);
  int b = int(w.y + .5) - 1; if (b >= 0 && uRing[b].w > 0.) { vec2 q = p - uRing[b].xy; float a = fract(uRing[b].z - atan(q.y, q.x) / 6.2831853); c += (c * 1.6 + .35) * uRing[b].w * exp(-a * 3.2) * smoothstep(0., .035, a); }
  return vec4(c, s.x > 400. ? 999. : length(s));
}
void main() {
  vec4 a = one(vUV); vec2 e = 5. / vec2(textureSize(uT, 0)); vec3 c = vec3(0.); float W = 0.;
  for (int i = 0; i < 5; i++) { vec4 b = i == 0 ? a : one(vUV + e * vec2(i & 1, 1 - (i & 1)) * (i > 2 ? 1. : -1.)); float w = 1. / (1. + b.w * b.w); c += b.rgb * w; W += w; }
  float px = uExt.x / float(textureSize(uT, 0).x), s = textureLod(uH, vUV, 1.).r + level(textureLod(uWho, vUV, 0.).y); o = vec4(c / W, min(a.w * px, 90.) * (s > 0. ? -1. : 1.));
}`;

/* The line of the coast should be calm, so the field is made a little smoother. */
const SOFT = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uT; void main() { vec2 e = 1.7 / vec2(textureSize(uT, 0)); vec4 s = texture(uT, vUV) * 2.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; s += texture(uT, vUV + e * vec2(cos(a), sin(a))); } o = s * .1; }`;

/* --------------------------------------------------------------- water */
/* Water takes red first, then green, then blue, so its colour says how deep it is: white, ice blue, turquoise, navy. */
const OPTIC = `
uniform vec3 uAbs, uVeil; uniform float uDay, uTime;
vec3 through(vec3 c, float depth) { return c * mix(vec3(1.), vec3(.80, 1.12, .98), smoothstep(0., .5, depth)) * exp(-uAbs * depth) + uVeil * (1. - exp(-.30 * depth)); }
/* A weak orange, yellow or lime light would be brown, so these colours stay close to the coast, and farther out their water is blue. The water
   takes the red part of the light first, also between two coasts with different colours. */
float warm(vec3 c) { return smoothstep(.05, .30, c.r - c.b); }
// the colour of a component without the extra light that runs over it. The wide glow uses this one, so only the coast itself carries the extra light
vec3 plain(vec3 c) { return c / max(1., max(c.r, max(c.g, c.b))); }
vec3 glow(vec3 c, float x) { float k = warm(c); vec3 b = plain(c); return (mix(b, c, exp(-x / 7.)) * .52 * exp(-x / mix(7.5, 3.4, k)) + mix(b, vec3(.03, .30, .44), k) * .17 * exp(-x / 25.)) * vec3(exp(-.22 * max(x - 6., 0.)), 1., 1.) * smoothstep(88., 40., x); }
/* Where a new colour runs along the coast, and where a light runs around a lake, the colour is brighter than 1. The water has a crest of foam there. */
float spark(vec3 c) { return smoothstep(.92, 1.8, max(c.r, max(c.g, c.b))); }
/* A line of light. In the night it adds light; on white snow nothing can be brighter, so there it has a pale core and strong colour around it. */
vec3 shining(vec3 c, vec3 light, float line, float core, float power) { float k = warm(light); return mix(c + line * power * light, mix(c, mix(light * .92, mix(light * mix(3., 1.3, k), vec3(1.), mix(.34, .14, k)), core), line * .96), uDay); }`;
const WATER = `${HEAD}${WORLD}${LEVEL}${OPTIC}
in vec2 vUV; out vec4 o; uniform sampler2D uView, uWho, uH, uGround, uCoast, uWave, uCaustic, uLace, uShape; uniform vec4 uCalm; uniform vec3 uL, uMirror, uMoon, uSkyLow, uSkyHigh, uFoam, uMilk; uniform vec3 uTile; uniform float uCaus, uGlow, uGlint, uDull; uniform vec4 uMid[6], uTree[4], uNode[5]; uniform vec3 uOk; uniform vec2 uSize; uniform float uLobe, uK, uFat, uHome;
float depth(vec2 p, float l) { return max(0., -l - textureLod(uH, map(p), 0.).r); }
void main() {
  vec4 v = textureLod(uView, vUV, 0.); vec3 d = ray(vUV); vec4 who = textureLod(uWho, map(at(d, v.w)), 0.); float l = level(who.y), still = who.y < .5 ? uCalm.x : who.y < 1.5 ? uCalm.y : uCalm.z;
  if (v.w > -l + .55) { o = vec4(0.); return; }
  vec2 p = at(d, -l); vec3 dn = normalize(d); vec4 co = textureLod(uCoast, map(p), 0.); float far = max(co.w, 0.);
  // the surface
  vec4 slow = texture(uLace, p / 1100. + vec2(.004, -.002) * uTime), fine = texture(uLace, p / 112. + slow.zw * .08);
  float gust = mix(.50, 1.20, smoothstep(.32, .66, slow.z)) * mix(1., .20, still) * mix(.55, 1., smoothstep(0., 46., far));
  vec2 s2 = texture(uWave, vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6) / uTile.y).zw, s = gust * (texture(uWave, p / uTile.x).xy + vec2(s2.x * .8 - s2.y * .6, s2.x * .6 + s2.y * .8) + .55 * texture(uWave, p / uTile.z + .37).zw);
  vec3 n = normalize(vec3(-s, 1.)), r = refract(dn, n, .7519); vec2 side = r.xy / -r.z * uV;
  // the ground under it
  float a = depth(p, l), b = depth(p + side * a, l), D = depth(p + side * .5 * (a + b), l); vec2 q = p + side * D;
  vec4 gr = textureLod(uGround, map(q), .3 + D * .58);   // water scatters light, so a deep ridge is softer than a shallow one
  vec3 c = gr.rgb * gr.rgb;
  float net = textureLod(uCaustic, (vec2(q.x * .8 + q.y * .6, q.y * .8 - q.x * .6) + uL.xy * D * 4.) / uTile.y, .8 + D * .32).r; float quiet = 1.; for (int i = 0; i < 6; i++) quiet = min(quiet, smoothstep(8., 21., distance(vUV * uSize, uMid[i].xy)));   // calm water around the numbers
  c *= 1. + uCaus * quiet * smoothstep(.02, .7, D) * exp(-D * .30) * (net - 1.);

  if (uDull > 0.) {   // the light of the tree and the two dull ridges, seen through the water
    vec2 u = map(q); vec4 sh = textureLod(uShape, u, 0.), w = textureLod(uWho, u, 0.), t = w.z < -.5 ? vec4(0.) : uTree[int(w.z + .5)]; float home = distance(q, uNode[int(w.x + .5)].xy);
    c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.30, .44, .62), uDull * smoothstep(64., 36., sh.z) * smoothstep(58., 92., home) * smoothstep(-6., 12., sh.y - sh.z));
    c += uDull * uOk * step(.001, t.z) * smoothstep(t.z + .02, t.z - .10, w.w) * smoothstep(12.5, 14.5, distance(q, t.xy) * uK) * smoothstep(uHome, uHome + 3., home) * (2.4 * smoothstep(3.6, 1.2, sh.y / uFat) + .6 * exp(-sh.y / (8. * uFat)));
  }
  c = through(c, D) + uVeil * (slow.w + slow.z - 1.) * .55 * smoothstep(3., 12., D);
  // surf: a wave breaks in front of the coast, first where the coast looks into the wind. Its front is sharp, and behind it stay water full of air and
  // a net of foam with larger and larger holes
  float foam = 0., milk = 0., hot = warm(co.rgb), near = far * mix(1., 2.4, hot), swell = 0., tint = uDay * (1. - hot);   // foam next to a warm coast stays white
  if (far < 84.) {
    vec2 w = vec2(textureLod(uCoast, map(p + vec2(7., 0.)), 0.).w, textureLod(uCoast, map(p + vec2(0., 7.)), 0.).w) - co.w; float face = dot(w / max(length(w), .5), vec2(-.78, .62)), high = mix(.30, 1., smoothstep(-.75, .55, face)) * (1. - still);
    float ph = far / 25. + uTime * .13 + (slow.w - .5) * 3.2 + (fine.z - .5) * .4, id = floor(ph), u = ph - id, wave = smoothstep(.62 - .26 * high, .74 - .14 * high, textureLod(uLace, p / 520. + id * .173, 0.).w) * smoothstep(80., 16., far) * high;
    float rest = smoothstep(13., 0., far) * (.50 + .20 * sin(uTime * .9 + slow.w * 40.)) * mix(1., .5, still), crest = spark(co.rgb) * smoothstep(24., 5., far), dense = max(max(smoothstep(0., .10, u) * exp(-u * 2.9) * 1.45 * wave, rest), 1.3 * crest);
    float w1 = mix(.14, .95, dense * dense), w2 = mix(.20, 1.1, dense); foam = min(dense * 1.15, 1.) * max(smoothstep(w1, w1 * .3, fine.x), .9 * smoothstep(w2, w2 * .3, fine.y)) * smoothstep(.04, .26, dense) * quiet;
    milk = max(smoothstep(-.02, .14, u) * exp(-u * 1.7) * wave, rest * .8) * (.3 + .7 * quiet); milk = max(milk, crest); swell = wave * (smoothstep(.0, .12, u) * smoothstep(.45, .12, u) - .8 * smoothstep(.72, .95, u));
  }
  // the sky and the light in it
  float cosi = max(dot(-dn, n), 0.), F = .02 + .98 * pow(1. - cosi, 5.); vec3 e = reflect(dn, n), sky = mix(uSkyLow, uSkyHigh, sat(e.z * 1.15)); vec3 h = normalize(uMirror - dn); vec2 m = h.xy / h.z, g = s + m; float lobe = exp(-dot(m, m) * uLobe * mix(34., 30., uDay)), glint = exp(-dot(g, g) * 900.) * smoothstep(.42, .80, lobe) * quiet, path = exp(-dot(m, m) * uLobe * 20.);
  c = mix(c, mix(uMilk, uMilk * (.4 + co.rgb), tint * .3 * smoothstep(30., 4., near)), milk * mix(.30, .50, uDay)); c = mix(c * (1. + .22 * swell), sky, F) + uMoon * (glint * uGlint + path * mix(.012, .034, uDay) * (1. + 5. * dot(s, uMirror.xy)));
  // foam is white in the day. In the night it's pale far out, and at the coast it shines in the colour of the land
  float own = smoothstep(38., 5., near); c = mix(c, mix(mix(uFoam * vec3(.70, .94, .98), uFoam, sat(foam * 1.4)), uFoam * (.45 + co.rgb), own * .4 * tint), mix(foam * .42 * (1. - own), min(1., foam * 1.1), uDay));
  c += (1. - uDay) * uGlow * (glow(co.rgb, far) * (.72 + .36 * smoothstep(.5, .0, fine.x) * smoothstep(40., 8., far)) + co.rgb * foam * own * own * 1.7);
  c = mix(c, c * (.35 + co.rgb * 1.1), tint * .45 * exp(-near / 12.));
  o = vec4(max(c, 0.), 1.);
}`;

/* ------------------------------------------------------------- picture */
const PICTURE = `${HEAD}${FILM}${WORLD}${LEVEL}${OPTIC}
in vec2 vUV; out vec4 o; uniform sampler2D uView, uWho, uGround, uCoast, uWater, uWet, uShape, uLace; uniform vec3 uPage, uOk; uniform vec2 uSize; uniform float uGlow, uLod, uRim, uDull, uK, uFat, uHome; uniform vec4 uTree[4], uNode[5];
vec4 land(vec3 d, float z, float aa) {
  vec2 p = at(d, z), u = map(p); vec4 who = textureLod(uWho, u, 0.); float g = z + level(who.y), m = smoothstep(-aa, aa, g); if (m <= 0.) return vec4(0.);
  vec4 gr = textureLod(uGround, u, uLod), co = textureLod(uCoast, u, 0.); vec3 c = gr.rgb * gr.rgb; float in_ = max(-co.w, 0.) / uFat;
  float wet = max(texture(uWet, vec2((z + 9.) / 10., .5)).r, smoothstep(.34, .06, g)); c *= mix(vec3(1.), mix(vec3(.28, .31, .35), vec3(.45, .55, .64), gr.a), wet);
  float hot = warm(co.rgb), close = mix(.80 * exp(-in_ / 6.), .85 * exp(-in_ / 2.6) * mix(1., .4, uDay), hot), wide = .36 * exp(-in_ / 24.) * (1. - hot), gl = close + wide; vec3 own = (co.rgb * close + plain(co.rgb) * wide) / max(gl, 1e-4), light = own * gl * uGlow;
  if (uDull > 0.) {   // the tree shines along its crests, and the two other ridges lose their light
    vec4 sh = textureLod(uShape, u, 0.); float home = distance(p, uNode[int(who.x + .5)].xy), off = uDull * smoothstep(64., 36., sh.z) * smoothstep(58., 92., home) * smoothstep(-6., 12., sh.y - sh.z);
    c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * mix(vec3(.16, .29, .47), vec3(.40, .54, .72), uDay), off); light *= 1. - .85 * off;
    vec4 t = who.z < -.5 ? vec4(0.) : uTree[int(who.z + .5)]; float away = distance(p, t.xy) * uK, x = sh.y / uFat, on = uDull * smoothstep(t.z + .02, t.z - .10, who.w) * step(.001, t.z);
    float gap = smoothstep(12.5, 14.5, away) * smoothstep(uHome, uHome + 3., home), beam = smoothstep(mix(2.6, 4.1, uDay), mix(1.1, 2.9, uDay), x) * gap, shine = (.55 * exp(-x / 7.) + .16 * exp(-x / 24.)) * smoothstep(-4., 24., away) * smoothstep(24., 60., home);
    c = mix(c + on * uOk * shine * mix(.25, 1., gr.a), c * mix(vec3(1.), .20 + uOk * 2.2, on * min(1., shine * 2.1)), uDay); c = shining(c, uOk * mix(1., 1.75, uDay), on * beam, smoothstep(mix(1.7, 2.3, uDay), .3, x), 2.6);
  }
  c = mix(c + light * mix(.34 * (1. - .7 * hot), .95, gr.a), mix(c, c * (.25 + 1.1 * own), min(1., gl * 1.1)), uDay);
  return vec4(shining(c, co.rgb, smoothstep(2.1, .9, in_ + .3), smoothstep(1.3, .0, in_), 1.5 * uGlow), m);
}
void main() {
  vec3 d = ray(vUV); vec4 v = texelFetch(uView, ivec2(gl_FragCoord.xy), 0); vec3 w = texture(uWater, vUV).rgb; vec2 e = vec2(clamp(fwidth(v.x) * .6, .015, .12), clamp(fwidth(v.y) * .6, .015, .12));
  // the line of the coast: sharp on the side of the land, and on the other side it dissolves into the surf
  float l = level(textureLod(uWho, map(at(d, v.y)), 0.).y); vec2 pl = at(d, -l); vec4 co = textureLod(uCoast, map(pl), 0.); float x = max(co.w - .3, 0.) / (uFat * (1. + 1.6 * spark(co.rgb))), line = smoothstep(mix(2.9, 3.4, uDay), mix(.6, 1.6, uDay), x);
  w = shining(w + (1. - uDay) * .54 * uGlow * exp(-x / 3.) * co.rgb, co.rgb, line, smoothstep(1.9, .1, x), 1.5 * uGlow);
  vec4 A = land(d, v.x, e.x), B = v.z < .995 ? land(d, v.y, e.y) : A; vec3 c = w * (1. - (v.z * A.a + (1. - v.z) * B.a)) + v.z * A.a * A.rgb + (1. - v.z) * B.a * B.rgb;
  // the rim: first haze and then the page. A slow noise moves it a little, so that the edge isn't drawn with a ruler
  vec4 mist = texture(uLace, vUV * uSize / 900.); vec2 q = min(vUV, 1. - vUV) * uSize; vec2 r = 1. - exp(-pow(max(q - 1., 0.) / (uRim * (1. + (mist.z + mist.w - 1.) * 1.3)), vec2(1.9))), h = 1. - exp(-q / (uRim * .8)); float rim = r.x * r.y;
  c = mix(uPage * vec3(.58, .94, 1.04), c, mix(1., h.x * h.y, uDay * .6)); o = vec4(mix(srgb(uPage), film(c), rim), 1.);
}`;

/* --------------------------------------------------------------- gauge */
/* The staff goes through the same water as the ridges, so its colour at the mark 4 is also the colour of a ridge at the depth 4. */
const BOX_VS = `${HEAD}uniform vec4 uBox; uniform vec2 uSize; out vec2 vP; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = mix(uBox.xy, uBox.zw, q); vec2 p = vP / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const STAFF = `${HEAD}${FILM}${OPTIC}
in vec2 vP; out vec4 o; uniform vec4 uLine; uniform vec3 uPaint, uSurf; uniform float uK, uX, uSea, uHalf, uGrab, uPx, uAsk; uniform vec2 uWaterY;
float at(float y) { float v = y / uK; return (uLine.x - v * uLine.z) / (v * uLine.w - uLine.y); }
void main() {
  float s = at(vP.y), under = max(0., s - uSea), sway = (sin(vP.y * .21 - uTime * 1.5) + sin(vP.y * .083 + uTime * 1.1)) * .55 * smoothstep(0., .8, under), x = vP.x - uX - sway, aa = .7 * uPx, top = at(vP.y - uHalf);
  float near = abs(fract(s + .5) - .5) / max(abs(dFdy(s)), 1e-5) * uPx, mark = (1. - smoothstep(.75 - aa * .5, .75 + aa, near)) * step(-.4, s) * step(s, 8.4) * smoothstep(uHalf - .5, uHalf + .5, x) * smoothstep(uHalf + 8.5, uHalf + 7.5, x);
  float body = (1. - smoothstep(uHalf - aa, uHalf + aa, abs(x))) * smoothstep(-.42, -.36, s) * smoothstep(8.6, 8.2, s), a = max(body, mark);
  vec3 c = through(uPaint * mix(1.08 - .35 * smoothstep(-uHalf, uHalf, x), 1., mark * (1. - body)), under); float fade = 1. - .75 * smoothstep(7.6, 8.6, s); a *= fade;
  // the ring of surf around it
  vec2 q = vec2(vP.x - uX, (vP.y - uWaterY.x) / uWaterY.y); float r = length(q), R = uHalf + 5. + 3.5 * uGrab, ring = 1. - smoothstep(.7, .7 + 2. * uPx, abs(r - R) - .3 * uGrab), wave = .35 * (1. - smoothstep(.4, 1.4, abs(r - R - 6. - 1.5 * sin(uTime * 1.3)))); bool back = q.y < 0. && body > .5;
  float lit = back ? 0. : ring, halo = (exp(-abs(r - R) / 5.) * .5 + wave) * (back ? 0. : 1.);
  vec3 k = film(c); float al = a; k = mix(k, film(uSurf), max(lit, halo * .5 * (1. - lit))); al = max(al, max(lit, halo * .5)); o = vec4(k * al, al);
}`;

/* -------------------------------------------------------------- numbers */
/* The numbers of the nodes are solid: a dark plate lies on the snow, with a lit edge, a front side and a soft shadow. The shape comes from a
   distance field that is made from the letters of the page. */
const INK = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uT; float g(ivec2 i) { return texelFetch(uT, clamp(i, ivec2(0), textureSize(uT, 0) - 1), 0).a - .5; }
void main() { ivec2 i = ivec2(gl_FragCoord.xy); float c = g(i), l = g(i - ivec2(1, 0)), r = g(i + ivec2(1, 0)), d = g(i - ivec2(0, 1)), u = g(i + ivec2(0, 1)); vec2 s = vec2(r - l, u - d) * .5; o = c * l <= 0. || c * r <= 0. || c * d <= 0. || c * u <= 0. ? vec4(clamp(-c * s / max(dot(s, s), 1e-6), -1.5, 1.5), 0., 0.) : vec4(900.); }`;
const FIELD = `${HEAD}out vec4 o; uniform sampler2D uT, uInk; void main() { ivec2 i = ivec2(gl_FragCoord.xy); o = vec4(length(texelFetch(uT, i, 0).xy) * (texelFetch(uInk, i, 0).a > .5 ? -1. : 1.)); }`;
const DIGIT = `${HEAD}${FILM}
in vec2 vP; out vec4 o; uniform sampler2D uT; uniform vec4 uBox; uniform float uN, uScale, uPx, uUnit, uDay; uniform vec3 uFace, uFront, uEdge, uShade;
float f(vec2 p) { vec2 q = (p - uBox.xy) / (uBox.zw - uBox.xy); q = clamp(q, .004, .996); return textureLod(uT, vec2((q.x + uN) / 5., q.y), 0.).r * uScale; }
void main() {
  float a = .55 * uPx, top = f(vP), thick = 3.4 * uUnit, front = 99., shade = 0.;
  for (int i = 1; i <= 5; i++) front = min(front, f(vP - vec2(0., thick * float(i) / 5.)));
  for (int i = 0; i < 6; i++) { float k = float(i) / 5.; shade = max(shade, (1. - smoothstep(-1.2 * uUnit, (1.5 + 3. * k) * uUnit, f(vP - vec2(1.5 + 7.5 * k, 2.5 + 3.2 * k) * uUnit))) * (1. - .55 * k)); }
  float T = 1. - smoothstep(-a, a, top), S = 1. - smoothstep(-a, a, front), rim = T * smoothstep(-1.5 * uUnit, -.2 * uUnit, top) * smoothstep(-.5, .8, (f(vP + vec2(1., 1.) * uUnit) - top) * -1. / uUnit);
  vec3 c = mix(film(uFront), film(mix(uFace, uEdge, rim)), T); float al = max(T, S); float sh = shade * .62 * (1. - al); o = vec4(c * al + srgb(uShade) * sh, al + sh);
}`;
