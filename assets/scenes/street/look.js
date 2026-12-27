/* The light of the street, as shaders.
     lamp      one long lamp hangs behind the wall, along the whole street. Its light gets weaker with the distance, and the wet ground mirrors it in the empty places
     sky       what a surface sees above it: this lamp, the glow of the town, and a weak light on our side. It has a closed formula, so a rough surface needs no samples
     spots     the lamps of the cars that drive, and the light that searches. Each has a map of depths, so they throw real shadows
     light map the light of all lamps on the ground and on the wall, seen from above, in the plan of the street. It's smooth, so it needs few pixels
     mirror    the street upside down, seen from below the ground. The water shows it, sharp in a puddle and as long streaks on damp asphalt
     still     the part of the ground that never changes: stones, paint, the light of the lamps and the mirrored sky. It's drawn once for each size of the picture */
"use strict";
const MAX = 14, CONES = 10, WALL = 6.35, WALL_HIGH = 1.15, PLAN = { x: 16, y0: -9.2, z: 1.75 }, PLAN_H = WALL - PLAN.y0 + PLAN.z, f3 = (x) => x.toFixed(3);
const GROUND_LIGHT = `
const float WALL = ${f3(WALL)}, WALL_HIGH = ${f3(WALL_HIGH)}, PITCH = ${f3(PITCH)};
vec2 plan(vec2 p) { return vec2(p.x / ${f3(2 * PLAN.x)} + .5, (p.y - ${f3(PLAN.y0)}) / ${f3(PLAN_H)}); }                      // the ground in the light map, and behind it the wall
vec2 planWall(vec2 p) { return vec2(p.x / ${f3(2 * PLAN.x)} + .5, (WALL - ${f3(PLAN.y0)} + p.y) / ${f3(PLAN_H)}); }
/* one lamp over each place: brighter below the lamps, darker between them */
float pulse(float x) { float c = .5 + .5 * cos(6.2831853 * (x / PITCH + .5)); return mix(.55, 1.6, c * c); }
/* To the left and to the right the street ends in the dark */
float side(float x) { x /= 13.2; x *= x; return exp(-x * x); }
/* the long lamp: the direction to it from P (xyz), and how strong its light is there (w) */
const vec2 LAMP = vec2(9.6, 7.4);
vec4 toLamp(vec3 P) { vec2 d = LAMP - P.yz; float r = length(d); return vec4(normalize(vec3(-.16, d / r)), side(P.x) * pow(10.4 / r, 1.5)); }`;
const SKY = `
const vec3 COOL = vec3(.47, .735, 1.), NIGHT = vec3(.0030, .0068, .0165), TOWN = vec3(.046, .112, .222);
float band(float phi, float at, float w) { float q = (phi - at) / w; return exp(-q * q); }
/* phi: the angle around the street. 0 is over the wall, PI / 2 straight up. The lamps are long lines, so only this angle counts. d: the direction, r: how rough the surface is, P: where it is. rgb: the sky without the lamps, a: the lamps */
vec4 skyAt(float phi, float at, vec3 d, float r, vec3 P) {
  float w1 = .055 + .62 * r, w2 = .17 + .42 * r, w3 = .20 + .5 * r, k = 1. - .5 * d.x * d.x;
  float lamp = band(phi, at, w1) * .055 / w1, town = band(phi, .36, w2) * .36 / w2, near = band(phi, 2.15, w3) * .20 / w3;
  return vec4(NIGHT + TOWN * (town * 1.15 + .16) + COOL * near * .42 * k, lamp * 2.6 * k) * smoothstep(-.10 - r * .5, .06 + r * .4, d.z) * side(P.x);
}
float turnOf(vec3 d) { float phi = atan(d.z, d.y); return phi < -1.6 ? phi + 2. * PI : phi; }
float lampOf(vec3 P) { return atan(LAMP.y - P.z, LAMP.x - P.y); }
vec3 skyFull(float phi, float at, vec3 d, float r, vec3 P) { vec4 s = skyAt(phi, at, d, r, P); return s.rgb + COOL * s.a; }
vec3 sky(vec3 d, float r, vec3 P) { return skyFull(turnOf(d), lampOf(P), d, r, P); }`;
const CARS = `
uniform vec4 uCarA[${MAX}], uCarB[${MAX}], uCarC[${MAX}], uCarD[${MAX}], uCarE[${MAX}];      // A: x, y, cos, sin. B: pitch, roll, lift, steering. C: colour, turn of the wheels. D: tail, brake, front, back. E: neighbour left, right, seen, how far the wheels turn in one picture (1: from one spoke to the next)
vec3 lean(int i, vec3 v) { float a = uCarB[i].x, b = uCarB[i].y; v.yz = vec2(v.y - b * v.z, v.z + b * v.y); v.xz = vec2(v.x - a * v.z, v.z + a * v.x); return v; }
vec3 turn(int i, vec3 v) { return vec3(uCarA[i].z * v.x - uCarA[i].w * v.y, uCarA[i].w * v.x + uCarA[i].z * v.y, v.z); }
vec3 sprung(int i, vec3 p) { vec3 m = vec3(1.36, 0., .36); p = lean(i, p - m) + m; p.z += uCarB[i].z; return turn(i, p) + vec3(uCarA[i].xy, 0.); }`;
/* Up to four lamps with shadows. A: position, kind (1: the two lamps of a car, 2: the light that searches). B: direction in the plan (or the place that it's aimed at), strength, softness. C: colour, mist. M: their matrices, one after the other */
const SPOTS = `
uniform vec4 uSpotA[4], uSpotB[4], uSpotC[4], uSpotM[16]; uniform highp sampler2DShadow uMask; uniform float uTurn;
/* Does the lamp i see the point P? One sample */
float masked(int i, vec3 P) { vec4 q = uSpotM[4 * i] * P.x + uSpotM[4 * i + 1] * P.y + uSpotM[4 * i + 2] * P.z + uSpotM[4 * i + 3]; if (q.w < .02) return 1.; vec3 s = q.xyz / q.w * .5 + .5; return s.x < .004 || s.x > .996 || s.y < .004 || s.y > .996 ? 1. : texture(uMask, vec3((s.x + float(i)) * .25, s.y, s.z)); }
/* The same with a soft edge: n samples in a disk. They are the same for each pixel, so there is no noise that could be seen in motion */
float even(int i, vec3 P, float soft, int n) {
  vec4 q = uSpotM[4 * i] * P.x + uSpotM[4 * i + 1] * P.y + uSpotM[4 * i + 2] * P.z + uSpotM[4 * i + 3]; if (q.w < .02) return 1.; vec3 s = q.xyz / q.w * .5 + .5; if (s.x < .004 || s.x > .996 || s.y < .004 || s.y > .996) return 1.; float v = 0.;
  for (int k = 0; k < n; k++) { float g = 2.399963 * float(k); vec2 e = vec2(cos(g), sin(g)) * sqrt((float(k) + .5) / float(n)) * soft / q.w; v += texture(uMask, vec3((clamp(s.x + e.x, .004, .996) + float(i)) * .25, s.y + e.y, s.z)); } return v / float(n);
}
/* the beam of one lamp of a car, at v in front of it: flat, bright below its upper edge, and wide to both sides */
float beam(vec3 v) { if (v.x < .02 || v.x > 14.8) return 0.; float a = v.y / v.x, h = v.z / v.x, a2 = a * a, s = 1. / (1. + 19. * a2), w = 1. / (1. + 2.8 * a2); return (.62 * s * s + .38 * w * w * w) * mix(.05, 1., smoothstep(.055, -.030, h)) / (1. - 1.9 * min(h, 0.)) * smoothstep(.02, .30, v.x) * smoothstep(14.8, 7.5, v.x) / (1. + .0473 * dot(v, v)); }
vec3 ofCar(int i, vec3 P) { vec2 d = P.xy - uSpotA[i].xy, h = uSpotB[i].xy; return vec3(dot(d, h), -d.x * h.y + d.y * h.x, P.z - uSpotA[i].z); }
/* The light of the search at P: an oval on the ground, as long as a place with its number. x: the pool that it makes, y: the mist in its beam, which has no edge */
vec2 shaft(int i, vec3 P) { vec3 A = uSpotA[i].xyz; float f = A.z / max(A.z - P.z, .1); vec2 g = A.xy + (P.xy - A.xy) * f, q = (g - uSpotB[i].xy) / vec2(1.16, 3.80); float r = dot(q, q); return vec2(smoothstep(1.62, .30, r), exp(-r * 2.3) * smoothstep(2.4, 1.2, r)); }
vec3 spots(vec3 P, vec3 N, vec3 V, float rough, float f0, out vec3 shine) {
  vec3 sum = vec3(0.); shine = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float kind = uSpotA[i].w; if (kind < .5) continue; vec3 L = uSpotA[i].xyz - P; float e;
    if (kind < 1.5) { vec3 v = ofCar(i, P); e = beam(v - vec3(0., .62, 0.)) + beam(v + vec3(0., .62, 0.)); } else e = shaft(i, P).x;
    if (e < .002) continue; L = normalize(L); float nl = dot(N, L), s = nl > 0. ? even(i, P + N * mix(.13, .05, nl), uSpotB[i].w, 8) : 0.; vec3 c = uSpotC[i].rgb * uSpotB[i].z * e * s;
    sum += c * max(nl, 0.); shine += c * (kind < 1.5 ? gloss(N, V, L, rough, vec3(f0)) : .30 * gloss(N, V, L, max(rough, .5), vec3(f0)));
  }
  return sum;
}`;
/* The light that flows under the cars of a row like water, and then the lamp of the first empty place gets bright. uRow: from, to, how far it is (0 to 1), strength. uGoal: the middle of the empty place, how bright it is. x: the row, y: the empty place */
const FLOW = `
uniform vec4 uRow, uGoal; const vec3 ICE = vec3(.34, .70, 1.);
vec2 flow(vec2 p) {
  if (uRow.w < .002) return vec2(0.); float xh = mix(uRow.x, uRow.y + .3, uRow.z), deep = smoothstep(-.95, .75, p.y) * smoothstep(6.3, 4.4, p.y), run = smoothstep(uRow.x - .30, uRow.x + .55, p.x) * smoothstep(xh + .30, xh - .75, p.x);
  float head = exp(-pow((p.x - xh + .35) / .55, 2.)) * smoothstep(.0, .05, uRow.z) * smoothstep(1., .90, uRow.z); vec2 q = (p - vec2(uGoal.x, 1.7)) / vec2(1.02, 3.5); return vec2((run * .62 + head * .9) * deep, uGoal.y * exp(-dot(q, q) * 1.25)) * uRow.w;
}`;
const UNIFORMS = `uniform vec3 uEye; uniform sampler2D uLight;`;

