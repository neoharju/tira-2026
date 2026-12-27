/* The light of the scene. One cold lamp hangs behind and above the sieves (uL is the way to it, uBeam its light), and a little light comes from the dark sky (uSky).
   A stone is matte sea glass: the lamp shines through it, so its colour gets deeper where it's thick and lighter at its edge. What a stone lets through falls on everything
   behind it (uPass, a picture taken from the lamp), and each stone also gives a little of its own colour to what's near. */
"use strict";
const COMMON = `
uniform vec3 uEye, uL, uBeam, uSky; uniform vec4 uStoneA[8], uStoneB[8]; uniform sampler2D uPass, uPassFar, uBars; uniform vec4 uPassSize; uniform vec2 uSpot; uniform vec3 uDusk;
/* The lamp is a spot: towards the sides its light fades. uSpot: its middle, and 1 / its half width */
float spot(float x) { float d = (x - uSpot.x) * uSpot.y; d *= d; d *= d; return exp(-d * d); }
/* The shelf runs into the dark on the right. uDusk: everything higher than x fades from y to z */
float dusk(vec3 p) { return 1. - smoothstep(uDusk.y, uDusk.z, p.x) * step(uDusk.x, p.z); }
/* Dim yellow light would look olive or brown. Here it gets greener when it's dim, as on wet stone, and it stays yellow where it's bright */
vec3 fresh(vec3 c) { return vec3(mix(c.r, min(c.r, c.g * mix(.42, 1.25, smoothstep(.20, .65, c.g))), 1. - smoothstep(.35, .85, c.b / max(c.g, 1e-4))), c.g, c.b); }
/* Two pictures are taken from the lamp: uPass of the stones (rgb: how much light they take away, less than nothing where they bundle it), and uBars of the steel. The farther away
   something is from what it throws its shadow on, the softer the shadow. uPassSize: pixels for one unit, how deep the picture is, its largest level, how fast the steel gets soft */
vec3 blurred(sampler2D map, vec2 uv, float l) {
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn); vec2 d = vec2(cos(a), sin(a)) * exp2(l) * .75 / vec2(textureSize(map, 0)); vec3 s = vec3(0.);
  for (int i = 0; i < 4; i++) { s += textureLod(map, uv + d, max(l - .6, 0.)).rgb; d = vec2(-d.y, d.x) * (i == 1 ? .5 : 1.); } return s * .25; }
vec3 through(vec3 p) {
  vec3 s = (uSun * vec4(p, 1.)).xyz * .5 + .5; float w = textureLod(uPass, s.xy, 5.).a; if (w < .0004) return vec3(1.);
  float gap = max(0., (s.z - textureLod(uPassFar, s.xy, 5.).r / w) * uPassSize.y); return max(1. - blurred(uPass, s.xy, clamp(log2(1. + gap * uPassSize.x * .11), 0., uPassSize.z)) * smoothstep(-.02, .10, gap), 0.); }
float bars(vec3 p) {
  vec3 s = (uSun * vec4(p, 1.)).xyz * .5 + .5; vec2 w = textureLod(uBars, s.xy, 4.).rg; if (w.x < .0004) return 1.;
  float gap = max(0., (s.z - w.y / w.x) * uPassSize.y); return 1. - blurred(uBars, s.xy, clamp(log2(1. + gap * uPassSize.x * uPassSize.w), 0., 6.)).r; }
/* What a damp or polished surface shows of the stones in the direction R: the farther away they are, the more blurred */
vec3 mirror(vec3 p, vec3 R, float rough) {
  vec3 o = vec3(0.); for (int i = 0; i < 8; i++) { vec3 d = uStoneA[i].xyz - p; float t = dot(d, R), S = uStoneA[i].w * .94; if (t < 0. || S <= 0.) continue; float b = S * .12 + t * rough, q = length(d - R * t); o += uStoneB[i].rgb * uStoneB[i].a * smoothstep(S + b, max(S - b, 0.), q) * S * S / (S * S + b * b * .6) * (.8 + 1.8 * exp(-t / S)) * (1. - smoothstep(.7, 1.6, t)); } return o; }
/* The colour that the stones give to a point near them */
vec3 nearby(vec3 p, vec3 N) {
  vec3 o = vec3(0.); for (int i = 0; i < 8; i++) { vec3 d = uStoneA[i].xyz - p; float r2 = dot(d, d), R = uStoneA[i].w; if (r2 > R * R * 40.) continue; float k = R * R / max(r2, R * R); o += uStoneB[i].rgb * uStoneB[i].a * k * k * (.25 + .75 * sat(dot(N, d) / sqrt(r2))) * smoothstep(40., 20., r2 / (R * R)); } return o; }`;
