/* The look of the figures: clear glass on a dark (or on a white) floor. gpu-worker.js loads this file, and viz-gpu.js says for
   each figure which look it has.

   A pane bends the light of all that lies below it, its polished edge splits the light, and a lit one gives light to the
   floor. It isn't a button. So cells that lie next to each other are one body with a groove between them, and a token has
   a role (cell, chip, node, mark, area, bar) instead of one style for everything. The colours have two rules. No pixel is
   purple, and a warm light is bright or it isn't there, because a weak one would be brown (CLEAN_GLSL in spectral-lib.js).

   To add a look: a number in LOOK, its colours in PAINT, its draw() in LOOKS, and its numbers and texts in TYPE (viz-gpu.js). */
"use strict";
const LOOK = { glass: 1 };
const ROLE = { cell: 0, chip: 1, node: 2, mark: 3, area: 4, bar: 5 };
const RIM = 30;                    // how far the edge of a joined side is pushed out of sight, in CSS pixels. It is more than the largest corner radius
const LOOKS = {};                  // number of a look -> how it is drawn

/* The colours of the looks. floor: in the light of the lamp and far from it. pane: a cell without a state. rule: its lines.
   area: the places behind the cells. */
const PAINT = {
  glass: { dark: { floor: ["#19223a", "#0b101c"], pane: "#94a3b8", rule: "#cbd5e1", area: "#06090f" }, light: { floor: ["#fafcfe", "#e7edf5"], pane: "#ffffff", rule: "#64748b", area: "#dbe4ee" } },
};
// The last pass makes the brightest colours a little darker (shoulder). The border of the floor must have exactly the colour of the page, so it gets the opposite first.
const unshoulder = (c) => (c > 0.8 ? 0.8 - 0.2 * Math.log(Math.max(1e-3, 1 - (c - 0.8) / 0.2)) : c);
const linear = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
for (const look of Object.values(PAINT)) for (const p of Object.values(look)) for (const k of Object.keys(p)) p[k] = Array.isArray(p[k]) ? p[k].map(linear) : linear(p[k]);