/* ------------------------------------------------------------------- cars */
const CAR_VS = (part) => `${HEAD}
#define PART ${part}
${CARS}layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNormal; uniform mat4 uVP; out vec3 vObj, vPos, vN; out vec2 vSee; flat out int vCar;
void main() {
#if PART == 2
  int i = gl_InstanceID >> 2, k = gl_InstanceID & 3; float side = (k & 1) == 0 ? 1. : -1., a = -uCarC[i].w, c = cos(a), s = sin(a); vec3 p = vec3(aPos.x * c - aPos.y * s, aPos.z * side, aPos.x * s + aPos.y * c), n = vec3(aNormal.x * c - aNormal.y * s, aNormal.z * side, aNormal.x * s + aNormal.y * c);
  if (k > 1) { float d = uCarB[i].w, x = cos(d), y = sin(d); p = vec3(x * p.x - y * p.y, y * p.x + x * p.y, p.z); n = vec3(x * n.x - y * n.y, y * n.x + x * n.y, n.z); }
  p += vec3(k > 1 ? ${CAR_FAR} : 0., side * .81, ${RADIUS}); vObj = vec3(aPos.xyz); vPos = turn(i, p) + vec3(uCarA[i].xy, 0.); vN = turn(i, n);
#else
  int i = gl_InstanceID; vObj = aPos.xyz; vPos = sprung(i, aPos.xyz); vN = turn(i, lean(i, aNormal.xyz));
#endif
  vSee = vec2(aPos.w, aNormal.w); vCar = i; gl_Position = uVP * vec4(vPos, 1.);
}`;
const CAR_FS = (part, fine, far = 0) => `${HEAD}
#define PART ${part}
#define FINE ${fine}
#define FAR ${far}
${PACK}${GLOSS}${SHAPE}${GROUND_LIGHT}${SKY}${CARS}${SPOTS}${UNIFORMS}uniform sampler2D uType; uniform vec4 uPlate[${MAX}]; uniform vec3 uRed; uniform float uMirror; in vec3 vObj, vPos, vN; in vec2 vSee; flat in int vCar; out vec4 o;
/* a line of the width 2 · half_. If it's thinner than a pixel, it gets weaker instead of dotted */
float line_(float d, float half_) { float w = fwidth(d) + 1e-5; return sat((half_ - abs(d)) / w + .5) * min(1., 2. * half_ / w); }
/* On a sharp edge the surface turns a lot within one pixel, so this pixel mirrors a wide part of the sky (bend). Without this the thin lights on the edges break up into dashes, and in motion they flicker */
float wider(float r, float bend) { float w = .055 + .62 * r; return r + (sqrt(w * w + bend) - w) / .62; }
/* The light that comes back from the ground. The red of the tail lights stays down there: on blue or green paint it would be a dirty red */
vec3 back(vec2 p, float lod) { vec3 l = textureLod(uLight, plan(p), lod).rgb; l.r = min(l.r, l.g); return l; }
void main() {
  int i = vCar; vec3 p = vObj, V = normalize(uEye - vPos), n = vN; float cover = 1.; vec3 tint = uCarC[i].rgb, own = vec3(0.); vec4 lamp = uCarD[i]; float x = p.x, y = abs(p.y), z = p.z;
  float dark = 0., glass = 0., seam = 0., pit = 0.;      // dark: black satin parts. pit: the groove of the red line, which lies in the shade
#if PART == 0
  /* the wheel houses are cut out of the body, up to .60 m from its middle. The function has no jump there, because a jump would be a line on the bonnet */
  float arch = length(vec2(x - (x > 1.36 ? ${CAR_FAR} : 0.), z - .345)) - .380 + 6. * max(.60 - y, 0.); cover = sat(arch / (fwidth(arch) + 1e-5) + .5); if (cover < .02) discard;
#if FINE
  n = turn(i, lean(i, slope(p, 0)));
#endif
  float tail = smoothstep(-.42, -.52, x), z0 = .884 - .020 * y * y, front = smoothstep(3.02, 3.10, x);
  dark = max(smoothstep(.262, .254, z), tail * smoothstep(.372, .364, z)); dark = max(dark, smoothstep(.022, .014, arch)); pit = tail * smoothstep(.037, .031, abs(z - z0)) * smoothstep(.94, .92, y); dark = max(dark, pit);
  /* the red line, in a black groove. It's a thin tube of light, and nothing of it falls on the paint. When the car brakes it gets thicker and not brighter, because the glow of a very bright line would lie as a grey veil on the paint */
  float ends = smoothstep(.915, .885, y), red = tail * line_(z - z0, .0130 + .0085 * lamp.y) * ends; own += uRed * tail * ends * (red * (.42 + dot(lamp.xy, uMirror > .5 ? vec2(1.20, .80) : vec2(.62, .10))) + exp(-pow((z - z0) / .017, 2.)) * (.06 * lamp.x + .05 * lamp.y));
  /* the front lamps. Whether they face us follows from the form of the nose at their height, because a pixel can lie on the edge of the bonnet too. Of the lamp on the far side only the tip would show behind the nose, like a speck of dirt, so it's left out (here) */
  float ahead = dot(normalize(turn(i, vec3(1., (.47 + .64 * y * y) * p.y, .27))), V), here = front * smoothstep(-.40, -.10, dot(turn(i, vec3(0., sign(p.y), 0.)), V)); own += vec3(.80, .92, 1.) * here * line_(z - .640, .013) * smoothstep(.34, .37, y) * pow(smoothstep(.10, .46, ahead), 2.) * lamp.z * 26.; dark = max(dark, here * smoothstep(.034, .030, abs(z - .640)) * smoothstep(.30, .33, y));
  own += vec3(.86, .95, 1.) * tail * line_(z - .415, .014) * smoothstep(.20, .215, y) * smoothstep(.47, .455, y) * lamp.w * 9.;
  /* the doors and the tailgate: very fine lines */
  { float w = .55 * (abs(dFdx(x)) + abs(dFdy(x))) + 1e-5, up = smoothstep(.30, .33, z) * step(.75, y) * smoothstep(.93, .90, z), l = min(abs(x - 1.22 - .05 * (z - .6)), abs(x - 2.13 + .16 * (z - .6) * (z - .6))); l = min(l, abs(x - .40 - .30 * max(0., .62 - z)) + step(z, .44) * 9.); seam = .75 * up * smoothstep(.0045 + w, .0045 - .2 * w, l) * min(1., .0075 / w); }
  /* the plate, with a small lamp above it */
  vec2 q = vec2(-p.y, z - .610); float plate = tail * line_(q.x, .245) * line_(q.y, .088);
#elif PART == 1
  float edge; cabin(p, edge);
#if FINE
  n = turn(i, lean(i, slope(p, 1)));
#endif
  float e = edge - .012, w = fwidth(e) + 1e-5; glass = sat(-e / w + .5); seam = sat((.007 - abs(e)) / w + .5);
  float near = hull(p); seam = max(seam, smoothstep(.030, .0, near)); { float g = abs(x - 1.20 + .10 * (z - .95)), wx = fwidth(x) + 1e-5; seam = max(seam, .7 * glass * step(.50, y) * step(.35, abs(vN.y * uCarA[i].z - vN.x * uCarA[i].w)) * sat((.022 - g) / wx + .5)); } if (near < -.03) discard;
#elif PART == 2
  dark = 1.;
#elif PART == 3
  /* a door mirror: glass at the back in a black frame, a black arm, and the rest has the colour of the car */
  float aft = -(vN.x * uCarA[i].z + vN.y * uCarA[i].w) / max(length(vN), 1e-4); glass = smoothstep(.86, .93, aft); dark = max(smoothstep(.45, .62, aft), smoothstep(.890, .880, z));
#else
  o = vec4(0., 0., 0., 1.); return;
#endif
  vec3 N = normalize(n), R = reflect(-V, N); float nv = sat(dot(N, V)), F = pow(1. - nv, 5.), see = vSee.x, low = vSee.y; vec3 nx = dFdx(N), ny = dFdy(N); float bend = min(.8 * (dot(nx, nx) + dot(ny, ny)), 1.5);
  /* the neighbours take away light from the sides */
  float sides = max(0., -dot(N.xy, vec2(-uCarA[i].w, uCarA[i].z))) * uCarE[i].y + max(0., dot(N.xy, vec2(-uCarA[i].w, uCarA[i].z))) * uCarE[i].x; see *= 1. - .62 * sides * smoothstep(1.35, .5, vPos.z);
  vec4 L = toLamp(vPos); vec3 above = COOL * ((.20 * side(vPos.x) + .06) * see + .85 * max(0., dot(N, L.xyz)) * L.w * see + .30 * max(0., dot(N, vec3(0., -.80, .60))) * see * side(vPos.x)), below = back(vPos.xy + N.xy * .7, 2.5) * .10 * low;      // the light from above, and the light that comes back from the ground
#if FAR
  vec3 shine = vec3(0.), lit = vec3(0.);
#else
  vec3 shine, lit = spots(vPos, N, V, min(mix(.36, .12, glass) + .5 * sqrt(bend), 1.), .05, shine);
#endif
  float phi = turnOf(R), to = lampOf(vPos), open_ = smoothstep(.0, .55, see + .25 * max(0., -N.y));
  vec3 mirror = R.z > 0. ? skyFull(phi, to, R, wider(mix(.055, .012, glass), bend), vPos) * open_ : (back(vPos.xy + R.xy * min(vPos.z / max(-R.z, .08), 5.), 2.) * .10 + NIGHT * side(vPos.x));
  /* The light of the night is blue, and it would shift each paint towards the colour of the place before. dye takes this shift back, so a car has the colour of its number.
     satin paint: a dark body colour, a soft coloured shine as from fine metal in it, and a thin clear coat over it */
  vec3 dye = tint * vec3(1.52, 1.04, .82), base = dye * .125 + .002, paint = base * (above + below + lit) + dye * (skyFull(phi, to, R, wider(.27, bend), vPos) * open_ * 1.05 + shine * 1.3) + (.040 + .60 * F) * mirror + shine * .35;
  float lemon = sqrt(sat((min(tint.r, tint.g) - tint.b) * 1.6) * sat(tint.r * 2.2 - .7)); paint = paint * (1. + .85 * lemon) + tint * lemon * (.070 + .150 * see * max(0., N.z)) * side(vPos.x);
  vec3 black = vec3(.010, .013, .019) * (above + below + lit) + (.022 + .30 * F) * skyFull(phi, to, R, wider(.32, bend), vPos) * open_ + shine * .20; black *= 1. - .80 * pit;
  vec3 pane = vec3(.0030, .0050, .0090) * (above * .8 + lit) + (.050 + .75 * F) * mirror * 1.5 + (.010 + .02 * F) * skyFull(phi, to, R, .5, vPos) * open_ + shine * .7;
  vec3 c = mix(mix(paint, black, dark), pane, glass) * (1. - .85 * seam);
#if PART == 0
  { vec2 u = q / vec2(.49, .176) + .5; vec4 cell = uPlate[i]; vec2 at = mix(cell.xy, cell.zw, clamp(vec2((u.x - .5) * 1.02 + .5, .5 - (u.y - .5) * .98), 0., 1.)), size = vec2(textureSize(uType, 0)), ax = dFdx(at) * size, ay = dFdy(at) * size; float ink = sat(1.12 * textureLod(uType, at, clamp(.5 * log2(max(abs(ax.x * ay.y - ax.y * ay.x), .01)), 0., 2.2)).a); vec3 lit2 = vec3(.78, .90, 1.) * (.20 + .28 * smoothstep(-.3, .9, u.y)) * (.55 + .45 * lamp.x) + (above + lit) * .4; lit2 *= 1. - .96 * uMirror; c = mix(c, mix(lit2, vec3(.006, .010, .020), ink), plate); }
#elif PART == 2
  { float r = length(p.xy); if (p.z > .0 && r < .254) { float d = abs(fract(atan(p.y, p.x) / 6.2831853 * 10. + r * 1.6) - .5), half_ = .027 / max(r, .05), blur = clamp(max(uCarE[i].w, (fwidth(p.x) + fwidth(p.y)) * .8 / max(r, .05)), .01, 1.);
    float spoke = max(0., min(d + .5 * blur, half_) - max(d - .5 * blur, -half_)) + max(0., min(1. - d + .5 * blur, half_) - max(1. - d - .5 * blur, -half_)), slot = (1. - sat(spoke / blur)) * smoothstep(.092, .108, r) * smoothstep(.238, .224, r); vec3 metal = vec3(.10, .125, .165) * (above + lit) + (.18 + .4 * F) * vec3(.7, .8, .95) * sky(R, .4, vPos) + shine * .6; c = mix(metal, vec3(.002, .003, .005), slot * .92); } else c *= .75; }
#endif
  /* a yellow paint in the shade goes to lime and then to green, not to brown */
  { float yellow = lemon * (1. - glass) * (1. - dark), m = max(c.r, c.g); c.r *= mix(1., mix(.54, 1., smoothstep(.25, .45, m)), yellow); }
  c += own * (uMirror > .5 ? 10. : 1.); o = uMirror > .5 ? vec4(c * cover, cover) : vec4(pack(c).rgb, cover);
}`;

