/* Everything that the GPU computes.
     LOW    the blurred light on the floor and on the plate, with the beams that stand in them like in a dull mirror. A quarter of the size is enough
     RAYS   the beams in the haze, above and below the plate
     SOLID  the plate, the shutters, the floor and the wall, with the light that falls on them
     AIR    puts all of it together, for each picture, because the haze moves
     LAMP   the lamps, GLYPH the glow of the words, DOWN and UP the glare of the lens, OUT the last step
   There is no ray march and no noise from random samples: each kind of light has a formula. */
"use strict";

/* ------------------------------------------------------------------------------------------------------------------------ the room */
const ROOM = `${HEAD}
uniform vec3 uCam, uRight, uUp, uFwd, uBad; uniform vec2 uCentre, uSize, uJitter; uniform float uFocal, uPixel, uDark, uLamps;
uniform float uHole;     // radius of a hole
uniform vec4 uPlate;     // half of the length, front edge, back edge, radius of the corners
uniform vec4 uRoom;      // from the plate up to the lamps, down to the floor, thickness of the plate, depth of the blades
uniform vec4 uOpen[4], uHot[4];   // each hole: 0 closed to 1 open, and whether the pointer is on it
uniform vec4 uLamp[5];   // the lamps that shine: x, y, how far their light has come (units below the lamp), strength
uniform vec4 uTint[5];   // what their light does. Dark theme: the colour that it adds. Light theme: what it takes away from the white light, like tinted glass
uniform vec4 uBeam[15];  // three for each lamp: x and y of the hole, how far it's open (or minus the alarm, when the beam is blocked), how far the light has come below
uniform vec4 uSun;       // the light from above: movement to the side for each unit of depth, width of its soft edge, strength
#define RAD uHole
#define HIGH uRoom.x
#define DEEP uRoom.y
const float TAU = 6.2831853;
float sq(float x) { return x * x; }
float fade3(float x) { float i = inversesqrt(1. + x); return i * i * i; }
const float SPOT = 1.26;   // a beam is a little wider than a hole, so the rim of the hole catches light
const float CORE = .80;    // the bright middle of a beam: its radius squared, in radii of the hole
const float HALO = .075;   // the light that the haze spreads around a beam
const float LENS = .05;    // the light starts this far below the point where the three beams meet
vec3 ray(vec2 uv) { vec2 c = (vec2(uv.x, 1. - uv.y) * uSize + uJitter * uPixel - uCentre) / uFocal; return uFwd + uRight * c.x - uUp * c.y; }
float ramp(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3. - 2. * t); }   // like smoothstep, and a may be larger than b
float open(int i) { return uOpen[i >> 2][i & 3]; }
float hot(int i) { return uHot[i >> 2][i & 3]; }
// The middle of the hole that is nearest to p, and its number
vec2 hole(vec2 p, out int i) { float c = clamp(floor(p.x + 8.), 0., 15.); i = int(c); return vec2(c - 7.5, 0.); }
// The distance to the outline of the plate, negative inside
float outline(vec2 p) { vec2 q = abs(p - vec2(0., (uPlate.y + uPlate.z) * .5)) - vec2(uPlate.x, (uPlate.z - uPlate.y) * .5) + uPlate.w; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uPlate.w; }

// The shutter is an iris with six blades. The inner edge of a blade is an arc that is as wide as the hole, and the blade turns around a pin in the ring,
// so the open shutter is exactly round. All lengths are in radii of the hole. arc() is the middle of the arc of the first blade
const float PIN = 1.2, ARC = 1.03, TURN = .93;
vec2 arc(float shut) { float a = shut * TURN; return PIN * vec2(1. - cos(a), -sin(a)); }
// The distance from p to the edge of the opening, positive inside of it. The six blades are the same, so p is turned to the blade that is nearest
float gap(vec2 p, float open) {
  float q = length(p), d = 1. - q; if (open > .998) return d; if (open < .002) return -1.;
  vec2 c = arc(1. - open); float a = atan(p.y, p.x) - atan(-c.y, -c.x); a -= TAU / 6. * round(a / (TAU / 6.));
  return min(d, ARC - length(vec2(q * cos(a) + length(c), q * sin(a))));
}

/* The light of the lamps in the air. From the tip of its cones, each line of sight looks like a straight line in the plane of the plate. The light gets
   weaker with the square of the distance, and exactly this factor turns dt into the length on that line. So the light that we see is the integral of the
   mask (three spots, and the holes below the plate) along a straight line, and that has a formula.
   o, r: the line of sight. rough: how much a mirror picture is blurred for each unit of distance. A beam that's thinner than a pixel gets wider and
   weaker in the same way, so it never breaks into dots. up, down: the light above and below the plate */
float part(float x) { x = clamp(x, -1., 1.); return .5 + x * (.6366 - .1366 * x * x); }      // how much of a round bundle lies before x
float tail(float s, float b2) { float i = inversesqrt(b2 + s * s); return s * i * i * i * (3. * b2 + 2. * s * s); }   // the integral of the soft outer part, 1 / (b2 + s²)^2.5, up to s
void lamps(vec3 o, vec3 r, float rough, bool above, bool below, out vec3 up, out vec3 down) {
  up = down = vec3(0.); float g = -r.z, z0 = HIGH - o.z, per = length(r) / abs(g), pixel = .7 * uPixel * length(uCam) / uFocal; vec2 slope = r.xy / g;
  for (int j = 0; j < 5; j++) {
    if (float(j) >= uLamps) break;
    vec4 A = uLamp[j]; vec2 V = A.xy + HIGH * slope, E = o.xy - A.xy - slope * z0; float e = max(length(E), 1e-3), K = HIGH * e; vec2 n = E / e;
    float from = max(e, K / A.z), lens = K / LENS; vec2 sum = vec2(0.);
    for (int k = 0; k < 3; k++) {
      vec4 b = uBeam[3 * j + k]; vec2 q = b.xy - V; float a = dot(q, n), m = q.x * n.y - q.y * n.x, m2 = m * m; if (m2 > 9.) continue;      // too far away from this beam
      float z = K / max(a, K / (HIGH + DEEP + .5)), off = rough * abs(z0 - z), blur = (off + pixel) * HIGH / z, b2 = blur * blur, fade = exp(-off * 6.);     // z: how far below the lamp we pass the beam
      float S2 = SPOT * SPOT * RAD * RAD + b2, C2 = CORE * RAD * RAD + b2, keep = (S2 - b2) / S2 * fade, a2 = 6.5 * RAD * RAD + b2, t2 = a2 + m2, h = HALO * a2 * a2 * sqrt(a2) / (3. * t2 * t2) * fade;
      float rays = rough > 0. ? 1. : 1. + .20 / (1. + 30. * b2 / (RAD * RAD)) * sin(m / RAD * 8.3 + float(j * 3 + k) * 2.1) * sin(m / RAD * 3.7 + float(k) * 1.3 + float(j)), l = 0., d = 0.;   // fine rays along the beam, from the glass of the lamp
      if (above) {
        float u = 1. - m2 / S2, v = max(1. - m2 / C2, 0.);
        if (u > 0.) { float c = sqrt(S2 * u); l = (.62 * c * u + .95 * sqrt(C2 * v) * v * v) * keep * rays * max(part((lens - a) / c) - part((from - a) / c), 0.); }
        l += h * max(tail(lens - a, t2) - tail(from - a, t2), 0.);
      }
      if (below && b.z > 0.) {
        float B2 = RAD * RAD * b.z * b.z + b2, c2 = B2 - m2, to = K / b.w;
        if (c2 > 0.) { float c = sqrt(c2), r2 = m2 + c2 * .33; d = max(min(a + c, e) - max(a - c, to), 0.) * keep * rays * (.50 * sqrt(max(1. - r2 / S2, 0.)) + .62 * sq(max(1. - r2 / C2, 0.))); if (rough > 0.) d *= 1.4 * c2 / B2; }
        d += .6 * b.z * h * max(tail(e - a, t2) - tail(to - a, t2), 0.);
      }
      sum += vec2(l, d) * sqrt(z / HIGH);
    }
    sum *= 1.35 * A.w * per * HIGH / sqrt(e * e + .10); up += uTint[j].rgb * sum.x; down += uTint[j].rgb * sum.y;
  }
}
// The strength of a beam in the plane of the plate. r2: squared distance from its middle, in radii of the hole
float spot(float r2) { float c = max(1. - r2 / CORE, 0.); return .50 * sqrt(max(1. - r2 / (SPOT * SPOT), 0.)) + .62 * c * c; }
// Where a line of sight meets the plane of the plate and the floor
vec3 floorPoint(vec3 r) { return uCam + r * (-DEEP - uCam.z) / r.z; }
float fresnel(vec3 r) { return pow(1. + r.z / length(r), 5.); }
`;