// Precomputed Cauchy flint IOR at 640, 540, and 450 nm (user functions are not GLSL ES 3.00 const expressions).
const FLINT_IOR = [640, 540, 450].map((nm) => { const l2 = (nm * 0.001) ** 2; return (1.7420 + 0.01350 / l2 + 0.00110 / (l2 * l2)).toFixed(6); });
const FLINT_IOR_GLSL = `const vec3 FLINT_RGB = vec3(${FLINT_IOR.join(", ")});`;
/* ----------------------------------------------------------------- shaders */
const LOOK_ATTR = `
layout(location=0) in vec2 aQuad;
layout(location=1) in vec4 aRect;    // centre, half size
layout(location=2) in vec4 aShape;   // radius, stroke width, height, light
layout(location=3) in vec4 aFill;
layout(location=4) in vec4 aStroke;
layout(location=5) in vec4 aMisc;    // kind, opacity, flat, pulse
layout(location=6) in vec4 aMove;    // the way back to its place a moment ago, the speed (0 to 1), and how much of it is there (0 to 1)
layout(location=7) in vec4 aTone;    // its colour, and how much of it: 0 nothing, 0.24 a tint, 1 filled
layout(location=8) in vec4 aGrow;    // how far it reaches to its neighbours: left, top, right, bottom
layout(location=9) in vec4 aOpen;    // how far the edge of a joined side is out of sight, in the same order, and 100 more if this token is lit and the neighbour isn't
layout(location=10) in vec4 aRole;   // the role, 1 if its colour is a value, 1 if it hides the lines below it, and for a chip 1 if one can take it, for a cell 1 if it's part of a grid
out vec2 vP; out vec2 vWorld;
flat out vec4 vRect; flat out vec4 vShape; flat out vec4 vFill; flat out vec4 vStroke; flat out vec4 vMisc; flat out vec4 vMove;
flat out vec4 vTone; flat out vec4 vGrow; flat out vec4 vOpen; flat out vec4 vSide; flat out vec4 vRole;
void hand() { vRect = aRect; vShape = aShape; vFill = aFill; vStroke = aStroke; vMisc = aMisc; vMove = aMove; vTone = aTone; vGrow = aGrow; vOpen = mod(aOpen, 100.); vSide = step(99.5, aOpen); vRole = aRole; }
`;
const LOOK_VS = `${HEAD}${COMMON}${LOOK_ATTR}
uniform float uMode;                 // 0: the token, 1: its shadow, 2: its light on the floor, 3: the light that comes through it, 4: the light inside it
void main() {
  if (uMode > .5) {
    float role = aRole.x;
    bool chip = role > .5 && role < 1.5, mark = role > 2.5 && role < 3.5, area = role > 3.5 && role < 4.5;
    bool skip = chip || area;
    if (uMode > 3.5) skip = skip || mark || aTone.a <= .05;
    else if (uMode > 2.5) skip = skip || mark || min(aRect.z, aRect.w) < 5.;
    else if (uMode > 1.5) skip = skip || aTone.a < .05;
    else skip = skip || mark;
    if (skip) { gl_Position = vec4(2., 2., 2., 1.); return; }
  }
  float pad = 2. + aShape.y; vec2 c = aRect.xy, more = vec2(0.);
  vec2 away = normalize(aRect.xy - uLight.xy + vec2(.001, 90.));
  if (uMode > 3.5) pad = 14.;
  else if (uMode > 2.5) { pad = 16. + 26. * aShape.z; c += away * (3.5 + 9. * aShape.z); }
  else if (uMode > 1.5) { pad = 3.2 * (15. + .4 * min(aRect.z, aRect.w)); more = aMove.xy * .5; }
  else if (uMode > .5) { pad = 9. + 34. * aShape.z; c += away * (1.6 + 13. * aShape.z); }
  vec2 lo = -aRect.zw - aGrow.xy - pad - abs(more), hi = aRect.zw + aGrow.zw + pad + abs(more);
  vP = mix(lo, hi, aQuad * .5 + .5) + more;
  vWorld = c + vP;
  hand();
  gl_Position = toClip(vWorld);
}`;
const LOOK_IN = `${HEAD}${COMMON}${SHAPE_SDF}
in vec2 vP; in vec2 vWorld;
flat in vec4 vRect; flat in vec4 vShape; flat in vec4 vFill; flat in vec4 vStroke; flat in vec4 vMisc; flat in vec4 vMove;
flat in vec4 vTone; flat in vec4 vGrow; flat in vec4 vOpen; flat in vec4 vSide; flat in vec4 vRole;
uniform float uMode;
uniform vec3 uPane, uRule, uArea;
// The distance to the edge. A joined side has no edge: it lies out of sight, behind the neighbour.
float sd(vec2 p) {
  if (vMisc.x > .5) return sdShape(p, vRect.zw, vShape.x, vMisc.x);
  vec2 lo = -vRect.zw - vGrow.xy - vOpen.xy, hi = vRect.zw + vGrow.zw + vOpen.zw, b = .5 * (hi - lo);
  return sdBox(p - .5 * (lo + hi), b, min(vShape.x, min(vRect.z, vRect.w)));
}
vec2 sdGrad(vec2 p) {
  vec2 e = vec2(.65, 0.), g = vec2(sd(p + e.xy) - sd(p - e.xy), sd(p + e.yx) - sd(p - e.yx));
  return g / max(length(g), 1e-4);
}
// The way to the seam of each joined side: left, top, right, bottom. It's negative beyond the seam, and large if the side is free.
vec4 seams(vec2 p) { return mix(vec4(1e3), vec4(p + vRect.zw + vGrow.xy, vRect.zw + vGrow.zw - p), step(.01, vOpen + vGrow)); }
float least(vec4 v) { return min(min(v.x, v.y), min(v.z, v.w)); }
float longPane() { vec2 s = vRect.zw + .5 * (vGrow.xy + vGrow.zw); return vMisc.x > .5 ? 0. : smoothstep(2.4, 3.4, s.x / max(s.y, 1.)); }      // 1 for a line of text: its light is even, because a ramp from dark to bright would look like a button
float evenly() { return max(longPane(), vRole.x < .5 ? vRole.w : 0.); }      // 1 also for the cells of a grid: a ramp that starts again in each row would draw a bar at each seam
float coloured(vec3 c) { float hi = max(max(c.r, c.g), c.b); return smoothstep(.35, .65, (hi - min(min(c.r, c.g), c.b)) / max(hi, 1e-3)); }      // 0 for white and grey
float warm(vec3 c) { float s = c.r - c.b, q = (c.g - c.b) / max(s, 1e-4); return step(1e-4, s) * smoothstep(.05, .11, q) * (1. - smoothstep(1.3, 1.9, q)) * smoothstep(.3, .55, s / max(max(c.r, c.g), 1e-4)); }      // 1 from orange to yellow. A weak light of these hues would be brown
float litEdge(float d, vec4 far) { return max(d, -least(mix(vec4(1e3), far, vSide))); }      // the distance to the edge of the light: a lit cell also ends at an unlit neighbour
`;
const LOOK_FLOOR = `
uniform sampler2D uFloor; uniform vec2 uFloorUV;      // the floor alone, without the lines on it
uniform float uPart;                                  // 1: only the places, 2: all but the places. A clear body needs the places below it before it's drawn
vec4 patchOver(float d) {      // a label hides the lines below it, with a soft edge. A number that the reader can change has a dashed line below it
  vec2 uv = vec2(vWorld.x / uSize.x, 1. - vWorld.y / uSize.y) * uFloorUV;
  vec4 c = vec4(texture(uFloor, uv).rgb, 1.) * smoothstep(1., -3., d) * vMisc.y * vRole.z;
  float l = sat(.5 - (abs(vP.y - vRect.w - .4) - .5) * uDpr) * sat(.5 - (abs(vP.x) - vRect.z + 3.) * uDpr) * sat(.5 - (abs(fract((vP.x + 60.) / 3.6) - .5) * 3.6 - 1.) * uDpr) * vRole.w * vMisc.y * .62;
  return mix(c, vec4(mix(uRule, vTone.rgb, step(.05, vTone.a)), 1.), l);
}
// All that lies flat on the floor: labels, points, and the places behind the cells, which are a shallow trough.
bool flatPart(float role, float d, vec4 far, out vec4 c) {
  float px = 1. / uDpr, op = vMisc.y, live = smoothstep(.05, .2, vTone.a), seam = least(far);
  c = vec4(0.);
  if (uPart > .5 && (uPart < 1.5) != (role > 3.5 && role < 4.5)) return uPart < 1.5 || (role > 3.5 && role < 4.5);
  if (role > .5 && role < 1.5) { if (vRole.z + vRole.w > .5) c = patchOver(d); return true; }
  float cover = sat(.5 - d / px) * sat(.5 + seam / px);
  if (role > 2.5 && role < 3.5) { c = vec4(mix(vFill.rgb, vTone.rgb, step(.05, vTone.a)) * (uDark > .5 ? 1.2 : 1.), 1.) * cover * op; return true; }
  if (role < 3.5 || role > 4.5) return false;
  if (cover <= 0.) return true;
  if (vFill.a < .02 && vShape.y > 0.) { c = vec4(vStroke.rgb, 1.) * vStroke.a * sat(.5 + (d + 1.1) / px) * cover * op * .7; return true; }
  float tall = sat(.5 - (abs(vP.y) - .26 * vRect.w) / 1.2), flatw = sat(.5 - (abs(vP.x) - .26 * vRect.z) / 1.2);
  float mark = max(sat(.5 - (min(far.x, far.z) - .5) / px) * tall, sat(.5 - (min(far.y, far.w) - .5) / px) * flatw);
  if (vRole.y < .5) {                                    // a place that is taken, a panel, or a part of the figure
    float curtain = uDark * (1. - step(.01, vShape.y)) * step(vFill.a, .5) * smoothstep(26., 40., vRect.w), y = vP.y + vRect.w;      // a high area without a border is a curtain of light: it's brightest at its upper edge. An even dark red would look like brown
    c = vec4(vFill.rgb, 1.) * min(1., vFill.a * mix(1., .42 + 2.1 * exp(-3.4 * y / (2. * vRect.w)), curtain) + curtain * sqrt(vFill.a) * .75 * sat(1.8 - y));
    if (vShape.y > 0.) c = mix(c, vec4(vStroke.rgb, 1.), vStroke.a * sat(.5 + (d + 1.) / px) * mix(.6, 1., warm(vStroke.rgb)));      // a weak orange line would be brown
    c = mix(c, vec4(vFill.rgb * (uDark > .5 ? .30 : .75), 1.), mark * step(.5, vFill.a) * .8);
    c *= cover * op; return true;
  }
  vec2 g = sdGrad(vP); float up = sat(-g.y), down = sat(g.y); vec3 k = uArea;
  k = mix(k, uDark > .5 ? uArea * .25 : uArea * .74, exp(d / 3.) * up * .8);
  k += (uDark > .5 ? vec3(.052, .074, .100) : vec3(.12)) * exp(-pow((d + .7) / .8, 2.)) * down;
  k = uDark > .5 ? k + vec3(.050, .070, .092) * mark : mix(k, uRule, mark * .34);
  c = vec4(k, 1.) * (uDark > .5 ? .62 : .66) * cover * op;
  return true;
}
`;
/* A coloured place filters the light on the floor below it. On a red place, blue light would look purple, but a red surface takes it in. */
const PLACE_VS = LOOK_VS.replace("gl_Position = toClip(vWorld);", "gl_Position = aRole.x > 3.5 && aRole.x < 4.5 && aRole.y < .5 ? toClip(vWorld) : vec4(2., 2., 2., 1.);");
const PLACE_FS = `${LOOK_IN}
out vec4 o;
void main() {
  float hi = max(max(vFill.r, vFill.g), vFill.b), cover = sat(.5 - sd(vP) * uDpr) * sat(.5 + least(seams(vP)) * uDpr);
  float take = coloured(vFill.rgb) * smoothstep(.03, .2, hi) * smoothstep(.008, .034, vFill.a * vMisc.y) * cover; if (take <= 0.) discard;
  o = vec4(mix(vec3(1.), pow(vFill.rgb / hi, vec3(2.5)), take), 1.);
}`;
const FLAT_FS = `${LOOK_IN}${LOOK_FLOOR}
out vec4 o;
void main() { if (!flatPart(vRole.x, sd(vP), seams(vP), o) || o.a <= 0.) discard; }`;

