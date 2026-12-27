/* The light and the materials.

   The paper stands on its edge, so the room is almost flat: seen from above, the paper is a line. Because of that, all of the light can be computed without
   any noise. A few upright rectangles (the panels) follow the paper, and for each point we know exactly how much of the window they hide. Two small maps keep the result:
     strip  the light on the back of the paper, where one half can stand in front of the other. That's the shadow that runs through the paper while it's folded
     pool   the light on the table: the soft shadow, and the glow of the paper itself

   Paper doesn't swallow light, it scatters it. So n sheets let 1 / (1 + s n) of the light through and send the rest back (Kubelka and Munk). The front of a packet
   is therefore a mix of the light in front of it and the light behind it, and each fold makes it darker. */
"use strict";

/* ------------------------------------------------------------------ lights */
/* The same room at night and in the morning.
     key      the window, on the left behind the paper. window: half its width and height, as the tangent of an angle
     fill     a weak light from the front, so that the digits stay easy to read
     sky, ground, bounce    what comes from everywhere, from below, and from the table (behind and in front of the paper)
     through  how much each layer scatters, for red, green and blue: blue gets through more easily, so many layers look like ice
     felt, shine    how clearly the fibres show, and how much the ink of the marks shines by itself
     lamp     how much the light of the window gets weaker towards the rim (0 is not at all), and how far it reaches, as a part of the width of the picture
     table, shadow    the colour of the table, and what is left of it in the shadow
     gloss, rough, coat    how much the table reflects, how blurred, and in which colour. bloom: the soft halo that each lens has */
const dirOf = (az, el) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
const LOOKS = {
  dark: {
    key: dirOf(-138, 25), window: [0.24, 0.19], keyC: [2.50, 2.56, 2.66], fill: dirOf(-58, 34), fillC: [0.130, 0.212, 0.325], sky: [0.022, 0.040, 0.072], ground: [0.016, 0.030, 0.054],
    bounce: [[0.10, 0.15, 0.22], [0.03, 0.05, 0.08]], through: [1.18, 1.0, 0.88], white: [0.93, 0.955, 0.985], lamp: [1, 0.40], table: [0.014, 0.043, 0.082], shadow: [0, 0, 0], shade: [0, 0, 0],
    gloss: 0.6, rough: 0.12, coat: [0.72, 0.90, 1.12], sheen: 0.10, bloom: 0.07, ink: [0.0035, 0.006, 0.013], glow: 1.0, felt: 1.05, shine: 0.34,
  },
  light: {
    key: dirOf(-138, 25), window: [0.24, 0.19], keyC: [1.24, 1.23, 1.22], fill: dirOf(-58, 34), fillC: [0.46, 0.50, 0.55], sky: [0.44, 0.50, 0.59], ground: [0.30, 0.36, 0.45],
    bounce: [[0.26, 0.28, 0.31], [0.10, 0.13, 0.18]], through: [1.32, 1.18, 1.06], white: [0.95, 0.968, 0.988], lamp: [0.45, 0.55], table: [1, 1, 1], shadow: [0.55, 0.66, 0.80], shade: [0.65, 0.765, 0.865],
    gloss: 0.3, rough: 0.14, coat: [0.92, 0.98, 1.04], sheen: 0.0, bloom: 0.03, ink: [0.0035, 0.0065, 0.015], glow: 0.30, felt: 1.25, shine: 0,
  },
};