/* ------------------------------------------------------------------------------------------------------------------ soft light */
const LOW_FS = `${ROOM}
in vec2 vUV; layout(location = 0) out vec4 oFloor; layout(location = 1) out vec4 oPlate; uniform float uPool;
void main() {
  vec3 r = ray(vUV), F = floorPoint(r), up, down, none; vec2 P = uCam.xy - r.xy / r.z * uCam.z; vec3 onFloor = vec3(0.), onPlate = vec3(0.);
  float away = HIGH / (HIGH + DEEP);
  for (int j = 0; j < 5; j++) {   // the wide glow around each spot
    if (float(j) >= uLamps) break; vec4 A = uLamp[j]; vec2 q = A.xy + (F.xy - A.xy) * away; float here = smoothstep(HIGH - .5, HIGH, A.z), f = 0., p = 0.;
    for (int k = 0; k < 3; k++) {
      vec4 b = uBeam[3 * j + k]; vec2 v = (q - b.xy) / RAD, w = (P - b.xy) / RAD; if (b.z > 0.) f += smoothstep(HIGH + DEEP - .5, HIGH + DEEP, b.w) * b.z * fade3(dot(v, v) * .18);
      p += here * (1. - max(-b.z, 0.)) * fade3(dot(w, w) * .27);
    }
    onFloor += uTint[j].rgb * f * A.w; onPlate += uTint[j].rgb * p * A.w;
  }
  lamps(F, vec3(r.xy, -r.z), .17, false, true, none, down); lamps(vec3(P, 0.), vec3(r.xy, -r.z), .16, true, false, up, none);
  oFloor = vec4(uDark > .5 ? onFloor * uPool * .055 + down * (.19 + 1.1 * fresnel(r)) : onFloor * .16 + down * .12, 1.);
  oPlate = vec4(uDark > .5 ? onPlate * .055 + up * .10 : onPlate * .24 + up * .35, 1.);
}`;
const RAYS_FS = `${ROOM}
in vec2 vUV; layout(location = 0) out vec4 oUp; layout(location = 1) out vec4 oDown;
void main() { vec3 up, down; lamps(uCam, ray(vUV), 0., true, true, up, down); oUp = vec4(up, 1.); oDown = vec4(down, 1.); }`;

