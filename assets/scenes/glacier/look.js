/* The shaders of the glacier. The world has x to the right, y into the ice and z up. One unit is one pixel of a picture that is 640 high, on the cut
   itself (y = 0). The eye stands far in front of the cut and higher than the snow. The cut is always parallel to the picture, so a column is
   upright and a layer is level, and only what lies deeper moves when the eye moves.

     map      what is where on the cut: how much of it is firn, a coordinate that is squeezed together with its layer, how high in its layer, how much of it
              is ice (below 0: it's freezing and glows)
     inside   the light in the ice: some steps through the snow, the firn or the ice behind each place, in half of the resolution. The last channel says how
              milky it is there, for the light of the lamps
     far      what lies behind everything: the valley, the snow field, the inside of the ice with its bubbles and cracks
     near     what lies close behind the surface: crystals, holes and the drill
     face     the surface of the cut, which bends the light, the light of the lamps, and the bed

   The first three only change when snow falls on the ground, when a layer freezes or is pressed, and when the eye moves. The worker keeps them for as long
   as they're right, and so a falling flake or the drill costs only the last two. */
"use strict";
const DEEP = 235;                                     // so far we look into the ice
const MAP = [-60, 560];                               // the lower edge and the height of the map
const WORLD = `
uniform vec4 uWin; uniform vec2 uEye, uJit, uSpan; uniform sampler2D uRows;
#define DEEP ${DEEP}.
vec2 face(vec2 uv) { return vec2((uv.x - .5) * uWin.x, uWin.z - (1. - uv.y) * uWin.y) + uJit; }      // a pixel → a place on the cut
vec2 spot(vec2 q) { return vec2(q.x / uWin.x + .5, 1. - (uWin.z - q.y) / uWin.y); }                   // and back
vec2 slope(vec2 q) { return (q - uEye) / uWin.w; }                                                   // where the ray goes behind the cut
vec4 row(float x, float j) { return textureLod(uRows, vec2((x - uSpan.x) / uSpan.y, (j + .5) / 8.), 0.); }   // 0: bed, surface, surface without the small heaps. 1 to 5: the layers
vec2 mapAt(vec2 q) { return vec2((q.x - uSpan.x) / uSpan.y, (q.y - ${MAP[0]}.) / ${MAP[1]}.); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float wideOf(float x) { return x * min(1., 1280. / uWin.x); }                                         // in a wide window the light is wider too
float pool(float x) { x = wideOf(x); return .045 + .955 * exp(-pow((x + 90.) / 430., 2.)) + .20 * exp(-pow((x - 400.) / 170., 2.)); }     // the light falls off to both sides, and so the picture needs no frame
const vec3 ICE = vec3(.0270, .0072, .0041);           // how much of the red, green and blue light one unit of clear ice takes
`;

const MAP_FS = `${HEAD}${WORLD}in vec2 vUV; out vec4 o; uniform vec4 uRef[6]; uniform float uMany; uniform sampler3D uFog;
void main() {
  vec2 p = vec2(uSpan.x + vUV.x * uSpan.y, ${MAP[0]}. + vUV.y * ${MAP[1]}.); float below = row(p.x, 0.).x, v = 0., l = 0., under = 1.; vec3 m = vec3(0.);      // m: firn, ice, glow
  float rough = (textureLod(uFog, vec3(p.x / 210., .37, p.y / 400.), 0.).g - .5) * 8. + (textureLod(uFog, vec3(p.x / 64., .71, p.y / 160.), 0.).g - .5) * 3.4, z = p.y;      // no border is a clean line, and that of clear ice is smoother than the others
  for (int j = 1; j <= 5; j++) {
    if (float(j) > uMany) break; vec4 r = row(p.x, float(j)); vec4 f = uRef[j]; p.y = z + rough * (1. - .85 * smoothstep(1.1, 1.9, under)); under = r.y; float ice = smoothstep(1., 2., r.y); vec3 own = vec3(min(r.y, 1.) * (1. - ice), ice, r.z);
    m = j == 1 ? own : mix(m, own, smoothstep(-f.z, f.z, p.y - below)); if (j == 1 || p.y >= below) { l = (p.y - below) / max(r.x - below, 1.); v = f.x + l * f.y; } below = r.x;
  }
  o = vec4(m.x, v, sat(l), m.y - m.z);
}`;

/* ---------------------------------------------------------------- the light */
const LIGHT = `
uniform sampler3D uFog; uniform float uInner; uniform vec4 uLamp[3], uTint[3];
/* The moon stands behind the glacier, and its light comes through the ice: a wide bright place left of the middle and a smaller one on the right.
   x: how strong it is, y: how far behind the surface it comes from. Near light is turquoise, and light that has gone a long way is deep blue */
vec2 moonlight(vec2 p, vec4 big) { p.x = wideOf(p.x); float a = .88 * exp(-pow((p.x + 170.) / 330., 2.)) + .55 * exp(-pow((p.x - 330.) / 190., 2.)) + .10; return vec2(a * (.16 + 1.34 * smoothstep(.36, .74, big.r)), mix(250., 74., sat(a * .85) * smoothstep(.30, .72, big.g))); }
vec3 lamps(vec3 p) { vec3 c = vec3(0.); for (int i = 0; i < 3; i++) { if (uLamp[i].w <= 0.) continue; vec3 d = p - uLamp[i].xyz; float r = length(d); bool red = uTint[i].r > uTint[i].g; c += uTint[i].rgb * (red ? vec3(1., .90, .42) * smoothstep(54., 10., r) : vec3(1.)) * uLamp[i].w * exp(-r * uTint[i].w) / (r * r + 70.); } return c; }
/* Red light on blue ice would be purple. So near a red lamp the ice loses its colour first and then gets red, and there's no purple in between.
   Near a green lamp the blue goes too, or else the light would be turquoise */
vec3 dye(vec3 c, vec3 p, float red) {
  for (int i = 0; i < 3; i++) { if (uLamp[i].w <= 0.) continue; vec3 t = uTint[i].rgb, d = p - uLamp[i].xyz; float r2 = dot(d, d), r = sqrt(r2);
    if (t.r > t.g) { float on = sat((1. - t.g / t.r) * 1.25) * sat(uLamp[i].w / 420.), g = dot(c, vec3(.22, .52, .26)); float near = on * smoothstep(96., 38., r), in_ = smoothstep(50., 14., r); c = mix(c, g * vec3(.50, .84, 1.20), near) * (1. - .55 * near) * (1. - on * .60 * exp(-pow((r - 38.) / 12., 2.))); c = mix(c, g * vec3(2.4, .24, .10) * in_, on * red * smoothstep(46., 24., r)); }
    else c *= 1. - vec3(.60, .06, .86) * sat(1. - max(t.r, t.b) / t.g) * sat(uLamp[i].w * exp(-r * .02) / (r2 + 70.) * 4.6); }
  return c; }
`;

