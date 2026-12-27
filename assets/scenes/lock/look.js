/* The materials and the light.
     stone, snow  two tiles with the relief of rough blocks and of old snow, made once
     LIGHTS       what every body sees: the moon, the sky, the light that comes out of the water, the lamps
     bodies       stone (with the number in it), snow, steel, boats
     water        the surface: what lies under it, the light on its way through it, and the second picture that it mirrors */
"use strict";
/* ------------------------------------------------------------------ tiles */
const PERIODIC = `
float pn(vec2 p, float n) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = hash1(floor(mod(i + .5, n)) + n * .37), b = hash1(floor(mod(i + vec2(1.5, .5), n)) + n * .37), c = hash1(floor(mod(i + vec2(.5, 1.5), n)) + n * .37), d = hash1(floor(mod(i + 1.5, n)) + n * .37); return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
float pf(vec2 u, float n) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * pn(u * n, n); n *= 2.; a *= .5; } return s; }`;
/* Rough blocks in courses of half a unit. The tile is 4 units wide */
const STONE_FS = `${HEAD}${NOISE}${PERIODIC}in vec2 vUV; out vec4 o;
void main() {
  float y = vUV.y * 8., r = floor(y), fy = y - r, x = fract(vUV.x + hash1(vec2(r, 3.7))) * 4., i = floor(x);
  #define CUT(k) ((k) + .46 * (hash1(vec2(mod((k) + .5, 4.), r * 1.7 + 9.)) - .5))
  if (x < CUT(i)) i -= 1.; else if (x > CUT(i + 1.)) i += 1.; float a = CUT(i), b = CUT(i + 1.); vec2 id = vec2(floor(mod(i + .5, 4.)), r), rnd = hash2(id + 4.), rnd2 = hash2(id * 1.3 + 11.);
  vec2 d = vec2(min(x - a, b - x), min(fy, 1. - fy) * .5), c = max(.07 - d, 0.); float e = min(min(d.x, d.y), .07 - length(c)) + (pf(vUV, 40.) - .5) * .022;
  float bev = smoothstep(.004, .060, e), big = pf(vUV + rnd, 10.), mid = pf(vUV + rnd2, 26.), fine = pf(vUV + rnd.yx, 90.), chip = smoothstep(.60, .74, pf(vUV + rnd2.yx, 18.)) * smoothstep(.16, .03, e);
  float h = bev * .60 + (big - .5) * .62 + abs(mid - .5) * .42 + (fine - .5) * .20 + ((x - a) - .5 * (b - a)) * (rnd.x - .5) * .30 + (fy - .5) * (rnd.y - .5) * .22 - chip * .30;
  o = vec4(h, .5 + .5 * (rnd2.x - .5) + (pf(vUV + .3, 7.) - .5) * .7 + (fine - .5) * .25, bev, 1.);
}`;
const SNOW_FS = `${HEAD}${NOISE}${PERIODIC}in vec2 vUV; out vec4 o; void main() { float h = pf(vUV + .02 * (pf(vUV + .4, 6.) - .5), 5.) * 1.5 + pf(vUV + .7, 24.) * .32 + pn(vUV * 190., 190.) * .035; o = vec4(h, pf(vUV + .2, 9.), pf(vUV + .55, 3.), 1.); }`;
/* From a height to a tile with the slope (rg) and two more numbers: for stone where the joints are (b) and its tone (a), for snow two soft fields */
const RELIEF_FS = `${HEAD}uniform sampler2D uT; uniform float uDeep; in vec2 vUV; out vec4 o;
void main() { vec2 e = 1. / vec2(textureSize(uT, 0)); vec4 c = texture(uT, vUV); vec2 s = vec2(texture(uT, vUV - vec2(e.x, 0.)).r - texture(uT, vUV + vec2(e.x, 0.)).r, texture(uT, vUV - vec2(0., e.y)).r - texture(uT, vUV + vec2(0., e.y)).r) * uDeep; o = vec4(normalize(vec3(s, 1.)).xy * .5 + .5, c.b, c.g); }`;
function tile(name, fs, size, deep) {
  const h = target(`${name}H`, size, size, { wrap: true }), t = target(name, size, size, { format: "RGBA8", mips: true, wrap: true }), an = gl.getExtension("EXT_texture_filter_anisotropic"); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  into(h); use(program(`${name}H`, FULL_VS, fs)); full(); into(t); use(program("relief", FULL_VS, RELIEF_FS), { uT: h, uDeep: deep }); full(); drop(h); smaller(t); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t;
}