/* ---------------------------------------------------------------------------------------------------------------- solid things */
const SOLID_FS = `${ROOM}${NOISE}
in vec2 vUV; out vec4 o4; uniform sampler2D uOnFloor, uOnPlate; uniform vec3 uMetal, uSteel, uFloor, uWall, uWallFar, uWash, uSky, uFront, uUnder, uBlade, uShade; uniform float uPool, uGrain, uFill;
// Fine lines from the brush, along the plate
float brush(vec2 p) { return (noise(vec2(p.x * .10, p.y * 38.)) + .9 * noise(vec2(p.x * .31 + 9., p.y * 71.))) / 1.9 - .5; }
// What the metal reflects. The brush lines blur everything across them, so only the sides count: three wide soft lights above the plate
float lights(float x) { return ramp(-8.6, -5.2, x) * (1. - ramp(-3.6, -.6, x)) * .75 + ramp(-1.8, 1.2, x) * (1. - ramp(2.4, 5.2, x)) + ramp(4.6, 7., x) * (1. - ramp(7.4, 10., x)) * .6; }
float above(vec3 R, float x) { return (.22 + .78 * lights(x + 2.4 * R.x / max(R.z, .3))) * ramp(.10, .95, R.z); }
// The wall behind the plate, at the height z
vec3 wall(float x, float z) { z -= mix(2.6, 1.0, uDark); float g = exp(-z * z * mix(.05, .10, uDark) - x * x * mix(.014, .022, uDark)); return mix(uWallFar, uWall, g); }
// The light from above in the haze below the plate (light theme). The plate keeps it away, and an open hole lets a shaft of it through. In the plane of
// the plate, seen along this light, the line of sight is a straight line again. Returns the lit share of the depth
float shafts(vec3 r) {
  vec2 d = r.xy / -r.z, P = uCam.xy + d * uCam.z, v = d - uSun.xy; vec2 lo = vec2(-uPlate.x, uPlate.y), hi = vec2(uPlate.x, uPlate.z), a = (lo - P) / v, b = (hi - P) / v;
  float in0 = max(max(min(a.x, b.x), min(a.y, b.y)), 0.), in1 = min(min(max(a.x, b.x), max(a.y, b.y)), DEEP), dark = max(in1 - in0, 0.), light = 0., len = length(v);
  int i; vec2 h = hole(vec2(P.x - v.x * P.y / v.y, 0.), i), q = h - P; float m = (q.x * v.y - q.y * v.x) / len, along = dot(q, v) / (len * len), R = RAD * open(i), c2 = R * R - m * m;
  if (c2 > 0.) { float c = sqrt(c2) / len; light = max(min(along + c, DEEP) - max(along - c, 0.), 0.); }
  return (DEEP - dark + light) / DEEP;
}
/* The floor. In the dark hall the light of the lamps is added. In the sun a beam is tinted glass: it takes the other colours away */
vec3 floorAt(vec3 r) {
  vec3 F = floorPoint(r); float t9 = (9. - uCam.y) / r.y, far = smoothstep(2.5, 12., F.y); vec3 back = wall(uCam.x + r.x * t9, max(uCam.z + r.z * t9, -DEEP)); if (far >= 1.) return back;
  float away = HIGH / (HIGH + DEEP), wide = ramp(-1.1, 1.6, outline(F.xy)); vec3 add = vec3(0.), low = texture(uOnFloor, vUV).rgb, c;
  for (int j = 0; j < 5; j++) {   // the pools of light
    if (float(j) >= uLamps) break; vec4 A = uLamp[j]; vec2 q = A.xy + (F.xy - A.xy) * away; float light = 0.; vec3 tone = uTint[j].rgb;
    for (int k = 0; k < 3; k++) { vec4 b = uBeam[3 * j + k]; vec2 w = (q - b.xy) / RAD; float r2 = dot(w, w); if (b.z > 0. && r2 < 1.6) light += smoothstep(HIGH + DEEP - .5, HIGH + DEEP, b.w) * spot(r2) * smoothstep(-.04, .04, gap(w, b.z)); }
    if (light > 0.) add += (tone * light + uDark * max(tone.r, max(tone.g, tone.b)) * vec3(.60, .88, 1.) * light * light * light * .55) * A.w;      // the middle of a strong light is nearly white
  }
  // the polish: the floor is a dull mirror for the wall and the plate
  vec3 m = vec3(r.xy, -r.z); vec2 P = F.xy + m.xy * DEEP / m.z; float under = ramp(.5, -.9, outline(P)) * mix(.45, 1., uDark), tw = (9. - F.y) / m.y, fres = fresnel(r); vec3 mirror = mix(wall(F.x + m.x * tw, -DEEP + m.z * tw), uUnder, under);
  float stone = .80 + .26 * noise(F.xy * 3.1) + .14 * noise(F.xy * 11. + 7.);      // polished concrete is never quite even
  if (uDark > .5) c = uFloor * stone * (uSky * (.35 + .65 * wide) * exp(-F.x * F.x * .014 - sq(F.y + .6) * .085) + add * uPool + low) + (.16 + .94 * fres) * mirror;
  else {
    // the plate throws a shadow, and an open hole lets a round spot of the sun through. The sun comes in at an angle, so the thickness of the plate cuts a little off the spot
    vec2 p = F.xy - uSun.xy * DEEP; int i; vec2 h = hole(p, i), v = (p - h) / RAD; float s = uSun.z, spotOf = min(gap(v, open(i)), 1. - length(v + uSun.xy * uRoom.z / RAD * .3)), lit = 1. - ramp(s, -s, outline(p)) * (1. - ramp(-s * .8, s * .8, RAD * spotOf));
    c = uFloor * (uSky * (.78 + .22 * wide) * exp(-(add * 2.6 + low) * .25) + uWash * lit * exp(-add * 2.6 - low)); c = mix(c, mirror, .06 + .94 * fres) * mix(uShade, vec3(1.), shafts(r));
  }
  return mix(c, back, far);
}
/* The light of the lamps on the metal. xyz: the spots, w: the spots of blocked beams */
vec4 spots(vec2 P) {
  vec4 S = vec4(0.);
  for (int j = 0; j < 5; j++) {
    if (float(j) >= uLamps) break; float here = uLamp[j].w * smoothstep(HIGH - .5, HIGH, uLamp[j].z);
    for (int k = 0; k < 3; k++) { vec4 b = uBeam[3 * j + k]; vec2 v = (P - b.xy) / RAD; float r2 = dot(v, v), stop = max(-b.z, 0.); if (r2 < 1.6) S += here * spot(r2) * vec4(uTint[j].rgb * (1. - stop), stop); }
  }
  return S;
}
// Light of the hall on metal, and then the light of the lamps on it. give: how well this place throws the light of the lamps towards us, soft: the glow
// around the spots. Red doesn't mix with the blue of the metal, it takes its place: a mixture would be brown or purple
vec3 lamplit(vec3 metal, vec3 hall, vec4 S, float give, vec3 soft) {
  float red = sat(S.w * 1.4);
  if (uDark > .5) return metal * (hall * (1. - red) * (1. - .8 * red) + soft) + uSteel * S.rgb * give + uBad * S.w * give * 1.35;
  return mix(metal * hall * exp(-S.rgb * 1.5 * (.6 + .5 * give) - soft), uBad * (.42 + .62 * give), smoothstep(.10, .24, S.w));
}
void main() {
  vec3 r = ray(vUV), o = uCam; float g = -r.z, far = o.z / g;
  vec2 d = r.xy / g, P = o.xy + d * o.z;                                            // the point on the upper side, and how far the line of sight moves sideways for each unit of depth
  vec2 px = vec2(far / uFocal * uPixel); px.y *= length(r) / g;                     // the size of a pixel on the plate
  float top = outline(P), low = outline(P + d * uRoom.z), wt = length(vec2(dFdx(top), dFdy(top))), wl = length(vec2(dFdx(low), dFdy(low)));
  float onTop = sat(.5 - top / max(wt, 1e-5)), solid = max(onTop, sat(.5 - low / max(wl, 1e-5))), through = 0.; vec3 c = vec3(0.);
  if (solid > 0.) {
    int i; vec2 h = hole(P, i), p = (P - h) / RAD; float op = open(i), rho = length(p), w = length(p / max(rho, 1e-4) * px) / RAD, inside = sat(.5 + (1. - rho) / w) * onTop;
    vec3 R0 = normalize(vec3(r.xy, g)), soft = texture(uOnPlate, vUV).rgb;
    if (onTop < 1.) {   // the front of the plate, with a fine bevel that catches the light
      float s = sat((uPlate.y - P.y) / d.y / uRoom.z), l = lights(P.x);
      c = uMetal * (uFront * (.55 + .45 * l) * (1. - .55 * s) + uWash * (.35 + .65 * l) * exp(-s * s * 90.) * .75 + soft * uDark);
    }
    if (onTop > 0.) {
      vec4 S = spots(P); float b = brush(P); vec3 hall = uWash * above(normalize(R0 + vec3(0., 0., b * .10)), P.x) * (1. + b * uGrain) + uSky * uFill;
      hall += uWash * exp(-top * top / (.020 * .020)) * .5 * (.4 + .6 * lights(P.x)) * ramp(.6, -.7, P.y);                    // the bevel at the front
      float rim = exp(-sq((rho - 1.035) / .035)); vec2 q = p / max(rho, 1e-3); hall += (uWash * rim * (.15 + .85 * ramp(-.4, 1., q.y)) + uWash * hot(i) * exp(-sq((rho - 1.16) / .055)) * 1.2) * uSteel / uMetal;   // and around the hole
      vec3 t = lamplit(uMetal, hall, S, .80 + .9 * b + .7 * rim, soft * (1. + 1.5 * b));
      if (inside > 0.) {
        // the wall of the hole: where does the line of sight hit it?
        vec2 v = d / RAD; float a = dot(v, v), bb = dot(p, v), s = (-bb + sqrt(max(bb * bb - a * (dot(p, p) - 1.), 0.))) / a; vec2 nw = -(p + v * s); float deep = sat(s / uRoom.z);
        vec4 W = vec4(0.);
        for (int j = 0; j < 5; j++) {
          if (float(j) >= uLamps) break; vec4 A = uLamp[j]; float l = A.w * smoothstep(HIGH - .5, HIGH, A.z) * (.30 + 1.3 * max(-dot((h - A.xy) / HIGH, nw), 0.)) * (1. - .55 * deep);
          for (int k = 0; k < 3; k++) { vec4 e = uBeam[3 * j + k]; if (distance(e.xy, h) < .1) W += l * vec4(uTint[j].rgb * step(0., e.z), max(-e.z, 0.)); }
        }
        vec3 in3 = lamplit(uSteel, uWash * (.06 + .34 * sq(max(nw.x * .5 - nw.y * .8, 0.))) * (1. - .75 * deep) + uSky * uFill * .35 * (1. - .6 * deep), W, .55, vec3(0.));
        // the blades
        vec2 pb = p + v * uRoom.w, pl = p + v * uRoom.z; float at = sat(.5 + (1. - length(pb)) / w), free = op < .002 ? 0. : sat(.5 + gap(pb, op) / w); through = at * free * sat(.5 + (1. - length(pl)) / w) * inside;
        if (at > 0. && free < 1.) {
          vec2 c0 = arc(1. - op); float e[6]; mat2 T = mat2(.5, .8660254, -.8660254, .5); for (int k = 0; k < 6; k++) { e[k] = length(pb - c0) - ARC; c0 = T * c0; }
          vec3 sum = vec3(0.); float all = 0., turn = (1. - op) * TURN;
          for (int k = 0; k < 6; k++) {
            float over = e[(k + 1) % 6], cover = sat(.5 + e[k] / w) * sat(.5 - over / w); if (cover <= 0.) continue;   // the next blade lies on this one
            float an = float(k) * TAU / 6. + turn; vec2 dir = vec2(cos(an), sin(an)); vec3 Rb = reflect(-R0 * vec3(-1., -1., 1.), normalize(vec3(dir * .24, 1.)));
            float shade = 1. - .60 * exp(over / .11), edge = exp(-e[k] * e[k] / .0020), tilt = sq(.5 + .5 * dot(dir, vec2(.35, .94)));
            vec3 l = uWash * (uBlade.x + (uBlade.y * above(Rb, P.x) + uBlade.z * tilt) * (.45 + .55 * lights(P.x + 1.6 * dir.x))) + uSky * uFill * .8; l = l * shade + uWash * edge * uBlade.z * .5;
            sum += cover * lamplit(uSteel, l, S, (.55 + .55 * tilt) * shade + .5 * edge, soft); all += cover;
          }
          in3 = mix(in3, sum / max(all, .02) * (.62 + .38 * smoothstep(0., .4, 1. - length(pb - vec2(0., .12)))), at * (1. - free));
        }
        t = mix(t, in3, inside);
      }
      c = mix(c, t, onTop);
    }
  }
  float see = max(1. - solid, through); if (see > 0.) c = mix(c, floorAt(r), see);
  o4 = vec4(c, 1. - see);
}`;