/* ------------------------------------------------------------------- cones */
/* A cone that marks a place where a car was: white and turquoise, with a small light in it */
const CONE_VS = `${HEAD}uniform vec4 uConeA[${CONES}], uConeB[${CONES}]; layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; out vec3 vObj, vPos, vN; flat out int vCone;      // A: x, y, z, tilt. B: glow, seen
void main() { int i = gl_InstanceID; float a = uConeA[i].w; vec3 p = aPos * 1.25, n = aNormal; p.xz = vec2(p.x + a * p.z, p.z - a * p.x); n.xz = vec2(n.x + a * n.z, n.z - a * n.x); vObj = aPos; vPos = p + uConeA[i].xyz; vN = n; vCone = i; gl_Position = uVP * vec4(vPos, 1.); }`;
const CONE_FS = `${HEAD}${PACK}${GLOSS}${GROUND_LIGHT}${SKY}${SPOTS}${UNIFORMS}uniform vec4 uConeB[${CONES}]; uniform float uMirror; in vec3 vObj, vPos, vN; flat in int vCone; out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vPos), R = reflect(-V, N), shine; float glow = uConeB[vCone].x, seen = uConeB[vCone].y, z = vObj.z / 1.236, foot = smoothstep(.072, .058, vObj.z), nv = sat(dot(N, V)); vec3 lit = spots(vPos, N, V, .4, .04, shine) * .72; shine *= .6;
  float w = fwidth(z) + 1e-4, stripe = sat((z - .235) / w) * sat((.425 - z) / w) + sat((z - .60) / w) * sat((.76 - z) / w); vec3 tint = mix(vec3(.80, .90, .96), vec3(.030, .53, .62), stripe); tint = mix(tint, vec3(.050, .070, .092), foot);
  /* the light in it shines through the thin wall: more in the middle, and most of it below the tip */
  vec3 in_ = mix(vec3(.66, .92, 1.), vec3(.06, .80, .92), stripe) * glow * (.16 + .62 * pow(nv, 1.4)) * (.55 + .75 * exp(-pow((z - .50) / .30, 2.))) * (1. - foot);
  vec4 L = toLamp(vPos); vec3 c = tint * (COOL * (.16 + .55 * max(0., dot(N, L.xyz)) * L.w) + lit) + (.03 + .4 * pow(1. - nv, 5.)) * sky(R, .30, vPos) + shine * .3 + in_; o = uMirror > .5 ? vec4(c * seen, seen) : vec4(pack(c).rgb, seen);
}`;