/* In the drawing a token hides the lines below it. A clear body shows them only near its edges and seams, so they never cross its
   number. uBare is the floor with the places, without the lines. */
const COVER_VS = LOOK_VS.replace("gl_Position = toClip(vWorld);", "gl_Position = (aRole.x > .5 && aRole.x < 1.5) || (aRole.x > 2.5 && aRole.x < 4.5) ? vec4(2., 2., 2., 1.) : toClip(vWorld);");
const COVER_FS = `${LOOK_IN}
uniform sampler2D uBare; uniform vec2 uBareUV; out vec4 o;
void main() {
  float d = max(sd(vP), -least(seams(vP))), from = .10 * min(vRect.z, vRect.w), k = smoothstep(from, from + 5., -d) * vMisc.y; if (k <= 0.) discard;
  o = vec4(texture(uBare, vec2(vWorld.x / uSize.x, 1. - vWorld.y / uSize.y) * uBareUV).rgb, 1.) * k;
}`;

/* A copy of a picture, only around these shapes. The glass bends what lies below it by at most 5 px, so nobody reads the rest, and in
   full screen a copy of everything takes 3 ms on the chip of a laptop. uPart 1: only the bodies. */
const COPY_VS = LOOK_VS.replace("uniform float uMode;", "uniform float uPart;\nuniform float uMode;").replace("float pad = 2. + aShape.y;", "float pad = 8.;")
  .replace("gl_Position = toClip(vWorld);", "gl_Position = uPart > .5 && ((aRole.x > .5 && aRole.x < 1.5) || (aRole.x > 2.5 && aRole.x < 4.5)) ? vec4(2., 2., 2., 1.) : toClip(vWorld);");
const COPY_FS = `${HEAD}
uniform sampler2D uFrom; out vec4 o;
void main() { o = texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0); }`;