/* -------------------------------------------------------------------------------------------------------- the light in the air */
/* The haze: soft folds and veils that repeat, so that the texture can move. Two different ones in r and g, from noise without a visible grid */
const HAZE_FS = `${HEAD}${NOISE}
in vec2 vUV; out vec4 o4;
float lean(vec2 i, vec2 f, float n) { vec2 g = hash2(mod(i, n) + n * 7.3) * 2. - 1.; return dot(normalize(g + 1e-3), f); }
float tile(vec2 p, float n) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(lean(i, f, n), lean(i + vec2(1, 0), f - vec2(1, 0), n), u.x), mix(lean(i + vec2(0, 1), f - vec2(0, 1), n), lean(i + 1., f - 1., n), u.x), u.y); }
float cloud(vec2 p, float n) { float a = 1., s = 0.; for (int k = 0; k < 5; k++) { s += a * tile(p * n, n); n *= 2.; a *= .5; } return s; }
void main() {
  vec2 w = vec2(cloud(vUV + .13, 3.), cloud(vUV + .71, 3.)), v = vec2(cloud(vUV + w * .10 + .4, 3.), cloud(vUV + w * .10 + .9, 3.));
  o4 = vec4(sat(.5 + .62 * cloud(vUV + v * .13, 3.)), sat(.5 + .62 * cloud(vUV.yx + w * .11 + .3, 4.)), 0., 1.); }`;