const STEEL = `
/* Steel: paint 0 is bare wire, paint 1 a dark sheet */
vec3 steel(vec3 p, vec3 N, float rough, float paint) {
  vec3 V = normalize(uEye - p), lit = uBeam * shade(p, N) * through(p) * spot(p.x), f0 = mix(vec3(.46, .53, .60), vec3(.040, .047, .054), paint), base = vec3(.011, .015, .021) * paint, R = reflect(-V, N), c = nearby(p, N);
  vec3 o = gloss(N, V, uL, rough, f0) * lit + base * (lit * sat(dot(N, uL)) + uSky * (.5 + .5 * N.z)); float up = smoothstep(-.3, 1., R.z), rear = smoothstep(-.2, 1., R.y);
  o += f0 * uSky * (.25 + up * up * 1.2 + rear * .8) + c * (f0 * .55 + base * 9.); if (paint > 0.) o += mirror(p, R, .16) * fresnel(vec3(.05), sat(dot(N, V))) * .8; return fresh(o * dusk(p)); }
/* A wire is only a few pixels wide. If each pixel took the light of a single point, it would meet another part of the highlight each time, and the wire would look like a row of dashes. So here a pixel
   takes the light of everything that it covers. c: a point in the middle of the wire, T: its direction, r: its radius, h: the size of a pixel, if the wire is 2 wide.
   uPixel: how large a pixel is, uFine: 1 at rest, when many pictures are put together anyway */
uniform float uPixel, uFine;
vec3 thinSteel(vec3 c, vec3 T, vec3 N0, float r, float h, float rough) {
  vec3 V = normalize(uEye - c), F = normalize(V - T * dot(V, T)), S = cross(T, F), M = normalize(uL - T * dot(uL, T)), p = c + M * r, lit = uBeam * shade(p, M) * through(p) * spot(c.x), f0 = vec3(.46, .53, .60), o = vec3(0.); float a = dot(N0, S);
  for (int i = 0; i < 6; i++) { float u = clamp(a + h * (float(i) - 2.5) * .4, -.95, .95); vec3 N = F * sqrt(1. - u * u) + S * u, R = reflect(-V, N); float up = smoothstep(-.3, 1., R.z), rear = smoothstep(-.2, 1., R.y); o += gloss(N, V, uL, rough, f0) * lit + f0 * uSky * (.25 + up * up * 1.2 + rear * .8); }
  return fresh((o / 6. + nearby(c, F) * f0 * .55) * dusk(c)); }
/* axis: the direction of the wire, and the radius it's drawn with. thin: how much thinner it really is */
vec3 round_(vec3 p, vec3 N, vec4 axis, float thin, float rough) {
  float k = max(uFine, smoothstep(2.4, 4.2, axis.w / uPixel)); vec3 o = vec3(0.); if (k > 0.) o = steel(p, N, rough, 0.) * k; if (k < 1.) o += thinSteel(p - N * axis.w, axis.xyz, N, axis.w * thin, uPixel / axis.w, rough) * (1. - k); return o * thin; }`;

