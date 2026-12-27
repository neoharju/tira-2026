/* The look of the mobile: its lights, its materials and all shaders.

   The shadow is made in two parts. At the start, each plate is filtered with the disc of a lamp, for eight sizes of that disc (SOFT_FS). In each
   picture, all pieces are drawn from each of the two lamps into one texture, and each piece takes the size that its own distance to the wall
   gives. So a plate near the wall has a sharper shadow than a plate far away from it, and no picture needs a blur. The rods and wires use the
   exact formula for a thin line in the light of a round lamp. */
"use strict";
const REACH = 104, SOFT = 136, SHAPE = 240, SOFTNESS = 172, DIGIT = 160, DIGIT_REACH = 29; // world units that the textures cover to each side, and their pixels
const BLUR = [2, 5, 9, 14, 21, 31, 43, 58]; // radius of the filter in each layer, in world units

/* All numbers of the light, for each theme. Places are in the world, seen from the middle of the mobile. */
const LIGHTS = {
  dark: {
    key: [-770, -450, 1500], side: [700, -330, 1250], lamp: [34, 150], wall: 172,
    wallKey: [0.0500, 0.0850, 0.1420], wallSide: [0.0290, 0.0495, 0.0860], wallAir: [0.0032, 0.0050, 0.0106], trace: 0.20,
    irrKey: [0.80, 0.81, 0.83], irrSide: [0.10, 0.12, 0.15], irrAir: [0.080, 0.090, 0.110],
    boxKey: [13.0, 13.3, 13.8], boxSide: [2.6, 3.2, 4.2], sky: [0.30, 0.36, 0.46], ground: [0.012, 0.017, 0.028], back: [0.075, 0.105, 0.165], steel: [0.62, 0.67, 0.73], wire: [0.36, 0.42, 0.52],
    ink: [0.0085, 0.0150, 0.0320], shine: 1.35, core: 0.12, bloom: 0.16, glow: 0.018,
  },
  light: {
    key: [-740, -450, 1500], side: [760, -260, 1200], lamp: [52, 210], wall: 172,
    wallKey: [0.660, 0.640, 0.605], wallSide: [0.205, 0.212, 0.218], wallAir: [0.352, 0.400, 0.464], trace: 0.24,
    irrKey: [0.70, 0.70, 0.71], irrSide: [0.14, 0.15, 0.17], irrAir: [0.24, 0.255, 0.28],
    boxKey: [9.0, 9.1, 9.3], boxSide: [3.0, 3.2, 3.6], sky: [0.95, 0.98, 1.02], ground: [0.10, 0.12, 0.15], back: [0.80, 0.84, 0.90], steel: [0.46, 0.50, 0.56], wire: [0.17, 0.20, 0.25],
    ink: [0.0085, 0.0150, 0.0320], shine: 1.0, core: 0.0, bloom: 0.02, glow: 0.24,
  },
};