/* ------------------------------------------------------------ light map */
const PLAN_FS = `${HEAD}${GLOSS}${GROUND_LIGHT}${SPOTS}uniform int uOne; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = vec2((vUV.x - .5) * ${f3(2 * PLAN.x)}, vUV.y * ${f3(PLAN_H)} + ${f3(PLAN.y0)}); bool up = p.y > WALL; vec3 P = up ? vec3(p.x, WALL - .01, p.y - WALL) : vec3(p, .01), N = up ? vec3(0., -1., 0.) : vec3(0., 0., 1.), L = normalize(uSpotA[uOne].xyz - P); float e, nl = max(0., dot(N, L)); int i = uOne;
  if (uSpotA[i].w < 1.5) { vec3 v = ofCar(i, P); e = beam(v - vec3(0., .62, 0.)) + beam(v + vec3(0., .62, 0.)); nl = up ? max(0., -(N.x * uSpotB[i].x + N.y * uSpotB[i].y)) * .9 + .1 : .10 + .75 * sqrt(nl); } else e = shaft(i, P).x * 1.35;
  if (e < .001) discard; o = vec4(uSpotC[i].rgb * uSpotB[i].z * e * nl * even(i, P + N * .02, uSpotB[i].w * (up ? 3.0 : 1.8), 12), 1.);
}`;
const PLANFLOW_FS = `${HEAD}${GROUND_LIGHT}${FLOW}in vec2 vUV; out vec4 o; void main() { vec2 f = flow(vec2((vUV.x - .5) * ${f3(2 * PLAN.x)}, vUV.y * ${f3(PLAN_H)} + ${f3(PLAN.y0)})); o = vec4(ICE * (f.x * 1.6 + f.y * 2.2), 1.); }`;
/* Around each car: the light from above that it takes away (alpha is multiplied), the red light of its tail on the ground right behind it, and the small light in front of its nose */
const FOOT_VS = `${HEAD}${CARS}${GROUND_LIGHT}out vec2 vP; flat out int vCar;
void main() { int i = gl_InstanceID; vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vCar = i;
  vP = mix(vec2(-3.6, -2.6), vec2(5.6, 2.6), q); vec2 w = turn(i, vec3(vP, 0.)).xy + uCarA[i].xy; gl_Position = vec4(plan(w) * 2. - 1., 0., 1.); }`;