/* ------------------------------------------------------------------ the light */
const LIGHTS = `${PACK}${GLOSS}${FIELD_GLSL}
uniform vec3 uEye, uMoonDir, uMoon, uSky; uniform vec4 uLevel[2], uPt[14], uPtC[14], uPtD[14], uFocus, uLow[2]; uniform sampler2D uLight, uPlan; uniform highp sampler2DArray uRipples; uniform float uPts, uPhase, uFlip, uClip, uGlow;
const vec4 GX = vec4(${[0, 1, 2, 3].map((i) => GATES[i].toFixed(3)).join(", ")}); const float GX4 = ${GATES[4].toFixed(3)};
float pick(vec4 a, vec4 b, float x) { return x < GX.x ? a.x : x < GX.y ? a.y : x < GX.z ? a.z : x < GX.w ? a.w : x < GX4 ? b.x : b.y; }
float seaAt(float x) { return pick(uLevel[0], uLevel[1], x); }
float seaBy(vec2 p) { return seaAt(p.x - ${Math.tan(CLOSED).toFixed(4)} * max(${(INNER + 0.1).toFixed(2)} - abs(p.y), 0.)); }      // the same, with the V of the gates
/* and with soft steps of the width r, for light that passes over a gate */
float seaWide(vec2 p, float r) { float x = p.x - ${Math.tan(CLOSED).toFixed(4)} * max(${(INNER + 0.1).toFixed(2)} - abs(p.y), 0.); vec4 a = smoothstep(GX - r, GX + r, vec4(x)), u = uLevel[0]; vec2 v = uLevel[1].xy; return u.x + a.x * (u.y - u.x) + a.y * (u.z - u.y) + a.z * (u.w - u.z) + a.w * (v.x - u.w) + smoothstep(GX4 - r, GX4 + r, x) * (v.y - v.x); }
float lowAt(float x) { return pick(uLow[0], uLow[1], x); }                    // the water of this part at its lowest
vec4 ripple(vec2 p) { float t = fract(uPhase) * ${LAYERS}., i = floor(t); return mix(texture(uRipples, vec3(p, i)), texture(uRipples, vec3(p, mod(i + 1., ${LAYERS}.))), t - i); }
/* The light falls off towards the borders of the picture */
float stage(vec2 p) { vec2 d = (p - uFocus.xy) / uFocus.zw; float r = dot(d, d); return exp(-r * r * 1.75 - r * .42); }
/* The light that comes out of the water: it shines from below on everything that stands at the edge */
vec3 below(vec3 P, vec3 N, vec2 out_, float h) {
  vec3 g = textureLod(uLight, plan(P.xy + out_ * (.28 + .5 * h)), 1.2 + min(1.6 * h, 3.6)).rgb; vec3 L = normalize(vec3(out_ * .62, -.78)); float w = max(dot(N, L) * .85 + .15, 0.);
  return g * w * (1. / (1. + 1.7 * h * h)) * uGlow;
}
/* The lamps: the bars of light on the boats, which shine forward, and the numbers that fly. beam: how much of lamp i goes into the direction d */
float beam(int i, vec3 d) { vec4 w = uPtD[i]; return w.w < .5 ? 1. : smoothstep(.70, .97, dot(d, normalize(vec3(w.xy, w.z)))); }
vec3 lamps(vec3 P, vec3 N, vec3 V, vec3 base, float rough, float wrap) {
  vec3 sum = vec3(0.); for (int i = 0; i < 14; i++) { if (float(i) >= uPts) break; vec3 d = uPt[i].xyz - P; float r2 = dot(d, d), R = uPt[i].w; if (r2 > R * R) continue; vec3 L = d / sqrt(r2); float q = 1. - r2 / (R * R); vec3 c = uPtC[i].rgb * q * q / (r2 + .05) * beam(i, -L); sum += base * c * max((dot(N, L) + wrap) / (1. + wrap), 0.); if (rough < .9) sum += gloss(N, V, L, rough, vec3(.04)) * c; }
  return sum; }
vec4 give(vec3 c, vec3 P) { return uFlip > .5 ? vec4(c, P.z - uClip) : pack(c); }
/* On an edge that is thinner than a pixel, the highlight gets as wide as the change of the normal, so it doesn't sparkle */
float calmer(float rough, vec3 n) { vec3 d = fwidth(n); return sqrt(min(rough * rough + .6 * dot(d, d), 1.)); }
#define CUT_OFF(P) if (uFlip > .5 && P.z < uClip) discard
`;

