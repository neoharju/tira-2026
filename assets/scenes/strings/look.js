/* What the light does: the room, the cord, the glass and the shadows, as shaders and as two sets of materials.
     The shadows are exact for a soft lamp: each piece of string and each ball adds its own blurred shadow, and the blur grows with the distance.
     The glowing strings are line lights, and their light on the wall, on the table and in the air has a closed formula.
   So there's no shadow map, no noise and nothing that has to be smoothed afterwards. */
"use strict";
const Look = (() => {
  /* Colours are linear. Wall and table: amb is the light in the shadow, key is what the lamp adds, floor is how much of the lamp comes to the corners. */
  const MATERIAL = {
    dark: {
      uWallAmb: [0.0031, 0.0049, 0.0104], uWallKey: [0.0126, 0.0270, 0.0780], uTopAmb: [0.0020, 0.0035, 0.0082], uTopKey: [0.0042, 0.0088, 0.0250], uFloor: 0.0, uEdge: [0.20, 0.32, 0.56],
      uKey: [0.74, 0.84, 0.98], uSky: [0.050, 0.074, 0.128], uGround: [0.008, 0.014, 0.030], uCordColour: [0.55, 0.62, 0.71], uSheen: [0.10, 0.15, 0.24], uSteel: [0.62, 0.70, 0.84],
      uGlass: [0.006, 0.013, 0.034], uBox: [4.2, 4.7, 5.4], uStrip: [1.3, 1.7, 2.4], uLampWall: 0.023, uLampTop: 0.075, uHalo: 1.0, uGlow: 1.0, uBody: 0.10, uInner: 1.0, uRoom: [0.006, 0.011, 0.026], uUnder: 0.42, uCool: [0.90, 0.96, 1.0], uDim: [0.16, 0.18, 0.24],
    },
    light: {
      uWallAmb: [0.505, 0.605, 0.735], uWallKey: [0.625, 0.555, 0.465], uTopAmb: [0.455, 0.555, 0.690], uTopKey: [0.700, 0.620, 0.505], uFloor: 0.52, uEdge: [1.10, 1.12, 1.15],
      uKey: [1.05, 1.05, 1.03], uSky: [0.50, 0.58, 0.68], uGround: [0.36, 0.42, 0.50], uCordColour: [0.165, 0.225, 0.330], uSheen: [0.22, 0.26, 0.32], uSteel: [0.70, 0.76, 0.84],
      uGlass: [0.012, 0.026, 0.060], uBox: [3.0, 3.1, 3.2], uStrip: [1.2, 1.3, 1.4], uLampWall: 0.05, uLampTop: 0.11, uHalo: 0.42, uGlow: 0.60, uBody: 0.95, uInner: 0.55, uRoom: [0.24, 0.33, 0.47], uUnder: 0.17, uCool: [0.62, 0.80, 1.0], uDim: [0.40, 0.49, 0.62],
    },
  };

  const SCENE = `${HEAD}
uniform mat4 uView; uniform vec3 uEye, uRay0, uRayX, uRayY; uniform vec2 uSize, uPix; uniform float uFocal;
uniform vec4 uBall[5], uFrom[8], uTo[8], uTint[8]; uniform float uLights;      // balls: middle and light inside. Glowing pieces of string: from, to, colour
uniform vec3 uWallAmb, uWallKey, uTopAmb, uTopKey, uKey, uSky, uGround, uCordColour, uSheen, uGlass, uBox, uStrip, uRoom, uPage, uEdge, uSteel, uDim, uCool; uniform float uInner, uFloor, uLampWall, uLampTop, uHalo, uGlow, uBody, uUnder;
const vec3 SUN = normalize(vec3(-.75, .66, 1.)); const vec2 OVAL = vec2(5.7, 3.0), MID = vec2(.15, -.05); const float WALL = -3.2, THICK = .15, BALL = ${Net.BALL}, CORD = ${Net.CORD}, SOFT = .024, JOIN = .04;

#define MELT(y) (.008 + .060 * (y))
vec3 ray(vec2 px) { return uRay0 + uRayX * px.x + uRayY * px.y; }
float cdf(float x) { return 1. / (1. + exp(-1.7 * x)); }
/* The top of the table is an oval. The distance of a point of its plane from the edge, smaller than 0 inside. */
float slab(vec2 q) { q -= MID; float f = length(q / OVAL); return mix(OVAL.y * (f - 1.), f * (f - 1.) / max(length(q / (OVAL * OVAL)), 1e-3), smoothstep(.4, .9, f)); }
float wallPool(vec2 w) { vec2 q = (w - vec2(.6, 3.7)) / vec2(6.4, 4.1); return mix(uFloor, 1., exp(-dot(q, q))); }
float topPool(vec2 q) { q = (q - vec2(.1, .1)) / vec2(4.3, 2.7); return mix(uFloor, 1., exp(-dot(q, q))); }
vec3 wall(vec2 w, float lit) { return uWallAmb + uWallKey * wallPool(w) * lit; }
/* The light of the glowing strings on a surface: the integral of n·r / r³ along each line. */
vec3 lamps(vec3 p, vec3 n) {
  vec3 s = vec3(0.);
  for (int i = 0; i < 8; i++) { if (float(i) >= uLights) break; vec3 a = uFrom[i].xyz - p, D = uTo[i].xyz - uFrom[i].xyz; float c = dot(a, a) + .015, b = dot(a, D), q = dot(D, D) + 1e-6, X = c + 2. * b + q, det = max(q * c - b * b, 1e-4), k0 = inversesqrt(c), k1 = inversesqrt(X);
    s += uTint[i].rgb * max(0., (dot(n, a) * ((q + b) * k1 - b * k0) - dot(n, D) * ((b + c) * k1 - c * k0)) / det * sqrt(q)); }
  return s;
}
/* The same without a direction, for the thin cords. */
vec3 lampsRound(vec3 p) {
  vec3 s = vec3(0.);
  for (int i = 0; i < 8; i++) { if (float(i) >= uLights) break; vec3 a = uFrom[i].xyz - p, D = uTo[i].xyz - uFrom[i].xyz; float b = dot(a, D), q = dot(D, D) + 1e-6, r = sqrt(max(q * (dot(a, a) + .01) - b * b, 1e-4)); s += uTint[i].rgb * (atan((q + b) / r) - atan(b / r)) / r * sqrt(q); }
  return s;
}
/* Is this point of the wall behind the table? */
bool covered(vec2 w) { vec3 d = vec3(w, WALL) - uEye; return d.y < 0. && slab(uEye.xz - d.xz * (uEye.y / d.y)) < 0.; }
/* What a ray sees in the room, for the balls and for the table. */
float panel(vec3 d, vec3 to, vec2 size, float soft) { vec3 X = normalize(cross(vec3(0., 1., 0.), to)), Y = cross(to, X); float k = dot(d, to); if (k <= .05) return 0.; vec2 q = abs(vec2(dot(d, X), dot(d, Y)) / k) - size; return smoothstep(soft, -soft, max(q.x, q.y)); }
vec3 room(vec3 p, vec3 d) {
  if (d.y < -.001) { float t = -p.y / d.y; vec2 q = p.xz + d.xz * t; if (slab(q) < 0.) { float near = p.y * p.y / (dot(q - p.xz, q - p.xz) + p.y * p.y); return (uTopAmb + uTopKey * topPool(q) * (1. - .8 * near * smoothstep(1.2, .3, p.y))) * (1. - .75 * near * smoothstep(1.4, .3, p.y)); } }
  vec3 c = mix(uRoom, uRoom * 1.6, d.y * .5 + .5);
  if (d.z < -.001) c = mix(c, wall(p.xy + d.xy * ((WALL - p.z) / d.z), 1.), smoothstep(0., .12, -d.z));
  c += uBox * panel(d, normalize(vec3(-.74, .66, -.24)), vec2(.42, .34), .07) + uStrip * panel(d, normalize(vec3(1., .05, -.12)), vec2(.13, .80), .07);
  return c;
}
/* How much of the lamp a point sees past the balls. */
float past(vec3 p) { float s = 1.; for (int i = 0; i < 5; i++) { vec3 o = uBall[i].xyz - p; float t = dot(o, SUN); if (t > .05) s *= 1. - cdf((BALL - length(o - SUN * t)) / (SOFT * t + .012)); } return s; }
`;

  /* ---------------------------------------------------------------- shadows: how much of the lamp is hidden. Strings: r, balls: g, contact on the table: b. Each pixel shows either the wall or the table, so both use the same channels */
  const POINTS = `uniform sampler2D uPoints; uniform vec4 uCord[7]; vec3 at(int i) { return texelFetch(uPoints, ivec2(i, 0), 0).xyz; }
/* A smooth curve through the points of the string e. i: the piece, t: the place in it, 0 to 1. T: its direction */
vec3 along(int i, int e, float t, out vec3 T) {
  int k = i - int(uCord[e].x), n = int(uCord[e].y); vec3 b = at(i), c = at(i + 1), a = k > 0 ? at(i - 1) : 2. * b - c, d = k < n - 1 ? at(i + 2) : 2. * c - b, p = 2. * a - 5. * b + 4. * c - d, q = 3. * b - a - 3. * c + d;
  T = .5 * ((c - a) + 2. * p * t + 3. * q * t * t); return .5 * (2. * b + (c - a) * t + p * t * t + q * t * t * t);
}
`;
  const SHADE_VS = (plane) => `${SCENE}${POINTS}layout(location = 0) in vec2 aSeg; uniform float uFine; out vec2 vL, vW; out float vS; flat out float vLen; flat out float vH;
void main() {
  int i = int(aSeg.x), j = gl_VertexID / 6, m = gl_VertexID % 6; ${plane === 2 ? "vec3 p = at(i), q = at(i + 1); if (j > 0 || min(p.y, q.y) > .6) { gl_Position = vec4(2.); return; }" : "vec3 T, p = along(i, int(aSeg.y), float(j) / 3., T), q = along(i, int(aSeg.y), float(j + 1) / 3., T);"} vec2 a, b, s; float r = CORD;
  ${plane === 0 ? "vec2 t = vec2(p.y, q.y) / SUN.y; a = p.xz - SUN.xz * t.x; b = q.xz - SUN.xz * t.y; s = SOFT * t + uFine;"
    : plane === 1 ? "vec2 t = (vec2(p.z, q.z) - WALL) / SUN.z; a = p.xy - SUN.xy * t.x; b = q.xy - SUN.xy * t.y; s = SOFT * t + uFine;"
      : "a = p.xz; b = q.xz; s = vec2(p.y, q.y);"}
  vec2 e = vec2(m == 1 || m > 3 ? 1. : -1., m == 2 || m == 3 || m == 5 ? 1. : -1.), d = b - a; float n = length(d); d = n > 1e-4 ? d / n : vec2(1., 0.); float big = max(s.x, s.y), side = ${plane === 2 ? "big * 3.2 + .02" : "3. * big + r"}, end = ${plane === 2 ? "big * 1.6" : "3. * max(big, JOIN)"};
  vL = vec2(e.x * (n * .5 + end), e.y * side); vS = e.x < 0. ? s.x : s.y; vLen = n; vH = big; vec2 w = (a + b) * .5 + d * vL.x + vec2(-d.y, d.x) * vL.y; vW = w;
  gl_Position = uView * vec4(${plane === 1 ? "w, WALL" : "w.x, 0., w.y"}, 1.);
}`;
  const SHADE_FS = (plane) => `${SCENE}in vec2 vL, vW; in float vS; flat in float vLen; flat in float vH; out vec4 o;
void main() {
  ${plane === 2 ? "if (slab(vW) > 0.) discard; float h = max(vS, CORD), k = CORD * h / (vL.y * vL.y + h * h) * (cdf((vL.x + vLen * .5) / (h * .55)) - cdf((vL.x - vLen * .5) / (h * .55))) * smoothstep(.6, .25, h) * smoothstep(3.2, 1.9, abs(vL.y) / vH); o = vec4(0., 0., k, 0.);"
    : `if (${plane ? "covered(vW)" : "slab(vW) > 0."}) discard; float s = max(vS, 1e-4), l = max(s, JOIN), k = (cdf((vL.y + CORD) / s) - cdf((vL.y - CORD) / s)) * (cdf((vL.x + vLen * .5) / l) - cdf((vL.x - vLen * .5) / l)); o = vec4(k, 0., 0., 0.);`}
}`;
  const ORB_VS = (plane) => `${SCENE}uniform float uFine; out vec2 vL, vW; flat out float vS; flat out vec2 vH;
void main() {
  vec3 c = uBall[gl_InstanceID].xyz; vec2 e = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., m, d; float s, k;
  ${plane === 0 ? "float t = c.y / SUN.y; m = c.xz - SUN.xz * t; d = normalize(SUN.xz); k = 1. / SUN.y; s = SOFT * t + uFine;"
    : plane === 1 ? "float t = (c.z - WALL) / SUN.z; m = c.xy - SUN.xy * t; d = normalize(SUN.xy); k = 1. / SUN.z; s = SOFT * t + uFine;"
      : "m = c.xz; d = vec2(1., 0.); k = 1.; s = c.y;"}
  vL = e * ${plane === 2 ? "(c.y * 3.2)" : "(BALL + 3.2 * s)"}; vS = s; vH = vec2(k, c.y); vec2 w = m + d * vL.x * k + vec2(-d.y, d.x) * vL.y; vW = w;
  gl_Position = ${plane === 2 ? "c.y > 1.3 ? vec4(2.) : " : ""}uView * vec4(${plane === 1 ? "w, WALL" : "w.x, 0., w.y"}, 1.);
}`;
  /* A glass ball isn't quite black in its shadow: it collects some light in the middle. */
  const ORB_FS = (plane) => `${SCENE}in vec2 vL, vW; flat in float vS; flat in vec2 vH; out vec4 o;
void main() {
  if (${plane === 1 ? "covered(vW)" : "slab(vW) > 0."}) discard;
  ${plane === 2 ? "float r2 = dot(vL, vL), c = vH.y, q = r2 + c * c; o = vec4(0., 0., BALL * BALL / q * c / sqrt(q) * smoothstep(1.3, .3, c) * smoothstep(3.2 * c, 1.6 * c, sqrt(r2)), 0.);"
    : `float r = length(vL), k = cdf((BALL - r) / vS), f = BALL * .34 + vS; k -= .42 * exp(-r * r / (f * f)) * (BALL * .34 / f); o = vec4(0., k, 0., 0.);`}
}`;

  /* ---------------------------------------------------------------- the light of the strings on the wall (0), on the table (1) and in the air (2) */
  const PIXEL = `vec2 pixel() { return vec2(gl_FragCoord.x * uPix.x, uSize.y - gl_FragCoord.y * uPix.y); }
`;
  const GLOW_FS = `${SCENE}${PIXEL}layout(location = 0) out vec4 oWall; layout(location = 1) out vec4 oTop; layout(location = 2) out vec4 oAir; uniform vec4 uLine[8]; uniform float uUnit;
void main() {
  vec2 px = pixel(); vec3 d = ray(px); vec3 w = uEye + d * ((WALL - uEye.z) / d.z); float down = max(-d.y, .02); vec3 q = uEye + d * (uEye.y / down);
  oWall = vec4(lamps(w, vec3(0., 0., 1.)), 1.); oTop = vec4(lamps(vec3(q.x, 0., q.z), vec3(0., 1., 0.)), 1.); vec3 s = vec3(0.);
  for (int i = 0; i < 8; i++) { if (float(i) >= uLights) break; vec2 a = uLine[i].xy, D = uLine[i].zw - a; float L = length(D) + 1e-3; D /= L; vec2 p = px - a; float t = dot(p, D), n = abs(p.x * D.y - p.y * D.x);
    float r1 = sqrt(n * n + pow(.055 * uUnit, 2.)), r2 = sqrt(n * n + pow(.34 * uUnit, 2.)), h1 = (atan((L - t) / r1) + atan(t / r1)) * .055 * uUnit / r1, h2 = (atan((L - t) / r2) + atan(t / r2)) * .34 * uUnit / r2;
    s += uTint[i].rgb * (h1 * h1 * .055 + h2 * h2 * .026); }
  oAir = vec4(s, 1.);
}`;

  /* ---------------------------------------------------------------- wall and table. ROOM: both as smooth layers without any edge, in a smaller picture, because nothing in them is sharp.
     On the canvas, LAYER copies them (with the grain): the wall everywhere, the top as an oval. EDGE is drawn only in a narrow band along the edge of the table and has the exact edges,
     the polished side and the line of light on the upper edge. SLOT: the dark slot in which the ruler stands */
  const TABLE = `uniform vec2 uFade;
float corner(vec2 uv) { vec2 r = abs(uv * 2. - 1.); return pow(pow(r.x, 2.6) + pow(r.y, 2.6), 1. / 2.6); }
float rimOf(vec2 uv) { vec2 q = min(uv, 1. - uv) * uSize; return smoothstep(0., uFade.y, q.x) * smoothstep(0., uFade.y, q.y); }
/* from light to the screen, without the grain, and into the page. keep: how much of the picture is seen */
vec3 shown(vec3 c, vec3 air, float keep) { keep = 1. - (1. - keep) * exp(-14. * max(air.r, max(air.g, air.b))); return mix(srgb(uPage), film(c + air) - (grain(gl_FragCoord.xy) - .5) / 220., keep); }
`;
  const ROOM_FS = `${SCENE}${PIXEL}${FILM}${NOISE}${TABLE}uniform sampler2D uShade, uLampW, uLampT, uAir, uNet; in vec2 vUV; layout(location = 0) out vec4 oWall; layout(location = 1) out vec4 oTop;
void main() {
  vec2 px = pixel(); vec3 d = ray(px), dn = normalize(d), air = texture(uAir, vUV).rgb * uHalo; vec4 shade = texture(uShade, vUV); float dark = sat(1. - shade.r) * sat(1. - shade.g), far = corner(vUV), fade = rimOf(vUV), near2 = mix(1., smoothstep(1.04, .60, far), uFade.x);
  float down = max(-d.y, .0005); vec2 q = uEye.xz + d.xz * (uEye.y / down); float s = slab(q), more = 6. * uPix.x * length(uEye) / uFocal / (down / length(d)); oWall = oTop = vec4(srgb(uPage), 1.);
  if (s > -more) {
    vec2 w = uEye.xy + d.xy * ((WALL - uEye.z) / d.z); vec3 c = wall(w, dark) * (.985 + .03 * noise(w * 9.)) + texture(uLampW, vUV).rgb * uLampWall * smoothstep(-.6, .2, w.y);
    float s2 = slab(uEye.xz + d.xz * ((uEye.y + THICK) / down)), below = uUnder * exp(-max(s2, 0.) * 1.15) * mix(.55, 1., smoothstep(.1, -.3, w.y)) * smoothstep(1., .78, abs(vUV.x * 2. - 1.)) * near2;
    oWall.rgb = shown(c, air, smoothstep(1., .42, far) * smoothstep(-1.1, .1, w.y) * fade) * (1. - below * fade * vec3(1.25, .94, .70));
  }
  if (s < more) {
    /* the top is a mirror that sees more, the flatter one looks at it */
    float flat_ = down / length(d), f = .045 + .62 * pow(1. - flat_, 4.); vec3 up = vec3(dn.x, -dn.y, dn.z); float tw = (WALL - q.y) / up.z; vec2 seen = vec2(q.x + up.x * tw, up.y * tw); vec4 sp = uView * vec4(seen, WALL, 1.), ws = texture(uShade, sp.xy / sp.w * .5 + .5);
    vec3 back = wall(seen, sat(1. - ws.r) * sat(1. - ws.g)); vec4 net = texture(uNet, vUV); back = back * (1. - net.a) + net.rgb;
    vec3 t = ((uTopAmb + uTopKey * topPool(q) * dark + texture(uLampT, vUV).rgb * uLampTop) * (1. - f) + back * f) * mix(uDim, vec3(1.), sat(1. - shade.b)); oTop.rgb = shown(t, air, near2 * fade);
  }
}`;
  const LAYER_FS = `${HEAD}${FILM}uniform sampler2D uLayer; in vec2 vUV; out vec4 o; void main() { o = vec4(texture(uLayer, vUV).rgb + (grain(gl_FragCoord.xy) - .5) / 220., 1.); }`;
  /* The oval of the table on the screen: as an area a little smaller than the top, or as a band along the edge that also has the side of the table in it. */
  const PARTS = 128, OVAL_VS = (band) => `${SCENE}uniform float uTexel; out vec2 vUV;
vec2 half_() { return .5 * uSize / uPix; }
vec2 onScreen(vec2 q, float y) { vec4 c = uView * vec4(q.x, y, q.y, 1.); return c.xy / c.w * half_(); }
vec2 oval(float t) { return MID + OVAL * vec2(cos(t), sin(t)); }
void main() {
  int k = ${band ? "gl_VertexID >> 1" : "gl_VertexID / 3 + gl_VertexID % 3 - 1"}; bool other = ${band ? "(gl_VertexID & 1) > 0" : "gl_VertexID % 3 == 0"}; float t = float(k) * 2. * PI / ${PARTS}., m = max(6., 1.6 * uTexel + 3.);
  vec2 q = oval(t), a = onScreen(q, 0.), mid = onScreen(MID, 0.), d = onScreen(oval(t + .01), 0.) - onScreen(oval(t - .01), 0.), n = normalize(vec2(d.y, -d.x)); if (dot(n, a - mid) < 0.) n = -n;
  a = ${band ? "other ? a + n * (max(0., dot(onScreen(q, -THICK) - a, n)) + m) : a - n * m" : "other ? mid : a - n * (m - 1.5)"}; a /= half_(); vUV = a * .5 + .5; gl_Position = vec4(a, 0., 1.);
}`;
  const EDGE_FS = `${SCENE}${PIXEL}${FILM}${TABLE}uniform sampler2D uWall, uTop, uLampT, uAir; uniform float uTexel; in vec2 vUV; out vec4 o;      // uTexel: pixels of the canvas in one pixel of the layers
void main() {
  vec2 px = pixel(); vec3 d = ray(px); float down = max(-d.y, .0005); vec2 q = uEye.xz + d.xz * (uEye.y / down), q2 = uEye.xz + d.xz * ((uEye.y + THICK) / down); float s = slab(q), s2 = slab(q2), sb = min(s, s2);
  vec2 g = vec2(dFdx(s), dFdy(s)), gb = vec2(dFdx(sb), dFdy(sb)); float e = abs(g.x) + abs(g.y) + 1e-5, e2 = fwidth(s2) + 1e-5, l = length(g) + 1e-6, lb = length(gb) + 1e-6, top = sat(.5 - s / e), body = max(top, sat(.5 - s2 / e2)), K = 1.6 * uTexel;
  /* near the edge each layer is read a little further on its own side, so no layer sees the shadows of the other one */
  vec2 one = uPix / uSize; vec3 c = texture(uWall, vUV + gb / lb * max(0., K - sb / lb) * one).rgb, t = texture(uTop, vUV - g / l * clamp(K + s / l, 0., 3. * K) * one).rgb;
  /* the side of the table is polished too: two lamps far to the left and to the right are long lines of light in it, and its upper edge is a fine line */
  vec2 out2 = normalize((q2 - MID) / (OVAL * OVAL)); float y = sat(s / max(s - s2, 1e-3)), gleam = pow(max(0., dot(out2, normalize(vec2(-.62, .78)))), 7.) + pow(max(0., dot(out2, normalize(vec2(.90, .42)))), 16.) * .45, keep = mix(1., smoothstep(1.04, .60, corner(vUV)), uFade.x) * rimOf(vUV);
  vec3 side = uTopAmb * mix(1., .72, y) + uTopKey * .16 + uEdge * gleam * (.10 + .34 * exp(-pow((y - .34) / .22, 2.))) + texture(uLampT, vUV).rgb * uLampTop * .25; c = mix(mix(c, shown(side, texture(uAir, vUV).rgb * uHalo, keep), body), t, top);
  c = pow(min(pow(c, vec3(2.2)) + uEdge * body * exp(-pow(s / e / 1.15, 2.)) * (.10 + .9 * gleam) * keep, 1.), vec3(1. / 2.2)); o = vec4(c + (grain(gl_FragCoord.xy) - .5) / 220., 1.);
}`;
  /* What is under it becomes darker: this is multiplied with the picture. */
  const SLOT_VS = `${SCENE}uniform vec4 uRule; out vec2 vP; void main() { vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * (vec2(uRule.z, 0.) + .16); gl_Position = uView * vec4(uRule.x + vP.x, 0., vP.y, 1.); }`;
  const SLOT_FS = `${SCENE}uniform vec4 uRule; uniform float uShow; in vec2 vP; out vec4 o;
void main() { vec2 f = abs(vP) - vec2(uRule.z + .012, .022); o = vec4(pow(mix(vec3(1.), uDim, .85 * uShow * exp(-max(length(max(f, 0.)) + min(max(f.x, f.y), 0.), 0.) * 34.)), vec3(1. / 2.2)), 1.); }`;

  /* ---------------------------------------------------------------- the cord. A cord has three strands that are twisted, and each strand has fine threads. MIRROR: its picture in the table */
  const SLEEVE = `const float FAT = 1.36, SLEEVE = .10;
`;
  const CORD_VS = `${SCENE}${POINTS}${SLEEVE}layout(location = 0) in vec2 aSeg; out vec3 vAt, vAlong, vSide, vNear; out float vU, vS, vPx, vSun; flat out int vE, vHide; flat out vec3 vA, vB;      // vHide: which balls can hide this piece, a bit for each
void main() {
  int i = int(aSeg.x), e = int(aSeg.y), first = int(uCord[e].x), n = int(uCord[e].y), k = i - first; float t = float(gl_VertexID >> 1) / 4., side = float(gl_VertexID & 1) * 2. - 1.; vec3 T, p = along(i, e, t, T);
  vec3 V = uEye - p; float far = length(V); V /= far; T = normalize(T); vec3 S = normalize(cross(T, V)); float px = CORD * uFocal / far / uPix.x, wide = CORD * (FAT * px + 1.5) / px; vA = at(first); vB = at(first + n);
  vec3 m0 = at(i), m1 = at(i + 1), rd = normalize((m0 + m1) * .5 - uEye); vHide = 0; for (int j = 0; j < 5; j++) { vec3 oc = uBall[j].xyz - uEye; if (length(oc - rd * dot(oc, rd)) < BALL * 1.1 + distance(m0, m1)) vHide |= 1 << j; }
  if (max(distance(m0, vA), distance(m1, vA)) < BALL * .8 || max(distance(m0, vB), distance(m1, vB)) < BALL * .8) { gl_Position = vec4(2.); return; }      // inside of a ball
  if (min(distance(p, vA), distance(p, vB)) > BALL + SLEEVE + .24) wide = CORD * (px + 1.5) / px;
#ifdef MIRROR
  wide = CORD + 3. * (MELT(p.y));
#endif
  vAt = p; vAlong = T; vSide = S; vU = side * wide / CORD; vS = (float(k) + t) / float(n) * uCord[e].z; vPx = px; vE = e; vSun = past(p + SUN * CORD); vNear = lampsRound(p);
  gl_Position = uView * vec4(p + S * side * wide, 1.);
}`;
  const CORD_FS = `${SCENE}${FILM}${SLEEVE}uniform sampler2D uAir; uniform vec4 uCord[7], uLit[7]; uniform vec3 uCur, uFound; uniform float uRim; in vec3 vAt, vAlong, vSide, vNear; in float vU, vS, vPx, vSun; flat in int vE, vHide; flat in vec3 vA, vB; out vec4 o;
void main() {
  vec3 T = normalize(vAlong), S = normalize(vSide), W = cross(S, T), V = normalize(uEye - vAt); float per = vPx / CORD, len = uCord[vE].z, sleeve = 0.;
  /* where the cord goes into a ball it has a small steel sleeve, a little thicker than the cord */
  float past1 = min(distance(vAt, vA), distance(vAt, vB)) - BALL;
#ifndef MIRROR
  sleeve = sat((SLEEVE - past1) * per + .5);
#endif
  float v = vU / mix(1., FAT, sleeve), u = clamp(v, -.996, .996), c = sqrt(1. - u * u), a = asin(u);
  /* the strands: a point of the surface belongs to the strand (angle around the cord + place along it), and each strand is round itself. Between two strands
     there's a dark groove. fine: how much of a strand one pixel sees, so nothing flickers when the cord is thin */
  const float PITCH = .37; float turn = 3. * (vS / PITCH - a / (2. * PI)), fine = fwidth(turn), cell = fract(turn) - .5, gap = .5 - abs(cell), clear = smoothstep(.85, .30, fine), groove = (1. - smoothstep(0., max(.17, 1.3 * fine), gap)) * clear;
  vec3 N0 = S * u + W * c, G = normalize(T / PITCH - (S * c - W * u) / (2. * PI * CORD)); float bend = cell * 1.9 * clear * smoothstep(0., max(.03, 1.2 * fine), gap); vec3 N = normalize(N0 * sqrt(max(.1, 1. - bend * bend * .9)) + G * bend);
  /* the yarns of a strand run almost along the cord, because they're twisted the other way */
  float yarn = a * 12. + vS * 10. + floor(turn) * 2.4, thread = clear * smoothstep(2.4, 1.0, fwidth(a) * 12.); N = normalize(N + (S * c - W * u) * .20 * thread * sin(yarn));
  float ao = (1. - .60 * groove) * (1. - .13 * thread * (.5 - .5 * cos(yarn))), edge = abs(v) * (1. + .08 * groove);
#ifdef MIRROR
  float blur = MELT(vAt.y), x = vU * CORD, cover = cdf((x + CORD) / blur) - cdf((x - CORD) / blur);
#else
  float cover = sat((1. - edge) * vPx * mix(1., FAT, sleeve) + .5);
#endif
  if (cover < .004) discard;
  /* balls in front of the string hide it */
  vec3 at = vAt + N0 * CORD * mix(1., FAT, sleeve), rd = at - uEye; float ts = length(rd); rd /= ts; float px = ts / uFocal * uPix.x;
  for (int i = 0; i < 5; i++) { if ((vHide >> i & 1) == 0) continue; vec3 oc = uBall[i].xyz - uEye; float b = dot(oc, rd), q = sqrt(max(0., dot(oc, oc) - b * b)); if (q < BALL + px) cover *= 1. - sat((BALL - q) / px - .7) * sat((ts - b + sqrt(max(0., BALL * BALL - q * q))) / (1.5 * px) + .5); }
  if (cover < .004) discard;
  /* the light in the fibre: it comes from the held node. blue: how far the string is tight, green: how far the node at its end has left the table */
  vec4 lit = uLit[vE]; float s = uCord[vE].w < 0. ? len - vS : vS, blue = lit.x * len, green = lit.y * len, on = smoothstep(blue + .02, blue - .06, s), found = smoothstep(green + .05, green - .05, s);
  vec3 tint = mix(uCur, uFound, found); float wave = lit.z * exp(-pow((s - mix(blue, green, step(.001, lit.y))) / .16, 2.)), loss = exp(-.03 * s);
  /* cloth: soft light, dark between the strands, bright at the rim */
  float n1 = dot(N, SUN), key = max(0., (n1 + .12) / 1.12) * mix(.15, 1., vSun), low = smoothstep(.0, .35, at.y);
  vec3 light = uKey * key * mix(.55, 1., ao) + mix(uGround * mix(.5, 1., low), uSky, N.y * .5 + .5) * ao + vNear * .035 * uHalo * ao;
  float rim = pow(1. - sat(dot(N, V)), 2.5); vec3 body = mix(uCordColour, tint * .85 + .02, on * uBody + on * .25 * (1. - uBody)), col = body * light + uSheen * rim * ao * (key + .25);
#ifndef MIRROR
  if (sleeve > .002) { float ring = exp(-pow((past1 - SLEEVE * .72) * per / 1.1, 2.)) * smoothstep(4., 8., SLEEVE * per); vec3 R = reflect(-V, normalize(N0 + T * .25 * sign(dot(T, vAt - (distance(vAt, vA) < distance(vAt, vB) ? vA : vB))) * smoothstep(SLEEVE - 2. / per, SLEEVE, past1)));
    float soft = .07 + 1.1 / (vPx * FAT); vec3 metal = uSteel * ((uBox * panel(R, normalize(vec3(-.74, .66, -.24)), vec2(.42, .34), soft) * .55 + uStrip * panel(R, normalize(vec3(1., .05, -.12)), vec2(.16, .80), soft) * .5) * mix(.35, 1., vSun) + uKey * (.05 + .30 * pow(max(0., dot(N0, normalize(SUN + V))), 10.)) * mix(.35, 1., vSun) + uSky * (.55 + .5 * N0.y) + vNear * .011 * uHalo) * (1. - .55 * ring); body = mix(body, uSteel, sleeve); col = mix(col, metal, sleeve); on *= 1. - sleeve; }
#endif
  /* a glowing cord: each strand is a fibre with a bright heart, dark between the strands and deep in its colour at the edge */
  float heart = pow(c, 1.6) * (1. - .80 * groove), core = .20 + .75 * heart + 1.5 * pow(heart, 4.); col = mix(col, col * mix(.35, 1., uBody), on); col += tint * on * loss * uGlow * core * (1. + 1.2 * wave) + tint * on * wave * uGlow * .6;
#ifdef MIRROR
  cover *= exp(-.9 * vAt.y) * mix(smoothstep(.0, .60, past1), 1., on); o = vec4(min(col, 4.) * mix(.55, 1., max(on, uBody)) * cover, cover);
#else
  vec2 uv = gl_FragCoord.xy * uPix / uSize; col += texture(uAir, uv).rgb * uHalo * .5; vec2 r = min(uv, 1. - uv) * uSize; cover *= smoothstep(0., uRim, r.x) * smoothstep(0., uRim, r.y);
  o = vec4(film(col) * cover, cover);
#endif
}`;

  /* ---------------------------------------------------------------- the balls: dark frosted glass. Light that comes through a string goes into the glass and spreads there */
  const BALL_VS = `${SCENE}uniform int uFirst; flat out vec4 vBall; out vec3 vTo;
void main() { vBall = uBall[gl_InstanceID + uFirst]; vec3 C = vBall.xyz, V = normalize(uEye - C), X = normalize(cross(vec3(0., 1., 0.), V)), Y = cross(V, X); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
#ifdef MIRROR
  float m = BALL + 3. * (MELT(C.y));
#else
  float m = BALL * 1.04 + 2. * length(uEye - C) / uFocal * uPix.x;
#endif
  vec3 p = C + (X * q.x + Y * q.y) * m; vTo = p - uEye; gl_Position = uView * vec4(p, 1.); }`;
  const BALL_FS = `${SCENE}${FILM}${POINTS}uniform sampler2D uAir; uniform vec4 uLit[7]; uniform vec3 uCur, uFound, uFoundGlow; uniform float uRim; flat in vec4 vBall; in vec3 vTo; out vec4 o;
const vec3 COLD = vec3(.34, .58, 1.);
#ifdef MIRROR
const float CRESCENT = .30;      // the table isn't polished well enough for a bright rim
#else
const float CRESCENT = 1.55;
#endif
void main() {
  vec3 rd = normalize(vTo), oc = vBall.xyz - uEye; float b = dot(oc, rd), q = sqrt(max(0., dot(oc, oc) - b * b)), px = b / uFocal * uPix.x;
#ifdef MIRROR
  float cover = cdf((BALL - q) / (MELT(vBall.y)));
#else
  float cover = sat((BALL - q) / px + .5);
#endif
  if (cover < .004) discard; vec3 P = uEye + rd * (b - sqrt(max(0., BALL * BALL - q * q))), N = normalize(P - vBall.xyz); float nv = sat(dot(N, -rd)), edge = 1. - nv, F = .04 + .96 * pow(edge, 5.);
  /* The glass is sandblasted. A surface like that scatters the light, so it never shows the picture of a lamp. What's left is a soft crescent at the edge, where the light comes from behind, and a little light from the front */
  float front = max(0., dot(N, SUN)), back = smoothstep(-.10, 1., dot(N, normalize(vec3(-.60, .74, -.30)))), side = smoothstep(0., 1., dot(N, normalize(vec3(.92, -.05, -.40))));
  vec3 skin = mix(uGround, uSky, N.y * .5 + .5) * (.10 + .90 * edge * edge) + uKey * COLD * past(P + N * .02) * .036 * front * front + uKey * CRESCENT * pow(edge, 3.) * back + uStrip * .14 * pow(edge, 4.) * side + lamps(P, N) * .10;
  /* through the glass: into the ball, across it, and out again */
  vec3 in1 = refract(rd, N, 1. / 1.5); float len = 2. * BALL * sat(-dot(N, in1)); vec3 P2 = P + in1 * len, N2 = normalize(P2 - vBall.xyz), out2 = refract(in1, -N2, 1.5); if (dot(out2, out2) < .5) out2 = in1;
  vec3 through = min(room(P2, normalize(out2)), uWallAmb + uWallKey) * exp(-vec3(7.0, 5.2, 3.8) * len) * .9 + uGlass * (.35 + .65 * max(0., dot(N, SUN))) * (1. + .6 * N.y);
  /* light inside: each glowing string that ends here is a lamp at the place where it goes into the glass */
  for (int i = 0; i < 8; i++) { if (float(i) >= uLights) break; vec3 A = uFrom[i].xyz, B = uTo[i].xyz, D = normalize(B - A + 1e-5); float at0 = step(length(A - vBall.xyz), .06), at1 = step(length(B - vBall.xyz), .06); if (at0 + at1 < .5) continue;
    vec3 E = vBall.xyz + (at0 > .5 ? D : -D) * BALL * .93 - P; float m = dot(E, in1), r = sqrt(max(dot(E, E) - m * m, .0016)); through += uTint[i].rgb * (atan((len - m) / r) + atan(m / r)) / r * exp(-r / BALL * 2.6) * BALL * .125 * uInner; }
  through += uFoundGlow * vBall.w * uInner * (.05 + .55 * pow(1. - nv, 3.) * (.45 + .55 * smoothstep(-.6, .8, dot(N.xy, vec2(.35, -.94)))));
  vec3 col = through * (1. - F) + skin * uCool; col *= mix(.45, 1., smoothstep(-.02, .22, P.y));
#ifdef MIRROR
  cover *= exp(-.9 * (vBall.y - BALL)); o = vec4(min(col, 4.) * cover, cover);
#else
  vec2 uv = gl_FragCoord.xy * uPix / uSize; col += texture(uAir, uv).rgb * uHalo * .35; vec2 r = min(uv, 1. - uv) * uSize; cover *= smoothstep(0., uRim, r.x);
  o = vec4(film(col) * cover, cover);
#endif
}`;

  /* ---------------------------------------------------------------- thin things on the screen: the wire and the ring of the hand, the ruler, the lines to it, the ring around a ball that can be taken.
     aBox: from and to in CSS pixels. aKind: what it is, its width, its alpha, and one more number */
  const THIN_VS = `${HEAD}layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aKind; layout(location = 2) in vec4 aTint; uniform vec2 uSize; out vec2 vL; flat out float vLen; flat out vec4 vKind, vTint;
void main() { vec2 e = vec2(gl_VertexID & 1, gl_VertexID >> 1), d = aBox.zw - aBox.xy; float n = length(d); vec2 t = n > 1e-3 ? d / n : vec2(1., 0.), s = vec2(-t.y, t.x); float m = aKind.y * .5 + 2.; vL = vec2(mix(-m, n + m, e.x), mix(-m, m, e.y)); vLen = n; vKind = aKind; vTint = aTint;
  vec2 p = (aBox.xy + t * vL.x + s * vL.y) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
  const THIN_FS = `${HEAD}${FILM}uniform vec2 uSize, uPix; uniform float uRim, uDark; in vec2 vL; flat in float vLen; flat in vec4 vKind, vTint; out vec4 o;
void main() {
  float k = vKind.x, w = vKind.y, px = uPix.x, a; vec3 c = vTint.rgb;
  if (k < .5) a = sat((w * .5 - abs(vL.y)) / px + .5) * sat(vL.x / px + .5) * sat((vLen - vL.x) / px + .5);                       // a line
  else if (k < 1.5) { float r = length(vL) , d = abs(r - vKind.w); a = sat((1.2 - d) / px + .5); }                                    // a ring around a ball
  else if (k < 2.5) { a = sat((w * .5 - abs(vL.y)) / px + .5); float u = vL.y / (w * .5); c *= .45 + 1.1 * exp(-pow((u + .3) * 1.8, 2.)); a *= sat(vL.x / px + .5) * sat((vLen - vL.x) / px + .5); }      // the wire: a round thin rod
  else { float r = length(vL), d = abs(r - vKind.w), t = vKind.z; a = sat((t - d) / px + .5); vec2 n = vL / max(r, 1e-3) * (r - vKind.w) / t; c *= .4 + 1.3 * exp(-pow(length(n - vec2(-.35, -.35)) * 1.5, 2.)); }                 // the ring of the hand
  vec2 q = gl_FragCoord.xy * uPix; q = min(q, uSize - q); a *= vTint.a * smoothstep(0., uRim, q.x) * smoothstep(0., uRim, q.y); if (a < .003) discard; o = vec4(film(c) * a, a);
}`;
  /* The ruler is a thin strip of glass. It stands in the table, and the marks are light. */
  const RULE_VS = `${SCENE}uniform vec4 uRule; out vec2 vP; void main() { vec2 e = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = vec2(mix(-1.25, 1.25, e.x) * uRule.z, mix(0., uRule.y + .14, e.y)); gl_Position = uView * vec4(uRule.x + vP.x, vP.y, 0., 1.); }`;
  const RULE_FS = `${SCENE}${FILM}uniform vec4 uRule; uniform vec3 uInk; uniform vec2 uRuleLook; uniform float uShow; uniform vec4 uMarks[2]; uniform vec3 uFound; in vec2 vP; out vec4 o;
void main() {
  float px = 1. / (uFocal / length(uEye)) * uPix.x, w = uRule.z, x = vP.x, down = uRule.y - vP.y, k = floor(down + .25), d = abs(down - k), h = abs(down - k - .5); float inside = sat((w - abs(x)) / px + .5) * sat((uRule.y + .12 - vP.y) / px + .5);
  float rim = exp(-pow((w - abs(x)) / (1.4 * px + .004), 2.)), long_ = sat((.65 * uPix.x / uPix.x * px - d) / px + .5) * step(-.001, k) * step(.2, uRule.y - k), half_ = sat((.5 * px - h) / px + .5) * step(x, 0.) * .5; int i = int(clamp(k, 0., 7.)); float hit = i < 4 ? uMarks[0][i] : uMarks[1][i - 4];
  vec3 c = uInk; float a = uRuleLook.x + rim * uRuleLook.y + long_ * mix(.75, 1., hit) + half_ * .6; c = mix(c, uFound, hit * long_); a = sat(a) * inside * uShow * smoothstep(0., .02, vP.y); if (a < .003) discard;
#ifdef MIRROR
  a = sat(uRuleLook.x + rim * uRuleLook.y) * inside * uShow * .8 * exp(-3.4 * vP.y); o = vec4(uInk * a, a);      // only a shimmer without marks, because the scale ends at the table
#else
  o = vec4(film(c) * a, a);
#endif
}`;

  return { MATERIAL, SHADE_VS, SHADE_FS, ORB_VS, ORB_FS, GLOW_FS, ROOM_FS, LAYER_FS, PARTS, OVAL_VS, EDGE_FS, SLOT_VS, SLOT_FS, CORD_VS, CORD_FS, BALL_VS, BALL_FS, THIN_VS, THIN_FS, RULE_VS, RULE_FS, mirror: (s) => s.replace("#define PI", "#define MIRROR\n#define PI") };
})();