const INSIDE_FS = `${HEAD}${WORLD}${LIGHT}in vec2 vUV; out vec4 o; uniform sampler2D uMap; uniform float uTurn, uSteps;
void main() {
  vec2 q = face(vUV); vec4 r0 = row(q.x, 0.); float S = r0.y, milk = 0.; if (q.y > S + 5. || q.y < r0.x - 22.) { o = vec4(0.); return; }
  vec2 s = slope(q) * .76; float turn = fract(ign(gl_FragCoord.xy) + uTurn), y0 = 0.; vec3 T = vec3(1.), C = vec3(0.);
  for (float i = 0.; i < uSteps; i++) {
    float f = (i + 1.) / uSteps, y1 = DEEP * f * f, dy = y1 - y0, y = y0 + dy * turn; y0 = y1; vec2 p = q + s * y;
    vec4 big = textureLod(uFog, vec3(p.x / 760. + .21, y / 560. + .13, p.y / 420.), 0.); vec4 M = textureLod(uMap, mapAt(p + vec2(0., (big.r - .5) * min(y, 70.) * .42)), 0.); float ice = max(M.w, 0.), glow = max(-M.w, 0.), m = max(M.x, ice);
    vec4 fine = textureLod(uFog, vec3(p.x / 520. + big.g * .10, M.y / 118. + .3, y / 210.), 0.), band = textureLod(uFog, vec3(p.x / 2300. + .4, M.y / 92. + big.r * .30 + fine.r * .06, y / 1500.), 0.);
    // the bed goes on under the ice
    float bed = r0.x + (big.g - .5) * 30. * smoothstep(0., 60., y) - y * .04; vec2 moon = moonlight(p, big);
    if (p.y < bed) { vec3 l = uInner * moon.x * vec3(.010, .070, .135) + vec3(.002, .008, .018); C += T * l * (.35 + 1.1 * fine.r); T = vec3(0.); break; }
    // old ice is made of long bands. Some are full of air and catch the light, and others are so clear that one looks through them into the dark
    float airy = smoothstep(.50, .66, band.r * .74 + fine.g * .26), cloud = smoothstep(.45, .74, big.r * .60 + fine.r * .40), veil = fine.a * smoothstep(.40, .7, big.g);
    float clear = .0008 + .030 * airy * (.12 + .88 * cloud) + .007 * cloud * cloud + .012 * veil, firn = .040 * (.45 + 1.1 * fine.r), sig = mix(mix(.24, firn, smoothstep(0., 1., M.x / max(1. - ice, .01))), clear, ice);
    vec3 take = ICE * mix(.8, 1.15, sat(m)); float d = max(S - p.y, 0.);
    float here = pool(p.x); vec3 top = vec3(.62, .76, .86) * exp(-d * mix(vec3(.040, .0190, .0100), vec3(.0135, .0068, .0050), sat(m))) * here, front = vec3(.020, .040, .064) * (.3 + .7 * here) * exp(-y * vec3(.03, .015, .012));
    float shaft = smoothstep(.40, .66, textureLod(uFog, vec3((p.x + p.y * .62 + y * .25) / 520., .63, y / 900.), 0.).g);      // the light falls in through gaps in the snow, and so there are slanted beams in the ice
    vec3 behind = uInner * moon.x * mix(.42, .50 + .85 * shaft, ice) * vec3(.85, 1., 1.) * exp(-abs(moon.y - y) * ICE * 1.25) * smoothstep(-70., 190., p.y);
    vec3 L = top + front + behind * 1.25 + glow * here * vec3(.36, .74, 1.) * .62 * exp(-y / 26.);
    vec3 ext = sig + take, seg = exp(-ext * dy); C += T * (sig / ext) * L * (1. - seg); milk += T.g * (sig / ext.g) * (1. - seg.g) * exp(-y / 50.); T *= seg; if (T.b < .015) break;      // snow lets no light through after a few steps
  }
  vec2 p = q + s * DEEP; vec4 big = textureLod(uFog, vec3(p.x / 760. + .21, DEEP / 560. + .13, p.y / 420.), 0.); vec2 moon = moonlight(p, big); C += T * uInner * moon.x * vec3(.7, 1., 1.) * .30 * smoothstep(-90., 200., p.y); o = vec4(C, milk);
}`;