/* The floor of a figure: lighter in the light of the lamp, and near the borders it fades into the surface of the figure. */
const GROUND = `
uniform vec3 uFloorA, uFloorB, uEdge; uniform float uFade, uRound;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 ground(vec2 p) { return mix(uFloorA, uFloorB, smoothstep(.0, 1.25, length((p - uLight.xy) / vec2(max(uSize.x, 500.), max(uSize.y, 320.) * 1.35)))); }
float inFloor(vec2 p) { vec2 mid = uSize * .5, q = abs(p - mid) - mid + uRound; return smoothstep(0., 1., sat((uRound - length(max(q, 0.)) - min(max(q.x, q.y), 0.)) / uFade)); }
vec4 bordered(vec3 c, vec2 p) { float k = inFloor(p); return vec4(max(mix(uEdge, c, k) + (hash(gl_FragCoord.xy) - .5) / 420. * k, 0.), 1.); }
`;
/* The last pass. Blue light on red light would be purple, and the glow of a blue bar would show on a red surface. */
const OUT_LOOK_FS = `${HEAD}
uniform sampler2D uTex, uBloom; uniform vec2 uUV, uBloomUV, uSize; uniform float uBloomK, uFade; in vec2 vUV; out vec4 o;
vec3 shoulder(vec3 x) { vec3 k = vec3(.80); return mix(x, k + (1. - k) * (1. - exp(-(x - k) / (1. - k))), step(k, x)); }
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
${CLEAN}
void main() {
  vec3 c = texture(uTex, vUV * uUV).rgb;
  if (uBloomK > 0.) {
    vec2 rim = min(vUV, 1. - vUV) * uSize / uFade; vec3 b = texture(uBloom, vUV * uBloomUV).rgb * uBloomK * smoothstep(0., 1., min(rim.x, 1.)) * smoothstep(0., 1., min(rim.y, 1.));
    float hi = max(max(c.r, c.g), max(c.b, 1e-4)), red = smoothstep(.08, .4, (c.r - c.b) / hi) * smoothstep(.004, .02, hi);
    c += b * mix(vec3(1.), pow(c / hi, vec3(2.5)), red);      // the glow of a blue bar doesn't show on a red or a golden surface
  }
  o = vec4(srgb(clean(shoulder(c))), 1.);
}`;
// What a pane gives to the pictures around it: its shadow, its light on the floor, and the light inside it.
const GLASS_CAST_FS = `${LOOK_IN}${SPEC_GLSL}
out vec4 o;
float erf(float x) { float a = abs(x), q = 1. + (.278393 + (.230389 + .078108 * a * a) * a) * a; q *= q; return sign(x) * (1. - 1. / (q * q)); }
void main() {
  float d = sd(vP), op = vMisc.y, z = vShape.z, amt = vTone.a, role = vRole.x, px = 1. / uDpr;
  vec4 far = seams(vP); float seam = least(far), small = min(vRect.z, vRect.w);
  vec3 tone = vTone.rgb;
  float live = smoothstep(.05, .2, amt), full = smoothstep(.45, .9, amt) * (1. - vRole.y), W = clamp(.30 * small, 2.2, 6.);
  bool chip = role > .5 && role < 1.5, mark = role > 2.5 && role < 3.5, area = role > 3.5 && role < 4.5;
  vec2 lo = -vRect.zw - vGrow.xy, hi = vRect.zw + vGrow.zw; vec4 joined = step(.01, vOpen + vGrow);
  if (uMode > 3.5) {                                     // the light in the glass, and in the last number how much of it there is
    if (chip || area || mark || live < .01) discard;
    float s = clamp(.20 * small, 2., 5.) * mix(1.41421, .5, evenly() * (1. - longPane())), side = .5 * (erf((vP.x - lo.x) / s) - erf((vP.x - hi.x) / s));
    if (vMisc.x > .5) side = smoothstep(4., -4., d);
    float below = (hi.y - vP.y) / (hi.y - lo.y), up = mix(exp(-max(below, 0.) * 2.9), .36, evenly()), r = length(vP / vec2(max(small, 1.)));
    float k = live * (uDark > .5 ? .07 + .66 * up : .34 + .52 * up) + live * .15 * exp(-2.6 * r * r) * (1. - evenly());
    float hot = warm(tone) * uDark;
    k = mix(k, live * (evenly() > .5 ? 0. : .95 * exp(-max(below, 0.) * 11.)), hot);      // orange light stays at the edge, where it's bright. Farther away it would be brown
    k = mix(k, .20 + .66 * up, vRole.y * live); k = mix(k, .90, vRole.y * live * hot);
    side *= mix(smoothstep(lo.y - 5., lo.y, vP.y), .5 + .5 * erf((vP.y - lo.y) / s), joined.y) * mix(smoothstep(hi.y + 5., hi.y, vP.y), .5 - .5 * erf((vP.y - hi.y) / s), joined.w);      // at a seam the light of the two cells adds up to one
    k = mix(k, .92, full) * side * op;
    k += live * side * exp(-14. * abs(r * .7 - vMisc.w * 1.4)) * step(.001, vMisc.w) * (1. - vMisc.w) * .35;
    o = vec4(tone * k, k);
    return;
  }
  if (uMode > 2.5) {                                     // the light that comes through the pane and lands beside it
    if (chip || area || mark || small < 5.) discard;
    vec2 away = -normalize(uLight.xy - vRect.xy + vec2(.001, -90.)), g = sdGrad(vP);
    float wide = 1.9 + 10. * z, side = smoothstep(-.2, .95, dot(g, away)), at = d + W * .7;
    ${FLINT_IOR_GLSL}
    const vec3 n = FLINT_RGB - FLINT_RGB.y;      // red bends less than blue
    vec3 k = exp(-pow((vec3(at) - n * (16. + 14. * z)) / wide, vec3(2.)));
    vec3 tint = mix(vec3(.86, .93, 1.), tone / max(max(tone.r, max(tone.g, tone.b)), .2), max(live, vRole.y) * .9 * (1. - warm(tone) * uDark));
    o = vec4((k * side * (1.9 + 4. * z) / wide + .08 * smoothstep(2. + 9. * z, -7., d)) * tint * sat(.5 + seam / px) * sat((small - 5.) / 7.) * op * (uDark > .5 ? .085 + .10 * live : .62), 0.);
    return;
  }
  if (uMode > 1.5) {                                     // the light of a lit token on the floor
    float light = max(live * (.20 + .45 * full), vMove.z * .3) * step(.05, amt) * coloured(tone) * mix(.3, 1., sat((small - 3.) / 9.));      // a grey dot is no lamp, and a small lamp is weak
    if (chip || area || light < .01) discard;
    float t = vMove.z > 0. ? sat(dot(vP, vMove.xy) / max(dot(vMove.xy, vMove.xy), 1e-3)) : 0.;
    d = sd(vP - vMove.xy * t);
    float reach = min(15. + .4 * small, 6. + 1.6 * small), k = exp(-max(d, 0.) / mix(reach, 6., vMove.z * step(.001, t))) * smoothstep(3.2 * reach, 0., d);
    if (least(-joined) < 0.) {                           // towards a neighbour it's the blur of the cell: the light of the two has no border
      vec4 past = vec4(lo - vP, vP - hi), part = mix(vec4(1.), vec4(.5 - .5 * erf(past.x / 15.), .5 - .5 * erf(past.y / 15.), .5 - .5 * erf(past.z / 15.), .5 - .5 * erf(past.w / 15.)), joined);
      k = part.x * part.y * part.z * part.w * exp(-max(-least(-past * (1. - joined)), 0.) / reach) * smoothstep(3.2 * reach, 0., d);
    }
    tone = mix(tone, vec3(.34, .46, .62), warm(tone) * uDark);
    o = vec4(tone * light * op * pow(1. - t, 1.5) * k * mix(mix(.40, 1., smoothstep(-vRect.w, vRect.w, vP.y)), .72, evenly()), 0.);
    return;
  }
  if (uMode > .5) {                                      // the shadow
    if (chip || area || mark) discard;
    float soft = 2.5 + 26. * z, wide = 1. - smoothstep(-soft, soft, d), near = 1. - smoothstep(-2., 5. + 8. * z, d);
    o = vec4(op * max(.50 * wide, .45 * near * (1. - z)) * sat(.5 + seam / px)); return;
  }
}`;
const GLASS_FS = `${LOOK_IN}${LOOK_FLOOR}${SPEC_GLSL}
out vec4 o;
uniform sampler2D uBack, uGlow, uInner; uniform vec2 uBackUV, uGlowUV, uInnerUV;
void main() {
  float d = sd(vP), op = vMisc.y, z = vShape.z, amt = vTone.a, role = vRole.x, px = 1. / uDpr;
  vec4 far = seams(vP); float seam = least(far), small = min(vRect.z, vRect.w);
  vec3 tone = vTone.rgb;
  float live = smoothstep(.05, .2, amt), full = smoothstep(.45, .9, amt) * (1. - vRole.y), W = clamp(.30 * small, 2.2, 6.);
  vec2 lo = -vRect.zw - vGrow.xy, hi = vRect.zw + vGrow.zw;

  vec2 uv = vec2(vWorld.x / uSize.x, 1. - vWorld.y / uSize.y);
  if (flatPart(role, d, far, o)) { if (o.a <= 0.) discard; return; }
  float cover = sat(.5 - d / px) * sat(.5 + seam / px);
  if (cover <= 0.) discard;
  // A short groove between two cells: its left wall is dark, and its right wall catches the light.
  float tall = sat(.5 - (abs(vP.y) - .26 * vRect.w) / 1.2), flatw = sat(.5 - (abs(vP.x) - .26 * vRect.z) / 1.2);
  float dim = max(sat(.5 - (far.z - 1.) / px) * tall, sat(.5 - (far.w - 1.) / px) * flatw), lit = max(sat(.5 - (far.x - 1.) / px) * tall, sat(.5 - (far.y - 1.) / px) * flatw);

  vec2 g = sdGrad(vP), toL = normalize(uLight.xy - vWorld);
  float s = 1. - sat(-d / W), slope = s * s * (3. - 2. * s) * (1. - .65 * longPane()), facing = dot(g, toL);
  // The polished edge: one bright line, strongest where the lamp is, and a weak answer on the other side.
  float line = exp(-pow((d + .62) / .72, 2.)), along = .30 + .70 * exp(-pow((vWorld.x - uLight.x) / (.40 * uSize.x), 2.));
  float high = smoothstep(.10, 1., facing) * along, low = smoothstep(.25, 1., -facing);
  // It bends what lies below the pane, and blue more than red.
  ${FLINT_IOR_GLSL}
  const vec3 n = FLINT_RGB - 1.;
  vec2 way = -g * slope * (4. + .16 * small) / uSize; way.y = -way.y;
  vec3 back;
  for (int i = 0; i < 3; i++) back[i] = texture(uBack, clamp(uv + way * n[i] * 1.5, vec2(.001), vec2(.999)) * uBackUV)[i];
  vec3 near = texture(uGlow, uv * uGlowUV).rgb; near /= 1. + .8 * max(max(near.r, near.g), near.b);
  vec4 inner = texture(uInner, uv * uInnerUV);
  float foot = exp(-max(hi.y - vP.y - .3, 0.) / 1.15) * sat(g.y + (vMisc.x > .5 ? 0. : 1.)) * (1. - .75 * longPane()) * (1. - step(.01, vGrow.w + vOpen.w));      // the light enters here
  vec3 c;
  if (uDark > .5) {
    c = back * mix(vec3(.985, .992, 1.), vec3(.80, .86, .95), slope) * (1. - .94 * warm(tone) * max(full, vRole.y * live)) + uPane * (.0105 + .020 * exp(d / 7.) * high);
    // A dark lime is olive, so a weak lime light is greener. An orange or a yellow pane has all of its light, because a darker one would be brown.
    float lime = smoothstep(.12, .3, tone.g - tone.r) * smoothstep(.1, .3, tone.r - tone.b);
    c += inner.rgb * vec3(1. - .5 * lime * (1. - full), 1., 1.) * (.80 + .26 * warm(tone) * full + 1.0 * foot);
    c += uRule * line * (.060 + .50 * high + .085 * low) + near * line * .7;
    c += mix(vec3(0.), inner.rgb * 1.1, line);
    c += tone * warm(tone) * live * (1. - full) * (line * .95 + exp(min(d + .6, 0.) / 1.5) * .22);
    c += uRule * (lit * .15) + inner.rgb * lit * .5; c *= 1. - .38 * dim;
  } else {
    float k = min(inner.a, 1.), hot = warm(tone) * live;      // a darker orange would be brown, also in a shadow or on a grey panel. So this glass lies on white
    vec3 hue = mix(vec3(1.), inner.rgb / max(inner.a, 1e-3), step(.002, inner.a));
    c = mix(back, vec3(1.), mix(.56 * (1. - .6 * slope), 1., .92 * hot)) * mix(vec3(1.), vec3(.80, .87, .94), slope * .42 * (1. - hot));
    k = max(k, min(1., 2.6 * k) * warm(tone));                      // a little yellow in white is cream, and a little orange is beige
    c *= mix(vec3(1.), hue, min(1., k * (1.10 + .4 * foot) + .16 * slope * step(.02, k)));
    vec3 ink = mix(uRule, mix(hue * hue * .62, pow(hue, vec3(mix(1.3, 1.1, hot))), warm(hue)), smoothstep(.02, .3, k));
    c = mix(c, ink, line * (.26 + .30 * low) * (1. - .60 * high)); c = mix(c, ink, foot * k * .16);
    c = mix(c, vec3(1.), exp(-pow((d + 1.7) / .7, 2.)) * high * .42);
    c = mix(c, ink, dim * .36); c = mix(c, vec3(1.), lit * .70);
  }
  o = vec4(max(c, 0.), 1.) * cover * op;
}`;
/* The floor below the glass: its shadow, the light of the lit panes, and the light that comes through them. */
const GLASS_FLOOR_FS = `${HEAD}${COMMON}${GROUND}
uniform sampler2D uShadow, uGlow, uCaustic; uniform vec2 uShadowUV, uGlowUV, uCausticUV;
in vec2 vUV; out vec4 o;
void main() {
  vec2 p = vec2(vUV.x, 1. - vUV.y) * uSize;
  vec3 glow = texture(uGlow, vUV * uGlowUV).rgb; glow /= 1. + .9 * max(max(glow.r, glow.g), glow.b);      // many lights together do not burn out
  vec3 caustic = texture(uCaustic, vUV * uCausticUV).rgb; caustic /= 1. + .65 * max(max(caustic.r, caustic.g), caustic.b);
  float sh = texture(uShadow, vUV * uShadowUV).r; vec3 c = ground(p);
  if (uDark > .5) {
    float s = glow.r - glow.b, q = (glow.g - glow.b) / max(s, 1e-4);      // the same as warm() for the tokens: here for lines and points
    glow = mix(glow, vec3(.55, .78, 1.05) * dot(glow, vec3(.26, .62, .12)) * .8, step(1e-4, s) * smoothstep(.05, .11, q) * (1. - smoothstep(1.3, 1.9, q)));
    c *= 1. - .78 * sh; c += glow * .46 + caustic * .72;
  }
  else {
    c = mix(c, c * vec3(.56, .65, .77), .62 * sh);
    c += caustic * .42 * (1. - .25 * sh);
    float k = max(max(glow.r, glow.g), glow.b);
    if (k > .001) c = mix(c, c * mix(vec3(1.), glow / k, .52), min(k * .75, .45));
  }
  o = bordered(c, p);
}`;
/* Lines for the looks: an even line without a shine. A line with a head gets stronger on its way, so its direction shows on all of it. */
const THREAD_FS = `${HEAD}${COMMON}
in vec2 vUV; flat in float vLen; flat in vec4 vColor; flat in vec4 vDash; flat in vec2 vWG; in vec2 vWorld; flat in vec4 vHead;
uniform float uMode; out vec4 o;
void main() {
  float r = vWG.x * .5, over = max(max(-vUV.x, vUV.x - vLen + .66 * vHead.x), 0.), d = length(vec2(over, vUV.y)) - r; bool tip = false;
  if (vHead.x > 0.) {
    float back = vLen - vUV.x, y = abs(vUV.y), L = vHead.x, W = .88 * vHead.y, notch = .26 * L;
    float e = max((y * L - W * back) / length(vec2(L, W)), (back - L + notch * (1. - y / W)) / length(vec2(1., notch / W))) - .4;
    if (e < d) { d = e; tip = true; }
  }
  if (uMode > 2.5) { o = vec4(vColor.rgb * vWG.y * vDash.w * sat(.9 - d / 2.4) * .55, 0.); return; }        // as a lamp for the light on the floor
  if (uMode > 1.5) { o = vec4(vColor.rgb * vWG.y * vDash.w * .60 * exp(-max(d, 0.) / 13.), 0.); return; }
  float px = 1. / uDpr, a = sat(.5 - d / px) * (tip ? 1. : min(1., vWG.x / px));
  if (mod(vHead.w, 2.) > .5) a *= sat(vUV.x / px + .5);                // a piece of a smooth curve ends where the next one starts
  if (vHead.w > 1.5) a *= sat((vLen - vUV.x) / px + .5);
  if (vDash.y > 0. && !tip) {
    float period = vDash.x + vDash.y, s = mod(vHead.z + vUV.x - uTime * vDash.z * 30., period) - vDash.x * .5;
    a *= sat(.5 - (abs(s) - vDash.x * .5) / px);
  }
  if (vHead.x > 0. && vHead.w < .5) a *= mix(1., mix(.42, 1., smoothstep(0., .8, vUV.x / max(vLen, 1.))), smoothstep(2.5, 4., vLen / vHead.x));
  if (a <= 0.) discard;
  float band = smoothstep(7., 10., vWG.x) * (tip ? 0. : 1.), rim = exp(-pow((d + .9) / .8, 2.));      // a wide line is a band of light with two bright edges
  float s = vColor.r - vColor.b, hot = step(.12, s) * step(.12, (vColor.g - vColor.b) / max(s, 1e-4)) * step((vColor.g - vColor.b) / max(s, 1e-4), 1.6);
  a *= mix(1., mix(mix(uDark > .5 ? .46 : .40, .92, hot), 1., rim), band);
  o = vec4(vColor.rgb * (1. + vWG.y * uDark * .55 + band * rim * uDark * .35), 1.) * a * vColor.a * vDash.w;
}`;