/* ----------------------------------------------------- pieces for the shaders */
/* project: from the world to the screen. A long lens: far things are only a little smaller. ontoWall: where a lamp throws a point */
const VIEW = `
uniform vec4 uView; uniform vec3 uSize; // scale, x, y of the camera and its distance | W, H, pixels for one CSS pixel
vec2 toScreen(vec3 p) { vec2 q = uView.yz + p.xy * uView.x, c = uSize.xy * .5; return c + (q - c) / (1. - p.z * uView.x / uView.w); }
vec4 clip(vec2 q) { return vec4(q.x / uSize.x * 2. - 1., 1. - q.y / uSize.y * 2., 0., 1.); }
`;
const LIGHT = `
uniform vec3 uKeyAt, uSideAt, uIrrKey, uIrrSide, uIrrAir, uBoxKey, uBoxSide, uSky, uGround, uBack; uniform vec4 uPool; uniform vec2 uTurn;
// The pool of the spotlight. It comes from the upper left, so its pool is an ellipse that lies in this direction. q: CSS pixels, the middle is 0 and the rim is 1
vec2 inPool(vec2 q) { vec2 d = q - uPool.xy; return vec2(dot(d, uTurn), dot(d, vec2(-uTurn.y, uTurn.x))) / uPool.zw; }
float pool(vec2 q) { float r = length(inPool(q)); return (1. - smoothstep(.26, 1., r)) * (.60 + .40 * exp(-2.6 * r * r)); }
float beam(vec2 q) { return .82 + .18 * smoothstep(0., .5, pool(q)); }
// A soft box as it's seen in a satin surface. soft: how rough the surface is
float box(vec3 r, vec3 d, vec2 size, float soft) { vec3 X = normalize(vec3(d.z, 0., -d.x)), Y = cross(d, X); float f = dot(r, d); vec2 q = abs(vec2(dot(r, X), dot(r, Y))) / max(f, .03), e = 1. - smoothstep(size - soft, size + soft, q); return f > 0. ? e.x * e.y * min(1., (size.x + size.y) / (soft * 1.6 + .02)) : 0.; }
// The same lamp in satin lacquer: a soft hill
float hill(vec3 r, vec3 d, vec2 size) { vec3 X = normalize(vec3(d.z, 0., -d.x)), Y = cross(d, X); float f = dot(r, d); vec2 q = vec2(dot(r, X), dot(r, Y)) / max(f, .05) / size; return f > 0. ? exp(-dot(q, q)) : 0.; }
// What a ray meets in the room: light from above, a dark floor, the two lamps, and the lit wall behind the mobile
vec3 room(vec3 r, vec3 key, vec3 side, float soft, float lit) { vec3 c = mix(uGround, uSky, smoothstep(-.75, .85, -r.y)); c = mix(c, uBack * (.25 + .75 * lit), smoothstep(.34, -.30, r.z)); return c + uBoxKey * lit * box(r, key, vec2(.30, .20), soft) + uBoxSide * box(r, side, vec2(.12, .42), soft); }
`;

/* ------------------------------------------------------------ made at the start */
/* The distance to the outline of a plate, and the direction away from it. uP: two points in each value */
const SHAPE_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform vec4 uP[${EDGE / 2}];
vec2 at(int i) { i = i % ${EDGE}; vec4 v = uP[i >> 1]; return (i & 1) == 0 ? v.xy : v.zw; }
void main() {
  vec2 p = (vUV * 2. - 1.) * ${REACH}.; float best = 1e9, s = 1.; vec2 n = vec2(0.);
  for (int i = 0; i < ${EDGE}; i++) {
    vec2 a = at(i), b = at(i + 1), e = b - a, w = p - a; float h = sat(dot(w, e) / dot(e, e)); vec2 d = w - e * h; float q = dot(d, d);
    if (q < best) { best = q; vec2 ta = normalize(b - at(i + ${EDGE - 1})), tb = normalize(at(i + 2) - a), t = normalize(mix(ta, tb, h)); n = vec2(t.y, -t.x); }
    bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) s = -s;
  }
  o = vec4(s * sqrt(best), n, 1.);
}`;
/* A plate in the light of a round lamp: the part of the lamp that it hides. uR: the radius of the lamp's disc on the wall */
const SOFT_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2DArray uShape; uniform float uLayer, uR;
float plate(vec2 p) { vec2 q = clamp(p, vec2(-${REACH - 1}.), vec2(${REACH - 1}.)); float d = texture(uShape, vec3(q / ${2 * REACH}. + .5, uLayer)).r + length(p - q); return sat(.5 - d / max(1.4, uR * .16)); }
void main() { vec2 p = (vUV * 2. - 1.) * ${SOFT}.; float a = 0.; for (int i = 0; i < 112; i++) { float k = float(i) + .5, r = uR * sqrt(k / 112.), f = k * 2.39996323; a += plate(p + r * vec2(cos(f), sin(f))); } o = vec4(a / 112., 0., 0., 1.); }`;
/* The wall: r and g are the light of the two lamps on its fine relief, b is the light of the room */
const WALL_FS = `${HEAD}${NOISE}${LIGHT}in vec2 vUV; out vec4 o; uniform vec4 uRect, uSide; uniform float uDark;
float skin(vec2 p) { return .55 * noise(p * .30) + .30 * noise(p * .62 + 7.) + 1.7 * noise(p * vec2(.021, .034) + 3.) + 3.2 * noise(p * .0085 + 11.); }
void main() {
  vec2 q = mix(uRect.xy, uRect.zw, vec2(vUV.x, 1. - vUV.y)); float e = 1.; vec2 g = vec2(skin(q + vec2(e, 0.)) - skin(q - vec2(e, 0.)), skin(q + vec2(0., e)) - skin(q - vec2(0., e))) * .5;
  float lit = pool(q), key = 1. + dot(g, vec2(.36, .34)), side = 1. + dot(g, vec2(-.5, .22)); vec2 d = inPool(q), far = (q - uSide.xy) / uSide.zw; float second = 1. - smoothstep(.16, 1., length(far));
  float day = mix(.66, 1.06, 1. - smoothstep(.12, 1.10, length(d))); // without this light, the wall has the colour of the page
  o = vec4(mix(day, lit, uDark) * key, mix(1. - .05 * dot(d, d) + .03 * d.x, second, uDark) * side, 1. + .06 * (g.x + g.y), 1.);
  o.a = mix(1., smoothstep(0., .34, lit + second * .7), uDark); // in the dark, the wall is only there where a lamp shines, and the rest is the page
}`;