/* uSharp: 0 while something moves (Quick), 1 when the picture in full resolution is ready (Fine) */
const AIR_FS = `${ROOM}
in vec2 vUV; out vec4 o4; uniform sampler2D uQuick, uQuickUp, uQuickDown, uFine, uFineUp, uFineDown, uHaze; uniform vec4 uDrift; uniform vec3 uVeil; uniform float uThick, uSharp;
void main() {
  vec4 S = vec4(0.); vec3 up = vec3(0.), down = vec3(0.);
  if (uSharp < 1.) { S = texture(uQuick, vUV); up = texture(uQuickUp, vUV).rgb; down = texture(uQuickDown, vUV).rgb; }
  if (uSharp > 0.) { S = mix(S, texture(uFine, vUV), uSharp); up = mix(up, texture(uFineUp, vUV).rgb, uSharp); down = mix(down, texture(uFineDown, vUV).rgb, uSharp); }
  vec3 r = ray(vUV); float t = (.4 - uCam.y) / r.y; vec2 q = vec2(uCam.x + t * r.x, uCam.z + t * r.z);      // the haze lies in an upright plane through the beams
  float n = texture(uHaze, q * vec2(.034, .070) + uDrift.xy).r, fine = texture(uHaze, q * vec2(.071, .150) + uDrift.zw).g, wisp = texture(uHaze, q * vec2(.185, .330) - uDrift.zw * 1.7).r, dense = .16 + .95 * n + .55 * fine + .80 * (wisp - .5) + .10; dense = max(dense, .1) * mix(1., dense, .6);
  vec3 light = (up + down * (1. - S.a)) * uThick;                                                             // the plate hides what is below it
  if (uDark > .5) o4 = vec4(S.rgb + light * dense + uVeil * exp(-sq(q.x / 5.4) - sq((q.y - 1.3) / 1.8)) * n * (.4 + 1.2 * fine), 1.);
  else o4 = vec4(S.rgb * exp(-light * (.68 + .32 * dense) * (1. - .85 * sat((S.r - max(S.g, S.b)) * 2.5))), 1.);   // the red spot of a blocked beam stays clear behind the end of its beam
}`;