/* ------------------------------------------------------------ shared pieces */
const PAPER = `
const float CREASE = ${CREASE}, THICK = ${THICK};
uniform float uGap, uHigh;
uniform sampler2D uProfile; // for each point of the strip: row 0 a, b, direction, x on the front. row 1 place on the strip, layer, up, place for the fibres. row 2 the front curve
uniform vec4 uFold;         // where the fold is, its side, layers of the packet
uniform vec2 uRange;        // where the packet starts on the strip, and how long it is
`;
const LIGHT = `
uniform vec3 uKey, uKeyC, uFill, uFillC, uSky, uGround, uBounceF, uBounceB, uThrough; uniform vec2 uWindow; uniform vec4 uLamp; uniform float uFillAt;
/* The light comes from one place behind the paper, so it gets weaker towards the ends, like at every lamp, and also a little bluer. uLamp: the middle, 1 / reach, and how much of it we want */
vec3 lamp(vec2 at) { vec2 d = (at - uLamp.xy) * uLamp.z; float q = 1. + dot(d, d); return mix(vec3(1), pow(vec3(q), vec3(-1.85, -1.5, -1.2)), uLamp.w); }
float softcos(float c, float w) { return c > w ? c : c < -w ? 0. : (c + w) * (c + w) / (4. * w); }  // the window is wide, so its light fades out softly around an edge
vec3 keyE(vec3 n) { return uKeyC * softcos(dot(n, uKey), .24); }
vec3 fillE(vec3 n) { float d = .5 + .5 * dot(n, uFill); return uFillC * d * d; }
float side(float a) { return mix(1.45, .36, smoothstep(-.36, .40, (a - uLamp.x) * uLamp.z * uFillAt)); }     // the weak light stands on the left, so the right part gets less of it
/* From everywhere, and from the table: it's bright, so the lower part of the paper gets more light. high: over the table */
vec3 airE(vec3 n, float high) { return mix(uGround, uSky, .5 + .5 * n.y) + mix(uBounceB, uBounceF, .5 + .5 * n.z) * (1. - high / sqrt(high * high + 1.6)); }
`;
/* Panels: A and B are the two ends of a rectangle that stands upright, relative to the point that is lit. x goes across the direction to the light, y towards it. */
const PANELS = `
bool ahead(inout vec2 A, inout vec2 B) { const float e = 1e-3; if (A.y < e && B.y < e) return false; if (A.y < e) A = mix(A, B, (e - A.y) / (B.y - A.y)); else if (B.y < e) B = mix(B, A, (e - B.y) / (A.y - B.y)); return true; }
float reach(vec2 A, vec2 B, float x) { float d = (B.x - A.x) - x * (B.y - A.y); return abs(A.y * B.x - A.x * B.y) / max(abs(d), 1e-5) * sqrt(1. + x * x); } // the distance to the panel in the direction (x, 1)
/* How much of the window do the panels hide? The window is cut into 8 upright stripes, and we add up for each stripe which part of it is hidden. So two panels side by side
   hide both of their parts, and two of them behind each other aren't counted twice. h: from which height to which one the panel goes, slope: how high the window stands,
   win: half its width and height */
vec4 half4(vec4 x) { return smoothstep(-1., 1., x); }
const vec4 STRIPES = vec4(-.875, -.625, -.375, -.125), SHARE = vec4(.04297, .11328, .16016, .18359);
struct Shade { vec4 a, b; };
void hide(inout Shade s, vec2 A, vec2 B, vec2 h, float slope, vec2 win) {
  if (!ahead(A, B)) return; float a = A.x / A.y / win.x, b = B.x / B.y / win.x, lo = min(a, b), hi = max(a, b); if (lo > 1. || hi < -1.) return;
  float far = abs(A.y * B.x - A.x * B.y); vec2 d = B - A;
  for (int i = 0; i < 2; i++) {
    vec4 at = i == 0 ? STRIPES : -STRIPES, part = clamp((min(vec4(hi), at + .125) - max(vec4(lo), at - .125)) * 4., 0., 1.), x = at * win.x, near = max(abs(d.x - x * d.y), 1e-5) / (far * sqrt(1. + x * x));
    vec4 q = part * (half4((h.y * near - slope) / win.y) - half4((h.x * near - slope) / win.y)); if (i == 0) s.a += q; else s.b += q;
  }
}
float hidden(Shade s) { return dot(min(s.a, 1.), SHARE) + dot(min(s.b, 1.), SHARE); }
vec2 seenFrom(vec2 A, vec2 dir) { return vec2(A.x * dir.y - A.y * dir.x, dot(A, dir)); }    // across the direction to the light, and towards it
/* The part of all the light on an upright surface that comes from a panel (its form factor). Here y is the normal of the surface. */
float up1(float t) { return (atan(t) + t / (1. + t * t)) / PI; }
float seen(vec2 A, vec2 B, vec2 h) {
  if (!ahead(A, B)) return 0.; vec2 p = normalize(A), q = normalize(B), m = p + q; float r = reach(A, B, m.x / max(m.y, 1e-4)); return .5 * abs(q.x - p.x) * (up1(h.y / r) - up1(h.x / r));
}
/* The same for a point on the table. */
float seenFlat(vec2 A, vec2 B, vec2 h) {
  float w = abs(atan(A.x * B.y - A.y * B.x, dot(A, B))); vec2 m = normalize(A) + normalize(B); float l = dot(m, m); if (l < 1e-6) return .5; m /= sqrt(l); vec2 a = vec2(A.x * m.y - A.y * m.x, dot(A, m)), b = vec2(B.x * m.y - B.y * m.x, dot(B, m));
  float r = reach(a, b, 0.), s1 = h.y * h.y / (h.y * h.y + r * r), s0 = h.x * h.x / (h.x * h.x + r * r); return w / (2. * PI) * (s1 - s0);
}`;
/* From a place on the strip to its number in the list of points, which are close together at the creases */
const INDEX = `float indexOf(float x) { float c = min(floor(x), ${CELLS - 1}.), f = x - c; return c * ${PER}. + (f < CREASE ? f / CREASE * ${ZONE}. : f < 1. - CREASE ? ${ZONE}. + (f - CREASE) / (1. - 2. * CREASE) * ${INNER}. : ${ZONE + INNER}. + (f - 1. + CREASE) / CREASE * ${ZONE}.); }
vec3 frontAt(float x) { float i = indexOf(x), k = floor(i); return mix(texelFetch(uProfile, ivec2(int(k), 2), 0).xyz, texelFetch(uProfile, ivec2(min(int(k) + 1, ${COUNT - 1}), 2), 0).xyz, i - k); }`;