/* ------------------------------------------------------------- the distance */
const FAR_FS = `${HEAD}${WORLD}in vec2 vUV; out vec4 o; uniform sampler2D uMap, uInside, uBubbles, uPano; uniform vec4 uPanoBox;
vec3 sky(vec2 d) { float h = max(d.y, 0.); float a = d.x + .13; return mix(vec3(.0040, .0120, .0270), vec3(.0024, .0048, .0102), smoothstep(0., .14, h)) + vec3(.020, .076, .150) * exp(-h / .060) * exp(-pow(a / .24, 2.)) + vec3(.008, .028, .058) * exp(-h / .16) * exp(-pow(a / .40, 2.)); }
void main() {
  vec2 q = face(vUV); float S = row(q.x, 0.).y;
  // the sky and the mountains. The near ones at the right lie in some haze, or else they'd be louder than the ice
  if (q.y > S) { vec2 d = slope(q); vec3 c = sky(d); vec4 m = texture(uPano, (d - uPanoBox.xy) / uPanoBox.zw); float side = exp(-pow((d.x + .06) / .40, 2.)), h = max(d.y, 0.), mist = exp(-h / .020); if (d.y > uPanoBox.y) c = c * (1. - m.a) + mix(m.rgb, vec3(.040, .078, .128) * m.a, .16 + .34 * smoothstep(.10, .42, d.x)) * (.12 + 1.10 * side) * smoothstep(-.012, .045, h); c = mix(c, vec3(.005, .018, .040) + vec3(.016, .056, .108) * side, mist * .82); o = vec4(c, 1.); return; }
  vec3 c = texture(uInside, vUV).rgb; vec4 M = textureLod(uMap, mapAt(q), 0.); float ice = max(M.w, 0.);
  if (ice > 0.01) {   // the air in the ice, in three depths: bubbles, and small curved breaks
    vec2 s = slope(q) * .76; float air = 0., cut = 0.; for (int i = 0; i < 3; i++) { float y = i == 0 ? 7. : i == 1 ? 38. : 100.; vec2 p = q + s * y; float v = textureLod(uMap, mapAt(p), 0.).y; vec4 b = texture(uBubbles, vec2(p.x, v) / (i == 0 ? 430. : i == 1 ? 350. : 290.) + float(i) * vec2(.37, .19), float(i) * .5); float k = i == 0 ? 1. : i == 1 ? .62 : .34; air += k * max(max(b.r, b.g), b.b); cut += k * b.a; }
    c = c * (1. - .25 * min(air, 1.)) + ice * (air * (c * 1.05 + vec3(.016, .046, .064)) + cut * (c * .95 + vec3(.012, .040, .058))); }
  o = vec4(c, 1.);
}`;
/* The snow field behind the edge, as a net that is even on the screen */
const FIELD_VS = `${HEAD}${WORLD}uniform vec2 uGrid; uniform float uMean; uniform sampler2D uDunes; out vec3 vPos;
void main() {
  vec2 g = vec2(float(gl_VertexID >> 1), float(gl_InstanceID + (gl_VertexID & 1))) / uGrid; float b = g.y * g.y * .25 + g.y * .75, k = 1. - .965 * b, y = uWin.w * (1. / k - 1.), x = uEye.x + ((g.x - .5) * 1.12 * uWin.x - uEye.x) / k, S = dot(row(clamp(x, uSpan.x + 3., uSpan.x + uSpan.y - 3.), 0.).yz, vec2(1. - smoothstep(0., 26., y), smoothstep(0., 26., y)));
  float h = textureLod(uDunes, vec2(x, y) / 2600. + vec2(.31, .12), 1.).z * smoothstep(20., 1100., y) * .62; float z = mix(S, uMean + h, smoothstep(0., 210., y)) - (gl_InstanceID == 0 && (gl_VertexID & 1) == 0 ? 3. : 0.);
  vPos = vec3(x, y, z); vec2 q = uEye + (vec2(x, z) - uEye) * k; vec2 u = spot(q - uJit) * 2. - 1.; gl_Position = vec4(u, y / 40000. * 2. - 1., 1.);
}`;
const FIELD_FS = `${HEAD}${WORLD}in vec3 vPos; out vec4 o; uniform sampler2D uDunes, uGrain; uniform vec3 uMoon; uniform float uInner, uUp;
void main() {
  vec4 a = texture(uDunes, vPos.xy / 2600. + vec2(.31, .12)), b = texture(uDunes, vPos.xy * vec2(1., .7) / 760. + .4), e = texture(uDunes, vPos.yx * vec2(1., .6) / 250. + .7); float near = smoothstep(900., 0., vPos.y), far = 1. - exp(-pow(vPos.y / 4600., 1.3)), edge = exp(-vPos.y / 170.);
  float x = clamp(vPos.x, uSpan.x + 6., uSpan.x + uSpan.y - 6.), k = smoothstep(0., 26., vPos.y), sx = dot(row(x + 5., 0.).yz - row(x - 5., 0.).yz, vec2(1. - k, k)) / 10.;
  vec2 g = a.xy * .62 * smoothstep(0., 700., vPos.y) + (b.xy * .16 * (1. - .8 * far) + e.yx * .05 * near) * smoothstep(0., 70., vPos.y) + vec2(sx * smoothstep(210., 0., vPos.y), 0.);
  vec2 f = texture(uGrain, vPos.xy / 180.).xy - .5; g += f * .13 * near; vec3 N = normalize(vec3(-g, 1.)), V = normalize(vec3(uEye.x, -uWin.w, uEye.y) - vPos), M = normalize(vec3(-.17, .93, .30));
  // the moon stands behind the picture: a slope that looks away from us is bright, and there's a path of light on the snow below it
  float open_ = mix(1., a.w, .55 * smoothstep(60., 500., vPos.y)), sun = max(dot(N, uMoon), 0.) * open_, sheen = pow(max(dot(reflect(-M, normalize(N + vec3(0., .16, 0.))), V), 0.), 9.) * open_, here = exp(-pow((vPos.x + 90. + vPos.y * .10) / (430. + vPos.y * .34), 2.));
  vec3 c = vec3(.74, .89, 1.) * (mix(vec3(.012, .036, .082), vec3(.022, .042, .074), exp(-vPos.y / 420.)) * (.45 + .55 * N.z) * (.22 + .78 * here) * (1. + 1.6 * edge) + mix(vec3(.30, .49, .70), vec3(.44, .56, .68), exp(-vPos.y / 420.)) * sun * (.03 + .97 * here) * (1. + .5 * edge) + vec3(.20, .34, .46) * sheen * here);
  // some crystals of the snow happen to stand so that they mirror the moon
  vec2 G = vPos.xy / vec2(5.5, 11.), id = floor(G), o_ = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453), q_ = (fract(G) - .5 - (o_ - .5) * .6) * vec2(5.5, 11.) / vec2(1.1, 3.2); float hit = pow(max(cos((o_.x + o_.y * 3. + dot(uEye, vec2(.011, .017)) + vPos.x * .0012) * 6.2831853 * 2.), 0.), 60.) * step(.72, o_.x); c += vec3(.62, .85, 1.) * hit * exp(-dot(q_, q_)) * exp(-vPos.y / 260.) * here * 1.1;
  c += vec3(.06, .25, .36) * uInner * uUp * .30 * exp(-vPos.y / 70.) * here;                                  // the ice shines up through the snow
  float side = exp(-pow((vPos.x / (uWin.w + vPos.y) + .06) / .40, 2.)); c = mix(c, vec3(.005, .018, .040) + vec3(.016, .056, .108) * side, far); o = vec4(c, 1.);
}`;
/* A crack is a thin gap of air that goes back into the ice like a curtain. On the cut it's a fine line. Behind it, the gap is a mirror, and so some of its
   parts are bright and others can't be seen. aA: x and z of its two ends (z as a share of the thickness), aB: how far it goes back, where to, and a number of its own */