/* ---------------------------------------------------------------- the plates */
const PLATE_VS = `${HEAD}${VIEW}uniform vec3 uC, uX, uY; uniform float uReach; out vec2 vP; out vec3 vW; out vec2 vS;
void main() { vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * uReach; vW = uC + uX * vP.x + uY * vP.y; vS = toScreen(vW); gl_Position = clip(vS); }`;
const PLATE_FS = `${HEAD}${NOISE}${LIGHT}in vec2 vP; in vec3 vW; in vec2 vS; out vec4 o; uniform sampler2DArray uShape, uDigit; uniform vec3 uX, uY, uSize, uCur, uOk, uInk; uniform vec4 uPaint, uMark, uBend; uniform vec2 uLayer; uniform float uPx, uShine, uKeep;
vec4 sheet(vec2 p) { vec4 s = texture(uShape, vec3(p / ${2 * REACH}. + .5, uLayer.x)); s.x = max(s.x, 3.1 - min(length(p - vec2(0., -32.)), length(p - vec2(0., 32.)))); return s; }
vec3 lit(vec3 n, vec3 key, vec3 side, float pool) { return uIrrKey * pool * max(dot(n, key) * 1.16 + .02, 0.) + uIrrSide * max(dot(n, side), 0.) + uIrrAir * (1. - .45 * n.y); }
// The front half of each loop throws a small shadow onto the plate. The loops go through the holes, and their left half is in front
float hook(vec2 p) { p -= vec2(1.7, 2.); vec2 a = p - vec2(0., -36.6), b = p - vec2(0., 37.6); float d = min(abs(length(a) - 5.4) + max(a.x, 0.) * 1.5, abs(length(b) - 5.6) + max(b.x, 0.) * 1.5); return 1. - .55 * (1. - smoothstep(.2, 2.9, d)); }
void main() {
  vec3 Z = cross(uX, uY), key = normalize(uKeyAt - vW), side = normalize(uSideAt - vW), V = vec3(0., 0., 1.); float pl = beam(vS);
  vec2 back = vec2(dot(V, uX), dot(V, uY)) / dot(V, Z) * 2.3, p = vP - back; // the front side is a little nearer than the middle of the sheet, and the back side is farther away
  vec4 a = sheet(p), b = sheet(vP + back); vec4 m = sheet(vP); float d = a.x, all = min(d, min(b.x, m.x)), cover = sat(.5 - all / uPx), face = sat(.5 - (d + 1.55) / uPx), front = sat(.5 - d / uPx);
  // the holes have an edge too
  vec2 h = p.y < 0. ? p + vec2(0., 32.) : p - vec2(0., 32.); vec2 g = length(h) < 6.5 ? -normalize(h + 1e-4) : normalize(a.yz + 1e-5);
  // the sheet is bent very little, so its tone hardly changes from one side to the other
  vec2 q = p / vec2(60., 41.), dir = normalize(uBend.xy), over = vec2(-dir.y, dir.x); vec3 n = normalize(vec3(.42 * (uBend.xy * dot(q, dir) + over * uBend.z * dot(q, over)), 1.)); n = normalize(uX * n.x + uY * n.y + Z * n.z);
  float ink = sat(.5 - (texture(uDigit, vec3((p + vec2(0., .5)) / ${2 * DIGIT_REACH}. + .5, uLayer.y)).r) / uPx) * step(max(abs(p.x), abs(p.y)), ${DIGIT_REACH - 1}.);
  // matte paint: a sheet has one tone, and that tone depends on how it hangs in the light
  float coat = 1. + .050 * (noise(p * 1.7) - .5) + .030 * (noise(p * .11 + uLayer.x * 7.) - .5), tone = pow(sat(dot(n, key)) / .90, 1.7); vec3 paint = mix(uPaint.rgb * coat, uInk, ink);
  vec3 light = uIrrKey * 1.12 * pl * tone + uIrrSide * max(dot(n, side), 0.) + uIrrAir * (1. - .30 * n.y); light = mix(light, max(light, vec3(1.04)), uKeep); vec3 c = paint * light * hook(p) + .012 * uSky * (1. - ink);
  // the cut edge of the sheet
  vec3 E = normalize(uX * g.x + uY * g.y + Z * .62), RE = 2. * dot(E, V) * E - V; vec3 cut = mix(uPaint.rgb, vec3(.92, .95, 1.), .42) * lit(E, key, side, pl) * 1.15 + .30 * room(RE, key, side, .30, pl);
  vec3 S = normalize(uX * g.x + uY * g.y + Z * .02); vec3 wallSide = mix(uPaint.rgb, vec3(.92, .95, 1.), .30) * lit(S, key, side, pl) * .9 + .16 * room(2. * dot(S, V) * S - V, key, side, .35, pl);
  c = mix(mix(wallSide, cut, front), c, face);
  // a light behind the plate: it comes out around the edge, and the cut edge catches it
  vec3 mark = (uCur * uMark.x + uOk * uMark.y) / max(uMark.x + uMark.y, 1e-3); float on = max(uMark.x, uMark.y);
  c = mix(c, mark * uShine * 1.1, on * .9 * (1. - face) * cover);
  float outside = max(all, 0.), rim = exp(-outside * outside / 5.) * on, halo = (.50 * exp(-outside / 3.4) * (1. - smoothstep(6., 20., outside)) + .20 * exp(-outside * outside / 150.)) * on;
  o = vec4(c * cover, cover) * uPaint.a; float w = (1. - cover) * uPaint.a;
#ifdef DAY
  float tint = max(rim * .92, halo * 1.05) * w; o += vec4(mark * tint, tint);
#else
  o.rgb += mark * uShine * max(rim, halo) * w; o.a += rim * .8 * w;
#endif
}`;