/* ------------------------------------------------------- the light in the paper */
/* x: the place on the packet, y: the height. For the back of the packet, out0 is how much of the window, of the fill light and of the air gets there, out1 the light that
   comes from the other half. out2 and out3 are the light that both sides send out. The other half also gets light from here, so this pass runs more than once. */
const STRIP_FS = `${HEAD}${PAPER}${LIGHT}${PANELS}${INDEX}
uniform vec4 uPan[16], uPanX[4]; uniform float uCount; uniform vec2 uKey2, uFill2, uSlope, uUp, uPanL; // uPanL: how long a panel of each half is
 uniform mat3 uAxes; uniform sampler2D uOld; // uUp: how the height over the table follows from a and v
in vec2 vUV; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3;
void main() {
  float x = uRange.x + vUV.x * uRange.y, v = vUV.y * uHigh; vec3 q = frontAt(x); vec2 n = vec2(-sin(q.z), cos(q.z)), p = q.xy - n * (uFold.z - 1.) * uGap; float mine = step(0., uFold.y * (x - uFold.x));
  vec3 N = n.x * uAxes[0] + n.y * uAxes[1], from = vec3(0); Shade key, fill; key.a = key.b = fill.a = fill.b = vec4(0); float all = 0.; vec2 h = vec2(-v, uHigh - v), t = vec2(n.y, -n.x);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uCount) break; vec4 P = uPan[i]; float px = uPanX[i >> 2][i & 3]; bool same = abs(step(0., uFold.y * (px - uFold.x)) - mine) < .5; if (same && abs(px - x) < 1.55 * (mine > .5 ? uPanL.y : uPanL.x)) continue;   // not the panel of this point, and not its neighbours
    vec2 A = P.xy - p, B = P.zw - p;
    hide(key, seenFrom(A, uKey2), seenFrom(B, uKey2), h, uSlope.x, uWindow); hide(fill, seenFrom(A, uFill2), seenFrom(B, uFill2), h, uSlope.y, vec2(.8, .7));
    float f = seen(vec2(dot(A, t), -dot(A, n)), vec2(dot(B, t), -dot(B, n)), h); all += f; from += f * texture(uOld, vec2((px - uRange.x) / uRange.y, vUV.y)).rgb;
  }
  float high = max(0., uUp.x + uUp.y * q.x + (uUp.y == 0. ? v : 0.)); vec3 l = lamp(q.xy); o0 = vec4(1. - hidden(key), 1. - hidden(fill), 1. - min(all, 1.), 1.); o1 = vec4(from, 1.);
  vec3 s = uThrough * uFold.z, front = keyE(N) * l + fillE(N) + airE(N, high), back = keyE(-N) * l * o0.x + fillE(-N) * o0.y + airE(-N, high) * o0.z + from;
  o2 = vec4((s * back + front) / (1. + s), 1.); o3 = vec4((s * front + back) / (1. + s), 1.);
}`;