const CRACK_VS = `${HEAD}${WORLD}layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; uniform float uThick, uLine; out vec4 vQ; flat out vec4 vB; out vec2 vAt; out float vSide;
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float vn(float x) { float i = floor(x); return mix(h1(i), h1(i + 1.), x - i) - .5; }                      // straight pieces with corners, as ice breaks
void main() {
  int k = gl_VertexID; float t, w, side = 0.; if (uLine > 0.) { t = float(k >> 1) / 48.; w = 0.; side = float(k & 1) * 2. - 1.; } else { int q = k / 6, c = k % 6; ivec2 d = c == 0 ? ivec2(0) : c == 1 || c == 3 ? ivec2(1, 0) : c == 2 || c == 5 ? ivec2(0, 1) : ivec2(1); t = float(q % 48 + d.x) / 48.; w = float(q / 48 + d.y) / 6.; }
  float s = aB.w * 97.; vec2 a = aA.xy, b = aA.zw, along = b - a; float L = length(along * vec2(1., uThick)); vec2 n = normalize(vec2(-along.y * uThick, along.x)), p = mix(a, b, t); p.y *= uThick;
  p += n * L * (.24 * sin(t * 3.4 + s) + .055 * vn(t * 5.3 + s * 2.) + .012 * vn(t * 21. + s * 3.)) * smoothstep(0., .12, t) * smoothstep(1., .88, t);
  float y = 1.5 + pow(w, 1.4) * aB.x * (.75 + .7 * vn(t * 4.3 + s * 5.)); p += aB.yz * w * (1. + .9 * vn(t * 3.7 + s * 7.)) + n * 16. * vn(w * 3.3 + t * 5. + s) * w + n * side * uLine;
  vQ = vec4(t, w, y, L); vB = aB; vAt = p; vSide = side; vec2 q = uEye + (p - uEye) * uWin.w / (uWin.w + y * .76); gl_Position = vec4(spot(q - uJit) * 2. - 1., 0., 1.);
}`;
const CRACK_FS = `${HEAD}${WORLD}in vec4 vQ; flat in vec4 vB; in vec2 vAt; in float vSide; out vec4 o; uniform sampler2D uFrost, uMap; uniform sampler3D uFog; uniform float uCrack, uInner, uSnap, uLine;
void main() {
  float s = vB.w * 7., ends = smoothstep(0., .10, vQ.x) * smoothstep(1., .82, vQ.x), ice = smoothstep(.3, .95, textureLod(uMap, mapAt(vAt), 0.).w), here = pool(vAt.x), along = vQ.x * vQ.w;
  if (uLine > 0.) { float some = .30 + .70 * smoothstep(.35, .65, textureLod(uFog, vec3(along / 260. + s, s, .3), 0.).r); o = vec4(vec3(.36, .74, .94) * (1. - vSide * vSide) * (.06 + .52 * here * uInner + 2.4 * uSnap) * some * ends * ice * uCrack, 0.); return; }
  float part = smoothstep(.44, .66, textureLod(uFog, vec3(along / 300. + s, vQ.z / 330., s * 1.7), 0.).r * .7 + .3 * textureLod(uFog, vec3(along / 90. + s, vQ.z / 160., s), 0.).g), comb = texture(uFrost, vec2(along / 95. + s, vQ.z / 520. + s)).r, feather = texture(uFrost, vec2(along / 210. + s, vQ.z / 150.)).g;
  float wall = (.08 + 1.75 * part * (.30 + .70 * comb * comb) + .34 * feather * feather) * pow(1. - vQ.y, 1.15); vec3 l = (vec3(.020, .032, .042) + uInner * here * vec3(.20, .50, .66)) * exp(-vQ.z * ICE * 1.25);
  o = vec4(l * wall * (.62 + 2.2 * uSnap) * ends * ice * uCrack, 0.);
}`;