/* --------------------------------------------------------- the rods and wires */
/* A tube is a strip along a line. aP: place, half the width | aT: direction, side | aE: own light, how much | aM: alpha, wire or steel, distances to both ends */
const TUBE_IN = `layout(location=0) in vec4 aP; layout(location=1) in vec4 aT; layout(location=2) in vec4 aE; layout(location=3) in vec4 aM;`;
const TUBE_VS = `${HEAD}${VIEW}${TUBE_IN}uniform float uHalo; out vec2 vX; out vec3 vW; out vec2 vS; out vec2 vN; out vec4 vE; out vec2 vM; out vec2 vU;
void main() { vU = aM.zw; vec2 q = toScreen(aP.xyz), t = normalize(aT.xy + vec2(1e-6, 0.)), n = vec2(-t.y, t.x); float h = aP.w * uView.x, w = max(h, .5 / uSize.z), e = w + .8 / uSize.z + uHalo * step(.004, aE.a); vX = vec2(aT.w * e, w); vM = vec2(aM.x * min(1., h / w), aM.y); vE = aE; vW = aP.xyz; vN = n; vS = q + n * aT.w * e; gl_Position = clip(vS); }`;
/* The light around a glowing piece, r away from it. It goes from the light over a dark tone of its colour into the wall, so it never gets grey */
const HALO = `uniform float uHalo, uShine;
vec4 halo(float r, vec4 e) {
  float k = e.a * (1. - smoothstep(.45, 1., r / uHalo)), near = .60 * exp(-r / 1.4) * k, far = .58 * exp(-r / 4.6) * k;
#ifdef DAY
  return vec4(e.rgb, 1.) * (.34 * far * step(e.r, .5) + .30 * near);
#else
  return vec4(e.rgb * (uShine * near + .24 * far), far);
#endif
}
`;
const HALO_LOOP_VS = `${HEAD}${VIEW}layout(location=0) in vec4 aLoop; layout(location=1) in vec2 aMore; layout(location=2) in vec4 aGlow; uniform float uHalo; out vec2 vP; flat out vec2 vR; flat out vec4 vE;
void main() { float R = aLoop.w * uView.x, e = aGlow.a < .004 ? 0. : R + uHalo + 2.; vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * e; vR = vec2(R, aMore.x * uView.x); vE = vec4(aGlow.rgb, aGlow.a * aMore.y); gl_Position = clip(toScreen(aLoop.xyz) + vP); }`;
const HALO_LOOP_FS = `${HEAD}${HALO}in vec2 vP; flat in vec2 vR; flat in vec4 vE; out vec4 o; void main() { o = halo(max(0., abs(length(vP) - vR.x) - vR.y), vE); }`;
const TUBE_FS = `${HEAD}${LIGHT}${HALO}in vec2 vX; in vec3 vW; in vec2 vS; in vec2 vN; in vec4 vE; in vec2 vM; in vec2 vU; out vec4 o; uniform vec3 uSize, uSteel, uWire; uniform float uCore;
void main() {
  if (uHalo > 0.) { o = halo(max(0., abs(vX.x) - vX.y), vec4(vE.rgb, vE.a * vM.x)); return; }
  float a = sat((vX.y - abs(vX.x)) * uSize.z + .5) * vM.x; if (a < .002) discard; float c = clamp(vX.x / vX.y, -.96, .96), z = sqrt(1. - c * c), pl = beam(vS), wide = 1.5 / (vX.y * uSize.z);
  vec3 key = normalize(uKeyAt - vW), side = normalize(uSideAt - vW), steel = vec3(0.);
  // the highlight is narrower than a pixel, so the light is the mean of five places across it
  if (vM.y < .5 && vE.a < .99) for (int i = 0; i < 5; i++) { float q = clamp(vX.x / vX.y + (float(i) - 2.) * .2 * wide, -.96, .96), y = sqrt(1. - q * q); vec3 n = vec3(vN * q, y), R = 2. * y * n - vec3(0., 0., 1.); steel += uSteel * .2 * (room(R, key, side, .24, pl) + .22 * (uIrrKey * pl * max(dot(n, key), 0.) + uIrrAir)); }
  vec3 s = mix(steel, uWire * (.30 + .85 * pl + .15 * z), vM.y);
  s = mix(s, vE.rgb * uShine * (.62 + .60 * z) + uCore * z * z * z, vE.a); o = vec4(s * a, a);
}`;