/* ------------------------------------------------------------------------------------- what is painted once */
/* The skin of the glass, a tile that repeats: rg is how the surface leans, b the small pits, a the clouds inside */
const TILE = `
float hashT(vec2 i, float n, float s) { vec3 q = fract(vec3(mod(i, n).xyx + s) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tile(vec2 p, float n, float s) { p *= n; vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(hashT(i, n, s), hashT(i + vec2(1, 0), n, s), u.x), mix(hashT(i + vec2(0, 1), n, s), hashT(i + 1., n, s), u.x), u.y); }`;
const FROST_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o;
float pit(vec2 p, float n, float s) { p *= n; vec2 i = floor(p), f = fract(p); float m = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = g + vec2(hashT(i + g, n, s), hashT(i + g, n, s + 7.)) - f; float r = .14 + .36 * hashT(i + g, n, s + 13.), on = step(.45, hashT(i + g, n, s + 19.)); m = max(m, on * sat(1. - dot(c, c) / (r * r))); } return m; }
float high(vec2 p) { return tile(p, 40., 1.) * .5 + tile(p, 88., 2.) * .32 + tile(p, 190., 3.) * .22 + tile(p, 380., 4.) * .12 - pit(p, 46., 5.) * .42 - pit(p, 110., 6.) * .22; }
void main() { vec2 e = vec2(1. / 1024., 0.); float h = high(vUV); vec2 d = vec2(high(vUV + e) - high(vUV - e), high(vUV + e.yx) - high(vUV - e.yx)); float c = tile(vUV, 5., 8.) * .5 + tile(vUV, 11., 9.) * .3 + tile(vUV, 23., 10.) * .2; o = vec4(d * 1.7 + .5, sat(h * .5 + .35), c); }`;
/* The ground: dark slate. rg how it leans, b how light it is, a how rough */
const SLATE_FS = `${HEAD}${TILE}in vec2 vUV; out vec4 o;
float high(vec2 p) { float a = tile(p, 6., 1.) * .30 + tile(p, 14., 2.) * .32 + tile(p, 33., 3.) * .30 + tile(p, 80., 4.) * .26 + tile(p, 170., 5.) * .20 + tile(p, 360., 6.) * .16; return a + .10 * smoothstep(.45, .55, tile(p + .1, 9., 7.)); }
void main() { vec2 e = vec2(1. / 1024., 0.); float h = high(vUV); vec2 d = vec2(high(vUV + e) - high(vUV - e), high(vUV + e.yx) - high(vUV - e.yx)); o = vec4(d * 2.2 + .5, sat(.25 + h * .36), sat(tile(vUV, 20., 8.) * .6 + tile(vUV, 120., 9.) * .4)); }`;

/* ------------------------------------------------------------------------------------------------ the stones */
const PEBBLE_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aUV; layout(location=3) in float aK;
uniform mat4 uVP; uniform vec4 uStoneA[8], uStoneC[8]; out vec3 vPos, vN; out vec2 vUV; flat out int vK;
void main() { vK = int(aK + .5); vec4 a = uStoneA[vK], t = uStoneC[vK]; mat3 m = mat3(t.x, 0., t.y, 0., 1., 0., -t.y, 0., t.x); vPos = a.xyz + m * aPos * a.w; vN = m * aNormal; vUV = aUV; gl_Position = t.z > 0. ? uVP * vec4(vPos, 1.) : vec4(2., 2., 2., 1.); }`;
const GLASS = `
/* The way through the pebble from its surface at p in the direction d. k is 1 / (half axis)² */
float chord(vec3 p, vec3 d, vec3 k) { return max(0., -2. * dot(p * k, d) / dot(d * k, d)); }
vec3 dye(vec3 c, float t) { return pow(max(c, vec3(.004)), vec3(t)); }`;
const PEBBLE_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${COMMON}${GLASS}
uniform sampler2D uFrost, uRear; uniform mat4 uVP; uniform vec4 uStoneC[8]; in vec3 vPos, vN; in vec2 vUV; flat in int vK; out vec4 o;
/* The shadows of the wires inside the glass. The glass scatters the light, so they're very soft */
float inside(vec3 p) { vec3 s = (uSun * vec4(p, 1.)).xyz * .5 + .5; float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTurn), c = cos(a), d = sin(a), sum = 0.; mat2 R = mat2(c, d, -d, c); for (int i = 0; i < 12; i++) sum += texture(uShadow, vec3(s.xy + R * DISK[i] * .011, s.z - .004)); return sum / 12.; }
/* Steel close to a stone throws a clear shadow on it, and steel high above it only a very soft one. 0: close, 1: far away */
float faraway(vec3 p) { vec3 s = (uSun * vec4(p, 1.)).xyz * .5 + .5; vec2 w = textureLod(uBars, s.xy, 4.).rg; return w.x < .0004 ? 1. : smoothstep(.22, .75, (s.z - w.y / w.x) * uPassSize.y); }
float clear(vec3 p, float near, float far) { return far > 0. ? mix(near, bars(p), far) : near; }
void main() {
  vec4 A = uStoneA[vK], B = uStoneB[vK]; float R = A.w, glow = B.a, light = uStoneC[vK].z; vec3 c = B.rgb, V = normalize(uEye - vPos), N = normalize(vN), p = vPos - A.xyz, k = vec3(1., ${(1 / (0.84 * 0.84)).toFixed(4)}, 1.) / (R * R);
  /* the rough skin */
  vec4 f = texture(uFrost, vUV * 1.15); vec3 dx = dFdx(vPos), dy = dFdy(vPos); vec2 ux = dFdx(vUV), uy = dFdy(vUV); vec3 a = cross(dy, N), b = cross(N, dx), T = a * ux.x + b * uy.x, S = a * ux.y + b * uy.y; float m = inversesqrt(max(max(dot(T, T), dot(S, S)), 1e-20));
  vec3 n = normalize(N + (T * m * (f.x - .5) + S * m * (f.y - .5)) * .95);
  /* the way of our view through the glass: straight for the thickness, and bent for the light that comes in at the other side. Below, the view is bent up to the lamp, so a stone is brightest at its foot */
  float t = chord(p, -V, k) / (2. * R); vec3 r = normalize(refract(-V, normalize(mix(N, n, .7)), .69)); float tr = chord(p, r, k); vec3 q = p + r * tr, Nq = normalize(q * k), out_ = normalize(r * .75 + Nq * .6); tr /= 2. * R;
  vec3 entry = A.xyz + q * .9; float far = faraway(entry), open = clear(entry, far < 1. ? inside(entry) : 1., far), rear = pow(sat(.5 + .5 * dot(out_, uL)), 4.2), thick = t * (1. + .8 * (f.a - .5)) * mix(.62, 1., sat((R - .12) / .15)); vec3 deep = dye(c, .05 + thick * 1.75) * exp(-thick * .55);
  /* light that comes in all over the skin and is scattered in the glass: more of it where the way to the lamp is short */
  vec3 mid = p - V * t * R; float way = chord(mid + uL * chord(mid, uL, k), -uL, k) * .5 / R; vec3 milk = dye(c, .5 + way * 1.1 + thick * .8) * exp(-way * 1.6) * smoothstep(0., .5, t);
  /* what stands behind the glass, blurred */
  vec4 u = uVP * vec4(A.xyz + q * 1.05 + out_ * R * .3, 1.); vec3 behind = unpack(textureLod(uRear, u.xy / u.w * .5 + .5, 2.2).rgb);
  vec3 inner = uBeam * open * (deep * (rear * 2.5 + .02) + milk * .13) * mix(.62, 1.22, smoothstep(0., 1., sat(.5 - .75 * p.z / R + .18 * p.x / R))) + deep * (uSky * 2.0 + behind * 1.5);
  /* the frosted skin itself */
  float nv = sat(dot(n, V)), rim = pow(1. - sat(dot(N, V)), 3.); far = faraway(vPos); vec3 lamp = uBeam * clear(vPos, far < 1. ? shade(vPos, N) : 1., far); vec3 skin = (lamp * sat(dot(n, uL)) * .085 + uSky * (.5 + .5 * n.z) * .35) * mix(vec3(1.), c, .40) + gloss(n, V, uL, .66, vec3(.05)) * lamp * 1.9 + rim * (uSky * 1.2 + uBeam * open * .16) * mix(vec3(1.), dye(c, .4), .8);
  o = pack(fresh((inner * glow * (.70 + .60 * f.b) + skin) * light)); }`;
/* The same stones, seen from the lamp: how much light each one takes away (less than nothing where it bundles it), and how far away it is */
const PASS_FS = `${HEAD}${GLASS}uniform vec4 uStoneA[8], uStoneB[8], uStoneC[8]; uniform vec3 uL; uniform mat4 uVP; in vec3 vPos, vN; in vec2 vUV; flat in int vK; layout(location=0) out vec4 o; layout(location=1) out vec4 away;
void main() { vec4 A = uStoneA[vK]; float R = A.w, n = sat(dot(normalize(vN), uL)); vec3 p = vPos - A.xyz, k = vec3(1., ${(1 / (0.84 * 0.84)).toFixed(4)}, 1.) / (R * R); float t = chord(p, -uL, k) / (2. * R);
  o = vec4(1. - dye(uStoneB[vK].rgb, .30 + t * .95) * (.12 + 3.1 * n * n * n * n) * uStoneB[vK].a, 1.) * uStoneC[vK].z; vec4 q = uVP * vec4(A.xyz, 1.); away = vec4((q.z * .5 + .5) * uStoneC[vK].z); }`;

/* ------------------------------------------------------------------------------------------------- the steel */
/* A frame leans to the right by the angle in uFrameB.zw (sine, cosine). uFrameA: x and z of its left end, how far its wires are apart, how long it is. uFrameB: the radius of a wire, how much light it gets */
const FRAME = `uniform vec4 uFrameA[${FRAMES}], uFrameB[${FRAMES}]; vec3 onFrame(int i, vec3 q) { vec2 t = uFrameB[i].zw; return vec3(uFrameA[i].x + q.x * t.y + q.z * t.x, q.y, uFrameA[i].y - q.x * t.x + q.z * t.y); }`;
const WIRE_VS = `${HEAD}${FRAME}layout(location=0) in vec2 aGrid; layout(location=1) in vec4 aWire; uniform mat4 uVP; uniform float uThick; out vec3 vPos, vN; out vec2 vAlong; flat out float vLight, vThin; flat out vec4 vAxis;
void main() {
  int i = int(aWire.x + .5); vec4 A = uFrameA[i], B = uFrameB[i]; float n = aWire.z, w = A.z, r = B.x, th = max(r, uThick); vec3 c, T; float s = sin(aGrid.y), k = cos(aGrid.y); bool cross_ = aWire.y < .5;
  if (cross_) { float y = mix(-${DEEP}, ${DEEP}, aGrid.x); c = vec3(n * w, y, 0.); T = vec3(0., 1., 0.); vAlong = vec2(y, n); }
  else { float x = aGrid.x * A.w; c = vec3(x, n * w - ${DEEP}, -1.8 * r); T = vec3(1., 0., 0.); vAlong = vec2(x, n + 40.); }
  vec3 S = cross_ ? vec3(1., 0., 0.) : vec3(0., 1., 0.), U = normalize(cross(S, T)), N = S * k + U * s; if (U.z < 0.) N = S * k - U * s;
  vec3 q = c + N * th; bool off = cross_ ? n * w > A.w + .004 : n * w > 2. * ${DEEP} + .004; vPos = onFrame(i, q); vN = onFrame(i, N) - onFrame(i, vec3(0.)); vLight = B.y; vThin = r / th; vAxis = vec4(normalize(onFrame(i, T) - onFrame(i, vec3(0.))), th); gl_Position = off || B.y <= 0. ? vec4(2., 2., 2., 1.) : uVP * vec4(vPos, 1.); }`;
const WIRE_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${COMMON}${STEEL}uniform sampler2D uFrost; in vec3 vPos, vN; in vec2 vAlong; flat in float vLight, vThin; flat in vec4 vAxis; out vec4 o;
void main() { vec4 f = texture(uFrost, vec2(vAlong.x * .9 + vAlong.y * .37, vAlong.y * .211)); o = pack(round_(vPos, normalize(vN), vAxis, vThin, .32 + .20 * f.a) * vLight * (.85 + 1.0 * f.b)); }`;
const ROD_VS = `${HEAD}layout(location=0) in vec4 aEnd; layout(location=1) in vec4 aFrom; layout(location=2) in vec4 aTo; uniform mat4 uVP; uniform float uThick; out vec3 vPos, vN; out vec2 vAlong; flat out float vLight, vThin; flat out vec4 vAxis;
void main() { vec3 d = normalize(aTo.xyz - aFrom.xyz), a = normalize(cross(d, abs(d.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))), b = cross(d, a); float r = max(aFrom.w, uThick); vThin = aFrom.w / r; vAxis = vec4(d, r); vec3 e = a * cos(aEnd.w) + b * sin(aEnd.w); vN = normalize(d * aEnd.y + e * aEnd.z);
  vPos = mix(aFrom.xyz, aTo.xyz, aEnd.x) + (d * aEnd.y + e * aEnd.z) * r; vAlong = vec2(dot(vPos, d), aFrom.y); vLight = aTo.w; gl_Position = vLight > 0. ? uVP * vec4(vPos, 1.) : vec4(2., 2., 2., 1.); }`;