/* ----------------------------------------------------------------- crystals */
/* aA: x, z, y, radius. aB: turn, lean, kind, frozen (0 to 1). aC: new (1) or old (0), found, melted, in the air. */
const CRYSTAL_VS = `${HEAD}${WORLD}layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aC; out vec2 vP, vAt; flat out vec4 vA, vB, vC;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float big = 1.7 + 1.2 * aC.y; vP = c * big; vA = aA; vB = aB; vC = aC; vec2 q = uEye + (aA.xy - uEye) * uWin.w / (uWin.w + aA.z * .76); vAt = q + vP * aA.w; gl_Position = vec4(spot(vAt - uJit) * 2. - 1., 0., 1.); }`;
const CRYSTAL_FS = `${HEAD}${WORLD}in vec2 vP, vAt; flat in vec4 vA, vB, vC; out vec4 o; uniform sampler2D uFresh, uFrozen, uFar; uniform vec3 uOk; uniform float uPx;
void main() {
  float c = cos(vB.x), s = sin(vB.x), lean = cos(vB.y), R = vA.w; mat2 turn = mat2(c, -s, s, c); vec2 l = vec2(vP.x / max(lean, .3), vP.y), p = turn * l; float r = length(p), new_ = vC.x, found = vC.y, melt = vC.z, sky = vC.w;
  vec2 in_ = clamp(p, -1.085, 1.085), uv = in_ / 2.20 + .5; uv.x = (vB.z + uv.x) / 4.; vec4 k = mix(texture(uFresh, uv), texture(uFrozen, uv), vB.w); k.w += length(p - in_); k.xy *= step(length(p - in_), .001);
  float d = k.w + melt * .30, aa = uPx / R * .75, body = smoothstep(aa, -aa, d); vec2 g = (k.xy * turn) * vec2(1., 1.); vec3 N = normalize(vec3(g * mix(.085, .21, vB.w), 1.)); N = normalize(N + vec3(sin(vB.y), 0., 0.) * .5);
  vec3 K = normalize(vec3(-.52, .66, .54)), H = normalize(K + vec3(0., 0., 1.)); float dif = .5 + .5 * dot(N, K), spec = pow(max(dot(N, H), 0.), 60.), edge = smoothstep(-.055, -.004, d);
  // fresh: white, soft, bright. The side to the light is white, and the other side is blue
  vec3 a = vec3(.76, .90, 1.) * mix(vec3(.13, .27, .47), vec3(1.02, 1.06, 1.08), pow(dif, 2.1)) * (.86 + .22 * k.z) + spec * .5; a *= mix(.90, 1.06, sky);
  // frozen: clear, and it bends the light behind it. The edges catch the light from behind
  vec2 off = N.xy * R * mix(.42, .30, new_); vec3 b0 = textureLod(uFar, spot(vAt + off - uJit), 0.).rgb, b1 = textureLod(uFar, spot(vAt - off * .7 - uJit), 0.).rgb; float rim = 1. - N.z, ring = smoothstep(.02, .20, rim);
  float line = exp(-pow((d + .034) / .017, 2.)), petal = smoothstep(.40, .64, r); vec3 b = mix(b0, b1, .3) * mix(.74, .62, new_) + new_ * vec3(.62, .84, .98) * (ring * .50 + edge * .26 + spec * .60 + .07 * k.z + .02) + (1. - new_) * vec3(.26, .47, .70) * (line * .95 + ring * .10 + .045);
  b *= mix(1., mix(.62, .60, new_), smoothstep(.58, .40, r)); b = mix(b, b * .35, found * (1. - petal)); b = mix(b, b * vec3(.16, .52, .36), found * petal); b += found * petal * (uOk * (.05 + .30 * k.z) + vec3(.52, 1.22, .74) * (edge * .80 + ring * .42 + line * .55)); a = mix(a, a * vec3(.80, 1.30, .90) + uOk * .16, found * petal);      // the crystal that was found is the lamp now: its edges are the brightest thing in the picture
  vec3 col = mix(a, b, smoothstep(.15, .85, vB.w)); float al = body * mix(mix(.90, 1., smoothstep(0., .4, k.z)), .97, vB.w) * (1. - smoothstep(.10, .60, melt));
  // in the snow the crystal lies in a small hollow. In the ice, there's a little light around it
  float out_ = max(d, 0.), shade = (1. - sky) * (1. - vB.w) * exp(-out_ * out_ * 90.) * .55 * (1. - body); vec3 halo = found * uOk * mix(.30, .62, vB.w) * (.55 * exp(-out_ * 5.5) + .16 * exp(-out_ * 1.9)) * smoothstep(2.6, 1.4, length(vP)) + new_ * vB.w * vec3(.045, .085, .115) * exp(-out_ * 6.) * smoothstep(1.65, 1.1, length(vP)) * (1. - body);
  o = vec4(col * al + vec3(.020, .070, .150) * shade * (1. - al) + halo * (1. - al * .6), al + shade * (1. - al));
}`;

/* ------------------------------------------------------------ hole and drill */
const QUAD_VS = `${HEAD}${WORLD}uniform vec4 uBox; uniform float uDepth; out vec2 vAt; void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1), q = mix(uBox.xy, uBox.zw, c); vAt = q; vec2 e = uEye + (q - uEye) * uWin.w / (uWin.w + uDepth * .76); gl_Position = vec4(spot(e - uJit) * 2. - 1., 0., 1.); }`;
/* The hole. In the snow, the cut goes through the middle of it, and so one looks at its round wall. The sky lights the wall from above, and the lamp at the tip
   from below. In the ice it's a tube of air behind the cut: dark, with a bright line on each side. The edge is crumbly in the snow and clean in the ice.
   uHole: x, lower end, radius, how far it's open */