/* --------------------------------------------------------------- the shadows */
const WALLED = `
uniform vec3 uLamp; uniform vec2 uDeep; uniform float uWhich; // the lamp | its radius and the distance of the wall | first or second lamp
vec3 ontoWall(vec3 p) { float k = (p.z + uDeep.y) / (uLamp.z - p.z); return vec3(p.xy + (p.xy - uLamp.xy) * k, k); } // place on the wall, and k: the radius of the soft rim is k times the radius of the lamp
float part(float u) { u = clamp(u, -1., 1.); return .5 + (u * sqrt(1. - u * u) + asin(u)) / PI; } // the part of a disc on one side of a line
vec4 shade(float cover, vec3 trace) { return uWhich < .5 ? vec4(1. - cover * (1. - trace), 1.) : vec4(1., 1., 1., 1. - cover); }
`;
const SHADE_PLATE_VS = `${HEAD}${VIEW}${WALLED}uniform vec3 uC, uX, uY; out vec2 vP; flat out float vR;
void main() { vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * ${SOFT}.; vec3 q = ontoWall(uC + uX * vP.x + uY * vP.y), m = ontoWall(uC); vR = uDeep.x * m.z / (1. + m.z); gl_Position = clip(toScreen(vec3(q.xy, -uDeep.y))); }`;
const SHADE_PLATE_FS = `${HEAD}${WALLED}in vec2 vP; flat in float vR; out vec4 o; uniform sampler2DArray uSoft; uniform float uLayer, uAlpha; uniform vec3 uTrace; uniform vec4 uBlur[2];
float size(int i) { return uBlur[i >> 2][i & 3]; }
void main() { int k = 0; for (int i = 1; i < 7; i++) if (vR > size(i)) k = i; float f = sat((vR - size(k)) / (size(k + 1) - size(k))); vec2 q = vP / ${2 * SOFT}. + .5; float c = mix(texture(uSoft, vec3(q, uLayer * 8. + float(k))).r, texture(uSoft, vec3(q, uLayer * 8. + float(k + 1))).r, f); o = shade(c * uAlpha, uTrace); }`;
const SHADE_TUBE_VS = `${HEAD}${VIEW}${WALLED}${TUBE_IN}out vec3 vX; out vec2 vU; out float vA;
void main() {
  vec3 q = ontoWall(aP.xyz); float r = uDeep.x * q.z, h = aP.w * (1. + q.z), e = r + h; vec2 t = normalize(aT.xy * (1. + q.z) + (aP.xy - uLamp.xy) * aT.z * (uLamp.z + uDeep.y) / pow(uLamp.z - aP.z, 2.) + vec2(1e-6, 0.));
  vec2 u = aM.zw, s = q.xy; if (u.x <= 0.) { s -= t * r; u.x = -r; } if (u.y <= 0.) { s += t * r; u.y = -r; } // the shadow goes on for r after the end of the line
  vX = vec3(aT.w * e, h, r); vU = u; vA = aM.x; gl_Position = clip(toScreen(vec3(s + vec2(-t.y, t.x) * aT.w * e, -uDeep.y)));
}`;
const SHADE_TUBE_FS = `${HEAD}${WALLED}in vec3 vX; in vec2 vU; in float vA; out vec4 o; void main() { float c = part((vX.x + vX.y) / vX.z) - part((vX.x - vX.y) / vX.z); o = shade(c * part(vU.x / vX.z) * part(vU.y / vX.z) * vA, vec3(.02)); }`;
/* A loop is a disc without a smaller disc, and the part that two discs have in common is exact as well */
const SHADE_LOOP_VS = `${HEAD}${VIEW}${WALLED}layout(location=0) in vec4 aLoop; layout(location=1) in vec2 aMore; out vec2 vP; flat out vec4 vR;
void main() { vec3 q = ontoWall(aLoop.xyz); float r = uDeep.x * q.z, R = aLoop.w * (1. + q.z), h = aMore.x * (1. + q.z), e = r + R + h; vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * e; vR = vec4(r, R + h, R - h, aMore.y); gl_Position = clip(toScreen(vec3(q.xy + vP, -uDeep.y))); }`;
const SHADE_LOOP_FS = `${HEAD}${WALLED}in vec2 vP; flat in vec4 vR; out vec4 o;
float both(float d, float a, float b) { if (d >= a + b) return 0.; float s = min(a, b); if (d <= abs(a - b)) return s * s / (b * b); float x = (d * d + a * a - b * b) / (2. * d), y = d - x; return (a * a * (acos(clamp(x / a, -1., 1.)) - x / a * sqrt(max(0., 1. - x * x / (a * a)))) + b * b * (acos(clamp(y / b, -1., 1.)) - y / b * sqrt(max(0., 1. - y * y / (b * b))))) / (PI * b * b); }
void main() { float d = length(vP); o = shade((both(d, vR.y, vR.x) - both(d, vR.z, vR.x)) * vR.w, vec3(.02)); }`;