/* ------------------------------------------------------------------------------------------------------------- lamps and words */
const LAMP_VS = `${ROOM}uniform vec4 uBox[5]; flat out int vI; out vec2 vUV;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec4 b = uBox[gl_InstanceID]; vec2 p = mix(b.xy, b.zw, q) / uSize; vUV = vec2(p.x, 1. - p.y); vI = gl_InstanceID; gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;
const LAMP_FS = `${ROOM}uniform vec4 uCan[5], uGlow[5]; uniform vec3 uSteel, uWash, uSky; flat in int vI; in vec2 vUV; out vec4 o4;
void main() {
  vec4 C = uCan[vI]; vec3 r = ray(vUV), o = uCam; vec2 q = o.xy - C.xy, k = normalize(r.xy); float z0 = HIGH - .03, z1 = z0 + .52, rad = .2, side = q.x * k.y - q.y * k.x, mid = -dot(q, k), len = length(r.xy);
  float px = mid / len / uFocal * uPixel, hit = mid - sqrt(max(rad * rad - side * side, 0.)), z = o.z + r.z / len * hit; vec2 cap = q + r.xy * (z1 - o.z) / r.z;
  float body = sat(.5 + (rad - abs(side)) / px) * sat(.5 + (z1 - z) / px) * sat(.5 + (z - z0) / px), lid = sat(.5 + (rad - length(cap)) / (px * 1.6)), a = max(body, lid); if (a <= 0.) discard;
  vec2 n = (q + k * hit) / rad; float v = (z - z0) / (z1 - z0);
  float lines = .10 + .85 * exp(-sq((n.x + .52) / .16)) + .30 * exp(-sq((n.x - .66) / .20)) + .10 * (1. - abs(n.x));
  vec3 c = uSteel * (uWash * lines * 1.4 + uSky * .4) * (.55 + .45 * v); c *= 1. - .7 * exp(-sq((v - .72) / .025));
  float ring = ramp(.15, .13, v); c = mix(c, uGlow[vI].rgb * (.04 + 2.6 * C.z) + uSteel * uSky * .3, ring);
  vec3 top = uSteel * (uWash * (.55 + .25 * cap.x / rad) + uSky * .4) + uSteel * uWash * exp(-sq((length(cap) / rad - .95) / .05)) * .8; c = mix(c, top, lid);
  o4 = vec4(c, 1.) * a * C.w;
}`;
/* The words as light, before the glare of the lens. The sharp letters come later, from Type.put */
const GLYPH_VS = `${HEAD}uniform vec4 uBox[5], uUV[5]; uniform vec4 uInk[5]; uniform vec2 uSize; flat out vec4 vInk; out vec2 vUV;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vUV = mix(uUV[gl_InstanceID].xy, uUV[gl_InstanceID].zw, q); vInk = uInk[gl_InstanceID]; vec2 p = mix(uBox[gl_InstanceID].xy, uBox[gl_InstanceID].zw, q) / uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
const GLYPH_FS = `${HEAD}uniform sampler2D uTex; flat in vec4 vInk; in vec2 vUV; out vec4 o4; void main() { o4 = vec4(vInk.rgb * vInk.a * texture(uTex, vUV).r, 0.); }`;