const STONE_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aAlong; layout(location=3) in float aKind; uniform mat4 uVP; out vec3 vPos, vN; out vec2 vS; flat out float vK; void main() { vPos = aPos; vN = aNormal; vS = aAlong; vK = aKind; gl_Position = uVP * vec4(aPos, 1.); }`;
const STONE_BODY = `${HEAD}${LIGHTS}${GLYPH}
uniform sampler2D uStone, uSnow; uniform vec4 uNum[3], uNumG[3], uNumA[3], uNumB[3], uShineA[3], uShineB[3], uSig[8]; uniform vec3 uRed, uGreen;
float redness(vec3 c) { return sat((c.r - c.b) * 1.6); }
/* Red light takes the place of the blue light under it. The show adds the dark blue of the page to everything, so that share is taken out here too, and no red gets a purple border. */
vec3 cover(vec3 c, float k) { float d = dot(c, vec3(.3, .5, .2)) * k + .0035, b = max(d * .84 - .0062, 0.); return vec3(d, b + .0047, b); } in vec3 vPos, vN; in vec2 vS; flat in float vK; out vec4 o;
const vec3 SNOW = vec3(.70, .82, .95);
void main() {
  CUT_OFF(vPos); vec3 V = normalize(uEye - vPos), n0 = normalize(vN), N = n0, base, c; float rough = .8, snow = 0., h = vPos.z - seaWide(vPos.xy + n0.xy * .75, .02 + .85 * smoothstep(.12, 1.3, vPos.z - max(seaAt(vPos.x - .9), seaAt(vPos.x + .9)))), stg = stage(vPos.xy), ao = 1.; int kind = int(vK + .5);
  if (kind == 1 || kind == 2) {                                                 // the stones along the edge, with a little old snow in their joints
    vec4 st = texture(uStone, vec2(vS.x, vS.y) / 4.), sn = texture(uSnow, vPos.xy / 3.1); vec2 ss = (st.xy * 2. - 1.) * .8; snow = smoothstep(.62, .30, st.b) * .55 + .30 * smoothstep(.50, .66, sn.b);
    N = normalize(vec3(ss, 1.)); base = mix(vec3(.105, .135, .175) * (.55 + .9 * st.a), SNOW * .8, snow); rough = .8;
  } else {
    vec4 st = texture(uStone, vS / 4.); vec2 s = (st.xy * 2. - 1.) * 1.25; vec3 T = vec3(-n0.y, n0.x, 0.); N = normalize(n0 + T * s.x + vec3(0., 0., s.y)); base = vec3(.115, .150, .195) * (.50 + .95 * st.a) * mix(.28, 1., smoothstep(.10, .55, st.b));
    float mark = lowAt(vPos.x) + ${LIFT} + .10 + (st.a - .5) * .12, wet = kind < 10 ? smoothstep(mark, mark - .16, vPos.z) : 0.; base *= mix(1., .50, wet); rough = mix(.82, .34, wet);
    float frost = smoothstep(.55, .95, N.z * 1.4 + st.a * .5) * (1. - wet) * .55; base = mix(base, SNOW * .75, frost);          // a little snow sticks to the upper edges of the stones
    base = mix(base, vec3(.40, .52, .62), smoothstep(.055, .0, h - .02 * st.a) * .55);                                         // and a thin rim of ice to the water line
    ao = mix(.55, 1., smoothstep(0., .5, h));
  }
  float moon = max(dot(N, uMoonDir), 0.) * step(.02, dot(n0, uMoonDir)); c = base * (uMoon * moon + uSky * (.45 + .55 * N.z) * ao) * stg;
  if (n0.z < .5) {
    vec3 net = ripple(vec2(vPos.x + vPos.y, vPos.z * .34 + uPhase * .5) * vec2(.27, .5)).bbb * 4.; c += base * 2.6 * below(vPos, N, n0.xy, max(h, 0.)) * mix(vec3(1.), .30 + .85 * net, exp(-h * .9));
    if (rough < .6) c += gloss(N, V, normalize(vec3(n0.xy * .6, -.8)), .42, vec3(.04)) * below(vPos, vec3(0., 0., -1.), n0.xy, max(h, 0.)) * .5;
  }
  c += lamps(vPos, N, V, base, rough, snow * .3);
  if (kind >= 10) {                                                              // the number is light in the stone: it shines out of a groove and lies on the rough face around it. In the water it's only a soft light, so nobody reads a second number there
    int m = kind - 10; vec4 at = uNum[m], g = uNumG[m]; if (uFlip > .5) at.w *= 1. - mix(redness(uNumA[m].rgb), redness(uNumB[m].rgb), g.z); if (at.w > .001) {
      vec2 q = (vec2(vPos.x, vPos.z) - at.xy) / vec2(at.z, at.z * ${UPRIGHT.toFixed(4)}); float a = glyph(g.x, q), b = g.z > 0. ? glyph(g.y, q) : a, e = .012; vec2 da = vec2(glyph(g.x, q + vec2(e, 0.)) - glyph(g.x, q - vec2(e, 0.)), glyph(g.x, q + vec2(0., e)) - glyph(g.x, q - vec2(0., e))) / (2. * e);
      #define SHINE(d) (exp(-max(d, 0.) * 8.5) * .44 + exp(-max(d, 0.) * 2.4) * .150)
      bool fills = g.w > .5; float ka = fills ? 1. - g.z : sat(1. - 2. * g.z), kb = fills ? g.z : sat(2. * g.z - 1.), which = fills ? g.z : step(.5, g.z);      // the old number goes out before the new one comes
      vec3 dir = normalize(vec3(-da.x, -.38, -da.y)), ca = uShineA[m].rgb, cb = uShineB[m].rgb; float rel = .35 + 1.05 * max(dot(N, dir), 0.), la = SHINE(a) * ka, lb = SHINE(b) * kb, red = redness(ca) * ka + redness(cb) * kb, near = exp(-max(mix(a, b, which), 0.) * 5.);
      c = mix(c, cover(c, .55), red * smoothstep(.012, .11, near)); vec3 tint = ca * la + cb * lb; tint *= mix(1., near * smoothstep(.10, .34, near), red);
      float soft = uFlip > .5 ? .34 : .018, core = (smoothstep(soft, -soft, a) * ka + smoothstep(soft, -soft, b) * kb) * (uFlip > .5 ? .62 : 1.); c += (base * 5.2 + .030) * tint * rel * at.w; float full = fills ? smoothstep(.03, -.03, q.y - mix(-.66, .74, g.z)) : which; c = mix(c, mix(uNumA[m].rgb, uNumB[m].rgb, full) * 1.10 * at.w, core);
    }
    for (int i = 0; i < 8; i++) {                                                // a signal lights the stone right around it, and nothing else
      vec4 g = uSig[i]; if (g.z + g.w <= 0.) continue; vec2 d = vPos.xz - g.xy; float r = length(d - vec2(0., .10)), e = length(d + vec2(0., .10)), k = .22 + 1.5 * max(dot(N, normalize(vec3(-d.x, -.16, -d.y))), 0.);
      c = mix(c, cover(c, .5), g.z * smoothstep(.70, .38, r)); c += (base * 2. + .02) * k * (uRed * vec3(1., .92, .22) * g.z * pow(sat(1. - r / .42), 1.5) * 3.4 / (1. + pow(r / .125, 2.)) + uGreen * g.w * pow(sat(1. - e / .56), 1.6) * 2.6 / (1. + pow(e / .14, 2.)));
    }
  }
  o = give(c, vPos);
}`;
const SNOW_BODY = `${HEAD}${LIGHTS}${BREADTH}uniform sampler2D uSnow; in vec3 vPos, vN; in vec2 vS; flat in float vK; out vec4 o;
void main() {
  CUT_OFF(vPos); vec3 V = normalize(uEye - vPos), N = normalize(vN); if (N.z < 0.) N = -N; vec4 sn = texture(uSnow, vPos.xy / 5.7), sf = texture(uSnow, vPos.xy / 1.9 + .3); N = normalize(N + vec3((sn.xy * 2. - 1.) * .34 + (sf.xy * 2. - 1.) * .16, 0.));
  vec3 base = vec3(.68, .82, .94) * (.90 + .14 * sn.a); float h = max(vPos.z - seaWide(vPos.xy + vec2(0., vPos.y > 0. ? -.7 : .7), .9), 0.), away = max(abs(vPos.y) - breadth(vPos.x), 0.), stg = stage(vPos.xy);
  float wrap = max((dot(N, uMoonDir) + .22) / 1.22, 0.); vec3 c = base * (uMoon * wrap * wrap * .62 + uSky * (.72 + .28 * N.z) * .85) * stg; vec2 in_ = vec2(0., vPos.y > 0. ? -1. : 1.);
  /* the light of the lock reaches the snow at the edge from below: the lip glows, and a little light runs over the ground */
  vec3 g = textureLod(uLight, plan(vec2(vPos.x, sign(vPos.y) * (breadth(vPos.x) - .35))), 2.6).rgb * uGlow * vec3(.50, .92, 1.28); float face = max(dot(N, normalize(vec3(in_ * .8, -.45))) * .75 + .32, 0.);
  c += base * g * (face * exp(-away * 5.5) * .75 + max(dot(N, normalize(vec3(in_, .28))), 0.) * exp(-away * .75) * .16) / (1. + 1.1 * h * h); c += lamps(vPos, N, V, base, .95, .35); o = give(c, vPos);
}`;

/* ------------------------------------------------------------------ steel */
const LEAF_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=3) in float aKind; uniform mat4 uVP; uniform vec4 uHinge, uTurnTo; out vec3 vPos, vN, vL; flat out float vK;
void main() { vec2 d = uTurnTo.xy, n = vec2(-d.y, d.x) * uTurnTo.z; vPos = vec3(uHinge.xy + d * aPos.x + n * aPos.y, uHinge.z + aPos.z); vN = vec3(d * aNormal.x + n * aNormal.y, aNormal.z); vL = aPos; vK = aKind; gl_Position = uVP * vec4(vPos, 1.); }`;
const LEAF_BODY = `${HEAD}${NOISE}${LIGHTS}uniform sampler2D uSnow; uniform vec4 uSides; in vec3 vPos, vN, vL; flat in float vK; out vec4 o;
void main() {
  /* uSides: the height of the water on the side of the frame, on the side of the plate, and the lowest water */
  CUT_OFF(vPos); vec3 V = normalize(uEye - vPos), N = normalize(vN); vec4 sn = texture(uSnow, vec2(vL.x + vL.y, vL.z) * .42), sg = texture(uSnow, vPos.xy * .45 + .2), sr = texture(uSnow, vec2(vL.x * 1.7 + vL.y, vL.z * .16) + .5); bool front = vL.y < .05; float sea = front ? uSides.x : uSides.y, h = max(vPos.z - sea, 0.), stg = stage(vPos.xy), snow = 0.;
  N = normalize(N + vec3((sn.xy * 2. - 1.) * .07, 0.)); float wet = smoothstep(uSides.z + ${LIFT} + .10, uSides.z + ${LIFT} - .06, vPos.z + (sr.b - .5) * .25), rough = mix(.50, .26, wet), hollow = vK < .5 ? .42 : mix(1., .62, smoothstep(-.12, .02, vL.y)); vec3 base = vec3(.040, .056, .076) * (.65 + .7 * sr.a), f0 = vec3(.17, .21, .25);
  if (vK > 3.5) { snow = .90 + .10 * sg.a; hollow = 1.; N = normalize(vN + vec3((sg.xy * 2. - 1.) * .3, 0.)); } else if (vK > 1.5 && vK < 2.5) { snow = .55 * smoothstep(.45, .6, sg.b); base = vec3(.075, .10, .13); } else if (vK > 2.5) { base = vec3(.15, .20, .26); snow = smoothstep(.35, .9, N.z) * .8; } else snow = smoothstep(.82, .97, N.z) * smoothstep(.44, .62, sg.a + .05) * .75;
  base = mix(base, vec3(.68, .82, .94) * .85, snow); f0 = mix(f0, vec3(.03), snow); rough = calmer(mix(rough, .95, snow), vN);
  vec3 c = base * (uMoon * .8 * max(dot(N, uMoonDir), 0.) + uSky * (.40 + .60 * N.z)) * stg * hollow + gloss(N, V, uMoonDir, rough, f0) * uMoon * stg * .7 * hollow;
  vec2 side = normalize(vN.xy + 1e-4) * (1. - smoothstep(.6, .95, abs(vN.z))), away = normalize((front ? 1. : -1.) * vec2(-1., 0.)); vec2 to = dot(side, side) > .01 ? side : away; vec3 g = textureLod(uLight, plan(vPos.xy + to * (.30 + .45 * h)), 1.4 + h).rgb * uGlow / (1. + 1.5 * h * h); g /= 1. + 2.2 * max(g.r, max(g.g, g.b));
  vec3 L = normalize(vec3(to * .75, -.66)); c += g * hollow * (base * 3.6 * max(dot(N, L) * .82 + .18, 0.) + gloss(N, V, L, max(rough, .36), f0) * .9);
  c += lamps(vPos, N, V, base * 1.7 + .006, rough, 0.) * hollow; c *= mix(1., .55, smoothstep(.10, .0, h) * (1. - snow)); o = give(c, vPos);
}`;