const ROD_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${COMMON}${STEEL}uniform sampler2D uFrost; in vec3 vPos, vN; in vec2 vAlong; flat in float vLight, vThin; flat in vec4 vAxis; out vec4 o;
void main() { vec4 f = texture(uFrost, vec2(vAlong.x * .33 + vAlong.y, vAlong.y * .71 + vN.z * .02)); o = pack(round_(vPos, normalize(vN), vAxis, vThin, .34 + .20 * f.a) * vLight * (.90 + .70 * f.b)); }`;
/* aAt: the middle of the sheet, and how much light it gets. aHalf: its half sizes, and how it leans */
const SHEET_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aAt; layout(location=3) in vec4 aHalf; uniform mat4 uVP; out vec3 vPos, vN; out vec2 vAlong; flat out float vLight;
void main() { float s = sin(aHalf.w), c = cos(aHalf.w); vec3 q = aPos * aHalf.xyz; vPos = aAt.xyz + vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s); vN = vec3(aNormal.x * c + aNormal.z * s, aNormal.y, aNormal.z * c - aNormal.x * s); vAlong = q.xy + aAt.xz; vLight = aAt.w; gl_Position = vLight > 0. ? uVP * vec4(vPos, 1.) : vec4(2., 2., 2., 1.); }`;
const SHEET_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${COMMON}${STEEL}uniform sampler2D uSlate; in vec3 vPos, vN; in vec2 vAlong; flat in float vLight; out vec4 o;
void main() { vec4 f = texture(uSlate, vAlong * vec2(.10, .85)); vec3 N = normalize(normalize(vN) + vec3(0., f.y - .5, 0.) * .10); o = pack(steel(vPos, N, .25 + .14 * f.a, 1.) * vLight * (.75 + .5 * f.b)); }`;

/* ------------------------------------------------------------------------------------------------ the ground */
const GROUND_VS = `${HEAD}layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform float uFloor; out vec3 vPos; void main() { vPos = aPos + vec3(0., 0., uFloor); gl_Position = uVP * vec4(vPos, 1.); }`;
const GROUND_FS = `${HEAD}${PACK}${GLOSS}${SHADE}${COMMON}uniform sampler2D uSlate; uniform vec4 uPool, uReach; uniform float uWash, uFront; in vec3 vPos; out vec4 o;
/* On the slate, dim yellow light gets paler instead of greener, because a yellow stone has no green mirror image */
vec3 pale(vec3 c) { float yellow = smoothstep(.56, .84, c.r / max(c.g, 1e-4)) * (1. - smoothstep(.35, .85, c.b / max(c.g, 1e-4))); return fresh(mix(c, vec3(.80, .98, 1.12) * dot(c, vec3(.25, .65, .10)), yellow * (1. - smoothstep(.12, .60, c.g)))); }
/* Dark slate, a little damp. The light lies around the middle and fades to all sides, a longer way behind the stones than before them (uFront), so it never reaches the edge of the picture */
void main() {
  vec4 f = texture(uSlate, vPos.xy * .21), g = texture(uSlate, vPos.yx * .87 + .3); vec2 lean = f.xy - .5 + (g.xy - .5) * .6; vec3 N = normalize(vec3(lean, 2.2)), Nw = normalize(vec3(lean, 9.)), V = normalize(uEye - vPos); float damp = smoothstep(.25, .75, f.a);
  vec2 d = (vPos.xy - uPool.xy) / vec2(uPool.z, vPos.y > uPool.y ? uPool.w : uFront); float pool = max(0., exp(-dot(d, d)) * 1.008 - .008) * uWash;
  /* most of it lies in the dark. uReach: the part that the stones can light up (x from and to, y from and to) */
  bool close = vPos.x > uReach.x && vPos.x < uReach.y && vPos.y > uReach.z && vPos.y < uReach.w; if (pool <= 0. && !close) { o = vec4(0., 0., 0., 1.); return; }
  vec3 lit = pool > 0. ? uBeam * mix(.22, 1., bars(vPos)) * through(vPos) * pool : vec3(0.), base = vec3(.009, .013, .0185) * (.35 + .9 * f.b + .5 * g.b) * mix(1.15, .75, damp), Fr = fresnel(vec3(.045), sat(dot(Nw, V)));
  o = pack(pale(base * (lit * sat(dot(N, uL)) + uSky * pool * .8 + (close ? nearby(vPos, N) * 3. : vec3(0.))) + gloss(N, V, uL, .40 + .2 * f.a, vec3(.04)) * lit * .4 + (close ? mirror(vPos, reflect(-V, Nw), .10) * Fr * mix(.80, 1.28, damp) : vec3(0.)))); }`;
/* The steel, seen from the lamp: covered or not, and how far away */
const BARS_FS = `${HEAD}out vec4 o; void main() { o = vec4(1., gl_FragCoord.z, 0., 1.); }`;