/* -------------------------------------------------------------------------------------------------------------------- the lens */
const DOWN_FS = `${HEAD}in vec2 vUV; out vec4 o4; uniform sampler2D uTex; uniform float uTop;
void main() { vec2 h = 1. / vec2(textureSize(uTex, 0)); vec3 c = texture(uTex, vUV).rgb * 4.; c += texture(uTex, vUV + h).rgb + texture(uTex, vUV - h).rgb + texture(uTex, vUV + vec2(h.x, -h.y)).rgb + texture(uTex, vUV + vec2(-h.x, h.y)).rgb; o4 = vec4(min(c / 8., uTop), 1.); }`;
const UP_FS = `${HEAD}in vec2 vUV; out vec4 o4; uniform sampler2D uTex, uFine; uniform float uMore;
void main() { vec2 h = 1. / vec2(textureSize(uTex, 0)); vec3 c = texture(uTex, vUV + vec2(-h.x, 0.)).rgb + texture(uTex, vUV + vec2(h.x, 0.)).rgb + texture(uTex, vUV + vec2(0., h.y)).rgb + texture(uTex, vUV + vec2(0., -h.y)).rgb;
  c += 2. * (texture(uTex, vUV + h * .5).rgb + texture(uTex, vUV - h * .5).rgb + texture(uTex, vUV + vec2(h.x, -h.y) * .5).rgb + texture(uTex, vUV + vec2(-h.x, h.y) * .5).rgb); o4 = vec4(texture(uFine, vUV).rgb + uMore * c / 12., 1.); }`;
