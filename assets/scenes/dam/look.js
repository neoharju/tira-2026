/* A dam at night, cut open along the plane y = 0, so that we look into the lake from the side. The rock, the dam and the sky never move: they're worked out once, with soft shadows, and kept as a picture
   with the place of every pixel. In each picture, only the water is new: the lake and the river are flat bodies, and the three streams follow the path of falling water. */
"use strict";
const SHAPE = `
const float XL = -5.3, XD = 2.2, TOP = 3.35, BED = -3.3; float face(float z) { return 3.05 + (TOP - z) * .27; }      // the slope of the dam towards the valley
const float PIPE = -2.62, PIPER = .27;`;
const LAND_FS = `${HEAD}${NOISE}${SHAPE}uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage; uniform vec2 uSize; in vec3 vRay; in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 oP;
float boxy(vec2 p, vec2 c, vec2 s, float r) { vec2 q = abs(p - c) - s + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float rough(vec3 p) { return fbm(p.xz * .9 + p.y * .7) * .6 + fbm(p.xy * 1.1 + p.z * .8 + 7.) * .6; }
float dam(vec3 p) { float d = max(max(XD - p.x, (p.x - face(p.z)) * .966), max(p.z - TOP, BED - .6 - p.z)); d = min(d, boxy(p.xz, vec2(2.62, TOP + .04), vec2(.56, .09), .03)); float road = boxy(p.xz, vec2(2.12, TOP + .22), vec2(.045, .16), .02); d = min(d, road); d = min(d, boxy(p.xz, vec2(3.12, TOP + .22), vec2(.045, .16), .02));
  return max(d, -(length(vec2(p.y, p.z - PIPE)) - PIPER)); }
float rock(vec3 p) {
  float n = rough(p), cliff = p.x - (XL + .55 * (n - .6) + .10 * (p.z - 1.) + .35 * max(p.y - 3., 0.) * .4); float left = max(cliff, p.z - 3.12 - .10 * (n - .5) - .12 * max(p.y - 1.2, 0.) * n);
  float ground = p.z - BED - .10 * (n - .5) - .22 * max(p.y - 6. + n, 0.); float back = (8.2 - p.y - 1.6 * n + p.z * .55) * .8; float down = p.z - (BED - .35) - .12 * n - .45 * max(p.y - 1.5 - .4 * n, 0.) * step(XD, p.x); return min(min(left, max(ground, p.x - 3.)), min(max(down, 2.8 - p.x), max(back, p.z - 2.1 - 1.2 * n))); }
vec2 world(vec3 p) { float a = rock(p), b = dam(p); vec2 r = a < b ? vec2(a, 1.) : vec2(b, 2.); r.x = max(r.x, -p.y); return r; }
vec3 slope(vec3 p) { vec2 e = vec2(.006, 0.); return normalize(vec3(world(p + e.xyy).x - world(p - e.xyy).x, world(p + e.yxy).x - world(p - e.yxy).x, world(p + e.yyx).x - world(p - e.yyx).x)); }
float shadow(vec3 p, vec3 L) { float s = 1., t = .05; for (int i = 0; i < 44; i++) { float d = world(p + L * t).x; s = min(s, 9. * d / t); t += clamp(d, .04, .5); if (s < .01 || t > 14.) break; } return smoothstep(0., 1., sat(s)); }
float open_(vec3 p, vec3 N) { float a = 0.; for (int i = 1; i < 6; i++) { float h = .10 * float(i * i) * .6; a += (h - world(p + N * h).x) / float(i * i); } return sat(1. - .55 * a); }
vec3 sky(vec3 d) {
  float h = d.z; vec3 c = mix(vec3(.0085, .0230, .0460), uPage * .55, smoothstep(-.02, .32, h)); vec2 g = d.xz / d.y * 60.; vec2 id = floor(g), r = hash2(id); float s = length(fract(g) - .2 - .6 * r); c += vec3(.5, .7, .9) * smoothstep(.10, .0, s) * step(.94, r.x) * r.y * .8 * smoothstep(.02, .14, h);
  for (int i = 0; i < 3; i++) { float k = float(i), x = d.x / d.y * (5. - k) + k * 9., m = .115 - .040 * k + .085 * (fbm(vec2(x * 1.4, k)) - .5) * 2.; c = mix(c, mix(vec3(.0055, .0150, .0290), vec3(.0020, .0060, .0120), k * .5) * (1. + .9 * smoothstep(m - .10, m, h)), smoothstep(m + .002, m - .002, h)); } return c; }
void main() {
  vec3 d = normalize(vRay), p; float t = (0. - uEye.y) / d.y, tp = t; vec2 w = vec2(1.); bool hit = false; for (int i = 0; i < 150; i++) { p = uEye + d * t; w = world(p); if (w.x < .0016) { hit = true; break; } t += w.x * .72; if (t > 60.) break; }
  if (!hit) { o = vec4(sky(d), 1.); oP = vec4(uEye + d * 80., 0.); return; }
  bool cut = p.y < .004; vec3 N = cut ? vec3(0., -1., 0.) : slope(p); float n = rough(p * 2.2), fine = fbm(p.xz * 6. + p.y * 3.);
  vec3 stone = mix(vec3(.030, .046, .062), vec3(.060, .082, .098), n) * (.7 + .5 * fine), wall = vec3(.150, .180, .205) * (.82 + .25 * fine) * (1. - .10 * smoothstep(.02, .0, abs(fract(p.z * 1.6) - .5) - .47 + .02)), base = w.y > 1.5 ? wall : stone;
  if (cut) { float layers = fbm(vec2(p.x * .5 + n, p.z * 2.4 + n * 1.5)); base = w.y > 1.5 ? vec3(.052, .068, .084) * (.80 + .35 * step(.58, noise(p.xz * 13.)) + .2 * fine) : mix(vec3(.0125, .0215, .0320), vec3(.0270, .0410, .0540), layers) * (.75 + .5 * fine); }
  vec3 L = uMoonDir; float s = cut ? 1. : shadow(p + N * .02, L), a = cut ? 1. : open_(p, N), nl = sat(dot(N, L)); vec3 c = base * (uMoon * nl * s + uSky * (.55 + .45 * N.z) * a * 1.3); if (cut) c = base * (uMoon * .30 + uSky);
  for (int i = 0; i < 5; i++) { vec3 q = vec3(2.62, .35 + 1.75 * float(i), TOP + .74) - p; float r = dot(q, q); c += base * vec3(1., .78, .42) * (cut ? .10 : sat(dot(N, normalize(q)))) * 1.5 / (r + .10); }
  float edge = cut ? 1. - smoothstep(0., .05, -rock(vec3(p.x, .02, p.z)) * step(w.y, 1.5) + step(1.5, w.y) * -dam(vec3(p.x, .02, p.z))) : 0.; c += (w.y > 1.5 ? vec3(.10, .15, .19) : vec3(.035, .065, .090)) * edge;
  c = mix(c, vec3(.0070, .0190, .0370), 1. - exp(-max(p.y - 1., 0.) * .075)); o = vec4(c, 1.); oP = vec4(p, cut ? 1. : .5);
}`;
/* The lamps on the dam */
const LAMPS_FS = `${HEAD}${SHAPE}uniform vec3 uEye; in vec3 vRay; out vec4 o; void main() { vec3 d = normalize(vRay); float s = 0.; for (int i = 0; i < 5; i++) { vec3 q = vec3(2.62, .35 + 1.75 * float(i), TOP + .74) - uEye; float t = dot(q, d); vec3 e = q - d * t; float r = dot(e, e); s += .0022 / (r + .0009) * .30; } o = vec4(vec3(1., .80, .46) * s, 1.); }`;