/* Inside of a packet the light also spreads to the side, about as far as the packet is thick. So a shadow on the back gets softer on its way through the layers. */
const SPREAD_FS = `${HEAD}uniform sampler2D uA, uB; uniform vec2 uStep; in vec2 vUV; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
void main() { o0 = o1 = vec4(0); float all = 0.; for (int y = -2; y <= 2; y++) for (int x = -5; x <= 5; x++) { float w = exp(-.5 * (float(x * x) / 5. + float(y * y) / 1.2)); vec2 at = vUV + vec2(x, y) * uStep; o0 += texture(uA, at) * w; o1 += texture(uB, at) * w; all += w; } o0 /= all; o1 /= all; }`;

/* ------------------------------------------------------- the light on the table */
/* Right behind the paper the table is in the sun, and right in front of it in the shadow. We never see the first place, because the paper stands before it, but a pixel at the
   edge of the paper would mix both. So a point there takes the light of the side that we see. band: how close it has to be */
const NEAR = `uniform vec4 uPan[16], uPanH[16], uPanX[4]; uniform float uCount;
vec2 inFront(vec2 p, float band) {
  float best = band; vec2 move = vec2(0);
  for (int i = 0; i < 16; i++) { if (float(i) >= uCount) break; if (uPanH[i].x > .05) continue; vec2 a = uPan[i].xy, d = uPan[i].zw - a; float l = length(d); d /= max(l, 1e-4); vec2 n = vec2(-d.y, d.x); n *= n.y < 0. ? -1. : 1.; float s = dot(p - a, d), k = dot(p - a, n); if (s > -.02 && s < l + .02 && k < .012 && k > -band && abs(k) < best) { best = abs(k); move = n * (.012 - k); } }
  return p + move;
}`;
const POOL_FS = `${HEAD}${LIGHT}${PANELS}${NEAR}
uniform vec4 uRect; uniform float uGlow; uniform vec2 uRange; uniform sampler2D uInner, uOuter; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = inFront(uRect.xy + uRect.zw * vUV, 2.5 * uRect.z / 256.); float all = 0.; vec3 glow = vec3(0), up = vec3(0, 1, 0);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uCount) break; vec2 A = uPan[i].xy - p, B = uPan[i].zw - p, at = vec2((uPanX[i >> 2][i & 3] - uRange.x) / uRange.y, .4); float f = seenFlat(A, B, uPanH[i].xy); all += f;
    bool outside = (A.x * B.y - A.y * B.x) * uPanH[i].w > 0.; glow += f * (outside ? texture(uOuter, at).rgb : texture(uInner, at).rgb);
  }
  o = vec4((fillE(up) + airE(up, 9.)) * (1. - min(all, 1.) * .9) + glow * uGlow, 1.);
}`;