/* Many lines at once, for these looks. A line that grows glows at its front only, and it doesn't swell. gpu-worker.js has these
   shaders below the line that loads this file, so the program is made when it's needed. */
const strand = () => prog.strand || program("strand", MESH_VS.replace(" * (1. + .9 * heat * (1. - uFlat))", ""),
  MESH_FS.replace("  o = vec4(mix(vCol.rgb,", "  float hot = vCap.z * exp((vL.x - vCap.x) / 9.);\n  o = vec4(mix(vCol.rgb,").replace("uDark * .45 * vCap.z", "uDark * .5 * hot").replace("uDark * 1.1 * vCap.z", "uDark * 1.6 * hot"));

/* --------------------------------------------------------------- setting up */
/* The programs of this file. startLook() starts those that nearly each figure needs, and "strand" comes with the first lines. */
function program(name, vs, fs) { return prog[name] || (prog[name] = new Program(gl, vs, fs)); }
function startLook() {
  program("lookFlat", LOOK_VS, FLAT_FS); program("lookPlace", PLACE_VS, PLACE_FS); program("lookCover", COVER_VS, COVER_FS); program("lookCopy", COPY_VS, COPY_FS); program("thread", LINK_VS, THREAD_FS);
  program("glassCast", LOOK_VS, GLASS_CAST_FS); program("glass", LOOK_VS, GLASS_FS); program("glassFloor", FULL_VS, GLASS_FLOOR_FS); program("lookOut", FULL_VS, OUT_LOOK_FS);
  for (const name of ["poly", "text", "down", "up"]) void prog[name];
}
function compileLooks() {
  buffers.extra = gl.createBuffer();
  vaos.look = gl.createVertexArray();
  gl.bindVertexArray(vaos.look);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.quad);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  for (let i = 1; i <= 10; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);
}
function drawLookShapes(first, count) {
  gl.bindVertexArray(vaos.look);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.shape);
  for (let i = 0; i < 6; i++) gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 96, first * 96 + i * 16);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.extra);
  for (let i = 0; i < 4; i++) gl.vertexAttribPointer(7 + i, 4, gl.FLOAT, false, 64, first * 64 + i * 16);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}