/* ------------------------------------------------- light of the marks, and the lens */
/* The glowing pieces light the wall: each one is a row of small lamps. uE: place on the screen, distance to the wall squared, strength | uEC: colour */
const GLOW_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform vec3 uSize; uniform vec4 uE[48], uEC[48]; uniform float uCount, uPower;
void main() { vec2 q = vec2(vUV.x, 1. - vUV.y) * uSize.xy; vec3 c = vec3(0.); int n = int(uCount); for (int i = 0; i < 48; i++) { if (i >= n) break; vec4 e = uE[i]; vec2 d = q - e.xy; float r = dot(d, d) + e.z; c += uEC[i].rgb * e.w * e.z * sqrt(e.z) / (r * sqrt(r)); } o = vec4(c * uPower, 1.); }`;
const DOWN_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uStep; void main() { o = .25 * (texture(uT, vUV + uStep * vec2(1, 1)) + texture(uT, vUV + uStep * vec2(-1, 1)) + texture(uT, vUV + uStep * vec2(1, -1)) + texture(uT, vUV + uStep * vec2(-1, -1))); o *= smoothstep(.62, 1.5, dot(o.rgb, vec3(.2126, .7152, .0722))); }`;
const BLUR_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uStep; void main() { o = texture(uT, vUV) * .1964 + (texture(uT, vUV + uStep * 1.411) + texture(uT, vUV - uStep * 1.411)) * .2969 + (texture(uT, vUV + uStep * 3.294) + texture(uT, vUV - uStep * 3.294)) * .0945 + (texture(uT, vUV + uStep * 5.177) + texture(uT, vUV - uStep * 5.177)) * .0104; }`;

/* ------------------------------------------------------------- the whole picture */
const LAST_FS = `${HEAD}${FILM}in vec2 vUV; out vec4 o; uniform sampler2D uWall, uShade, uGlow, uFront, uBloom; uniform vec3 uSize, uWallKey, uWallSide, uWallAir, uPage, uPageIn; uniform vec4 uWallAt; uniform vec2 uMore, uRim;
void main() {
  vec4 w = texture(uWall, (vUV - .5) * uWallAt.x + .5 + uWallAt.yz), t = texture(uShade, vUV); vec3 g = texture(uGlow, vUV).rgb, c = uWallKey * w.r * t.rgb + uWallSide * w.g * t.a + uWallAir * w.b;
#ifdef DAY
  float k = max(max(g.r, g.g), g.b); c *= mix(vec3(1.), g / max(k, 1e-4) * .55 + .45, sat(1. - exp(-k * 1.6)) * .42);
#else
  c += g * (.35 + .65 * dot(t.rgb, vec3(.333)));
#endif
  // the wall ends in a round form, so no edge of the picture cuts the light or a shadow. uRim: how round it is, and where it begins
  vec2 far = pow(abs(vUV * 2. - 1.), vec2(uRim.x)); float lit = w.a * (1. - smoothstep(uRim.y, 1., pow(far.x + far.y, 1. / uRim.x))); c = mix(uPageIn, c, lit);
  vec4 f = texelFetch(uFront, ivec2(gl_FragCoord.xy), 0); vec3 b = texture(uBloom, vUV).rgb * uMore.y; c = c * (1. - f.a) + f.rgb + b;
  float here = 1. - (1. - lit) * (1. - f.a) * (1. - sat(dot(f.rgb + b, vec3(24.)))); o = vec4(intoPage(mix(srgb(uPage), film(c), here), vUV, uSize.xy, uPage, uMore.x), 1.);
}`;

/* ------------------------------------------------------------------- colours */
const LAB = { from([r, g, b]) { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; },
  to([L, a, b]) { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.max(0, x)); } };
/* The colour of a value from 2 to 9 on the scale r0 … r4 of the project */
function paintOf(v) { const t = (v - 2) / 7 * 4, i = Math.min(3, Math.floor(t)), a = LAB.from(G.c[`r${i}`]), b = LAB.from(G.c[`r${i + 1}`]); return LAB.to(a.map((x, k) => mix(x, b[k], t - i))); }

/* ------------------------------------------------------------------- numbers */
/* A number as a field of distances (in world units), made from its letters on a 2D canvas. So its edge is sharp at any size and any turn. */
function digitField(v) {
  const n = DIGIT, c = new OffscreenCanvas(n, n), x = c.getContext("2d", { willReadFrequently: true }), unit = n / (2 * DIGIT_REACH); x.fillStyle = "#000"; x.fillRect(0, 0, n, n); x.fillStyle = "#fff"; x.font = `640 ${54 * unit}px Geist, system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "alphabetic";
  const m = x.measureText(String(v)); x.fillText(String(v), n / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const d = x.getImageData(0, 0, n, n).data, far = 1e9, out = new Float64Array(n * n), inn = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) { const a = d[4 * i] / 255; if (a >= 1) { out[i] = 0; inn[i] = far; } else if (a <= 0) { out[i] = far; inn[i] = 0; } else { const k = 0.5 - a; out[i] = k > 0 ? k * k : 0; inn[i] = k < 0 ? k * k : 0; } }
  const line = (f, s, step) => { const g = new Float64Array(n), at = new Int32Array(n), z = new Float64Array(n + 1); for (let q = 0; q < n; q++) g[q] = f[s + q * step]; let k = 0; at[0] = 0; z[0] = -far; z[1] = far; for (let q = 1; q < n; q++) { let r; do { const p = at[k]; r = (g[q] + q * q - g[p] - p * p) / (2 * q - 2 * p); } while (r <= z[k] && --k >= 0); k++; at[k] = q; z[k] = r; z[k + 1] = far; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = at[k]; f[s + q * step] = (q - p) ** 2 + g[p]; } };
  for (const f of [out, inn]) { for (let i = 0; i < n; i++) line(f, i, n); for (let j = 0; j < n; j++) line(f, j * n, 1); }
  return Float32Array.from(out, (o, i) => (Math.sqrt(o) - Math.sqrt(inn[i])) / unit);
}