const FOOT2_FS = `${HEAD}${CARS}${GROUND_LIGHT}uniform sampler2D uFoot; uniform vec3 uRed; in vec2 vP; flat in int vCar; out vec4 o;
void main() {
  vec4 l = uCarD[vCar]; vec3 c = vec3(0.); float a = 1., front = min(l.z, .2) * 5.;
  vec2 u = (vP - vec2(${f3(FOOT[0])}, ${f3(-FOOT[2])})) / vec2(${f3(FOOT[1] - FOOT[0])}, ${f3(2 * FOOT[2])}), e = smoothstep(vec2(0.), vec2(.10, .16), u) * smoothstep(vec2(1.), vec2(.90, .84), u); a = mix(1., texture(uFoot, u).r, e.x * e.y);
  /* the red line hangs .88 m over the ground: it's brightest half a metre behind the car, and soon it's gone */
  float d = max(-.72 - vP.x, 0.), y = abs(vP.y) / .80; c += uRed * (l.x * .95 + l.y * 1.7) * exp(-d * 2.1) * exp(-y * y * 1.25) * smoothstep(-.55, -.95, vP.x) * smoothstep(-3.5, -2.4, vP.x);
  float g = max(vP.x - 3.46, 0.); vec2 s = vec2(abs(vP.y) - .60, 0.); c += vec3(.60, .82, 1.) * front * .16 * smoothstep(3.40, 3.62, vP.x) * exp(-s.x * s.x * 3.2 - g * .75); o = vec4(c, a);
}`;
/* The same for the cones */
const FOOT3_VS = `${HEAD}${GROUND_LIGHT}uniform vec4 uConeA[${CONES}], uConeB[${CONES}]; out vec2 vP; flat out vec3 vK; void main() { int i = gl_InstanceID; vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 5. - 2.5; vK = vec3(uConeA[i].z, uConeB[i].xy); gl_Position = vec4(plan(uConeA[i].xy + vP) * 2. - 1., 0., 1.); }`;
const FOOT3_FS = `${HEAD}in vec2 vP; flat in vec3 vK; out vec4 o; void main() { float r2 = dot(vP, vP), h = 1. / (1. + vK.x * 3.); o = vec4(vec3(.20, .78, .95) * vK.y * vK.z * (.30 * exp(-r2 * 1.5) + .16 * exp(-r2 * 7.)) * h, 1. - .62 * vK.z * h * exp(-r2 * 7.)); }`;