const WATER_FS = `${HEAD}${DICE}${SHAPE}uniform sampler2D uLand, uPlace; uniform vec3 uEye, uMoonDir, uMoon, uSky, uPage, uGood, uBad, uLost; uniform float uTime, uLevel, uLeft, uIn, uOut, uOver, uSlot, uSlotOn, uDeep, uFloor, uLine, uStripe, uAim, uAimOn; uniform vec2 uLate; in vec3 vRay; in vec2 vUV; out vec4 o;
/* the number of the water at height z, and if it's too late for it */
float number(float z) { return uLeft + max(z - uFloor, 0.) / uDeep * 1000.; }
float isLate(float n) { return uLate.x < 0. ? 0. : smoothstep(uLate.x - 12., uLate.x + 12., n) * (1. - smoothstep(uLate.y - 12., uLate.y + 12., n)); }
vec3 dye(float n) { return mix(uGood, uBad, isLate(n)); }
float swell(vec2 p) { float near = exp(-abs(p.x + 3.6) * .55); return ((noise(vec2(p.x * 1.6 - uTime * 1.3, p.y * 1.3 + uTime * .4)) - .5) * .11 + (noise(vec2(p.x * 4.3 + uTime * 1.7, p.y * 3.1)) - .5) * .045) * (.45 + 1.7 * near); }
/* A stream that leaves its place a with the speed v and falls. x: across it from -1 to 1, y: how far it has come, z: 1 if we're on its way */
vec3 stream(vec2 p, vec2 a, float v, float wide) { float t = max(p.x - a.x, 0.) / v, zc = a.y - 4.9 * t * t, vz = 9.8 * t, sp = sqrt(v * v + vz * vz), w = wide * v / sp + .012 * t, x = (p.y - zc) * v / sp; return vec3(x / (w * .5), a.x + sp * t * .62 + v * t * .4, step(a.x - .02, p.x)); }
vec4 poured(vec2 p, vec3 s, vec3 tone, float low, float rush) {      // the light and the cover of a stream
  if (s.z < .5) return vec4(0.); float ragged = (noise(vec2(s.y * 5. - uTime * rush, s.x * 2.2)) - .5) * .9 * smoothstep(0., 1.4, s.y), a = smoothstep(1.12, .72, abs(s.x) + ragged * .55) * smoothstep(low - .10, low + .04, p.y); if (a < .003) return vec4(0.);
  float strands = noise(vec2(s.y * 2.6 - uTime * rush, s.x * 5.5)) * .6 + noise(vec2(s.y * 7. - uTime * rush * 1.7, s.x * 11.)) * .4; float body = sqrt(max(1. - s.x * s.x, 0.)); vec3 c = tone * (.30 + .55 * body) + (tone * .8 + vec3(.10, .16, .18)) * pow(strands, 2.2) * 2.1 + vec3(.20, .28, .32) * pow(1. - body, 3.) * .35; return vec4(c * a, a * .93); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec3 land = texelFetch(uLand, px, 0).rgb; vec4 P = texelFetch(uPlace, px, 0); float len2 = dot(vRay, vRay), ts = dot(P.xyz - uEye, vRay) / len2, tp = -uEye.y / vRay.y; vec3 Q = uEye + vRay * tp; bool cut = P.w > .75; float unit = sqrt(len2); vec3 c = land, V = -vRay / unit;
  float fallAt = -5.15 + 1.55 * sqrt(max(3.22 - uLevel, .01) / 4.9), foamIn = uIn * .001;
  /* ---- the lake: seen through the cut, or from above */
  float Lz = uLevel + swell(vec2(Q.x, 0.)); bool lake = Q.x < XD + .01 && Q.x > -7.;
  if (lake && !cut && Q.z < Lz) {
    float path = max(ts - tp, 0.) * unit; vec3 back = land * exp(-path * vec3(.42, .13, .11)) * 1.15; float ray = 0.; vec3 fog = vec3(0.); for (int i = 0; i < 5; i++) { float s = (float(i) + .5) / 5., l = min(path, 5.) * s; vec3 q = Q - V * l; float deep = max(Lz - q.z, 0.), shaft = noise(vec2(q.x * 1.5 + q.z * .55 + uTime * .16, q.y * .9 + uTime * .05)); shaft = .55 + 1.3 * shaft * shaft; fog += dye(number(q.z)) * exp(-deep * .16) * shaft * exp(-l * .28); } fog *= min(path, 5.) / 5.;
    c = back + fog * .30; fog = vec3(0.); float n = number(Q.z), b = fract(n / uStripe), pxz = fwidth(Q.z) / uDeep * 1000. / uStripe; vec3 dy = dye(n);
    c += dy * step(uFloor, Q.z) * (.13 * step(.5, fract(n / uStripe * .5)) + .75 * exp(-pow(min(b, 1. - b) / max(.014, pxz * 1.1), 2.)) * (.55 + .5 * noise(vec2(Q.x * 1.1 + floor(n / uStripe) * 5., uTime * .2))));
    float under = exp(-abs(Q.x - fallAt - .15 * (Lz - Q.z)) * 2.6) * exp(-(Lz - Q.z) * 1.5), bubbles = 0.; for (int i = 0; i < 4; i++) { float k = float(i), a = .5 + k * 1.3; vec2 g = mat2(cos(a), -sin(a), sin(a), cos(a)) * (Q.xz + vec2(.06 * sin(uTime * 2. + k), uTime * (.34 + .12 * k))) * (5. + 3.2 * k), id = floor(g), h = hash2(id + k * 17.); float r = length(fract(g) - .3 - .4 * h), s = .10 + .20 * h.x; bubbles += step(.35, h.y) * (smoothstep(s, s * .3, r) * .35 + .75 * exp(-pow((r - s) / .05, 2.))) * (.75 - .13 * k); } c += (dy * 1.2 + vec3(.12, .18, .20)) * under * (1. * noise(Q.xz * 3. + vec2(0., uTime)) + 1.15 * bubbles) * foamIn;
    float pull = exp(-length((Q.xz - vec2(XD, PIPE)) * vec2(.8, 1.4)) * 1.6); c += dy * pull * (.18 + .5 * noise(vec2(length(Q.xz - vec2(XD, PIPE)) * 5. + uTime * 3.2, atan(Q.z - PIPE, Q.x - XD) * 3.)));
    float rim = Lz - Q.z; c += (dye(number(uLevel) - 45.) * 1.5 + vec3(.16, .24, .27)) * (.9 * exp(-pow(rim / .022, 2.)) + .16 * exp(-rim / .10));
  } else if (lake && !cut && vRay.z < 0.) {
    float t = Q.z < uLevel ? tp : (uLevel - uEye.z) / vRay.z; vec3 q = uEye + vRay * t; if (q.y > -.001 && t < ts && q.x < XD) {
      vec2 e = vec2(.05, 0.); float h = swell(q.xy); vec3 N = normalize(vec3(h - swell(q.xy + e.xy), h - swell(q.xy + e.yx), .05)), R = reflect(-V, N); float F = .03 + .97 * pow(1. - sat(dot(N, V)), 5.); vec3 sky = mix(vec3(.010, .026, .050), uPage * .6, sat(R.z * 1.6)); float glint = pow(sat(dot(R, uMoonDir)), 90.) * 2.2; vec3 lamps = vec3(1., .78, .42) * .055 * exp(-abs(q.x - 2.) * .8) * (.4 + 1.2 * noise(vec2(q.x * 3., q.y * 9. + uTime)));
      vec3 top = dye(number(uLevel) - 45.); c = top * (.34 + .20 * noise(q.xy * 1.3 + uTime * .2)) * exp(-q.y * .10) + F * (sky * 1.5 + uMoon * glint) + lamps; float foam = exp(-length((q.xy - vec2(fallAt, 1.)) * vec2(1.2, .8)) * 1.1) * pow(noise(q.xy * 6. + vec2(-uTime * 1.2, uTime)), 2.); c += vec3(.35, .48, .52) * foam * 1.5 * foamIn; }
  }
  /* ---- the river that brings the water, cut open too */
  { float h = .34 * uIn / 1000., top = 3.12 + h + swell(vec2(Q.x * 1.5, 9.)) * .35; if (Q.x < -5.12 && Q.z < top && Q.z > 3.02 && !(cut && P.z < 3.10)) { float s = noise(vec2(Q.x * 2.4 - uTime * 5., Q.z * 12.)) * .6 + noise(vec2(Q.x * 6. - uTime * 8., Q.z * 26.)) * .4; c = uGood * (.40 + .9 * s * s) + (uGood + vec3(.10, .15, .17)) * exp(-pow((top - Q.z) / .022, 2.)) * .9; } }
  { vec3 s = stream(Q.xz, vec2(-5.15, 3.12 + .17 * uIn / 1000.), 1.55, .34 * uIn / 1000.); vec4 w = poured(Q.xz, s, uGood, uLevel, 5.5); c = c * (1. - w.a) + w.rgb; float mist = exp(-length((Q.xz - vec2(fallAt, uLevel + .10)) * vec2(1.3, 2.2)) * 2.4) * step(uLevel, Q.z) * step(Q.x, XD); c += (uGood * .5 + vec3(.05, .075, .085)) * mist * (.3 + 1.2 * noise(Q.xz * 5. + vec2(0., -uTime * 2.))) * foamIn; }
  /* ---- the valley: what comes out runs away to the right. It left the lake a moment ago, so it has a smaller number */
  float x0 = face(PIPE), rz = -2.98 + swell(vec2(Q.x * 1.4 - uTime, 4.)) * .5, gone = uLeft - (max(Q.x - XD, 0.)) * 26.; vec3 out_ = dye(gone);
  if (Q.x > face(Q.z) && Q.z < rz && !cut) { float path = min(max(ts - tp, 0.) * unit, 3.), s = noise(vec2(Q.x * 1.4 - uTime * 3.4, Q.z * 9.)), g = smoothstep(5.4, 6.6, Q.x) * uOver * .001; vec3 dy = mix(out_, uLost, sat(g * 1.6) * smoothstep(-3.3, -3., Q.z)); c = land * exp(-path * vec3(.8, .3, .25)) + dy * (.35 + .8 * s * s) + (dy * 1.2 + vec3(.10, .15, .17)) * exp(-pow((rz - Q.z) / .022, 2.)); }
  else if (Q.x > face(Q.z) - .3 && !cut && vRay.z < 0.) { float t = (-2.98 - uEye.z) / vRay.z; vec3 q = uEye + vRay * t; if (q.y > 0. && t < ts && q.x > face(-2.98)) { float s = noise(vec2(q.x * 1.6 - uTime * 3., q.y * 4.)); c = mix(dye(uLeft - (q.x - XD) * 26.), uLost, sat(uOver * .0016) * smoothstep(5.6, 7., q.x)) * (.20 + .5 * s * s) + vec3(.012, .026, .042); } }
  { bool inPipe = Q.x >= XD - .01 && Q.x < x0 + .02 && abs(Q.z - PIPE) < PIPER; float h = .5 * uOut / 1000.; vec2 q = vec2(Q.x, Q.z); if (inPipe) { float y = (Q.z - PIPE) / PIPER, s = noise(vec2(Q.x * 2.2 - uTime * 7., y * 4.)) * .6 + noise(vec2(Q.x * 6. - uTime * 11., y * 9.)) * .4, low = step(Q.z, PIPE - PIPER + h * 1.08); c = mix(vec3(.004, .009, .015), out_ * (.45 + 1.0 * s * s) + vec3(.16, .22, .25) * pow(abs(y), 6.) * .4, low); }
    vec3 s = stream(q, vec2(x0, PIPE - PIPER + h * .54), 4.6, h); vec4 w = poured(q, s, out_, -3.02, 9.); c = c * (1. - w.a) + w.rgb; float mist = exp(-length((q - vec2(x0 + 1.35, -2.9)) * vec2(.9, 3.)) * 2.); c += (out_ * .6 + vec3(.04, .06, .07)) * mist * (.2 + noise(q * 6. + vec2(-uTime * 3., 0.))) * .8 * uOut / 1000.; }
  /* ---- the overflow: an opening in the dam at the height of the limit */
  if (uSlotOn > .004) {
    float xr = face(uSlot), h = .30, y = Q.z - uSlot; bool hole = Q.x >= XD - .01 && Q.x < face(Q.z) + .01 && y > -.02 && y < h; if (hole && cut) { float w = .30 * uOver / 1000. * 1.25, top = y < w + .01 ? 1. : 0., s = noise(vec2(Q.x * 3. - uTime * 6., y * 30.)); vec3 dark = vec3(.004, .009, .015) + vec3(.02, .03, .04) * smoothstep(h - .03, h, y); c = mix(c, mix(dark, uLost * (.5 + .9 * s * s), top * step(1., uOver)), uSlotOn); }
    if (uOver > 1.) { float w = .30 * uOver / 1000. * 1.25; vec3 s = stream(Q.xz, vec2(xr - .01, uSlot + w * .5), 2.1, w); vec4 k = poured(Q.xz, s, uLost, -2.98, 6.); c = c * (1. - k.a * uSlotOn) + k.rgb * uSlotOn; float xe = xr + 2.1 * sqrt((uSlot + 2.98) / 4.9); c += uLost * exp(-length((Q.xz - vec2(xe, -2.9)) * vec2(1.4, 2.4)) * 2.4) * (.2 + noise(Q.xz * 6. + vec2(0., -uTime * 2.))) * .9; }
  }
  /* ---- the line of patience: after one second, nobody waits any longer */
  { float z = uFloor + uDeep, on = uLine * step(XL - .4, Q.x) * step(Q.x, XD) * step(P.w, .75); float d = abs(Q.z - z), w = fwidth(Q.z); c += vec3(1., .16, .14) * on * (.95 * smoothstep(w * 1.4, w * .4, d) * step(.38, fract(Q.x * 2.2)) + .05 * exp(-d * 9.)); }
  { float d = abs(Q.z - uAim), w = fwidth(Q.z); c += vec3(.35, .62, 1.) * uAimOn * step(XL - .4, Q.x) * step(Q.x, face(uAim)) * .6 * smoothstep(w * 1.6, w * .4, d); }
  o = vec4(c, 1.);
}`;