/* ------------------------------------------------------------------ boats */
const BOAT_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=3) in float aKind; uniform mat4 uVP; uniform vec4 uAt, uHead; out vec3 vPos, vN, vL; flat out float vK;
void main() { vec2 d = uHead.xy, n = vec2(-d.y, d.x); vec3 p = aPos; p.z += p.x * uHead.z; vPos = vec3(uAt.xy + d * p.x + n * p.y, uAt.z + p.z); vN = vec3(d * aNormal.x + n * aNormal.y, aNormal.z); vL = aPos; vK = aKind; gl_Position = uVP * vec4(vPos, 1.); }`;
const BOAT_BODY = `${HEAD}${NOISE}${LIGHTS}uniform sampler2D uSnow; uniform vec3 uTint; uniform vec4 uHead; uniform float uLampOn, uWide; in vec3 vPos, vN, vL; flat in float vK; out vec4 o;
${HULL_GLSL}
float cabin(vec2 p) { vec2 q = abs(p - vec2(${CABIN.x}, 0.)) - vec2(${CABIN.a}, ${CABIN.b}) + .13; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .13; }
void main() {
  CUT_OFF(vPos); vec3 V = normalize(uEye - vPos), N = normalize(vN); if (dot(N, V) < 0.) N = -N; int kind = int(vK + .5); float s = vL.x / ${HULL.toFixed(2)} + .5, h = max(vPos.z - uClip, 0.), stg = mix(.5, 1., stage(vPos.xy)), ao = 1., rough = .48, env = 0.; vec3 f0 = vec3(.04), c = vec3(0.);
  if (kind == 7) {                                                               // the snow on the roof, the same as on the ground
    vec4 sn = texture(uSnow, vL.xy / 2.3 + uTint.xy), sf = texture(uSnow, vL.xy / .9 + .3); N = normalize(N + vec3((sn.xy * 2. - 1.) * .30 + (sf.xy * 2. - 1.) * .16, 0.)); vec3 base = vec3(.68, .82, .94) * (.90 + .14 * sn.a);
    float wrap = max((dot(N, uMoonDir) + .22) / 1.22, 0.); c = base * (uMoon * wrap * wrap * .66 + uSky * (.72 + .28 * N.z) * .85) * stg + lamps(vPos, N, V, base, .95, .3); o = give(c, vPos); return; }
  /* The paint shows its colour only where the boat lights itself, on the deck. All other parts are dark navy or as pale as ice, so no colour fades into a muddy shadow. */
  vec3 base = vec3(.020, .033, .060), own = vec3(0.); const vec3 ICE = vec3(.62, .82, .96);
  if (kind == 0) { float z = sheer(s) - vL.z; own = ICE * (smoothstep(.090, .078, z) * smoothstep(.050, .060, z) * .85 + .055 * exp(-max(z - .085, 0.) * 16.)); }                 // a thin line of light under the rail
  else if (kind == 1) {                                                          // planks, lit by the bar under the roof and by the windows, with frost along the borders
    vec4 sn = texture(uSnow, vL.xy * .41 + .2 * uTint.xy), sf = texture(uSnow, vL.xy * 1.15 + .4); float d = cabin(vL.xy), rag = (sn.b - .5) * .13 + (sf.a - .5) * .07, ours = step(vL.y * uHead.x, 0.), rim = min(min(hullWide(s) - .030 - .045 * ours - abs(vL.y), vL.x + ${(HULL / 2).toFixed(2)} - .085) - .046, d - .050) + rag * .55, w = fwidth(rim) * .7 + .006, paint = smoothstep(-w, w, rim);
    vec3 f = vec3(vL.x - ${BAR[0].toFixed(3)}, vL.y, .24); float r = length(f), pool = smoothstep(-.25, .55, f.x / r) / (1. + pow(r / .52, 3.)), wy = fwidth(vL.y) * .8, seam = smoothstep(.004 + wy, .004, abs(fract(vL.y / .088 + .5) - .5) * .088) * min(1., .007 / wy), light = .56 + .36 * pool + .16 * exp(-max(d, 0.) * 7.) + (sn.a - .5) * .22; light *= 1. - .20 * seam;
    ao = .88 + .12 * smoothstep(0., .16, d); vec3 ice = vec3(.21, .37, .50) * (.75 + .5 * dot(sf.xy * 2. - 1., vec2(-.8, .7)) + .5 * sn.a) * (.8 + .9 * pool); own = mix(ice, uTint * max(light, .61), paint) * ao * (1. + .48 * smoothstep(.06, .42, dot(textureLod(uLight, plan(vPos.xy), 4.5).rgb, vec3(.33)))); base = vec3(.02); rough = .62; }      // in a lit lock the whole deck gets more light
  else if (kind == 2) { base = vec3(.34, .47, .58); rough = .42; own = base * .16; }
  else if (kind == 3) {                                                          // windows, with a cold light inside
    base = vec3(.006, .011, .018); rough = .10; f0 = vec3(.06); env = 1.; float t = (vL.z - ${(CABIN.z + 0.052).toFixed(3)}) / ${(CABIN.high - 0.08).toFixed(3)}, m = vL.x < -.10 ? abs(fract((vL.x + 1.72) / .52 + .5) - .5) * .52 : abs(vL.y), pane = smoothstep(.016, .030, m) * smoothstep(.06, .16, t) * smoothstep(.97, .88, t);
    own = vec3(.19, .60, 1.) * (.012 + pane * (.10 + .34 * smoothstep(.1, .95, t)) * (.75 + .6 * (texture(uSnow, vec2(vL.x * .9 + vL.y, t * .2)).b - .3))); }
  else if (kind == 4) { base = vec3(.050, .092, .130); rough = .5; }
  else if (kind == 5) { base = vec3(.060, .090, .125); rough = .38; f0 = vec3(.14, .18, .22); }
  else if (kind == 8) { base = vec3(.010, .020, .034); rough = .30; f0 = vec3(.03); own = uTint * .10 + vec3(.004, .012, .022); }
  else { o = give(vec3(.88, .96, 1.) * mix(.2, 2.2, uLampOn), vPos); return; }
  rough = calmer(rough, vN); if (uFlip > .5) own *= .45;
  own = mix(own, vec3(dot(own, vec3(.3, .5, .2))) * (uFlip > .5 ? vec3(.30, .74, 1.22) : vec3(.80, .93, 1.)), uFlip > .5 ? 1. : smoothstep(1.02, .80, min(gl_FragCoord.x, uWide - gl_FragCoord.x) / (uWide * .085)) * step(.5, uTint.r));       // in the water and at the border of the picture it's only light, and in the water it's blue, because a grey would look brown there
  c = base * (uMoon * .9 * max(dot(N, uMoonDir), 0.) + uSky * (.45 + .55 * N.z) * 1.3) * ao * stg + gloss(N, V, uMoonDir, rough, f0) * uMoon * stg * (kind == 1 ? .25 : 1.);
  vec2 side = normalize(vN.xy + 1e-4) * (1. - abs(N.z)); c += (base * 2.6 + .010) * below(vPos, N, side * 1.5, h) * smoothstep(.95, .3, N.z);
  if (env > 0.) { vec3 R = reflect(-V, N); c += (.05 + .9 * pow(1. - max(dot(N, V), 0.), 4.)) * (uSky * 1.8 * smoothstep(-.2, .8, R.z) + below(vPos, vec3(0., 0., -1.), side * 2., h) * .30 * smoothstep(.2, -.4, R.z)); }
  if (kind != 3) c += lamps(vPos, N, V, kind == 1 ? vec3(.02) : base, rough, 0.) * ao; c += own; o = give(c, vPos);
}`;

/* ------------------------------------------------------------------ the water */
const SEA_VS = `${HEAD}layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec4 uLevel[2]; out vec3 vPos; flat out float vSea; void main() { int k = int(aPos.z + .5); vSea = aPos.z; vPos = vec3(aPos.xy, uLevel[k >> 2][k & 3]); gl_Position = uVP * vec4(vPos, 1.); }`;
const SEA_BODY = `${HEAD}${LIGHTS}${BREADTH}
uniform sampler2D uWaves, uMirror, uStone; uniform mat4 uVP; uniform vec3 uTake, uDeep; uniform vec4 uLamp[12]; uniform float uMirrorLod; uniform vec4 uSig[8]; uniform vec3 uRed, uGreen; in vec3 vPos; flat in float vSea; out vec4 o;
float wave(vec2 uv) { return textureLod(uWaves, uv, 0.).x; }
const vec2 ACROSS = vec2(${Math.cos(YAW).toFixed(4)}, ${(-Math.sin(YAW)).toFixed(4)});      // the direction from left to right in the picture
void main() {
  vec3 V = normalize(vPos - uEye); vec2 p = vPos.xy, uv = plan(p), e = 1. / vec2(textureSize(uWaves, 0)); float L = vPos.z, cell = uField.z * e.x; vec2 g = vec2(0.);
  if (uv.x > .004 && uv.x < .996) g = vec2(wave(uv + vec2(e.x, 0.)) - wave(uv - vec2(e.x, 0.)), wave(uv + vec2(0., e.y)) - wave(uv - vec2(0., e.y))) / (2. * cell);
  vec4 a = ripple(p / 5.2), b = ripple(vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6) / 2.9 + .37); vec2 fine = (a.xy - .5) * 6.25 * .020 + (b.xy - .5) * 6.25 * .012, s = clamp(g, -.6, .6) + fine; vec3 N = normalize(vec3(-s, 1.));
  /* What the water mirrors: the second picture, bent by the waves. The ray that leaves the surface is short, so that a steep wave can't jump over the edge of the bank */
  vec3 R = reflect(V, N); R.z = max(R.z, .06); vec4 clip = uVP * vec4(vPos, 1.); vec2 here = clip.xy / clip.w * .5 + .5; float up = textureLod(uMirror, here, 1.5).a, t = min(up, 1.2) / max(-V.z, .2); vec4 far = uVP * vec4(p + R.xy * t, L - R.z * t, 1.); vec3 mirror = textureLod(uMirror, far.xy / far.w * .5 + .5, uMirrorLod + .5 + min(t * .45, 1.8)).rgb;
  float cosi = max(dot(-V, N), 0.), F = .085 + .915 * pow(1. - cosi, 5.);
  /* The sky in the water: a deep blue, and the path of the moon, which every ripple breaks */
  float open = smoothstep(2.2, 4.8, textureLod(uMirror, far.xy / far.w * .5 + .5, 3.5).a); vec2 ps = vec2(dot(p, ACROSS), dot(p, vec2(-ACROSS.y, ACROSS.x))); vec4 swell = ripple(ps * vec2(.085, .21) + .13), chop = ripple(ps * vec2(.23, .60) + .41); vec2 sw = (swell.xy - .5) * vec2(.10, .26) + (chop.xy - .5) * vec2(.08, .22); vec3 RM = reflect(V, normalize(vec3(-s - ACROSS * sw.x - vec2(-ACROSS.y, ACROSS.x) * sw.y, 1.))), M = normalize(vec3(uFocus.x - uFocus.z * .56 + 2.4, 12.4, L + 15.) - vPos), md = RM - M;
  mirror += open * (vec3(.003, .014, .036) * (1. + 5. * sw.y) + vec3(.13, .50, .92) * (.75 * exp(-dot(md.xy * md.xy, vec2(420., 190.))) + .16 * exp(-dot(md.xy * md.xy, vec2(40., 18.))) + .15 * exp(-dot(md.xy * md.xy, vec2(1.1, 130.)))));
  /* and what lies under it. The ray goes down to the ground or to the wall behind */
  vec3 T = refract(V, normalize(vec3(-s * .85, 1.)), .752); float wide = breadth(p.x), low = lowAt(p.x), floor_ = low - 1.75, tf = (L - floor_) / -T.z, tw = T.y > .01 ? (wide - p.y) / T.y : 1e3, tt = min(tf, tw); vec3 q = vPos + T * tt; bool onWall = tw < tf;
  vec4 st = texture(uStone, (onWall ? q.xz : q.xy) / 4.); float net = ripple((onWall ? vec2(q.x, q.z * .8) : q.xy) / 3.3 + s * .10).b * 4.; vec3 G = textureLod(uLight, plan(q.xy - (onWall ? vec2(0., .10) : vec2(0.))), .6).rgb;
  vec3 under = vec3(.34, .42, .46) * (.42 + .75 * st.a) * mix(.45, 1., smoothstep(.1, .55, st.b)) * G * (.28 + .80 * net) * (onWall ? 1. : .74), sum = vec3(0.);
  if (onWall) for (int i = 0; i < 12; i++) { vec4 l = uLamp[i]; if (l.z <= 0. || l.y < 0.) continue; vec2 d = vec2(q.x - l.x, (q.z - low + .72) * 1.); float r = dot(d, d); under += vec3(.80, .97, 1.) * l.z * (exp(-r * 150.) * 5.5 + exp(-r * 14.) * .75); }
  for (int i = 0; i < 6; i++) { float k = (float(i) + .5) / 6. * tt; vec3 z = vPos + T * k; sum += textureLod(uLight, plan(z.xy), .5).rgb * exp(-uTake * k * .8); } sum *= tt / 6.;
  float hull = texture(uPlan, plan(p + T.xy / -T.z * .20)).g; under *= exp(-uTake * tt); vec3 c = under + sum * vec3(.185, .20, .205) + uDeep; c *= 1. - .93 * smoothstep(.02, .55, hull);
  vec3 shine = mirror * mix(vec3(.55, .86, 1.16), vec3(.72, .92, 1.08), sat(max(mirror.g, mirror.r) * 1.5)) * (F * 2.2 + .015); c = mix(c * (1. - F), vec3(.0015, .0022, .0036), sat(max(mirror.r - max(mirror.g, mirror.b), 0.) * 3.)); c += shine; 
  /* The moon on the crest of a wave. The small ripples on it break its light up, so it's never one line */
  vec4 rip = ripple(ps * vec2(.62, 1.7) + .19); vec3 H = normalize(uMoonDir - V); float nh = max(dot(normalize(vec3(-s - ACROSS * (rip.x - .5) * .16 - vec2(-ACROSS.y, ACROSS.x) * (rip.y - .5) * .34, 1.)), H), 0.); c += uMoon * vec3(.55, .95, 1.25) * (.55 * pow(nh, 260.) + .05 * pow(nh, 34.)) * stage(p);
  /* The signals in the water: each ripple mirrors its own piece of the lamp, so the light falls apart into short level streaks. Big waves move the streaks only a little and make them weaker, or they would bend into rings */
  float still = 1. / (1. + 20. * length(g)); vec4 lap = ripple(ps * vec2(.34, 1.45) + .77); vec2 lp = (lap.xy - .5) * vec2(.034, .235); vec3 RS = reflect(V, normalize(vec3(-g * .9 * still - fine * .25 - (swell.xy - .5) * .04 - ACROSS * lp.x - vec2(-ACROSS.y, ACROSS.x) * lp.y, 1.)));
  for (int i = 0; i < 8; i++) { vec4 g = uSig[i]; if (abs(g.x - p.x) > 2.5) continue; vec3 d = normalize(vec3(g.x, ${(INNER - 0.12).toFixed(2)}, g.y) - vPos) - RS; float w = exp(-d.x * d.x * 620. - d.y * d.y * 85. - d.z * d.z * 48.) * (.35 + .65 * still) * smoothstep(.16, .03, dot(textureLod(uLight, uv, 2.).rgb, vec3(.33))) * uGlow * .75; c = mix(c, vec3(.0036, .0047, 0.), sat(pow(w, .45) * 1.25) * g.z); c += w * (uRed * vec3(1., .85, .30) * g.z * .30 + uGreen * g.w * .22); }
  o = pack(c);
}`;

/* ------------------------------------------------------------------ haze */
/* The cold air over the water is a little misty. The view goes through this layer in small steps. In each step the haze is lit by the light under the water and by the lamps of the boats.
   rgb: the light of the haze, a: how much of the picture behind it stays */
const HAZE_FS = `${HEAD}${LIGHTS}${BREADTH}uniform sampler2D uSnow; uniform highp sampler2D uDepth; uniform vec4 uNear; uniform vec3 uGlowAt, uGlowOf; uniform float uAir; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  float z = texture(uDepth, vUV).r * 2. - 1., far = uNear.y / (z - uNear.x), top = uNear.z, t0 = (uEye.z - top) / -vRay.z, t1 = min(far, (uEye.z - uNear.w) / -vRay.z); vec3 sum = vec3(0.); float left = 1.;
  if (t1 > t0) { float dt = (t1 - t0) / 9., len = length(vRay) * dt;
    for (int i = 0; i < 9; i++) {
      vec3 p = uEye + vRay * (t0 + (float(i) + .5) * dt); float h = p.z - seaAt(p.x), side = abs(p.y) - breadth(p.x); if (h < 0. || side > 1.6) continue;
      vec2 q = p.xy + vec2(p.z * .35, p.z * .2); float n = texture(uSnow, q * .105 + uAir * vec2(.021, .004)).b * .6 + texture(uSnow, q * .23 - uAir * vec2(.013, -.009) + .4).a * .4, body = exp(-h * 2.3) * smoothstep(1.6, -.4, side) * smoothstep(.30, .66, n + .10 * exp(-h * 3.));
      vec3 light = textureLod(uLight, plan(p.xy), 2.2).rgb * uGlow * vec3(.62, .95, 1.) * (.30 + .5 * exp(-h * 1.5)) + vec3(.004, .0075, .0135);
      for (int k = 0; k < 14; k++) { if (float(k) >= uPts) break; vec3 d = p - uPt[k].xyz; float r2 = dot(d, d); if (uPtD[k].w < .5 || r2 > 40.) continue; light += uPtC[k].rgb * beam(k, d / sqrt(r2)) / (r2 + 1.1) * (1. - r2 / 40.) * vec3(.17, .31, .43); }
      vec3 d = p - uGlowAt; light += uGlowOf / (dot(d, d) + .5) * .05; float a = 1. - exp(-body * len * .60); sum += left * a * light; left *= 1. - a;
    } }
  o = vec4(sum, left);
}`;

/* ------------------------------------------------------------------ light in the air */
const SPARK_VS = `${HEAD}uniform mat4 uVP; uniform vec4 uAt; uniform vec3 uR, uU; out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = uVP * vec4(uAt.xyz + (uR * q.x + uU * q.y) * uAt.w, 1.); }`;
const SPARK_FS = `${HEAD}uniform vec3 uTint; uniform float uCore; in vec2 q; out vec4 o; void main() { float r = length(q), f = max(1. - r, 0.); o = vec4(uTint * (exp(-r * r * uCore) * 5. + exp(-r * 6.5) * .42 * f + f * f * f * .05), 0.); }`;
/* The light of a signal in the air. It covers what is behind it a little, so that red never lies on blue */
const SIGN_FS = `${HEAD}uniform vec3 uTint; uniform float uCore; in vec2 q; out vec4 o; void main() { float r = length(q), f = max(1. - r, 0.), a = sat(f * 1.7) * .80 * smoothstep(1., .75, r); o = vec4(uTint * (exp(-r * r * uCore) * .20 + exp(-r * 6.) * .22 * f * f) + vec3(.0036, .0047, 0.) * a, a) ; }`;
/* A number that flies: its light, without the number itself */
const HALO_FS = `${HEAD}${GLYPH}uniform vec3 uTint; uniform vec4 uG; in vec2 q; out vec4 o; void main() { vec2 p = q * 1.9; float a = glyph(uG.x, p), b = glyph(uG.y, p), f = smoothstep(1.9, .7, length(p)); vec2 l = exp(-max(vec2(a, b), 0.) * 6.) * .30 + exp(-max(vec2(a, b), 0.) * 2.) * .07; o = vec4(uTint * mix(l.x, l.y, uG.z) * f * uG.w, 0.); }`;

/* ------------------------------------------------------------------ letters on the finished picture */
const MARK_VS = `${HEAD}layout(location=0) in vec4 aAt; layout(location=1) in vec4 aRight; layout(location=2) in vec4 aUp; layout(location=3) in vec4 aMore; layout(location=4) in vec4 aColor; out vec2 q; flat out vec4 vColor; flat out vec4 vG;
void main() { q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * .95; vColor = aColor; vG = aMore; gl_Position = aAt + aRight * q.x + aUp * q.y; }`;
const MARK_FS = `${HEAD}${GLYPH}in vec2 q; flat in vec4 vColor; flat in vec4 vG; out vec4 o; vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() { float d = glyph(vG.x, q), w = max(fwidth(d), 1e-4) * .62, a = smoothstep(w, -w, d), dark = vG.y * exp(-max(d, 0.) * 9.) * .85; vec3 c = vColor.rgb;
  if (vG.w != 0.) { float e = (vG.z - q.y) * vG.w, y = fwidth(q.y); a *= smoothstep(-y, y, e); c = mix(c, vec3(.94, .99, 1.), .75 * exp(-max(e, 0.) * 22.)); }      // up to its level the number is full, and there it shines
  float al = a + dark * (1. - a); o = vec4(srgb(c) * a + vec3(.02, .04, .07) * dark * (1. - a), al) * vColor.a; if (o.a < .003) discard; }`;