/* ------------------------------------------------- the ground and the wall */
/* The grain of asphalt, once, and it repeats without a seam. Each stone has its own tilt, so some of them catch the lamp. rg: tilt, b: height, a: tone */
const GRAIN_FS = `${HEAD}${NOISE}in vec2 vUV; out vec4 o;
void main() {
  const float n = 200.; vec2 p = vUV * n, c = floor(p), f = p - c, near, id; float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), k = mod(c + g, n), r = g + .5 + .40 * (hash2(k + 3.) * 2. - 1.) - f; float d = dot(r, r) * mix(.6, 1.6, hash1(k + 71.)); if (d < a) { b = a; a = d; near = r; id = k; } else b = min(b, d); }
  float edge = sqrt(b) - sqrt(a), high = smoothstep(.02, .34, edge) * mix(.35, 1., hash1(id + 17.)); vec2 tilt = (hash2(id + 40.) * 2. - 1.) * .42 - near * .55; o = vec4(.5 + .5 * tilt * smoothstep(.0, .2, edge), high, hash1(id + 29.));
}`;
/* The large forms of the ground in the plan. r: how deep the water stands, g: how damp it is, b: tone, a: how worn the paint is.
   The water collects before the places, and as a thin film between the stones in the tracks of the wheels. It never covers the stones of the lane, because a smooth patch in the light of a car would look like a fault */