const HOLE_FS = `${HEAD}${WORLD}${LIGHT}in vec2 vAt; out vec4 o; uniform vec4 uHole; uniform sampler2D uFar, uMap; uniform float uPx, uDepth;
void main() {
  float S = row(vAt.x, 0.).y, z = vAt.y, x = vAt.x - uHole.x, deep = S - z; if (deep < -1.) discard; vec4 M = textureLod(uMap, mapAt(vAt), 0.); float ice = smoothstep(.1, .8, M.w + .35 * M.x), s = x < 0. ? .37 : 0.;
  vec4 a = textureLod(uFog, vec3(s, z / 150., uHole.x / 97.), 0.), b = textureLod(uFog, vec3(s + .5, z / 52., uHole.x / 61.), 0.); float R = uHole.z * (1. + (a.r - .5) * mix(.75, .10, ice) + (b.g - .5) * mix(.50, .06, ice)) + 2.5 * (1. - ice) * exp(-max(deep, 0.) / 7.);
  float zb = uHole.y + R * .8, d = z > zb ? abs(x) / R : length(vec2(x, (z - zb) / .8)) / R, aa = uPx / R, in_ = smoothstep(1. + aa, 1. - aa, d), u = clamp(x / R, -1., 1.), w = sqrt(1. - u * u);
  vec3 K = normalize(vec3(.62, .52, .58)); float lit = sat(u * K.x + w * K.y), sky = exp(-max(deep, 0.) / 21.), turn = .5 + .5 * sin((z - 3.7 * asin(u) + (b.r - .5) * 5.) * .82), here = pool(vAt.x);
  vec3 l = lamps(vec3(uHole.x + x * .4, z, 15.)), wall = vec3(.62, .80, .96) * (vec3(.010, .026, .052) + here * (vec3(.42, .54, .64) * sky * (.06 + .94 * lit * lit) + vec3(.012, .034, .066) * (.25 + .75 * lit))) * (.84 + .16 * turn) + l * (.30 + .50 * w) * (.75 + .25 * turn);
  vec2 q = uEye + (vAt - uEye) * uWin.w / (uWin.w + uDepth * .76); vec3 bg = textureLod(uFar, spot(q + vec2(-x * 1.2, 0.) - uJit), 0.).rgb; float rim = smoothstep(.72, .97, d);
  vec3 tube = bg * vec3(.10, .17, .21) * (.45 + .55 * w) * (.88 + .12 * turn) + (bg * .85 + vec3(.010, .040, .060) * here) * (rim * (.50 + .50 * step(0., x)) + .30 * exp(-pow((u + .42) / .11, 2.))) + l * (.16 + .5 * rim);
  float shade = (1. - in_) * exp(-(d - 1.) * R / 3.4) * mix(.62, .30, ice) * smoothstep(-1., 6., deep); o = vec4(mix(wall, tube, ice) * in_, in_ * mix(1., .95, ice) + shade) * uHole.w; if (o.a < .003) discard;
}`;
/* The drill: a thin steel tube with a spiral, a head with three teeth, and a ring of light. It's a distance field, and only its narrow box is computed. uTool: x, the tip, the turn, depth */
const DRILL_FS = `${HEAD}${WORLD}in vec2 vAt; out vec4 o; uniform vec4 uTool, uRing; uniform sampler2D uMap, uFar; uniform float uPx;
float lit;
float dist(vec3 p) {
  float r = length(p.xy), a = atan(p.y, p.x) / 6.2831853, h = (fract((p.z - uTool.z) / 23. - a) - .5) * 23., k = 23. / (6.2831853 * max(r, 3.5));
  float core = r - 4.6, blade = max(abs(h) / sqrt(1. + k * k) - mix(1.25, .55, smoothstep(5., 10.5, r)), r - 10.6), body = max(min(core, blade), 13. - p.z);
  float ring = length(vec2(r - 9.4, p.z - 11.)) - 2.0, t = abs(fract((a - uTool.z / 23.) * 3.) - .5) * 2., head = max(max(r - 9.6, 4.2 - r), abs(p.z - 5.5) - 3.6) - .4, teeth = max(head, (4.6 - p.z) * .8 + (t - .5) * 6.);
  lit = ring; return min(min(body, ring), teeth); }
void main() {
  vec2 s = slope(vAt); vec3 p = vec3(vAt.x - uTool.x, -13., vAt.y - uTool.y), d = normalize(vec3(s.x, 1., s.y)); p.xz += s * (-13.); float t = 0., near = 9., h = 0.; bool hit = false;
  for (int i = 0; i < 46; i++) { h = dist(p + d * t); if (t < 27.) near = min(near, h); if (h < .03) { hit = true; break; } t += h * .72; if (t > 27.) break; }
  float a = hit ? 1. : smoothstep(uPx * .9, 0., near); if (a <= .01) discard; vec3 q = p + d * t; vec2 e = vec2(.25, 0.); float f = dist(q), on = step(lit, f + .05); vec3 N = normalize(vec3(dist(q + e.xyy) - f, dist(q + e.yxy) - f, dist(q + e.yyx) - f) + 1e-5);
  vec3 R = reflect(d, N); float up = R.z * .5 + .5, z = vAt.y - uTool.y; vec3 K = normalize(vec3(-.6, -.45, .55)); float S = row(vAt.x, 0.).y, over = smoothstep(-6., 10., vAt.y - S);
  vec3 env = mix(vec3(.010, .026, .050), vec3(.17, .28, .38), smoothstep(.15, .95, up)) + vec3(.80, .94, 1.) * pow(max(dot(R, K), 0.), 14.) * 1.5 + vec3(.40, .62, .78) * smoothstep(.62, .90, -R.x) * .55 + vec3(.10, .24, .36) * smoothstep(.70, .95, R.x) * .8; vec3 c = env * vec3(.74, .84, .92) * mix(.80, 1., over);
  float red = step(uRing.g, uRing.r), hot = red * sat(uRing.w / 2.) * exp(-max(z - 8., 0.) / 40.); c = mix(c, dot(c, vec3(.22, .52, .26)) * vec3(.86, .98, 1.02), hot); c += uRing.rgb * uRing.w * mix(vec3(1.), vec3(1., .8, .4), red) * (.05 + .30 * max(-N.z, 0.)) * exp(-max(z - 12., 0.) / mix(26., 11., red)); c = mix(c, mix(uRing.rgb, uRing.r > uRing.g ? vec3(1.) : vec3(.62, 1., .92), uRing.r > uRing.g ? .10 : .55) * uRing.w * (.50 + .70 * sat(-N.y)), on * step(z, 14.) * step(8., z)); c *= mix(1., smoothstep(uWin.z + 6., uWin.z - 150., vAt.y), 1.);
  // through the ice one sees it a little less clearly
  float veil = (1. - over) * .16 * max(textureLod(uMap, mapAt(vAt), 0.).w, 0.) * (1. - .8 * on) * (1. - hot); c = mix(c, textureLod(uFar, spot(vAt - uJit), 0.).rgb, veil); o = vec4(c * a, a);
}`;
/* Ice dust. Each grain leaves the hole at its own time and flies in an arc. uWhen: now, begin, end. */
const DUST_VS = `${HEAD}${WORLD}uniform vec4 uTool, uWhen; uniform float uTop; out vec2 vP; flat out float vA;
float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float i = float(gl_InstanceID), born = mix(uWhen.y, uWhen.z, (i + h(i)) / 260.), t = uWhen.x - born, life = .55 + .5 * h(i + 3.), side = h(i + 7.) < .5 ? -1. : 1.; vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vP = c;
  float v = 40. + 75. * h(i + 11.), x = side * (7. + (16. + 42. * h(i + 13.)) * t), z = 2. + v * t - 190. * t * t, y = -10. + 26. * h(i + 17.), size = mix(.9, 2.6, pow(h(i + 19.), 3.)) * (1. + t); bool on = t > 0. && t < life && z > -4.; vA = smoothstep(0., .06, t) * smoothstep(life, life * .5, t) * mix(.35, .9, h(i + 23.));
  vec2 q = vec2(uTool.x + x, uTop + z) + c * size; gl_Position = on ? vec4(spot(uEye + (q - uEye) * uWin.w / (uWin.w + y) - uJit) * 2. - 1., 0., 1.) : vec4(9., 9., 9., 1.);
}`;
const DUST_FS = `${HEAD}in vec2 vP; flat in float vA; out vec4 o; void main() { float a = smoothstep(1., .1, length(vP)) * vA; o = vec4(vec3(.62, .80, .95) * a * .8, a * .8); }`;