/* ----------------------------------------------------------------- the paper */
/* Each point of the strip has 8 corners: two for the side with the digits, two for the empty side, and two for each cut edge. */
const PAPER_VS = `${HEAD}${PAPER}
uniform vec4 uEye, uLens; uniform vec3 uRight, uFwd, uOrigin; uniform mat3 uAxes; uniform float uMirror; uniform vec2 uSize, uShake;
out vec3 vPos; out vec4 vAt; out vec3 vWhere; flat out ivec2 vFace; out float vDir;
/* The camera has a shifted lens, like the one for pictures of buildings: upright edges stay upright, and the digits aren't distorted. */
vec4 project(vec3 p) { vec3 d = p - uEye.xyz; float z = dot(d, uFwd); vec2 s = vec2(uLens.x + uLens.z * dot(d, uRight) / z, uLens.y - uLens.z * d.y / z) + uShake; vec2 c = vec2(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2.); float n = uEye.w * .2, f = uEye.w * 6.; return vec4(c * z, (z * (f + n) - 2. * f * n) / (f - n), z); }
void main() {
  int i = gl_VertexID >> 3, f = (gl_VertexID >> 1) & 3, q = gl_VertexID & 1; vec4 A = texelFetch(uProfile, ivec2(i, 0), 0), B = texelFetch(uProfile, ivec2(i, 1), 0);
  vec2 n = vec2(-sin(A.z), cos(A.z)); float side = f == 0 ? 1. : f == 1 ? -1. : 1. - 2. * float(q), v = f == 2 ? uHigh : f == 3 ? 0. : float(q) * uHigh; vec2 p = A.xy + n * side * THICK * .5;
  vPos = uOrigin + uAxes * vec3(p, v); vAt = vec4(B.x, v, A.w, side); vWhere = vec3(B.y, B.z, B.w); vFace = ivec2(f, i); vDir = A.z; vec3 w = vPos; if (uMirror > 0.) w.y = w.y < .01 ? uMirror : -w.y;      // the mirrored paper goes on a little behind the line where the paper stands, so there's no gap
  gl_Position = project(w);
}`;
const PAPER_FS = `${HEAD}${PAPER}${LIGHT}
uniform sampler2D uStrip0, uStrip1, uPulp, uDigits, uBrush; uniform vec3 uWhite, uInk, uCur, uOk; uniform vec4 uMark[16], uText; uniform float uMirror, uFelt, uCreases[17]; uniform vec2 uRing; uniform float uTall, uShine; uniform mat3 uAxes; uniform vec2 uUp;
in vec3 vPos; in vec4 vAt; in vec3 vWhere; flat in ivec2 vFace; in float vDir; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
/* Ink on paper: how much of it lies at a place of the cell. The brush goes round while wet grows from 0 to 1, and afterwards the ink creeps into the fibres a little. */
float inkOf(vec2 at, vec2 ax, vec2 ay, float wet, float full, vec4 pulp) {
  if (full <= 0.) return 0.; vec2 uv = at * uRing + .5, b = textureGrad(uBrush, uv, ax * uRing, ay * uRing).rg; float soft = textureLod(uBrush, uv, 3.2).r, when = b.y, here = smoothstep(when - .02, when + .05, wet * 1.12), later = smoothstep(when + .05, when + .45, wet * 1.5);
  return full * (b.x * here * mix(.72, 1.12, pulp.x) + .30 * later * soft * smoothstep(.25, .75, pulp.x + pulp.w * .3 + (soft - .5) * .8));
}
void main() {
  float s = vAt.x, v = vAt.y, x = vAt.z; int cell = clamp(int(s), 0, 15); vec2 n2 = vec2(-sin(vDir), cos(vDir)); bool cutEdge = vFace.x > 1; float digitSide = vFace.x == 0 ? 1. : -1.;
  vec4 pulp = texture(uPulp, vec2(vWhere.z, v) / vec2(${TILE}.)); vec2 on = vec2((x - uRange.x) / uRange.y, v / uHigh); vec4 S0 = texture(uStrip0, on), S1 = texture(uStrip1, on);
  float high = max(0., uUp.x + uUp.y * x + (uUp.y == 0. ? v : 0.));
  /* The number of this cell. at: the place in the cell as we read it. d: the distance to the outline of the digits, in letter heights, and slope: in which direction it grows */
  float mid = s - float(cell) - .5; vec2 at = uText.w > .5 ? vec2(v - uHigh * .5, -mid) : vec2(mid, v - uHigh * .5), box = at / (uText.x * uText.yz), uv = (vec2(cell % 4, cell / 4) + vec2(box.x, -box.y) + .5) / 4.;
  vec2 inside = clamp(box, -.485, .485); uv = (vec2(cell % 4, cell / 4) + vec2(inside.x, -inside.y) + .5) / 4.; float d = textureLod(uDigits, uv, 0.).r - length((box - inside) * uText.yz); vec2 e = vec2(dFdx(d), dFdy(d)), sv = vec2(dFdx(s), dFdx(v)), tv = vec2(dFdy(s), dFdy(v)), ax = uText.w > .5 ? vec2(sv.y, -sv.x) : sv, ay = uText.w > .5 ? vec2(tv.y, -tv.x) : tv; // at jumps from cell to cell, but s and v don't
  float aa = clamp(length(e) * .75, 1e-4, .09), det = ax.x * ay.y - ax.y * ay.x;
  float print = smoothstep(-aa, aa, d) * (vFace.x == 0 ? 1. : 0.); vec2 slope = abs(det) < 1e-9 || vFace.x != 0 ? vec2(0) : vec2(e.x * ay.y - e.y * ax.y, e.y * ax.x - e.x * ay.x) / det * uText.x; slope /= max(length(slope), 1.);
  vec2 press = slope * exp(-d * d / (.021 * .021)) * .42;      // the print has pressed the digits into the paper, so their edges catch the light
  /* A crease is a fine ridge: its two sides look a little to the left and to the right. */
  float j = clamp(floor(s + .5), 1., 15.), q = (s - j) / .013, ridge = uCreases[int(j)] * q * exp(-.5 * q * q);
  float a = vDir + ridge * .55; vec2 n = vec2(-sin(a), cos(a)) * digitSide; vec3 along = uAxes[0] * cos(vDir) + uAxes[1] * sin(vDir), rough = ((pulp.y - .5) * along + (pulp.z - .5) * uAxes[2]) * .55;
  rough += uText.w > .5 ? press.x * uAxes[2] - press.y * along : press.x * along + press.y * uAxes[2];
  vec3 N = normalize(n.x * uAxes[0] + n.y * uAxes[1] + rough), M = -(n2.x * uAxes[0] + n2.y * uAxes[1]) * digitSide; // N: this side. M: the other side
  bool front = digitSide * vWhere.y > 0.; vec3 l = uText.w > .5 ? lamp(vec2(x, 0.)) : lamp(vPos.xz); // front: does this side look to the front of the packet?
  float weak = side(uText.w > .5 ? vPos.x + uLamp.x : vPos.x); weak *= .72 + .5 * high / uTall; vec3 mine = front ? keyE(N) * l + fillE(N) * weak + airE(N, high) : keyE(N) * l * S0.x + fillE(N) * S0.y * weak + airE(N, high) * S0.z + S1.rgb;
  vec3 other = front ? keyE(M) * l * S0.x + fillE(M) * S0.y + airE(M, high) * S0.z + S1.rgb : keyE(M) * l + fillE(M) + airE(M, high);
  /* One sheet is full of clouds and fibres in the light from behind. Many sheets together look more even. */
  float thick = uFold.z * exp((pulp.x - .5) * uFelt * 2. / sqrt(uFold.z)); vec3 k = uThrough * thick, c = uWhite * (k * mine + other) / (1. + k);
  /* The marks. Ink takes light away (Beer and Lambert), so with much ink we get its colour, and with little ink a pale tint of it. */
  vec4 mark = uMark[cell]; if (vFace.x < 2 && mark.y + mark.w > 0.) {
    float a = inkOf(at, ax, ay, mark.x, mark.y, pulp), b = inkOf(at, ax, ay, mark.z, mark.w, pulp); c = c * pow(uCur, vec3(a)) * pow(uOk, vec3(b)) + (uCur * a * a + uOk * b * b) * uShine;      // at night the ink also shines a little by itself, or nobody would see it on many layers
  }
  c = mix(c, uInk * (.4 + 2. * mine + .6 * other), print);
  /* Between two sheets it's dark. */
  float deep = front ? vWhere.x : uFold.z - 1. - vWhere.x; if (deep > .5) c *= .30;
  if (cutEdge) { vec3 up = uAxes[2] * (vFace.x == 2 ? 1. : -1.); float sheet = fract(sin(vWhere.x * 12.9898 + 4.1) * 437.585), w = min(abs(vAt.w), 1.), line = mix(1. - .55 * w * w * w * w, .89, sat(fwidth(vAt.w) - .4)); // far away a sheet is thinner than a pixel
    c = uWhite * (keyE(up) * l * .9 + fillE(up) + airE(up, high) + .22 * c) * mix(.86, 1.06, pulp.x) * line * mix(.74, 1., sheet); }
  o = vec4(c, 1.); o1 = vec4(vPos.y, 0., 0., 1.);
}`;