const WET_FS = `${HEAD}${NOISE}${GROUND_LIGHT}in vec2 vUV; out vec4 o;
float hollow(vec2 p, vec2 at, vec2 r) { vec2 q = (p - at) / r; return exp(-dot(q, q)); }
void main() {
  vec2 p = vec2((vUV.x - .5) * 32., vUV.y * ${f3(PLAN_H)} + ${f3(PLAN.y0)}), w = p + (vec2(noise(p * .50 + 3.), noise(p * .50 + 9.)) - .5) * 2.0 + (vec2(noise(p * 1.6 + 13.), noise(p * 1.6 + 29.)) - .5) * .42; float low = fbm(w * vec2(.23, .42) + vec2(4.7, 1.3)), mid = fbm(w * .95 + 17.), fine = fbm(p * 4.3 + 5.);
  float wave = (noise(vec2(p.x * .33 + 7., 2.)) - .5) * .5, before = exp(-pow((p.y + .42 + wave * .3) / .85, 2.)) * smoothstep(13., 10., abs(p.x)), track = exp(-pow((p.y + 4.62 + wave) / .50, 2.)) + exp(-pow((p.y + 6.24 + wave) / .50, 2.));
  float deep = sat(before * .42 + track * mix(.18, .33, noise(vec2(p.x * .38 + 3., .5 + step(p.y, -5.4) * 7.))) + ((mid - .5) * .16 + (low - .5) * .22) * max(before, track * .5)), damp = smoothstep(-.10, .55, before * .5 + track * .3 + (low - .5) * .36 + (mid - .5) * .34 + .30);
  o = vec4(deep, damp, .5 + (fbm(p * .7 + 31.) - .5) * .8 + (noise(p * 9.) - .5) * .12, fbm(p * 2.6 + 50.) * .6 + noise(p * 21.) * .4);
}`;
const FLAT_VS = `${HEAD}layout(location=0) in vec3 aPos; uniform mat4 uVP; out vec3 vPos; void main() { vPos = aPos; gl_Position = uVP * vec4(aPos, 1.); }`;
const PAINT = { x: 14, y0: -8.4, y1: 5.8 };
const TWO = `
/* two small numbers in one byte */
float two(float a, float b) { return (floor(sat(a) * 15. + .5) * 16. + floor(sat(b) * 15. + .5)) / 255.; }
vec2 both(float v) { float n = floor(v * 255. + .5), a = floor(n / 16.); return vec2(a, n - 16. * a) / 15.; }`;
/* The still part. A: the light of the lamps on the ground, and how bright the wet surface shows them. B: what it shows of the sky, and how well it mirrors. C: the colour of the ground (as a square root), the numbers. D: the slope of the stones, their height and how much they flash, the lines and the clear water */
const STILL_FS = `${HEAD}${GROUND_LIGHT}${SKY}${TWO}uniform vec3 uEye; uniform sampler2D uGrain, uWet, uPaint; uniform vec4 uDigit[10]; in vec3 vPos; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; layout(location=2) out vec4 oC; layout(location=3) out vec4 oD;
/* One lamp hangs over each place. Damp asphalt shows it as a long broken column of light, and water shows it sharp. A car hides the lamp of its place, so an empty place shines. d: the direction in which we look after the ground, w: how wide the column is */
float ten(vec3 d, float w) { float x = (vPos.x + d.x / max(length(d.yz), .05) * length(LAMP - vPos.yz)) / (1.19 * PITCH) + 5., f = (fract(x) - .5) / w; return exp(-f * f) * .565 / w * smoothstep(-.02, .06, x) * smoothstep(10.02, 9.94, x); }
void main() {
  vec2 p = vPos.xy; vec3 V = normalize(uEye - vPos), P = vec3(p, 0.); vec4 g = texture(uGrain, p / 4.0), g2 = texture(uGrain, p.yx / 9.7 + .3), w = texture(uWet, plan(p));
  vec2 k = vec2(p.x / ${f3(2 * PAINT.x)} + .5, (p.y - ${f3(PAINT.y0)}) / ${f3(PAINT.y1 - PAINT.y0)}); vec2 mark = texture(uPaint, k).rg; float stone = g.b * .7 + g2.b * .3, damp = w.g, water = smoothstep(.02, .30, w.r - stone * .46), hole = smoothstep(.58, .74, w.a * .72 + g.b * .20 + g2.b * .14);
  int i = int(clamp(floor(p.x / PITCH + 5.), 0., 9.)); vec4 L = toLamp(P); float line_ = mark.r * (1. - .75 * hole), num = mark.g * (1. - .42 * hole), painted = max(line_, num), lane = smoothstep(-2.2, -3., p.y);
  vec2 bump = ((g.rg - .5) + (g2.gr - .5) * .5) * (1. - water) * mix(1., .55, damp) * (1. - .6 * painted); vec3 N = normalize(vec3(bump * .75, 1.));
  /* asphalt is nearly black when it's wet. Paint is bright, and small glass beads in it send light back */
  vec3 stoneC = vec3(.030, .037, .049) * mix(.75, 1.3, w.b) * mix(.55, 1.5, g.a * .6 + g2.a * .4) * mix(.45, 1.15, stone) * mix(1., .52, damp) * (1. - .7 * water), base = mix(stoneC, vec3(.40, .49, .58) * mix(1., .75, damp) * mix(.8, 1.1, stone), line_);
  base = mix(base, uDigit[i].rgb * .40 * mix(.82, 1.08, stone), num) * (1. - .45 * water * (1. - num)); float foot = 1. - .72 * smoothstep(5.55, 6.15, p.y); vec3 E = COOL * (.09 * side(p.x) + .74 * max(0., dot(N, L.xyz)) * L.w * foot);
  /* the wet surface: a clear mirror in water, broken streaks where the stones stick out */
  float film_ = mix(mix(.16, .95, damp) * mix(1.2, .45, stone), 1., max(water, painted * .35)), open_ = film_ * mix(.11, .21, water) * foot; vec3 R = reflect(-V, N), R0 = reflect(-V, normalize(vec3(bump * .22, 1.)));
  float to = lampOf(P), t0 = turnOf(R0); vec4 s0 = skyAt(t0, to, R0, .19, P), s1 = skyAt(turnOf(R), to, R, .12, P), s2 = skyAt(t0, to, R0, .040, P); vec3 S = mix(s0.rgb * .80 + s1.rgb * .45, s2.rgb * mix(vec3(.62, .64, .68), vec3(1.05, 1.08, 1.12), lane), water);
  float lamps = 1.3 * open_ * mix(s0.a * (.14 + .86 * ten(R0, .19)) * .85 + s1.a * (.06 + .94 * ten(R, .13)) * .50 * (1. - lane), s2.a * (.05 + .55 * ten(R0, .15)) * .64, water);
  oA = vec4(base * E, lamps); oB = vec4(open_ * S, film_ * mix(.050, .10, water)); oC = vec4(sqrt(sat(base)), num); oD = vec4(N.xy * .5 + .5, two(stone, smoothstep(.70, .97, g.a) * g.b * (1. - painted) * mix(.4, 1., damp)), two(line_, .72 * smoothstep(.45, .95, water)));
}`;
/* The moving part: the light of the cars and of the search, the numbers, and the mirrored cars. uHit: the place at which the search ended, and how far its light has changed into uHitC */
const GROUND_FS = `${HEAD}${PACK}${GROUND_LIGHT}${SKY}${TWO}uniform sampler2D uStillA, uStillB, uStillC, uStillD, uLight, uMirrorT, uStreak; uniform vec2 uSize; uniform vec4 uDigit[10], uHit; uniform vec3 uHitC; ${FLOW} in vec3 vPos; out vec4 o;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy); vec4 A = texelFetch(uStillA, t, 0), B = texelFetch(uStillB, t, 0), C = texelFetch(uStillC, t, 0), D = texelFetch(uStillD, t, 0), l = texture(uLight, plan(vPos.xy)); vec2 p = vPos.xy, at = gl_FragCoord.xy / uSize, n = D.xy * 2. - 1., sg = both(D.z), lw = both(D.w); vec3 base = C.rgb * C.rgb;
  int i = int(clamp(floor(p.x / PITCH + 5.), 0., 9.)); vec4 digit = uDigit[i]; float num = C.a, stone = sg.x, line_ = lw.x, lane = smoothstep(-2.2, -3., p.y);
  /* here: the search ended at this place. red_: it ended without a car, so the lamp over the place turns red. A light that changes its colour goes out first, so white and red never mix */
  float here = float(i == int(uHit.x + .5)) * uHit.y, red_ = step(uHitC.g, uHitC.r), mid = smoothstep(1.14, .55, abs(p.x - (float(i) - 4.5) * PITCH)); vec2 q = (p - vec2((uHit.x - 4.5) * PITCH, 1.1)) / vec2(1.75, 4.9); digit = here < .5 ? vec4(digit.rgb * (1. - 1.7 * here), digit.a * (1. - 2. * here)) : vec4(uHitC * (1.7 * here - .7), digit.a * (2. * here - 1.));
  base = mix(base, uHitC * .30, num * here);
  /* the red part of the light goes its own way, see below */
  float red = max(l.r - max(l.g, l.b), 0.); l.r -= red; float wash = mix(1. / (1. + 7. * l.g + 60. * l.g * l.g), 1., sat(uHit.y * red_ * 2.4 * exp(-dot(q, q) * .55))); red *= wash;      // the white light of the car behind washes the red of a tail light out. The light of the search stays
  vec3 c = A.rgb * l.a * (1. - num * here) + (base + sg.y * .11) * l.rgb + digit.rgb * num * (.32 + .30 * sat(digit.r * 1.5 - .45) * (1. - here)) * mix(.76, 1.04, stone) * mix(.7, 1., l.a);
  c += num * mix(digit.rgb, vec3(1.), mix(.34, .015, red_ * step(.5, here))) * digit.a * mix(.62, .78, digit.a);                                      // a place at which somebody looks
  vec2 f = flow(p); c += ICE * (f.x * .20 + f.y * .15) * mix(mix(.22, 1.75, stone * stone), 1.5, line_);
  vec4 sharp = texture(uMirrorT, at), soft = texture(uStreak, at + n * vec2(.014, .040)), m = mix(soft, sharp, lw.y * (1. - .70 * lane)); float red2 = max(m.r - max(m.g, m.b), 0.); m.r -= red2; red2 *= wash;
  float open_ = (1. - .94 * min(m.a, 1.)) * mix(.35, 1., l.a), lamps = A.a * open_ * (1. + 2.4 * uGoal.y * uRow.w * mid * float(i == int(uGoal.x / PITCH + 5.))), turned = smoothstep(.45, 1., here) * red_ * mid, white = 1. - smoothstep(0., .5, here) * red_ * mid;
  c += B.a * m.rgb + open_ * B.rgb + COOL * lamps * white;
  /* Red light on a blue ground would be purple. So where it falls, the ground loses its blue first, in a wide soft area, and then it gets red */
  float glow = red * mix(base.r, min(base.r, .06), max(num, lane)) + B.a * red2 + lamps * turned * 1.1; glow *= (1. - .75 * sat(f.x * 1.6)) * (1. - .85 * here * (1. - red_)); float grey = dot(c, vec3(.21, .72, .07)); glow = glow * glow / (glow + .70 * grey + 1e-5); float k2 = max(1. - exp(-glow / (.110 * grey + 1e-4)), uHit.y * red_ * exp(-dot(q, q) * 1.1)) * (1. - .85 * num);
  c = mix(c, grey * vec3(1., .985, .98) * (1. - .84 * line_), k2) + glow * mix(vec3(1., .052, .016), vec3(1., .030, .022), line_);
  o = pack(c * smoothstep(16., 12.6, abs(p.x)));
}`;
const WALL_VS = `${HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; uniform mat4 uVP; out vec3 vPos, vN; void main() { vPos = aPos; vN = aNormal; gl_Position = uVP * vec4(aPos, 1.); }`;
const WALL_FS = `${HEAD}${PACK}${GLOSS}${NOISE}${GROUND_LIGHT}${SKY}${UNIFORMS}uniform float uMirror; in vec3 vPos, vN; out vec4 o;
void main() {
  vec3 P = vPos, N = normalize(vN); float light = side(P.x), face = step(.5, -N.y), tone = .82 + .36 * noise(vec2(P.x * .8, P.z * 2.2 + P.y)) + .10 * (noise(P.xz * 14.) - .5); vec4 l = texture(uLight, planWall(P.xz)); vec3 E = COOL * light * mix(.50 * pulse(P.x / 1.10), .052 * smoothstep(-.2, 1.2, P.z), face) + l.rgb * face;
  float joint = smoothstep(.020, .006, abs(fract(P.x / PITCH + .5) - .5) * PITCH) * face; vec3 c = vec3(.115, .135, .165) * tone * (1. - .55 * joint) * E * smoothstep(16., 12.4, abs(P.x)); o = uMirror > .5 ? vec4(c, 1.) : pack(c);
}`;
const HAZE_FS = `${HEAD}${PACK}${GROUND_LIGHT}in vec3 vPos; out vec4 o; void main() { float z = vPos.z - WALL_HIGH, x = vPos.x / 11.; o = pack(vec3(.0085, .0205, .0440) * exp(-z * .62) * exp(-x * x) * 1.0 * mix(1., pulse(vPos.x / 1.13), .55)); }`;
/* The picture in the mirror, drawn long and soft: first in the direction to us, then a little to the sides */
const STREAK_FS = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUV; out vec4 o;
void main() { vec4 s = vec4(0.); float a = 0.; for (int i = -10; i <= 10; i++) { float x = float(i) / 10., w = exp(-x * x * 5.2); s += min(texture(uTex, vUV + uStep * float(i)), vec4(30.)) * w; a += w; } o = s / a; }`;

/* --------------------------------------------------------- light in the air */
/* The damp air shows each beam. From each pixel we go through the beam with a few steps, up to the first surface, and ask at each step whether the lamp sees this point */
const AIR_FS = `${HEAD}${GLOSS}${GROUND_LIGHT}${SPOTS}uniform sampler2D uDepth; uniform vec3 uEye, uFwd, uRight, uUp, uF; uniform vec2 uNearFar; uniform int uOne; in vec2 vUV; out vec4 o;
/* 16 numbers in a pattern of 4 x 4 pixels */
float grid4(vec2 p) { ivec2 q = ivec2(p) & 3; int a = q.x ^ q.y; return (float(((a & 1) << 3) | ((q.y & 1) << 2) | (a & 2) | ((q.y & 2) >> 1)) + .5) / 16.; }
void main() {
  vec2 s = vUV * 2. - 1.; vec3 d = normalize(uFwd + uRight * s.x + uUp * s.y); float z = textureLod(uDepth, vUV, 0.).r * 2. - 1., n = uNearFar.x, f = uNearFar.y, deep = 2. * n * f / (f + n - z * (f - n)) / dot(d, uF); int i = uOne; float kind = uSpotA[i].w, t0, t1; vec3 sum = vec3(0.);
  if (kind < 1.5) { t0 = (1.15 - uEye.z) / d.z; t1 = min(-uEye.z / d.z, deep); } else { t0 = (16. - uEye.z) / d.z; t1 = min(-uEye.z / d.z, deep); }
  if (t1 <= t0) { o = vec4(0.); return; } int M = kind < 1.5 ? 6 : 16; float j = fract(grid4(gl_FragCoord.xy) + uTurn);
  for (int k = 0; k < M; k++) { vec3 P = uEye + d * mix(t0, t1, (float(k) + j) / float(M)); float e;
    if (kind < 1.5) { vec3 v = ofCar(i, P); e = beam(v - vec3(0., .62, 0.)) / (.35 + .10 * length(v)) + beam(v + vec3(0., .62, 0.)) / (.35 + .10 * length(v)); e *= .55; } else e = shaft(i, P).y * uSpotC[i].a * smoothstep(-.8, 3.2, P.z) * mix(.42, 1., smoothstep(13., 3., P.z)) * smoothstep(15.5, 12.5, P.z);
    if (e > .002 && P.y < WALL) sum += e * masked(i, P); }
  o = vec4(uSpotC[i].rgb * uSpotB[i].z * sum / float(M) * (t1 - t0) * .040, 1.);
}`;
/* The picture of the air is small and has a pattern of 4 x 4 pixels from its few steps. This blur is exactly as wide as the pattern (weights 1/2, 1, 1, 1, 1/2 in both directions), so nothing of it is left */
const CALM_FS = `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { vec2 e = 1.33333 / vec2(textureSize(uTex, 0)); o = texture(uTex, vUV) * .0625 + (texture(uTex, vUV + vec2(e.x, 0.)) + texture(uTex, vUV - vec2(e.x, 0.)) + texture(uTex, vUV + vec2(0., e.y)) + texture(uTex, vUV - vec2(0., e.y))) * .09375 + (texture(uTex, vUV + e) + texture(uTex, vUV - e) + texture(uTex, vUV + vec2(e.x, -e.y)) + texture(uTex, vUV + vec2(-e.x, e.y))) * .140625; }`;
const DRAIN_FS = `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { vec3 a = texture(uTex, vUV).rgb; float k = max(a.r - max(a.g, a.b), 0.); k = k / (k + .0035); o = vec4(1. - k * vec3(.02, .42, .74), 1.); }`;
const COPY_FS = `${HEAD}uniform sampler2D uTex; uniform float uAlpha; in vec2 vUV; out vec4 o; void main() { o = vec4(texture(uTex, vUV).rgb, uAlpha); }`;