/* -------------------------------------------------------------- neighbours */
const isLit = (i) => !!i.c.tone && i.c.tone[3] > 0.12;
const there = (i) => (i.gone ? i.o : i.o / Math.max(0.02, i.s.o == null ? 1 : i.s.o));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* Finds the cells that lie next to each other. Each of the two reaches to the seam in the middle of the gap, and its
   edge on this side goes out of sight. When a cell moves away, its side comes back within some pixels. */
function joinCells(list, dpr) {
  const cells = list.filter((i) => i.s.t === "box" && i.s.join);
  let grid = false; const top = (i) => { while (i.up !== i) i = i.up = i.up.up; return i; };      // the cells of one body have one top
  for (const i of cells) { i.up = i; i.mesh = 0; if (!i.grow) { i.grow = new Float32Array(4); i.open = new Float32Array(4); } else { i.grow.fill(0); i.open.fill(0); } i.py = i.c.y - (i.s.hop || 0) * i.rise(); }
  if (cells.length < 2 || cells.length > 1500) return;
  for (const [at, size, across, high, first] of [["x", "w", "y", "h", 0], ["y", "h", "x", "w", 1]]) {
    const mid = (i, a) => (a === "y" ? i.py : i.c.x), near = (i) => mid(i, at) - i.c[size] / 2, line = [...cells].sort((a, b) => near(a) - near(b));
    for (let a = 0; a < line.length; a++) {
      const A = line[a], end = near(A) + A.c[size], lim = (A.s.role === ROLE.area || first ? 0.2 : 0.36) * Math.min(A.c.w, A.c.h), end_ = 1.2;      // two rows of cells need to be closer to each other than two cells of a row
      for (let b = a + 1; b < line.length; b++) {
        const B = line[b], gap = near(B) - end;
        if (gap > end_ * lim) break;
        if (gap < -2 || A.s.kind !== B.s.kind || A.s.role !== B.s.role) continue;
        const off = Math.abs(mid(A, across) - mid(B, across)), more = Math.abs(A.c[high] - B.c[high]);
        if (off > 5 || more > 4) continue;
        const k = (1 - smooth(lim, end_ * lim, gap)) * (1 - smooth(0.8, 5, off)) * (1 - smooth(0.8, 4, more)) * smooth(0.25, 0.95, Math.min(there(A), there(B)));
        if (k <= 0.002 || k * RIM <= A.open[first + 2] % 100) continue;
        const seam = Math.round((end + gap / 2) * dpr) / dpr, open = RIM * smooth(0.55, 1, k), a = isLit(A), c = isLit(B);
        A.grow[first + 2] = (seam - end) * k; A.open[first + 2] = open + (a && !c ? 100 : 0);
        B.grow[first] = (near(B) - seam) * k; B.open[first] = open + (c && !a ? 100 : 0);
        const p = top(A), q = top(B), m = Math.max(p.mesh, q.mesh, first ? open / RIM : 0); p.up = q; q.mesh = m; grid ||= m > 0;
      }
    }
  }
  if (grid) for (const i of cells) i.mesh = top(i).mesh;
}
const extra = { data: new Float32Array(16 * 4096) };
function pushExtra(it, n) {
  const s = it.s, t = it.c.tone, g = it.grow, q = it.open;
  if (extra.data.length < (n + 1) * 16) { const b = new Float32Array(extra.data.length * 2); b.set(extra.data); extra.data = b; }
  const d = extra.data, k = n * 16;
  d[k] = t ? t[0] : 0; d[k + 1] = t ? t[1] : 0; d[k + 2] = t ? t[2] : 0; d[k + 3] = t ? t[3] : 0;
  d[k + 4] = g ? g[0] : 0; d[k + 5] = g ? g[1] : 0; d[k + 6] = g ? g[2] : 0; d[k + 7] = g ? g[3] : 0;
  d[k + 8] = q ? q[0] : 0; d[k + 9] = q ? q[1] : 0; d[k + 10] = q ? q[2] : 0; d[k + 11] = q ? q[3] : 0;
  d[k + 12] = s.role || 0;
  d[k + 13] = s.plain || (s.val && s.role !== ROLE.area) ? 1 : 0;
  d[k + 14] = s.over ? 1 : 0;
  d[k + 15] = s.role === ROLE.chip ? (s.grab ? 1 : 0) : it.mesh || 0;
}