/* film() makes the night a little bluer than the page is. This one pixel holds the difference. */
const ZERO_FS = `${HEAD}${FILM}out vec4 o4; uniform vec3 uPage; void main() { o4 = vec4(srgb(uPage) - film(uPage) + (grain(gl_FragCoord.xy) - .5) / 220., 1.); }`;
const OUT_FS = `${HEAD}${FILM}in vec2 vUV; out vec4 o4; uniform sampler2D uTex, uGlare, uZero; uniform vec2 uSize; uniform vec3 uPage, uGround; uniform float uBloom, uRim, uDark;
void main() {
  vec3 c = texture(uTex, vUV).rgb; if (uBloom > 0.) c += uBloom * texture(uGlare, vUV).rgb;
  // small differences go out before they reach the rim, so the picture has no frame
  vec2 q = abs(vUV * 2. - 1.); q *= q * sqrt(q); float e = q.x + q.y; vec3 more = c - uGround, d = abs(more);
  c = uGround + more * mix(1. - smoothstep(.30, 1., e), 1., smoothstep(.03, .22, max(d.r, max(d.g, d.b))));
  vec3 s = film(c); if (uDark > .5) s += texelFetch(uZero, ivec2(0), 0).rgb * (1. - smoothstep(.115, .175, max(s.r, max(s.g, s.b))));
  o4 = vec4(intoPage(s, vUV, uSize, uPage, uRim), 1.);
}`;