/* ---------------------------------------------------------------- the surface */
/* Every texture is read at a fixed level (uLod is the size of a pixel), so the shader can skip what isn't there: no firn is computed in clear ice */
const FACE_FS = `${HEAD}${WORLD}${LIGHT}in vec2 vUV; out vec4 o; uniform sampler2D uMap, uInside, uFar, uNear, uScallops, uGrain, uRock, uFirn, uFrost, uLump; uniform vec4 uMark[3]; uniform vec3 uCur; uniform float uPx, uLod, uStep, uGap, uIce, uUp; uniform vec2 uPuff;
const vec3 KEY = vec3(-.4575, .7359, .4973), BOX = vec3(-.4009, .6013, .6915), LOOK = vec3(0., 0., -1.);      // where the soft light and its small bright window are
vec3 far(vec2 q, float S) { q.y = min(q.y, S - 1.6 * uPx); return textureLod(uFar, spot(q - uJit), 0.).rgb; }
vec4 soft(vec2 q, float S) { q.y = min(q.y, S - 3.); return textureLod(uInside, spot(q - uJit), 0.); }
vec3 night(vec3 R) { return mix(vec3(.012, .026, .046), vec3(.10, .17, .25), smoothstep(-.1, .9, R.y)) + vec3(.55, .88, 1.) * pow(max(dot(R, vec3(-.536, .683, .449)), 0.), 22.) * 1.2; }
void main() {
  vec2 q = face(vUV); vec4 r0 = row(q.x, 0.); float S = r0.y, bed = r0.x, cover = sat((S - q.y) / uPx + .5), sun = pool(q.x); vec3 air = vec3(0.), c = vec3(0.);
  if (cover < 1.) {
    vec4 n = textureLod(uNear, vUV, 0.); float up = q.y - S; air = textureLod(uFar, spot(vec2(q.x, max(q.y, S + 1.2 * uPx)) - uJit), 0.).rgb;
    // powder flies up where the snow drops
    if (uPuff.x > .004 && up < 190.) { vec4 a = textureLod(uFog, vec3(q.x / 330., up / 210. - uPuff.y * .16, uPuff.y * .10), 0.), b = textureLod(uFog, vec3(q.x / 95. + .3, up / 80. - uPuff.y * .34, uPuff.y * .16 + .5), 0.); float high = 6. + 30. * smoothstep(.35, .75, a.r); air += uPuff.x * sun * vec3(.50, .68, .82) * exp(-max(up, 0.) / high) * smoothstep(.30, .72, a.g * .68 + b.r * .32) * .85; }
    // the lamp of the drill shines on the snow behind the edge
    if (up < 60.) for (int i = 0; i < 3; i++) if (uLamp[i].w > 0.) { vec3 d = vec3(q.x - uLamp[i].x, up * 5., (uLamp[i].y - S) * 1.3); air += uTint[i].rgb * uLamp[i].w * .6 * smoothstep(60., 20., up) / (dot(d, d) + 320.); }
    air = air * (1. - n.a) + n.rgb;
  }
  if (cover > 0.) {
    float deep = S - q.y; vec4 M = textureLod(uMap, mapAt(q), 0.), in_ = soft(q, S), gr = textureLod(uGrain, vec2(q.x, mix(q.y, M.y, .7)) / 205., uLod + 1.32); vec3 mild = in_.rgb, at = vec3(q, 6.);
    if (q.y > bed - 1.) {
      float ice = max(M.w, 0.), glow = max(-M.w, 0.), firn = smoothstep(0., .95, M.x), snow = sat(1. - firn - ice); vec2 g = vec2(0.); float edge = max(1. - deep / 15., 0.); vec3 lamp = lamps(at);
      if (ice > .004) {      // clear ice: broken into flat faces, and it bends the light that comes from behind
        vec4 sc = textureLod(uScallops, q / 760. + vec2(.11, .37), uLod + .43); vec2 a = sc.xy * .60; vec3 N = normalize(vec3(-a.x, edge * edge * 2.2 - a.y, 1.)), R = reflect(LOOK, N); g += a * ice;
        vec2 off = clamp(a, -.8, .8) * 15.; at.xy += clamp(a, -1., 1.) * 26. * ice; lamp = lamps(at); off.y = min(off.y, max(0., row(q.x, uIce).x - 2. - q.y)); vec3 b = far(q + off, S); b *= 1. + clamp(dot(a, vec2(.55, -1.5)), -.55, 1.1);      // the upper side of each face looks into the light
        // the layers that were pressed have left bands: clear blue ones and thin white ones full of air. They break where two faces meet
        vec4 old = textureLod(uFirn, vec2((q.x + off.x) / 1300. + .37, (M.y + off.y * .8) / 420. + .13), uLod + .5); float clear = smoothstep(.30, .72, old.w), white_ = smoothstep(.62, .30, old.w) * (.35 + .65 * old.z), low = sat((row(q.x, uIce).x - q.y) / 170.);
        b *= mix(1.09, .83, clear) * mix(1.16, .74, low); b += white_ * (b * .20 + vec3(.007, .022, .032) * sun);
        float w = max(dot(R, BOX), 0.); b += (.022 + .978 * pow(1. - N.z, 5.)) * 1.5 * night(R) * (.25 + .75 * sun) + vec3(.40, .82, 1.) * (pow(w, 26.) * .13 + pow(w, 420.) * .52) * (.10 + .9 * sun);
        b += (1. - sc.z) * (b * .90 + vec3(.008, .034, .050) * sun);      // a bright line here and there where two faces meet
        c += (b + lamp * (.16 + 1.25 * in_.a) * (1. + clamp(dot(a, vec2(0., -1.2)), -.4, .6))) * ice;
      }
      if (ice < .996) {
        vec4 lump = textureLod(uLump, vec2(q.x / 420., (q.y - S) / 150.), 0.); vec2 a = lump.zw * (snow * 5.7 + firn * 2.); vec4 fi = vec4(0.);
        if (firn > .004) { fi = textureLod(uFirn, vec2(q.x / 936. + .37, M.y / 234.), uLod + 1.13); a += fi.xy * .85 * firn; } if (snow > .004) a += (textureLod(uGrain, q / 96. + .37, uLod + 2.4).xy - .5) * .30 * snow;
        g += a; vec3 N = normalize(vec3(-a.x, edge * edge * 2.2 - a.y, 1.)); float dif = sat(dot(N, KEY) * .62 + .38), old = firn / max(firn + snow, .01);
        vec3 white = vec3(.74, .89, 1.) * (vec3(.012, .034, .070) * (.25 + .75 * sun) + vec3(.40, .52, .62) * pow(vec3(dif), mix(vec3(2.35, 1.65, 1.15), vec3(1.9, 1.7, 1.5), old)) * sun * exp(-deep * mix(vec3(.0120, .0078, .0052), vec3(.0088, .0050, .0036), old)));
        if (snow > .004) {      // fresh snow: light goes into it from above, and the ice shines into it from below
          float up = q.y - row(q.x, uIce).x; vec3 b = mild * vec3(.50, .40, .36) + white * (.72 + .44 * gr.z) + vec3(.42, .58, .70) * exp(-deep / 5.) * (.04 + .62 * sun) + uUp * uInner * sun * vec3(.014, .095, .150) * exp(-max(up, 0.) / 15.); c += (b + lamp * .52) * snow;
        }
        if (firn > .004) {      // firn: white at the upper end of a layer, where the wind has packed it, and blue at the lower end. Light that has gone through the snow shines out of the gaps
          float l = M.z, crust = exp(-(1. - l) * 26.) * (.55 + .9 * lump.g), low = exp(-l * 13.); vec3 pale = dot(mild, vec3(.24, .50, .26)) * vec3(.88, 1.06, 1.16), gap = mix(mild, pale, .10) * mix(vec3(.26, .74, 1.08), vec3(.46, .92, 1.10), fi.w), hard = white * (.52 + .85 * fi.z) * mix(.50, 1.16, smoothstep(0., 1., l)) * mix(1.10, .82, fi.w) * vec3(1.12, 1.06, 1.) + mix(mild, pale, .75) * .42; float out_ = smoothstep(.12, .72, fi.z) * mix(.97, .74, fi.w) * mix(.55, 1., smoothstep(.0, .35, l));
          vec3 b = mix(gap, hard, out_) * (1. - .42 * low) + white * crust * .95 + vec3(.55, .80, .95) * pow(max(dot(reflect(LOOK, N), BOX), 0.), 40.) * .22 * sun * exp(-deep / 190.); c += (b + lamp * .56) * firn;
        }
        if (glow > .004) { vec4 fr = textureLod(uFrost, vec2(q.x * .8 + q.y * .3, q.y) / 215., uLod + 1.25); float ribs = fr.r * fr.r; c += glow * sun * vec3(.20, .46, .64) * (.10 + 2.6 * ribs + .5 * fr.b * fr.g); }      // where it freezes, frost grows for a moment
      }
      c = dye(c, at, 1.); vec4 n = textureLod(uNear, spot(q + clamp(g, -1., 1.) * ice * 2.6 - uJit), 0.); c = c * (1. - n.a) + n.rgb;
    }
    if (q.y < bed + 2.) {      // the bed. The ice has polished it and scratched it, and below that, the stone is broken. Its light comes from above, out of the ice
      float here = sat((bed - q.y) / uPx + .5), down = bed - q.y; vec4 k = textureLod(uRock, vec2(q.x / 1400. + .5, q.y / 175.), uLod + .55); float polish = smoothstep(104., 60., down); vec2 gs = k.xy * mix(.95, .11, polish) + (gr.xy - .5) * .16; gs.y += (textureLod(uFog, vec3(q.x / 1100., .5, (q.y + q.x * .013) / 36.), 0.).g - .5) * .60 * polish; float lip = smoothstep(11., 1., down); gs.y -= lip * 1.5; vec3 B = normalize(vec3(-gs, 1.));
      vec3 above = soft(vec2(q.x, bed + 10. + down * .4), S).rgb, wide = soft(vec2(q.x + 24., bed + 60.), S).rgb; float up = sat(B.y * 1.15 + .16), tone = .70 + .45 * k.w;
      vec3 rock = vec3(.130, .200, .300) * tone * (above * 2.7 * up * up * exp(-down / 30.) + wide * 1.5 * up * exp(-down / 62.) + wide * .10 * exp(-down / 80.) + vec3(.012, .022, .040) * (.25 + .75 * sat(dot(B, KEY)))); rock += above * lip * .30 * (.25 + sat(B.y)) * (.7 + .3 * gr.z);
      vec3 W = reflect(LOOK, B); rock += above * pow(sat(W.y), 5.) * .16 * exp(-down / 26.) + night(W) * .03 * (.3 + .7 * sun); rock *= mix(1., mix(.45, .86, polish), smoothstep(-.1, -.9, k.z)); rock = dye(rock, at, 0.) + lamps(at) * vec3(.46, .38, .36) * (.12 + .9 * up) * (.10 + 1.7 * exp(-down / 7.));
      // the scale: one mark for each key
      float col = q.x / uStep + 5.5, id = floor(col + .5), x = abs(col - id) * uStep; if (id > -.5 && id < 11.5) { float mark = smoothstep(1.15 + uPx, 1.15, x) * smoothstep(-uGap - 1., -uGap + 1., q.y) * smoothstep(-uGap + 11., -uGap + 9., q.y); rock = mix(rock, mix(vec3(.20, .28, .37), uCur * 1.3, uMark[int(id) >> 2][int(id) & 3]), mark * .9); }
      c = mix(c, rock, here);
    }
  }
  o = vec4(max(mix(air, c, cover), 0.), 1.);
}`;