/* ------------------------------------------------------------------- the mirror */
/* The picture of the paper in the table. It's sharp where the paper stands and gets softer with the height, so each point spreads its light as far as its own height says.
   Once upwards and once to the side: the table is almost flat for us, so the blur is longer upwards. */
const MIRROR_FS = `${HEAD}uniform sampler2D uTex, uTall; uniform vec2 uStep; uniform float uSpread, uFine; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o1;
void main() { vec4 sum = vec4(0); float tall = 0.; for (int i = -7; i <= 7; i++) { vec2 uv = vUV + uStep * float(i); float h = texture(uTall, uv).r / max(texture(uTex, uv).a, .02), r = max(h * uSpread, .35), w = exp(-.5 * float(i * i) / (r * r)) / max(1., r * 2.5066); sum += textureLod(uTex, uv, uFine * sat(r - .4)) * w; tall += h * w * step(.01, h); } o = sum; o1 = vec4(tall, 0., 0., 1.); }`;

/* ------------------------------------------------------------------- the table */
/* Everything on the table is soft, so it's drawn with fewer pixels than the paper. */
const TABLE_FS = `${HEAD}${LIGHT}${PANELS}${NEAR}
uniform sampler2D uMirrorT, uPool; uniform vec4 uEye, uLens, uRect; uniform vec2 uKey2; uniform float uShut, uSlope1; uniform vec3 uRight, uFwd, uTable, uShadow, uShade, uCoat, uPageIn; uniform vec2 uSize, uView, uTop; uniform float uDark;
in vec2 vUV; out vec4 o;
float sun(vec2 p) {
  Shade s[2]; s[0].a = s[0].b = s[1].a = s[1].b = vec4(0);
  for (int i = 0; i < 16; i++) { if (float(i) >= uCount) break; vec2 A = seenFrom(uPan[i].xy - p, uKey2), B = seenFrom(uPan[i].zw - p, uKey2); if (uPanH[i].z > .5) hide(s[1], A, B, uPanH[i].xy, uSlope1, uWindow); else hide(s[0], A, B, uPanH[i].xy, uSlope1, uWindow); }
  /* While the strip is open, its halves hide different parts of a stripe, and when it's closed they hide the same part. */
  s[0].a = mix(min(s[0].a + s[1].a, 1.), max(s[0].a, s[1].a), uShut); s[0].b = mix(min(s[0].b + s[1].b, 1.), max(s[0].b, s[1].b), uShut); return 1. - hidden(s[0]);
}
void main() {
  vec2 px = vec2(vUV.x, 1. - vUV.y) * uSize; vec3 ray = uFwd + uRight * (px.x - uLens.x) / uLens.z + vec3(0, (uLens.y - px.y) / uLens.z, 0), up = vec3(0, 1, 0); if (ray.y > -1e-4) { o = vec4(uPageIn, 1.); return; }
  vec3 p = uEye.xyz - ray * uEye.y / ray.y, V = -normalize(ray), key = uKeyC * uKey.y * lamp(p.xz), table; vec4 pool = texture(uPool, (p.xz - uRect.xy) / uRect.zw), m = texture(uMirrorT, vUV); pool.a = sun(inFront(p.xz, 2.2 * uEye.w / uLens.z / max(-ray.y, .2))); float fres = (.04 + .96 * pow(1. - V.y, 5.)) * uTop.y;
  /* near: 1 in the middle of the picture. rim: 0 at its border, where the table has to be the page. */
  vec2 q = (px - uView) / uSize * vec2(2.4, 2.7); float near = exp(-dot(q, q)); vec2 r = min(vUV, 1. - vUV); float rim = smoothstep(0., .17, r.x) * smoothstep(0., .13, r.y);
  if (uDark > .5) {
    /* At night there is only the light that the lamp and the paper throw on it. The window itself is also there, very blurred. */
    vec3 H = normalize(uKey + V); float a2 = .035, d = H.y * H.y * (a2 - 1.) + 1., D = a2 / (PI * d * d), F = .04 + .96 * pow(1. - max(dot(H, V), 0.), 5.);
    table = uPageIn + (uTable * (pool.rgb + key * pool.a) + key * D * F * uTop.x * pool.a) * near * rim; m *= near;
  } else {
    /* By day the table is the page itself: its colour in the light is exactly the one around the picture, and only the shadows and the glow of the paper lie on it. */
    vec3 base = fillE(up) + airE(up, 9.), part = (pool.rgb - base) / (base + keyE(up)); table = uPageIn * mix(vec3(1), mix(vec3(1), uShade, near) * (mix(uShadow, vec3(1), pool.a) + part), rim); m *= rim;
  }
  o = vec4(table * (1. - m.a * fres) + m.rgb * uCoat * fres, 1.);
}`;