/* ----------------------------------------------------------------- drawing */
/* What every look does in the same way. `x` is the frame of a figure: x.use(program, mode) sets the uniforms that a shader has,
   x.layers(solids) draws the lines, the places and the labels in their order and calls solids() for the bodies. */
function lookFrame(fig, now, flowOnly = false) {
  fine = fig.fine;
  const T = targets, dark = theme.dark, w = Math.max(1, Math.round(fig.pw * fine)), h = Math.max(1, Math.round(fig.ph * fine)), name = Object.keys(LOOK)[fig.look - 1], P = PAINT[name][dark ? "dark" : "light"], p = fig.pointer;
  const size = (k) => [Math.ceil(w / k), Math.ceil(h / k)];
  fig.lamp = [fig.w * 0.3 + (p.x - fig.w * 0.3) * 0.55 * p.on, -fig.h * 0.25 - 60 + (p.y + 120) * 0.35 * p.on, 300];
  /* If only the dashed links of the last figure move, its other pictures and buffers stay. This needs the whole floor without the lines. */
  const flows = flowOnly && lastLookFig === fig, reuse = !!(flows && wholeFloor && fig.lookData && lastLookEpoch === atlas.epoch);
  let data;
  if (reuse) {
    data = fig.lookData;
  } else {
    data = collect(fig);
    if (data.epoch !== atlas.epoch) data = collect(fig);
    fig.lookData = data;
    lastLookFig = fig;
    lastLookEpoch = atlas.epoch;
    wholeFloor = flows;
  }
  const x = { fig, now, T, dark, w, h, P, size, data, reuse, ground: wholeFloor ? T.floorBuf : T.main };      // ground: here comes the floor
  x.use = (pr, mode = 0, part = 0) => {
    common(pr, fig, now, mode);
    const u = pr.u;
    if (u.uPart) gl.uniform1f(u.uPart, part);
    if (u.uPane) gl.uniform3fv(u.uPane, P.pane);
    if (u.uRule) gl.uniform3fv(u.uRule, P.rule);
    if (u.uArea) gl.uniform3fv(u.uArea, P.area);
    if (u.uFloorA) {
      gl.uniform3fv(u.uFloorA, P.floor[0]); gl.uniform3fv(u.uFloorB, P.floor[1]); gl.uniform3fv(u.uEdge, theme.edge.map(unshoulder));
      gl.uniform1f(u.uFade, Math.min(110, fig.h * 0.36)); gl.uniform1f(u.uRound, Math.min(190, fig.h * 0.5, fig.w * 0.5));
    }
    if (u.uFloor) x.tex(pr, 7, "uFloor", T.floorBuf, 1);
    return pr;
  };
  // Binds a picture. k: its scale, 1 for the full size of the figure
  x.tex = (pr, unit, key, t, k) => { if (!pr.u[key]) return; bindTex(unit, t.tex, pr.u[key]); if (pr.u[`${key}UV`]) { const [a, b] = size(k); gl.uniform2f(pr.u[`${key}UV`], a / t.w, b / t.h); } };
  x.blit = (from, to) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); };
  x.copy = (from, to, first, count, part) => {
    into(to, w, h); gl.disable(gl.BLEND);
    x.tex(x.use(program("lookCopy", COPY_VS, COPY_FS), 0, part), 4, "uFrom", from, 1);
    drawLookShapes(first, count);
  };
  x.filter = (pg, from, fk, to, tk, threshold) => {
    const [fw, fh] = size(fk), [tw, th] = size(tk);
    into(to, tw, th);
    gl.useProgram(pg.p);
    bindTex(0, from.tex, pg.u.uTex);
    gl.uniform2f(pg.u.uTexel, 1 / from.w, 1 / from.h);
    gl.uniform2f(pg.u.uMaxUV, fw / from.w, fh / from.h);
    if (pg.u.uThreshold) gl.uniform1f(pg.u.uThreshold, threshold || 0);
    full();
  };
  // The floor of a look is ready: the coloured places filter its light. The shapes also need it without the lines.
  x.floor = () => {
    if (dark && data.nS) { into(x.ground, w, h); x.use(program("lookPlace", PLACE_VS, PLACE_FS)); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); drawLookShapes(0, data.nS); gl.disable(gl.BLEND); }
    if (wholeFloor) x.blit(T.floorBuf, T.main); else x.copy(T.main, T.floorBuf, 0, data.nS, 0);
  };
  // The bodies are clear, so the lines below them have to go
  x.layers = (solids) => {
    const covered = data.nL + fig.meshes.size + fig.clouds.size > 0;
    if (covered && !x.reuse) {
      extraTarget(T, "bare", 1);
      for (const r of data.runs) if (r.solid) x.copy(T.floorBuf, T.bare, r.first, r.count, 1);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (covered && !x.reuse) {
      into(T.bare, w, h); x.use(program("lookFlat", LOOK_VS, FLAT_FS));
      for (const r of data.runs) if (r.kind === "shape") drawLookShapes(r.first, r.count);
    }
    const cover = (r) => { if (!covered) return; const pr = x.use(program("lookCover", COVER_VS, COVER_FS)); x.tex(pr, 4, "uBare", T.bare, 1); drawLookShapes(r.first, r.count); };
    into(T.main, w, h);
    drawBelow(fig, now, strand);
    for (const r of data.runs) {
      if (r.kind === "shape") {
        if (r.solid) { x.use(program("lookFlat", LOOK_VS, FLAT_FS), 0, 1); drawLookShapes(r.first, r.count); cover(r); }
        solids(r);
        into(T.main, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else if (r.kind === "link") { common(program("thread", LINK_VS, THREAD_FS), fig, now, 0); drawLinks(r.first, r.count); }
      else if (r.kind === "poly") { common(prog.poly, fig, now); gl.bindVertexArray(vaos.poly); gl.drawArrays(gl.TRIANGLES, r.first, r.count); }
    }
    drawAbove(fig, now);
    gl.disable(gl.BLEND);
  };
  // Bloom, the output with clean colours, and the text
  x.finish = (bloom) => {
    if (bloom) {
      const B = T.bloom;
      x.filter(prog.down, T.main, 1, B[0], 2, 0.62);
      for (let i = 1; i < 4; i++) x.filter(prog.down, B[i - 1], 2 ** i, B[i], 2 ** (i + 1));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = 3; i > 0; i--) x.filter(prog.up, B[i], 2 ** (i + 1), B[i - 1], 2 ** i);
      gl.disable(gl.BLEND);
    }
    const out = program("lookOut", FULL_VS, OUT_LOOK_FS), small = fine < 1 ? extraTarget(T, "small", 1, 8) : null;
    into(small, w, h);
    gl.useProgram(out.p);
    bindTex(0, T.main.tex, out.u.uTex); bindTex(1, T.bloom[0].tex, out.u.uBloom);
    gl.uniform2f(out.u.uUV, w / T.main.w, h / T.main.h);
    gl.uniform2f(out.u.uBloomUV, size(2)[0] / T.bloom[0].w, size(2)[1] / T.bloom[0].h);
    gl.uniform1f(out.u.uBloomK, bloom || 0);
    gl.uniform2f(out.u.uSize, fig.w, fig.h); gl.uniform1f(out.u.uFade, 34);
    full();
    if (small) {      // a picture with fewer pixels becomes as large as the figure again. The text comes after it, so it's always sharp
      const grow = program("lookGrow", FULL_VS, GROW_FS);
      into(null, fig.pw, fig.ph);
      gl.useProgram(grow.p); bindTex(0, small.tex, grow.u.uTex);
      gl.uniform2f(grow.u.uSize, w, h); gl.uniform2f(grow.u.uAll, small.w, small.h);
      full();
      fine = 1;
    }
    if (data.nT) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); common(prog.text, fig, now); bindTex(0, atlas.tex, prog.text.u.uAtlas); drawText(0, data.nT); gl.disable(gl.BLEND); }
  };
  return x;
}
/* A target that only one look needs is made when it's needed. It goes away with the others when a larger figure comes. */
function extraTarget(T, name, k, hdr = true) { if (!T[name]) { T[name] = target(Math.ceil(T.w / k), Math.ceil(T.h / k), hdr); T.all.push(T[name]); } return T[name]; }