/* ------------------------------------------------------------------ all together */
const LAST_VS = `${HEAD}${FILM.replace("gl_FragCoord.xy", "vec2(0)")}uniform vec3 uPage, uPageIn; out vec2 vUV; flat out vec3 vShift;
/* film() moves dark colours a little towards its own navy blue. The table has to end exactly in the colour of the page, so we add what's missing. */
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); vShift = srgb(uPage) - film(uPageIn) + (grain(vec2(0)) - .5) / 220.; }`;
const LAST_FS = `${HEAD}${FILM}flat in vec3 vShift; uniform sampler2D uPaper, uGround, uHalo; uniform vec3 uPage; uniform vec2 uSize; uniform float uRim, uBloom; in vec2 vUV; out vec4 o;
void main() { vec4 P = texture(uPaper, vUV); vec3 c = texture(uGround, vUV).rgb * (1. - P.a) + P.rgb; c = c * (1. - uBloom * .5) + texture(uHalo, vUV).rgb * uBloom; o = vec4(intoPage(film(c) + vShift, vUV, uSize, uPage, uRim), 1.); }`;
/* The halo: the paper in four smaller sizes, and then together again from the smallest one */
const JOIN_FS = `${HEAD}uniform sampler2D uTex, uMore; uniform float uShare; uniform vec2 uStep; in vec2 vUV; out vec4 o;
void main() { vec4 c = vec4(0); for (int i = 0; i < 4; i++) c += texture(uMore, vUV + (vec2(i & 1, i >> 1) - .5) * uStep) * .25; o = mix(texture(uTex, vUV), c, uShare); }`;
const DOWN_FS = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUV; out vec4 o;
void main() { vec4 c = texture(uTex, vUV) * 4.; for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2. - 1.; c += texture(uTex, vUV + d * uStep * 1.5) * 2.; } o = c / 12.; }`;