function drawLook(fig, now, flowOnly = false) {
  ensureTargets(fig.pw, fig.ph);
  const x = lookFrame(fig, now, flowOnly);
  LOOKS[fig.look].draw(x);
  present(fig, fig.pw, fig.ph);
}

/* ------------------------------------------------------------------- glass */
LOOKS[LOOK.glass] = {
  draw(x) {
    const { T, data, fig, now, size, w, h } = x, cast = program("glassCast", LOOK_VS, GLASS_CAST_FS), pane = program("glass", LOOK_VS, GLASS_FS);
    extraTarget(T, "inner", 2); extraTarget(T, "back", 1);
    if (!x.reuse) {
      gl.enable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      into(T.shadow, ...size(2)); gl.clear(gl.COLOR_BUFFER_BIT);
      if (data.nS) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); x.use(cast, 1); drawLookShapes(0, data.nS); gl.blendEquation(gl.FUNC_ADD); }
      into(T.glow, ...size(4)); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE);
      if (data.nL) { gl.blendEquation(gl.MAX); common(program("thread", LINK_VS, THREAD_FS), fig, now, 2); drawLinks(0, data.nL); gl.blendEquation(gl.FUNC_ADD); }
      if (data.nS) { x.use(cast, 2); drawLookShapes(0, data.nS); }
      drawLamps(fig, now);
      into(T.caustic, ...size(2)); gl.clear(gl.COLOR_BUFFER_BIT);
      if (data.nS) { gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); x.use(cast, 3); drawLookShapes(0, data.nS); gl.blendEquation(gl.FUNC_ADD); }
      into(T.inner, ...size(2)); gl.clear(gl.COLOR_BUFFER_BIT);
      if (data.nS) { gl.blendFunc(gl.ONE, gl.ONE); x.use(cast, 4); drawLookShapes(0, data.nS); }
      gl.disable(gl.BLEND);
      x.filter(prog.down, T.glow, 4, T.glow2, 8);
      x.filter(prog.up, T.glow2, 8, T.glow, 4);
      const fl = x.use(program("glassFloor", FULL_VS, GLASS_FLOOR_FS));
      into(x.ground, w, h);
      x.tex(fl, 0, "uShadow", T.shadow, 2); x.tex(fl, 1, "uGlow", T.glow, 4); x.tex(fl, 2, "uCaustic", T.caustic, 2);
      full();
      x.floor();
    } else {
      x.blit(T.floorBuf, T.main);
    }
    let copies = 0;
    x.layers((r) => {
      if (!r.solid) {
        into(T.main, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        x.use(program("lookFlat", LOOK_VS, FLAT_FS), 0, 0);
        drawLookShapes(r.first, r.count);
        return;
      }
      if (copies++ < 6) x.copy(T.main, T.back, r.first, copies < 6 ? r.count : data.nS - r.first, 1);      // the glass bends all that lies below it. After six layers, the rest share one copy
      into(T.main, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      x.use(pane, 0, 2);
      x.tex(pane, 0, "uBack", T.back, 1); x.tex(pane, 1, "uGlow", T.glow, 4); x.tex(pane, 3, "uInner", T.inner, 2);
      drawLookShapes(r.first, r.count);
    });
    x.finish(x.dark ? 0.14 : 0);
  },
};
