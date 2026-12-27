/* The figure manhattan-distance (chapter 19): a city whose streets are a grid with two axes. A way of light leads from A
   along the streets to B.

   The city is a scene in three dimensions, and this file draws it with WebGL 2. It runs as a worker that owns the canvas of
   the figure, so a busy page can't stop the picture. The page only says how large the canvas is, which theme it has and what
   the reader does, and the worker answers with the coordinates of A and B. The same file also works in the page, where it
   draws the picture for paper.

   One picture needs these steps: a map of the heights and the light's view (only while houses move), the mirror image of the
   city for the water, the city itself in HDR with four samples per pixel, the glow, the tone curve, and on top of all the
   axes, the braces and the texts. */
(() => {
  "use strict";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, soft = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const STREET = 0.13;      // half the width of a street. The next street is 1 away.
  const SHORE = -0.2;       // the land begins here in the south and in the west
  const BAY = 0.62;         // and behind the last street, it goes on to the west

  /* ================================================================ the camera
     X goes to the right, Z goes away from the reader, and Y goes up. The camera turns around a point between the streets. Behind
     the last street, the ground curves down like the surface of a small planet, so that one looks down at the streets and still
     sees the skyline from the side. */
  function lens({ w, h, nx, ny, left, right, low, pitch, far, round }) {
    const one = w / (nx + left + right), at = 0.45 * ny, front = far - at * Math.cos(pitch), F = one * front;
    return { w, h, F, far, pitch, round, bend: ny + BAY, x: nx / 2, z: at, cx: one * (left + nx / 2), cy: h - low - (F * at * Math.sin(pitch)) / front };
  }
  function pose(L, yaw = 0, tilt = 0) {
    const p = L.pitch + tilt, sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(yaw), cy = Math.cos(yaw);
    const f = [sy * cp, -sp, cy * cp], r = [cy, 0, -sy], u = [sy * sp, cp, cy * sp], eye = [L.x - f[0] * L.far, -f[1] * L.far, L.z - f[2] * L.far];
    return {
      f, r, u, eye,
      // a place in the city → a place in the picture and its distance
      to(x, y, z) {
        const a = Math.max(z - L.bend, 0) / L.round, q = [x - eye[0], (a ? (Math.cos(a) - 1) * L.round + y * Math.cos(a) : y) - eye[1], (a ? L.bend + (L.round + y) * Math.sin(a) : z) - eye[2]], d = dot(q, f);
        return [L.cx + (L.F * dot(q, r)) / d, L.cy - (L.F * dot(q, u)) / d, d];
      },
      // a place in the picture → the place on the ground, or at another height
      ground(px, py, y = 0) {
        const a = (px - L.cx) / L.F, b = (L.cy - py) / L.F, d = [0, 1, 2].map((i) => f[i] + r[i] * a + u[i] * b), t = (y - eye[1]) / d[1];
        return [eye[0] + d[0] * t, eye[2] + d[2] * t];
      },
    };
  }

  /* ================================================================ the city */
  const random = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // What the walls look like (the shader has the same list): stone, bands of windows, glass, stone with few windows, a crown in floodlight, a thing on a roof, a mast
  const STONE = 0, BANDS = 1, GLASS = 2, QUIET = 3, CROWN = 4, PLAIN = 5, MAST = 6;
  // Some well-known towers of Manhattan. Each part is [half its width, half its depth, bottom, top, style, how much narrower its top is, …].
  const steps = (...list) => list;
  const TOWERS = {
    empire: steps([0.24, 0.15, 0, 0.14, STONE], [0.18, 0.12, 0.14, 0.4, STONE], [0.125, 0.1, 0.4, 1.26, STONE], [0.095, 0.112, 0.4, 1.36, GLASS], [0.075, 0.075, 1.36, 1.46, CROWN], [0.05, 0.05, 1.46, 1.54, CROWN], [0.026, 0.026, 1.54, 1.68, CROWN, 0.55], [0.008, 0.008, 1.68, 1.98, MAST, 0.3]),
    chrysler: steps([0.17, 0.15, 0, 0.3, STONE], [0.125, 0.115, 0.3, 0.52, STONE], [0.092, 0.092, 0.52, 1.02, STONE], [0.088, 0.088, 1.02, 1.12, CROWN, 0.86], [0.074, 0.074, 1.12, 1.22, CROWN, 0.72], [0.052, 0.052, 1.22, 1.32, CROWN, 0.52], [0.027, 0.027, 1.32, 1.42, CROWN, 0.35], [0.009, 0.009, 1.42, 1.66, MAST, 0]),
    oneworld: steps([0.135, 0.135, 0, 0.14, PLAIN], [0.135, 0.135, 0.14, 1.66, GLASS, 0.72], [0.098, 0.098, 1.66, 1.69, CROWN], [0.01, 0.01, 1.69, 2.12, MAST, 0.2]),
    park432: steps([0.066, 0.066, 0, 1.66, QUIET]),
    steinway: steps([0.1, 0.09, 0, 0.12, STONE], [0.04, 0.075, 0.12, 1.2, GLASS], [0.04, 0.058, 1.2, 1.45, GLASS], [0.04, 0.04, 1.45, 1.62, GLASS], [0.04, 0.022, 1.62, 1.76, CROWN]),
    rock: steps([0.22, 0.09, 0, 0.42, STONE], [0.17, 0.075, 0.42, 0.86, STONE], [0.13, 0.066, 0.86, 1.03, STONE]),
    citigroup: steps([0.1, 0.1, 0.0, 0.98, BANDS], [0.1, 0.1, 0.98, 1.13, CROWN, 1, 0.04, 0.09]),
    hudson: steps([0.13, 0.11, 0, 0.9, GLASS, 0.9], [0.117, 0.099, 0.9, 1.44, GLASS, 0.62], [0.072, 0.06, 1.44, 1.53, CROWN, 0.4, 0.4, 0.03]),
    woolworth: steps([0.15, 0.12, 0, 0.42, STONE], [0.075, 0.075, 0.42, 0.78, STONE], [0.058, 0.058, 0.78, 0.86, CROWN], [0.052, 0.052, 0.86, 0.99, CROWN, 0.06]),
    bryant: steps([0.14, 0.11, 0, 0.72, GLASS, 0.94], [0.13, 0.103, 0.72, 1.12, GLASS, 0.72, 0.8], [0.009, 0.009, 1.12, 1.42, MAST, 0.2]),
    metlife: steps([0.24, 0.12, 0, 0.16, BANDS], [0.2, 0.07, 0.16, 0.94, BANDS], [0.19, 0.06, 0.94, 0.98, PLAIN]),
  };
  /* The houses of all blocks that the camera sees. Each house is a stack of boxes and can sink into the ground. A box has these
     numbers: x and z of its middle, half its width and depth, its bottom and its top, how much narrower its top is in x and in z,
     how far its top is moved in z, a random number, its style, and z of the house (for the curved ground). */
  const BOX = 12;
  function city(L, cam, nx, ny, small) {
    const boxes = [], houses = [], lamps = [], taken = [];
    let now = null;
    const begin = (x, z, hx, hz, tall) => houses.push((now = { x, z, hx, hz, tall, first: boxes.length, n: 0, down: 0, goal: 0, speed: 0, dim: 0, off: 0, wait: 0 }));
    const put = (x, z, hx, hz, y0, y1, style, seed, tx = 1, tz = tx, move = 0) => { boxes.push([x, z, hx, hz, y0, y1, tx, tz, move, seed, style, now.z]); now.n++; };
    const seen = (x, z, tall) => { const [a, b] = cam.to(x, 0, z), [, c] = cam.to(x, tall, z); return a > -70 && a < L.w + 70 && c < L.h + 30 && b > -30; };

    // The well-known towers stand where the ground begins to curve.
    const list = small ? [["oneworld", 0.13, 2.2], ["rock", 0.27, 1.7], ["empire", 0.4, 2], ["steinway", 0.55, 2.35], ["chrysler", 0.7, 2], ["park432", 0.87, 2.3]]
      : [["woolworth", 0.055, 1.75], ["oneworld", 0.15, 2.3], ["hudson", 0.245, 2.1], ["rock", 0.325, 1.7], ["empire", 0.42, 2], ["steinway", 0.525, 2.45], ["bryant", 0.592, 2.0], ["chrysler", 0.675, 1.95], ["park432", 0.76, 2.4], ["citigroup", 0.845, 2.05], ["metlife", 0.935, 1.8]];
    for (const [name, at, back] of list) {
      const z = ny + back, a = cam.to(0, 0, z), b = cam.to(1, 0, z), x = (at * L.w - a[0]) / (b[0] - a[0]), parts = TOWERS[name], seed = 500 + 37 * houses.length;
      begin(x, z, parts[0][0], parts[0][1], Math.max(...parts.map((p) => p[3])));
      for (const [hx, hz, y0, y1, style, tx = 1, tz = tx, move = 0] of parts) put(x, z, hx, hz, y0, y1, style, seed, tx, tz, move);
      lamps.push([x, parts[parts.length - 1][3] + 0.01, z, 7 * at * 40]);
      taken.push([x, z, parts[0][0] + 0.03, parts[0][1] + 0.03]);
    }

    for (let j = 0; j < ny + 5; j++) for (let i = -14; i < nx + 15; i++) {
      if (i < 0 && j <= ny) { if (j < ny) continue; }
      const r = random(7919 * (i + 31) + 104729 * (j + 7));
      if (!seen(i + 0.5, j + 0.5, 1.4)) continue;
      const lo = STREET + 0.022, far = j + 0.5 - ny, east = soft((i + 0.4 - nx) / 4.5), north = soft((far + 0.3) / 2.1);
      // Low houses stand between the streets of the reader, and higher ones around them.
      const usual = 0.15 + 0.62 * east + 0.62 * north, wild = 0.2 + 0.85 * east + 0.8 * north;
      const front = i < 0 && j === ny ? BAY + 0.05 : lo;
      const cut = (a, b, n) => { const at = [a]; for (let k = 1; k < n; k++) at.push(a + ((b - a) * (k + (r() - 0.5) * 0.45)) / n); at.push(b); return at; };
      const xs = cut(lo, 1 - lo, r() < 0.45 ? 2 : 3);
      for (let k = 0; k + 1 < xs.length; k++) {
        const zs = cut(front, 1 - lo, front > lo ? 1 : r() < 0.2 ? 1 : r() < 0.62 ? 2 : 3);
        for (let q = 0; q + 1 < zs.length; q++) {
          const gap = 0.009, hx = (xs[k + 1] - xs[k]) / 2 - gap, hz = (zs[q + 1] - zs[q]) / 2 - gap, x = i + (xs[k] + xs[k + 1]) / 2, z = j + (zs[q] + zs[q + 1]) / 2;
          const t = r(), H = clamp(usual * (0.55 + 0.7 * r()) + wild * t ** 4, 0.07, 1.55), seed = Math.floor(r() * 900);
          if (taken.some(([a, b, c, d]) => Math.abs(x - a) < hx + c && Math.abs(z - b) < hz + d)) continue;
          house(x, z, hx, hz, H, seed, r);
        }
      }
    }
    function house(x, z, hx, hz, H, seed, r) {
      begin(x, z, hx, hz, H);
      const kind = r();
      let ax = hx, az = hz, ox = x, oz = z;
      if (H > 0.34 && kind < 0.62) {
        // The upper floors step back, as the building law of 1916 wanted it.
        const n = H > 0.8 ? 3 + (r() < 0.5) : 2 + (r() < 0.3), style = r() < 0.7 ? STONE : QUIET;
        let y = 0;
        for (let k = 0; k < n; k++) {
          const top = k === n - 1 ? H : H * mix(0.34, 0.92, (k + 0.25 + 0.5 * r()) / (n - 0.5));
          put(ox, oz, ax, az, y, top, style, seed);
          y = top; if (k === n - 1) break;
          const a = 0.62 + 0.24 * r(), b = 0.62 + 0.24 * r();
          ox += (r() - 0.5) * ax * (1 - a) * 0.9; oz += (r() - 0.5) * az * (1 - b) * 0.9; ax *= a; az *= b;
        }
        if (H > 0.85 && r() < 0.35) { put(ox, oz, ax * 0.92, az * 0.92, H, H + 0.13 * r() + 0.07, CROWN, seed, 0.08); return; }
      } else if (H > 0.5) {
        const a = hx > 0.13 ? 0.6 + 0.3 * r() : 0.9, b = hz > 0.13 ? 0.6 + 0.3 * r() : 0.9;
        put(x, z, hx, hz, 0, 0.09 + 0.06 * r(), PLAIN, seed);
        ax *= a; az *= b;
        put(x, z, ax, az, 0.09, H, kind < 0.8 ? GLASS : BANDS, seed);
      } else put(x, z, hx, hz, 0, H, kind < 0.5 ? STONE : kind < 0.72 ? QUIET : kind < 0.88 ? BANDS : GLASS, seed);
      // small things on the roof: the house of the lift, and tanks for water
      for (let k = 0, n = Math.min(ax, az) < 0.045 ? 0 : 1 + (r() < 0.6); k < n; k++) {
        const w = 0.012 + 0.022 * r(), d = 0.012 + 0.018 * r(), px = ox + (r() - 0.5) * 2 * (ax - w - 0.012), pz = oz + (r() - 0.5) * 2 * (az - d - 0.012), top = 0.014 + 0.02 * r();
        put(px, pz, w, d, H, H + top, PLAIN, seed);
      }
    }

    const F = new Float32Array(BOX * boxes.length);
    boxes.forEach((b, i) => F.set(b, BOX * i));
    return { F, n: boxes.length, houses, down: new Float32Array(2 * boxes.length), lamps: new Float32Array(lamps.flat()), lights: lamps.length };
  }

  /* ================================================================ shaders */
  const NAMES = ["eye", "right", "up", "fwd", "lens", "bend", "map", "sunX", "sunY", "sunZ", "sun", "sunC", "sky", "floor", "haze", "sea", "a", "c", "b", "hueX", "hueY", "size", "look", "edge", "soft", "field"];
  const cap = (s) => `u${s[0].toUpperCase()}${s.slice(1)}`;
  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
layout(std140) uniform Scene { vec4 ${NAMES.map(cap).join(", ")}; };
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(vec3 p) { return vec3(pcg(uvec3(ivec3(floor(p)) + 4096))) / 4294967295.; }
float land(vec2 g) {      // how far a place is from the shore, and less than 0 in the water
  vec2 q = ${SHORE.toFixed(3)} + .12 - g; float a = .12 - length(max(q, 0.)) - min(max(q.x, q.y), 0.), b = g.y - uBend.x, h = clamp(.5 + .5 * (a - b) / .22, 0., 1.);
  return mix(b, a, h) + .22 * h * (1. - h);
}
`;
  const PLACE = `
vec3 bend(vec3 p, float mid) { float f = max(mid - uBend.x, 0.) / uBend.y, s = sin(f), c = cos(f), d = p.z - mid; return vec3(p.x, (c - 1.) * uBend.y - d * s + p.y * c, (f > 0. ? uBend.x + s * uBend.y : mid) + d * c + p.y * s); }
vec4 clip(vec3 p) { vec3 q = p - uEye.xyz; float x = dot(q, uRight.xyz), y = dot(q, uUp.xyz), z = dot(q, uFwd.xyz); return vec4(uLens.x * x + uLens.y * z, uLens.z * y + uLens.w * z, uBend.z * z + uBend.w, z); }
`;
  /* The light: the sun or the moon with soft shadows, the sky (less of it between high houses), and the way from A to B, which
     is a long lamp. */
  const LIGHT = `
uniform sampler2D uHigh, uMirror, uDepth; uniform sampler2DShadow uShade;
vec2 disc(int i, float n) { float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / n); return r * vec2(cos(a), sin(a)); }
float open(vec3 p, vec3 n) {
  float o = 1.;
  for (int i = 0; i < 4; i++) {
    float r = .06 * exp2(float(i)), h = textureLod(uHigh, (p.xz + n.xz * r * 1.1 - uMap.xy) * uMap.zw, log2(r * uMap.z * float(textureSize(uHigh, 0).x)) + .4).r - p.y;
    o *= 1. - clamp(h / (1.5 * r), 0., 1.) * (.62 - .1 * float(i));
  }
  return o;
}
float shade(vec3 p, vec3 n) {
  vec4 q = vec4(p + n * .014, 1.); vec3 s = vec3(dot(uSunX, q), dot(uSunY, q), dot(uSunZ, q));
  if (dot(n, uSun.xyz) <= 0.) return 0.;
  float sum = 0., k = 0., w, lit = 0.;
  for (int i = 0; i < 12; i++) { float d = textureLod(uDepth, s.xy + disc(i, 12.) * uSoft.x, 0.).r; if (d < s.z - .001) { sum += s.z - d; k += 1.; } }
  if (k < .5) return 1.;
  w = clamp(sum / k * uSoft.y, uSoft.z, uSoft.x);
  for (int i = 0; i < 24; i++) lit += textureLod(uShade, vec3(s.xy + disc(i, 24.) * w, s.z - .0012), 0.);
  return lit / 24.;
}
float near(vec3 p, vec3 a, vec3 b, out vec3 v) { vec3 d = b - a; v = a + d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0., 1.) - p; return length(v); }
vec3 beam(vec3 p, vec3 n) {
  vec3 v, w; float d = near(p, uA.xyz, uC.xyz, v), e = near(p, uC.xyz, uB.xyz, w);
  float f = max(0., 1. - d / uSoft.w), g = max(0., 1. - e / uSoft.w);
  return pow(uHueX.rgb, vec3(1. + .4 * uLook.x)) * f * f * (max(dot(n, v) / (d + 1e-4), 0.) * .8 + .2) / (1. + 55. * d * d) + pow(uHueY.rgb, vec3(1. + .4 * uLook.x)) * g * g * (max(dot(n, w) / (e + 1e-4), 0.) * .8 + .2) / (1. + 55. * e * e);
}
vec3 light(vec3 p, vec3 n, float o) { return uSunC.rgb * max(dot(n, uSun.xyz), 0.) * shade(p, n) + mix(uFloor.rgb, uSky.rgb, .5 + .5 * n.y) * o + beam(p, n) * uHueX.w; }
vec3 air(vec3 c, float z) { return mix(c, uHaze.rgb, 1. - exp(-max(z - uLook.z, 0.) * uHaze.w)); }
`;
  /* Houses. uPass: 0 the city, 1 its mirror image, 2 the map of the heights, 3 the light's view */
  const HOUSE_VS = `${COMMON}${PLACE}
layout(location = 0) in vec3 aV; layout(location = 1) in vec3 aN; layout(location = 2) in vec4 aPlace; layout(location = 3) in vec4 aTall; layout(location = 4) in vec4 aKind; layout(location = 5) in vec2 aDown;
uniform int uPass;
out vec3 vP, vN; out vec2 vCell, vAlong; out float vZ, vOff; flat out vec4 vKind; flat out vec2 vHalf;
const vec2 PITCH[7] = vec2[7](vec2(.046, .052), vec2(.085, .048), vec2(.030, .058), vec2(.052, .058), vec2(.030, .05), vec2(9.), vec2(9.));
void main() {
  float y0 = max(aTall.x - aDown.x, 0.), y1 = max(aTall.y - aDown.x, 0.); vec2 h = aPlace.zw * mix(vec2(1.), aTall.zw, aV.y);
  vec3 p = vec3(aPlace.x + aV.x * h.x, mix(y0, y1, aV.y), aPlace.y + aV.z * h.y + aKind.x * aV.y);
  vP = p; vKind = aKind;
  vec2 lean = aPlace.zw * (1. - aTall.zw) / max(aTall.y - aTall.x, .001);
  vN = normalize(aN + vec3(0., abs(aN.x) * lean.x + abs(aN.z) * lean.y, 0.));
  float along = aN.x != 0. ? aV.z : aV.x, wide = aN.x != 0. ? aPlace.w : aPlace.z; vec2 pitch = PITCH[int(aKind.z + .5)];
  vCell = vec2((along * .5 + .5) * max(1., floor(2. * wide / pitch.x + .5)), (p.y + aDown.x) / pitch.y); vOff = aDown.y;
  if (aN.y > .5) { vAlong = aV.xz; vHalf = aPlace.zw * aTall.zw; } else { vAlong = vec2(along, aV.y); vHalf = vec2(wide, y1 - y0); }
  if (uPass == 2) gl_Position = vec4((p.xz - uMap.xy) * uMap.zw * 2. - 1., 0., 1.);
  else if (uPass == 3) { vec4 q = vec4(p, 1.); gl_Position = vec4(vec3(dot(uSunX, q), dot(uSunY, q), dot(uSunZ, q)) * 2. - 1., 1.); }
  else gl_Position = clip(bend(uPass == 1 ? vec3(p.x, -p.y, p.z) : p, aKind.w));
  vZ = gl_Position.w;
}`;
  const HOUSE_FS = `${COMMON}${LIGHT}
in vec3 vP, vN; in vec2 vCell, vAlong; in float vZ, vOff; flat in vec4 vKind; flat in vec2 vHalf; out vec4 o;
const vec2 PANE[7] = vec2[7](vec2(.5, .54), vec2(.88, .5), vec2(.64, .84), vec2(.42, .5), vec2(.6, .8), vec2(0.), vec2(0.));
const float LIT[7] = float[7](.30, .42, .36, .15, .95, 0., 0.);
void main() {
  vec3 n = normalize(vN), r = rnd(vec3(vKind.y, 11., 5.)); vec2 w = max(fwidth(vCell), 1e-4); int style = int(vKind.z + .5); bool roof = vN.y > .8;
  float night = uLook.x, px = vZ / uSize.z, open_ = open(vP, n), quiet = (1. - smoothstep(.2, 2.4, vP.x - uField.x)) * (1. - smoothstep(-.1, .9, vP.z - uField.y)) * step(0., vP.x);
  vec3 stone = mix(vec3(.80, .82, .85) + .07 * r.x, mix(vec3(.050, .066, .105), vec3(.075, .085, .12), r.x), night), glow = vec3(0.), c;
  float rim;
  if (roof) {
    vec2 e = (1. - abs(vAlong)) * vHalf; rim = 1. - smoothstep(px * .5, px * 1.5, min(e.x, e.y));
    stone = mix(stone * 1.06, stone * .8, night);
  } else {
    vec2 e = vec2((1. - abs(vAlong.x)) * vHalf.x, (1. - vAlong.y) * vHalf.y); rim = (1. - smoothstep(px * .4, px * 1.4, min(e.x, e.y))) * .7;
    if (style < 5) {
      // The windows. The part of the pixel that is glass is calculated exactly, so nothing flickers.
      vec2 id = floor(vCell), f = vCell - id, a = .5 - .5 * PANE[style], b = 1. - a, q = clamp((min(f + .5 * w, b) - max(f - .5 * w, a)) / w, 0., 1.);
      float glass = q.x * q.y, far = smoothstep(.55, 1.2, max(w.x, w.y)), all = PANE[style].x * PANE[style].y;
      vec3 k = rnd(vec3(id + 64. * vec2(vN.x > .5 ? 3. : vN.x < -.5 ? 1. : 0., 0.), vKind.y)), line = rnd(vec3(id.y, vKind.y, 77.));
      float often = LIT[style] * mix(.45, 1.5, style == 1 ? step(.45, line.x) : line.x * .6 + .2) * mix(1., .45, quiet), on = step(k.x, often), power = .35 + 1.5 * k.y * k.y * k.y + .5 * line.z;
      vec3 tone = mix(vec3(1., .82, .60), vec3(.58, .78, 1.), smoothstep(.12, .5, r.y * .75 + k.z * .25));
      if (style == 4) { on = 1.; power = 1.5; tone = mix(vec3(.72, .86, 1.), vec3(1., .86, .66), step(.7, r.z)); }
      glow = tone * mix(on * power * glass, often * .75 * all, far) * night * mix(1., .40, smoothstep(0., 5., vZ - uLook.z + 1.2)) * mix(1., .55, smoothstep(.3, 3.5, vP.x - uField.x)) * mix(1., .26, quiet) * (1. - .93 * vOff);
      stone = mix(stone, mix(vec3(.52, .60, .70), vec3(.012, .02, .045), night), mix(glass, all, far) * mix(style == 2 ? .62 : .5, .9, night));
      if (style == 4) glow += vec3(.5, .66, 1.) * .25 * night;
    } else if (style == 6) glow = vec3(.6, .75, 1.) * .5 * night;
  }
  if (style == 5 && max(vHalf.x, vHalf.y) < .036) rim *= 1. - .85 * night * quiet;      // small things on the roofs between the streets
  c = stone * light(vP, n, open_) + glow;
  // At night, the light of the streets rises up the walls, and the edges catch the light of the sky.
  c += night * (stone + .01) * vec3(.62, .78, 1.) * (roof ? 0. : .85 * exp(-max(vP.y, 0.) / .07));
  c += rim * mix(vec3(.05), vec3(.045, .085, .19) * (.5 + .9 * min(vP.y, 1.2)), night);
  o = vec4(air(c, vZ), 1.);
}`;
  const MAP_FS = `${COMMON}
in vec3 vP; out vec4 o; void main() { o = vec4(vP.y, 0., 0., 1.); }`;
  /* The ground: streets, blocks and water in one large plane, which follows the curve behind the last street */
  const GROUND_VS = `${COMMON}${PLACE}
out vec2 vG; out float vZ;
void main() {
  int r = (gl_VertexID >> 1), s = gl_VertexID & 1; float z = r == 0 ? -9. : uBend.x + float(r - 1) * uBend.y * .032;
  vG = vec2(s == 0 ? -34. : 40., z); gl_Position = clip(bend(vec3(vG.x, 0., z), z)); vZ = gl_Position.w;
}`;
  const GROUND_FS = `${COMMON}${LIGHT}
in vec2 vG; in float vZ; out vec4 o;
float spot(ivec2 i) { uvec2 v = uvec2(i + 32768) * uvec2(1597334673u, 3812015801u); uint n = (v.x ^ v.y) * 1597334673u; n ^= n >> 15u; return float(n * 2246822519u >> 8u) / 16777216.; }
// smooth noise and its slope
vec3 noise(vec2 p) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  float a = spot(i), b = spot(i + ivec2(1, 0)), c = spot(i + ivec2(0, 1)), d = spot(i + ivec2(1, 1));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y - .5, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
vec3 waves(vec2 p, float t) {
  vec3 h = vec3(0.); float a = .55; mat2 m = mat2(.8, -.6, .6, .8), turn = mat2(1.);
  for (int i = 0; i < 4; i++) { vec3 k = noise(p + vec2(.31, .77) * t * (1. + .5 * float(i))); h += a * vec3(k.x, turn * k.yz); a *= .52; p = m * p * 1.93 + 7.7; turn = turn * transpose(m) * 1.93; }
  return h;
}
void main() {
  float night = uLook.x, d = land(vG), t = uEye.w; vec2 px = fwidth(vG), uv = gl_FragCoord.xy / uSize.xy; vec3 p = vec3(vG.x, 0., vG.y), n = vec3(0., 1., 0.), c;
  float ashore = smoothstep(-px.y, px.y, d);
  if (d > -px.y) {
    vec2 s = abs(vG - floor(vG + .5)), w = max(px, .002); float ax = 1. - smoothstep(${STREET.toFixed(3)} - w.x, ${STREET.toFixed(3)} + w.x, s.x), az = 1. - smoothstep(${STREET.toFixed(3)} - w.y, ${STREET.toFixed(3)} + w.y, s.y), quay = step(vG.y, uBend.x) * (1. - step(-.13, min(vG.x, vG.y))), street = max(max(ax * step(-.13, vG.y), az * step(-.13, vG.x)), quay);
    float o_ = open(p, n);
    vec3 stone = mix(mix(vec3(.80, .83, .87), vec3(.66, .71, .78), street), mix(vec3(.040, .050, .078), vec3(.020, .026, .044), street), night);
    c = stone * light(p, n, o_);
    if (night > .01) {
      vec2 near_ = exp(-pow((s - .1) / .07, vec2(2.))); vec3 lit = vec3(.44, .64, 1.) * (street * .024 + .036 * max(near_.x * ax, near_.y * az) * (1. - quay));
      vec3 wet = textureLod(uMirror, uv + vec2(0., .004), 1.5).rgb * .22 * street;
      c += night * (lit + wet);
    }
    // The grid: a thin line in the middle of each street that has a number. The streets with the number 0 are the axes.
    vec2 thin = min(vec2(1.), .0052 / px + .25) * exp(-pow(s / max(px * .72, .0042), vec2(2.))), zero = step(abs(vG), vec2(.5)), last = uField.xy + zero.yx * uField.zw, inside = smoothstep(-.012, .0, vG.yx) * smoothstep(last.yx + .012, last.yx, vG.yx) * smoothstep(-.1, 0., vG) * step(vG, uField.xy + .1);
    vec2 wide = min(vec2(1.), .011 / px + .3) * exp(-pow(s / max(px * 1.15, .0078), vec2(2.))) * zero * inside, one = thin * inside; float gap = smoothstep(.05, .1, min(near(p, vec3(uA.x, 0., uA.z), vec3(uC.x, 0., uC.z), n), near(p, vec3(uC.x, 0., uC.z), vec3(uB.x, 0., uB.z), n))), axis = max(wide.x, wide.y) * gap, grid = max(one.x, one.y) * gap;
    c = mix(c + night * (vec3(.060, .21, .72) * grid + vec3(.115, .235, .47) * axis), mix(c, mix(vec3(.40, .50, .66), vec3(.115, .165, .26), axis), max(.55 * grid, .92 * axis)), 1. - night);
    // the shore: a thin line of light
    float line = exp(-pow((d - .012) / max(.007, px.y * .7), 2.)); c = mix(c, mix(vec3(.52, .61, .73), vec3(.16, .28, .56), night), line * .7);
    c = mix(uSea.rgb, c, ashore);
  }
  if (ashore < 1.) {
    // The water mirrors the lights, and its small waves make them long.
    vec3 h = waves(vG * vec2(3.4, 8.) + vec2(0., t * .12), t * .55); float out_ = clamp(-d * 1.5, 0., 1.), calm = clamp(1.4 - vZ * .045, .25, 1.);
    vec3 r = vec3(0.); float all = 0.;
    for (int i = 0; i < 13; i++) { float k = (float(i) - 3.) / 9., g = exp(-k * k * 2.6); vec4 m = textureLod(uMirror, uv + vec2(h.y * (.0010 + .0022 * out_), k * (.020 + .17 * out_) + h.z * .0016), 1. + 1.2 * out_); r += m.rgb * g; all += g; }
    r /= all;
    float gleam = clamp(.5 + .5 * h.z * calm, 0., 1.);
    vec3 dark = uSea.rgb + vec3(.010, .024, .066) * gleam * gleam + r * (2.1 + 1.6 * h.x), day = uSea.rgb * (.985 + .05 * gleam) + min(r, .8) * .10;
    vec3 sea = mix(day, dark, night) + beam(p, vec3(0., 1., 0.)) * uHueX.w * .05;
    c = mix(sea, c, ashore);
  }
  o = vec4(air(c, vZ), 1.);
}`;
  const SKY_VS = `${COMMON}
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 1., 1.); }`;
  const SKY_FS = `${COMMON}
out vec4 o;
void main() {
  float t = max((gl_FragCoord.y - uSize.w) / uSize.y, 0.), night = uLook.x, x = gl_FragCoord.x / uSize.x - .46; vec3 c = mix(mix(uHaze.rgb, vec3(.030, .105, .36) * (.55 + .6 * exp(-x * x * 9.)), night), uEdge.rgb, 1. - exp(-t * mix(9., 8.5, night)));
  o = vec4(c, 0.);
}`;
  /* The way from A to B is a tube of light with a round corner. aT: the part (0 along x, 1 the corner, 2 along y), the place in it, and the angle around the tube */
  const WAY_VS = `${COMMON}${PLACE}
layout(location = 0) in vec3 aT; uniform int uPass; out vec3 vP, vN; out float vLen, vTurn, vZ;
void main() {
  vec3 a = uA.xyz, c = uC.xyz, b = uB.xyz; vec2 d = vec2(c.x - a.x, b.z - c.z), l = abs(d), s = vec2(d.x < 0. ? -1. : 1., d.y < 0. ? -1. : 1.); float r = min(.13, .5 * min(l.x, l.y)), u = aT.y, x, z, len; vec2 t;
  if (aT.x < .5) { x = mix(a.x, c.x - s.x * r, u); z = a.z; t = vec2(s.x, 0.); len = u * (l.x - r); vTurn = 0.; }
  else if (aT.x < 1.5) { float f = u * 1.5707963; x = c.x - s.x * r + s.x * r * sin(f); z = c.z + s.y * r - s.y * r * cos(f); t = vec2(s.x * cos(f), s.y * sin(f)); len = l.x - r + 2. * r * u; vTurn = u; }
  else { x = c.x; z = mix(c.z + s.y * r, b.z, u); t = vec2(0., s.y); len = l.x + r + u * (l.y - r); vTurn = 1.; }
  if (l.x < .001) vTurn = 1.; else if (l.y < .001) vTurn = 0.;
  vec3 side = vec3(-t.y, 0., t.x); vN = side * cos(aT.z) + vec3(0., 1., 0.) * sin(aT.z);
  vP = vec3(x, mix(uA.w, uC.w, smoothstep(0., 1., vTurn)), z) + vN * uB.w; vLen = len;
  gl_Position = clip(bend(uPass == 1 ? vec3(vP.x, -vP.y, vP.z) : vP, vP.z)); vZ = gl_Position.w;
}`;
  const WAY_FS = `${COMMON}${LIGHT}
in vec3 vP, vN; in float vLen, vTurn, vZ; out vec4 o;
void main() {
  vec3 n = normalize(vN), v = normalize(uEye.xyz - vP), hue = mix(uHueX.rgb, uHueY.rgb, smoothstep(.2, .8, vTurn)); float night = uLook.x, all = abs(uC.x - uA.x) + abs(uB.z - uC.z), f = max(dot(n, v), 0.);
  float tail = uSun.w - vLen, run = smoothstep(-.12, 0., tail) * exp(-max(tail, 0.) * 2.2) * uHueY.w;
  float k = abs(fract(vLen + .5) - .5), mark = (1. - smoothstep(.022, .022 + 1.4 * fwidth(vLen), k)) * step(.4, vLen) * step(vLen, all - .4);
  vec3 h = normalize(v + uSun.xyz), day = hue * (.42 + .75 * light(vP, n, 1.)) + pow(max(dot(n, h), 0.), 60.) * .55 + .10 * pow(1. - f, 3.) + run * .30;
  vec3 deep = pow(hue, vec3(1.4)), dark = deep * (.60 + .80 * f) + mix(deep, vec3(1.), .5) * (pow(f, 6.) * .26 + run * (.45 + 1.9 * f));
  o = vec4(mix(day, dark, night) * mix(1., mix(.62, .3, night), mark), 1.);
}`;
  /* The red lights on the towers. aL: the place, and a number that shifts its rhythm */
  const LAMP_VS = `${COMMON}${PLACE}
layout(location = 0) in vec4 aL; out vec2 vQ; flat out vec3 vC; out float vZ;
void main() {
  vec4 p = clip(bend(aL.xyz, aL.z)); vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float r = max(uSize.z / p.w * .013, 1.4);
  vC = vec3(2.2, .10, .07) * (.25 + .75 * smoothstep(-.2, .5, sin(uEye.w * 1.7 + aL.w))) * uLook.x;
  p.xy += q * 2.2 * r / uSize.xy * 2. * p.w; p.z -= .004 * p.w; gl_Position = p; vQ = q * 2.2; vZ = p.w;
}`;
  const LAMP_FS = `${COMMON}
in vec2 vQ; flat in vec3 vC; in float vZ; out vec4 o; void main() { float a = exp(-dot(vQ, vQ) * 1.1); o = vec4(vC * a * exp(-max(vZ - uLook.z, 0.) * uHaze.w * .7), 0.); }`;

  const FULL = `#version 300 es
precision highp float; out vec2 vUV; void main() { vUV = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;
  const DOWN = `#version 300 es
precision highp float; uniform sampler2D uFrom; uniform vec4 uHow; in vec2 vUV; out vec4 o;
vec3 at(float x, float y) { vec3 c = texture(uFrom, vUV + vec2(x, y) / vec2(textureSize(uFrom, 0))).rgb; if (uHow.x > 0.) { float m = max(c.r, max(c.g, c.b)); c *= max(m - uHow.y, 0.) / max(m, 1e-4); c /= 1. + max(c.r, max(c.g, c.b)) * .5; } return c; }
void main() {
  vec3 a = at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.), b = at(-2., -2.) + at(2., -2.) + at(-2., 2.) + at(2., 2.), c = at(-2., 0.) + at(2., 0.) + at(0., -2.) + at(0., 2.);
  o = vec4(a * .125 + b * .03125 + c * .0625 + at(0., 0.) * .125, 1.);
}`;
  const UP = `#version 300 es
precision highp float; uniform sampler2D uFrom; uniform vec4 uHow; in vec2 vUV; out vec4 o;
void main() {
  vec2 s = 1. / vec2(textureSize(uFrom, 0)); vec3 c = texture(uFrom, vUV).rgb * 4.;
  for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2. - 1.; c += texture(uFrom, vUV + d * s).rgb + texture(uFrom, vUV + vec2(d.x * float(i > 1), d.y * float(i < 2)) * s).rgb * 2.; }
  o = vec4(c / 16. * uHow.x, 1.);
}`;
  const LAST = `${COMMON}
uniform sampler2D uPicture, uBloom; uniform float uGlow; in vec2 vUV; out vec4 o;
// The curve of ACES film with the matrices of Stephen Hill: very bright colours turn white, as on film.
vec3 film(vec3 c) {
  c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c;
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);
}
// For the day: the colours stay as they are, and only the brightest ones are pressed together (after the PBR Neutral curve of Khronos).
vec3 clear_(vec3 c) {
  float m = max(c.r, max(c.g, c.b)), s = .8, d = 1. - s; if (m < s) return c;
  float q = 1. - d * d / (m + d - s); c *= q / m; return mix(c, vec3(q), 1. - 1. / (.15 * (m - q) + 1.));
}
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  float night = uLook.x; vec3 c = texture(uPicture, vUV).rgb + texture(uBloom, vUV).rgb * uGlow;
  c = srgb(mix(clear_(c), film(c * 1.35), night));
  // The picture fades into the surface of the figure.
  vec2 s = uSize.xy / uLook.y, e = vUV * s; float f = smoothstep(0., 46., e.x) * smoothstep(0., 46., s.x - e.x) * smoothstep(0., 30., e.y) * smoothstep(0., 16., s.y - e.y);
  float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  o = vec4((c + g / 255.) * f, f);
}`;

  /* What lies on top of the picture: soft discs, rings, lines and texts, each in its own rectangle. aHow: the kind (0 a text, 1 the dark
     ground behind a text, 2 a disc, 3 a ring, 4 a line) and up to three sizes; aWhat: the place in the sheet of the texts, or the ends of the line */
  const TOP_VS = `#version 300 es
precision highp float; layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aHow; layout(location = 2) in vec4 aWhat; layout(location = 3) in vec4 aInk; uniform vec2 uView;
out vec2 vQ, vT; flat out vec4 vHow, vWhat, vInk;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vQ = aBox.xy + c * aBox.zw; vT = mix(aWhat.xy, aWhat.zw, c); vHow = aHow; vWhat = aWhat; vInk = aInk; gl_Position = vec4(vQ.x / uView.x * 2. - 1., 1. - vQ.y / uView.y * 2., 0., 1.); }`;
  const TOP_FS = `#version 300 es
precision highp float; uniform sampler2D uSheet; uniform float uPx; in vec2 vQ, vT; flat in vec4 vHow, vWhat, vInk; out vec4 o;
void main() {
  int kind = int(vHow.x + .5); float a = 0.;
  if (kind == 0) a = texture(uSheet, vT).r;
  else if (kind == 1) { vec2 s = vHow.y / uPx / vec2(textureSize(uSheet, 0)); for (int i = 0; i < 20; i++) { float r = sqrt((float(i) + .5) / 20.), b = float(i) * 2.39996; a += textureLod(uSheet, vT + r * s * vec2(cos(b), sin(b)), 1.).r; } a = 1. - exp(-a * .20 * vHow.z); }
  else if (kind == 2) a = 1. - smoothstep(vHow.y - max(vHow.z, .5 * uPx), vHow.y + max(vHow.z, .5 * uPx), length(vQ - vWhat.xy));
  else if (kind == 3) a = clamp((vHow.z - abs(length(vQ - vWhat.xy) - vHow.y)) / uPx + .5, 0., 1.);
  else { vec2 d = vWhat.zw - vWhat.xy, q = vQ - vWhat.xy; float l = length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-6), 0., 1.)); a = vHow.z > 0. ? exp(-pow(max(l - vHow.y, 0.) / vHow.z, 2.)) : clamp((vHow.y - l) / uPx + .5, 0., 1.); }
  a *= vInk.a; o = vec4(vInk.rgb * a, a);
}`;

  /* ================================================================ texts
     All texts stand in white on one black sheet, and the renderer gives them their colours. A text is a list of parts: [text, font]
     or a space in em. The fonts are those of the page: g for Geist, m and i for the formulas, and s for a small number below the line. */
  const FACE = { g: ["Geist", ""], m: ["KaTeX_Main", ""], i: ["KaTeX_Math", "italic "], s: ["KaTeX_Main", ""] };
  const bars = (v, n) => [["|", "m"], [v, "i"], ["2", "s"], 0.2, ["\u2212", "m"], 0.2, [v, "i"], ["1", "s"], ["|", "m"], 0.28, ["=", "m"], 0.28, [String(n), "m"]];
  function sheet(c, k, words) {
    const { width: W, height: H } = c, g = c.getContext("2d"), at = {}, pad = 8;
    let x = 0, y = 0, tall = 0;
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
    for (const [key, [parts, size, weight = 400]] of Object.entries(words)) {
      const run = (px, py) => {
        let w = 0;
        for (const p of parts) {
          if (typeof p === "number") { w += p * size * k; continue; }
          const [face, style] = FACE[p[1]];
          g.font = `${style}${p[1] === "g" ? weight : 400} ${size * k * (p[1] === "s" ? 0.72 : 1)}px "${face}", ${p[1] === "g" ? "sans-serif" : "serif"}`;
          if (px != null) g.fillText(p[0], px + w, py + (p[1] === "s" ? 0.17 * size * k : 0));
          w += g.measureText(p[0]).width;
        }
        return w;
      };
      const w = run(null), a = Math.ceil(w + 2 * pad * k), b = Math.ceil((1.25 * size + 2 * pad) * k);
      if (x + a > W) { x = 0; y += tall; tall = 0; }
      run(x + pad * k, Math.round(y + b / 2 + 0.35 * size * k));
      at[key] = { u: [x / W, y / H, (x + a) / W, (y + b) / H], w: a / k, h: b / k, wide: w / k, high: 0.95 * size };
      x += a; tall = Math.max(tall, b);
    }
    return at;
  }

  /* ================================================================ where the labels stand
     The braces and the four texts must not cover each other, the points, the way or the numbers of the axes. There are few places for
     each of them, so all combinations are tried. The first place of each list is the usual one, as in a drawing on paper. */
  const over = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  const box = ([x, y], w, h, more = 0) => [x - w / 2 - more, y - h / 2 - more, w + 2 * more, h + 2 * more];
  const strip = (p, q, more) => [Math.min(p[0], q[0]) - more, Math.min(p[1], q[1]) - more, Math.abs(p[0] - q[0]) + 2 * more, Math.abs(p[1] - q[1]) + 2 * more];
  const NEXT = 0.2, DEEP = 0.15, ABOVE = 0.07;      // a brace begins this far from the way, it's so deep, and it floats so high
  const SHIFTS = [0, 3, 6].flatMap((e) => range(13, (i) => [(i - 6) / 12, e]));
  const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  function curl(from, to, deep) {      // a brace between two numbers of an axis, as a list of [place along the axis, distance]
    const l = Math.abs(to - from), s = Math.min(from, to), r = Math.min(0.12, l / 4), h = l / 2, list = [], arc = range(7, (i) => (i / 6) * Math.PI / 2);
    if (l < 0.02) return list;
    for (const f of arc) list.push([r * (1 - Math.cos(f)), (deep / 2) * Math.sin(f)]);
    for (const f of arc) list.push([h - r + r * Math.sin(f), deep / 2 + (deep / 2) * (1 - Math.cos(f))]);
    for (let i = 12; i >= 0; i--) list.push([l - list[i][0], list[i][1]]);
    return list.map(([u, v]) => [s + u, v]);
  }
  function numbers(cam, { nx, ny }) {
    return [...range(nx + 1, (i) => { const p = shore(cam, 0, i); return { axis: 0, i, at: [p[0], p[1] + 13] }; }), ...range(ny + 1, (i) => { const p = shore(cam, 1, i); return { axis: 1, i, at: [p[0] - 13, p[1]] }; })];
  }
  // The names of the coordinates stand next to their numbers: x1 and x2 below them, and y1 and y2 on their left. Two that share a number stand side by side.
  function names(a, b) {
    const one = (g) => (a[g] === b[g] ? 1 : 0), x = 10 * one(0), y = 8 * one(1);
    return [{ key: "x1", axis: 0, i: a[0], off: [-x, 29] }, { key: "x2", axis: 0, i: b[0], off: [x, 29] }, { key: "y1", axis: 1, i: a[1], off: [-29, y] }, { key: "y2", axis: 1, i: b[1], off: [-29, -y] }];
  }
  const shore = (cam, axis, v) => (axis ? cam.to(SHORE, 0, v) : cam.to(v, 0, SHORE));
  function arrange(cam, view, a, b, size) {
    const [ax, ay] = a, [bx, by] = b, dx = Math.abs(bx - ax), dy = Math.abs(by - ay), right = bx >= ax ? 1 : -1, up = by >= ay ? 1 : -1, R = view.dot, P = (x, z, y = 0.05) => cam.to(x, y, z);
    const A = P(ax, ay), B = P(bx, by), left = Math.min(ax, bx), low = Math.min(ay, by), sum = (list, f) => list.reduce((s, q) => s + f(q), 0);
    const way = [...range(dx, (i) => strip(P(left + i, ay), P(left + i + 1, ay), 5)), ...range(dy, (i) => strip(P(bx, low + i), P(bx, low + i + 1), 5))], signs = [...numbers(cam, view).map((n) => box(n.at, 22, 12)), ...names(a, b).map(({ axis, i, off }) => { const p = shore(cam, axis, i); return box([p[0] + off[0], p[1] + off[1]], 15, 13); }), box(view.name.x, 24, 13), box(view.name.y, 24, 13)], points = [A, B].map((p) => box(p, 2 * R, 2 * R, 2));
    const covers = (q, list) => 4 * sum(list, (r) => over(q, r)), outside = (q) => 40 * (q[2] * q[3] - over(q, [7, 5, view.w - 14, view.h - 10]));
    // a brace, and its text, which can stand a little beside the tip of the brace
    const place = (side, at, off, q, brace, fee) => { const p = P(at[0], at[1], ABOVE), t = { side, at, off, brace, box: box([p[0] + off[0], p[1] + off[1]], q.wide, q.high, 2) }; t.fee = fee + outside(t.box) + covers(t.box, [...way, ...signs, ...points]) + sum(brace, (r) => outside(r) / 40 + covers(r, signs) / 8); return t; };
    const xs = !dx ? [null] : [-1, 1].flatMap((side) => SHIFTS.map(([s, e]) => place(side, [(ax + bx) / 2, ay + side * (NEXT + DEEP)], [s * size.x.wide, -side * (size.x.high / 2 + 4 - e)], size.x, range(dx, (i) => strip(P(left + i, ay + side * NEXT, ABOVE), P(left + i + 1, ay + side * (NEXT + DEEP), ABOVE), 1)), (side > 0 ? 60 : ay ? 0 : 90) + 90 * Math.abs(s) + 5 * e)));
    const ys = !dy ? [null] : [right, -right].flatMap((side) => [0, 0.5, -0.5, 1, -1, 1.6, -1.6].map((s) => place(side, [bx + side * (NEXT + DEEP * 0.8), (ay + by) / 2], [side * (size.y.wide / 2 + 5), s * size.y.high], size.y, range(dy, (i) => strip(P(bx + side * NEXT, low + i, ABOVE), P(bx + side * (NEXT + DEEP * 0.8), low + i + 1, ABOVE), 1)), (side !== right ? 60 : 0) + (side < 0 && !bx ? 200 : 0) + 40 * Math.abs(s))));
    // the coordinates of a point: above it, and on its outer side, if there's room
    const texts = (p, q, other, fee) => AROUND.map(([u, v]) => { const off = u && v ? [u * (0.62 * R + q.wide / 2 + 1), v * (0.62 * R + q.high / 2 + 1)] : [u * (R + 5 + q.wide / 2), v * (R + 4 + q.high / 2)], t = { off, box: box([p[0] + off[0], p[1] + off[1]], q.wide, q.high, 2) }; t.fee = fee(u, v) + outside(t.box) + covers(t.box, [...way, ...signs, other]); return t; });
    const as = texts(A, size.a, points[1], (u, v) => (dx ? (u === right ? 9 : u ? 0 : 3) : u ? 0 : 6) + (v < 0 ? 0 : v ? 8 : 4)), bs = texts(B, size.b, points[0], (u, v) => (u === right ? 0 : u ? 5 : 2) + (dy ? (v === -up ? 0 : v ? 12 : 5) : v < 0 ? 0 : 6));
    let best = null;
    for (const x of xs) for (const y of ys) {
      const both = [x, y].filter(Boolean), all = both.flatMap((q) => [q.box, ...q.brace]), base = sum(both, (q) => q.fee) + (x && y ? covers(x.box, [y.box, ...y.brace]) + covers(y.box, x.brace) : 0);
      if (best && base >= best.sum) continue;
      const ca = as.map((q) => q.fee + covers(q.box, all)), cb = bs.map((q) => q.fee + covers(q.box, all));
      as.forEach((q, i) => bs.forEach((r, j) => { const s = base + ca[i] + cb[j] + covers(q.box, [r.box]); if (!best || s < best.sum) best = { sum: s, x, y, a: q, b: r }; }));
    }
    return best;
  }
  /* A house that stands between the reader and the way sinks into the ground until one can see the way, and the houses behind a text
     sink too. The rule is the one of a city that protects a view: a house may be as high as the line from the way to the eye. */
  function lower(town, cam, a, b, texts) {
    const [ax, ay] = a, [bx, by] = b, eye = cam.eye, spots = [], step = 0.11;
    for (let i = 0, n = Math.ceil(Math.abs(bx - ax) / step); n && i <= n; i++) for (const e of [-0.05, 0.05]) spots.push([mix(ax, bx, i / n), ay + e]);
    for (let i = 0, n = Math.ceil(Math.abs(by - ay) / step); n && i <= n; i++) for (const e of [-0.05, 0.05]) spots.push([bx + e, mix(ay, by, i / n)]);
    for (const h of town.houses) {
      const x0 = h.x - h.hx - 0.012, x1 = h.x + h.hx + 0.012, z0 = h.z - h.hz - 0.012, z1 = h.z + h.hz + 0.012; let most = h.tall;
      for (const [px, pz] of spots) {
        if (z0 > pz) continue;
        const ex = eye[0] - px, ez = eye[2] - pz, u = (x0 - px) / ex, v = (x1 - px) / ex, from = Math.max(0, (z1 - pz) / ez, Math.min(u, v)), to = Math.min((z0 - pz) / ez, Math.max(u, v));
        if (to > from) most = Math.min(most, 0.02 + from * eye[1]);
      }
      h.off = 0;
      const all = [0, Math.min(most, 0.1)].flatMap((y) => [cam.to(x0, y, z0), cam.to(x1, y, z0), cam.to(x0, y, z1), cam.to(x1, y, z1)]), l = Math.min(...all.map((p) => p[0])), r = Math.max(...all.map((p) => p[0])), foot = Math.max(...all.map((p) => p[1])), low = Math.min(...all.map((p) => p[1])), head = Math.min(cam.to(h.x, most, z1)[1], low);
      for (const q of texts) if (over(q, [l, head, r - l, foot - head]) > 0) { most = Math.min(most, 0.1); if (over(q, [l, low, r - l, foot - low]) > 0) h.off = 1; }
      h.goal = Math.max(0, h.tall - Math.max(most, 0.045));
      h.wait = 0.05 * Math.abs(h.x - (ax + bx) / 2) + 0.03 * Math.abs(h.z - (ay + by) / 2);
    }
  }

  /* ================================================================ day and night */
  const linear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)), blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const DAY = { sun: [-0.62, 0.66, -0.3], sunC: [1.02, 0.97, 0.88], sky: [0.62, 0.68, 0.78], floor: [0.42, 0.43, 0.46], sea: [0.735, 0.81, 0.895], haze: [0.79, 0.86, 0.94], fog: 0.16, beam: 0.55, bloom: 0.05, ink: [0.09, 0.13, 0.21], mute: [0.33, 0.39, 0.50], axis: [0.36, 0.43, 0.54] };
  const NIGHT = { sun: [-0.55, 0.6, 0.45], sunC: [0.24, 0.38, 0.80], sky: [0.15, 0.26, 0.60], floor: [0.07, 0.11, 0.24], sea: [0.0022, 0.0050, 0.0140], haze: [0.014, 0.040, 0.130], fog: 0.13, beam: 2.4, bloom: 1.0, ink: [0.95, 0.97, 1], mute: [0.66, 0.75, 0.90], axis: [0.52, 0.68, 0.94] };

  /* The page says how large the picture is and how many streets it has, and this function adds the place of the camera. A wide
     picture shows more of the city on both sides of the streets (`more` blocks altogether). */
  function layout(m) {
    const more = m.small ? 0 : Math.max(0, (5.732 * m.w) / m.h - 9.9), view = { ...m, more, dpr: Math.min(m.dpr, 4.5), ny: 6, low: 54, far: 15, round: 5, dot: 11, ...(m.small ? { left: 1.05, right: 1, pitch: 0.82, arrow: [0.42, 0.45] } : { left: 1.15 + more / 2, right: 1.75 + more / 2, pitch: 0.62, arrow: [0.55, 0.45] }) };
    const L = lens(view), cam = pose(L), x = cam.to(view.nx + view.arrow[0], 0, 0), y = cam.to(0, 0, view.ny + view.arrow[1]);
    view.name = { x: [x[0] + 12, x[1] - 1], y: [y[0] + 2, y[1] - 12] };      // the names of the axes, next to the arrows
    return { view, L, cam };
  }
  // The points of a figure that has become narrower. They are never on the same crossing.
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  function inside(at, { nx, ny }) {
    for (const k of ["a", "b"]) at[k] = [clamp(at[k][0], 0, nx), clamp(at[k][1], 0, ny)];
    if (same(at.a, at.b)) at.a = [at.a[0] ? at.a[0] - 1 : 1, at.a[1]];
  }

  /* ================================================================ the renderer
     engine() gives back a function for the messages of the page. With `still`, it draws one picture for paper. */
  function engine(canvas, post, still = false) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: still, failIfMajorPerformanceCaveat: !still });
    if (!gl) throw new Error("no WebGL 2");
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); gl.attachShader(p, q); gl.deleteShader(q); }
      gl.linkProgram(p);
      return { p, u: {} };
    };
    // The programs are compiled at the same time, and only then does the script ask for the results.
    const finish = ({ p, u }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) + (gl.getAttachedShaders(p) || []).map((q) => gl.getShaderInfoLog(q)).join(" "));
      for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < k; i++) { const { name } = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, name); if (at) u[name] = at; }
      const block = gl.getUniformBlockIndex(p, "Scene");
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
      gl.useProgram(p);
      for (const [name, n] of Object.entries({ uHigh: 0, uMirror: 1, uDepth: 2, uShade: 3, uFrom: 4, uPicture: 4, uBloom: 5, uSheet: 6 })) if (u[name]) gl.uniform1i(u[name], n);
    };
    const smooth = (min, mag = gl.LINEAR) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    const target = (w, h, inner, format, type, { min = gl.LINEAR, depth = 0 } = {}) => {
      const t = gl.createTexture(), f = gl.createFramebuffer(), deep_ = inner === gl.DEPTH_COMPONENT24;
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null); smooth(min, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, deep_ ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (deep_) { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
      let d = null;
      if (depth) { d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
      return { t, f, d, w, h };
    };
    const free = (q) => { if (!q) return; if (q.t) gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); for (const b of [q.d, q.c]) if (b) gl.deleteRenderbuffer(b); };
    const many = (w, h) => {       // the picture with several samples per pixel
      const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer(), n = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])[0] || 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      for (const [b, form, where] of [[c, gl.RGBA16F, gl.COLOR_ATTACHMENT0], [d, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, form, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, where, gl.RENDERBUFFER, b); }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("no HDR picture");
      return { f, c, d, w, h };
    };
    const buffer = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
    const pointer = (n, size, stride, from, each) => { gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, size, gl.FLOAT, false, stride, from); gl.vertexAttribDivisor(n, each); };
    const bind = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
    const into = (q) => { gl.bindFramebuffer(gl.FRAMEBUFFER, q.f); gl.viewport(0, 0, q.w, q.h); };

    // A box without its bottom: 5 sides with 2 triangles each
    const CUBE = [], TUBE = [], ROUND = 14, MOST = 420, TOP = 16;
    for (const [n, a, b] of [[[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]], [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]]])
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const v = [0, 1, 2].map((i) => n[i] + a[i] * s + b[i] * t); CUBE.push(v[0], n[1] ? 1 : (v[1] + 1) / 2, v[2], ...n); }
    // The tube of the way: more pieces in the corner than along the streets
    for (const [part, n] of [[0, 2], [1, 14], [2, 2]]) for (let i = 0; i < n; i++) for (let k = 0; k < ROUND; k++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) TUBE.push(part, (i + a) / n, ((k + b) / ROUND) * 2 * Math.PI);
    const scene = new Float32Array(4 * NAMES.length), set = (name, ...v) => scene.set(v.flat(), 4 * NAMES.indexOf(name)), quads = new Float32Array(TOP * MOST);

    let P, cube, empty, tube, store, deep, compare, top, topBuffer, sheet_, high, full, flat, mirror, blooms, town, blocks, boxBuffer, sinks, lights, lampBuffer;
    function make() {
      if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float textures");
      P = { house: program(HOUSE_VS, HOUSE_FS), map: program(HOUSE_VS, MAP_FS), ground: program(GROUND_VS, GROUND_FS), sky: program(SKY_VS, SKY_FS), way: program(WAY_VS, WAY_FS), lamp: program(LAMP_VS, LAMP_FS), down: program(FULL, DOWN), up: program(FULL, UP), last: program(FULL, LAST), top: program(TOP_VS, TOP_FS) };
      Object.values(P).forEach(finish);
      cube = buffer(new Float32Array(CUBE)); empty = gl.createVertexArray(); sheet_ = gl.createTexture();
      tube = gl.createVertexArray(); gl.bindVertexArray(tube); buffer(new Float32Array(TUBE)); pointer(0, 3, 12, 0, 0);
      top = gl.createVertexArray(); gl.bindVertexArray(top); topBuffer = buffer(quads, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) pointer(i, 4, 4 * TOP, 16 * i, 1);
      store = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, store); gl.bufferData(gl.UNIFORM_BUFFER, scene.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, store);
      compare = gl.createSampler();
      for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(compare, k, v);
      deep = high = full = flat = mirror = blocks = boxBuffer = sinks = lights = lampBuffer = null; blooms = [];
    }
    make();

    /* --- state. `goal` says where things should be, `now` where they are, and springs lead from one to the other. */
    let view = null, L = null, base = null, cam = null, dark = 0, wantDark = 0, card = [1, 1, 1], hue = { x: [0.15, 0.4, 1], y: [1, 0.4, 0.15] }, place = null, words = null, calm = still, ready = still;
    let time = 0, head = -0.2, flow = 1, awake = 0, steady = still, begun = still, visible = false, running = false, shown = false, last = 0, moved = true, sinking = false, away = 0, lost = 0, asked = 0, eyes = null, held = null, hover = "", focus = "";
    const at = { a: [1, 2], b: [4, 6] }, now = {}, goal = {}, speed = {}, sway = { yaw: -0.075, tilt: -0.085 };

    /* --- the city, the canvas, the texts */
    function build() {
      const { nx, ny } = view;
      town = city(L, base, nx, ny, view.small);
      for (const b of [boxBuffer, sinks, lampBuffer]) if (b) gl.deleteBuffer(b);
      for (const v of [blocks, lights]) if (v) gl.deleteVertexArray(v);
      blocks = gl.createVertexArray(); gl.bindVertexArray(blocks);
      gl.bindBuffer(gl.ARRAY_BUFFER, cube); pointer(0, 3, 24, 0, 0); pointer(1, 3, 24, 12, 0);
      boxBuffer = buffer(town.F); for (let i = 0; i < 3; i++) pointer(2 + i, 4, 4 * BOX, 16 * i, 1);
      sinks = buffer(town.down, gl.DYNAMIC_DRAW); pointer(5, 2, 8, 0, 1);
      lights = gl.createVertexArray(); gl.bindVertexArray(lights); lampBuffer = buffer(town.lamps); pointer(0, 4, 16, 0, 1);
      free(high); high = null; moved = true;
    }
    /* The canvas has all pixels of the screen (up to 4.5 for a unit), so the texts are sharp. The city has at most 2 for a CSS pixel in each direction,
       about 2.4 million in all, and fewer if the GPU is slow. */
    const LEVELS = [1, 0.87, 0.75, 0.6], pace = { sum: 0, n: 0, level: 0, first: 0, done: still };
    function fit() {
      const W = Math.round(view.w * view.dpr), H = Math.round(view.h * view.dpr), k = still ? view.dpr : Math.min(view.dpr, 2 * (view.unit || 1), Math.sqrt(2.4e6 / (view.w * view.h))) * LEVELS[pace.level], w = Math.max(2, Math.round(view.w * k)), h = Math.max(2, Math.round(view.h * k));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      if (!full || full.w !== w || full.h !== h) {
        [full, flat, mirror, ...blooms].forEach(free);
        full = many(w, h); flat = target(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
        mirror = target(Math.ceil(w / 2), Math.ceil(h / 2), gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, { min: gl.LINEAR_MIPMAP_LINEAR, depth: 1 });
        blooms = []; for (let a = w >> 1, b = h >> 1; blooms.length < 6 && Math.min(a, b) > 6; a >>= 1, b >>= 1) blooms.push(target(a, b, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT));
      }
      if (!deep) { deep = target(2048, 2048, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { min: gl.NEAREST }); moved = true; }
      if (!high) {
        const x0 = -6 - 0.8 * view.more, z0 = -1, a = view.nx + 14 + 1.6 * view.more, b = view.ny + 6, m = view.more > 1 ? 2048 : 1536;       // the part of the city in the map of the heights
        high = target(m, Math.round((m * b) / a), gl.R16F, gl.RED, gl.HALF_FLOAT, { min: gl.LINEAR_MIPMAP_LINEAR }); set("map", x0, z0, 1 / a, 1 / b); moved = true;
      }
    }
    // While the reader is somewhere else on the page, the pictures in the memory of the GPU aren't needed.
    const drop = () => { [full, flat, mirror, ...blooms, deep, high].forEach(free); full = flat = mirror = deep = high = null; blooms = []; };
    let paper = null;
    function write() {
      const [ax, ay] = at.a, [bx, by] = at.b, s = view.small ? 16 : 17, num = (n) => [[String(n), "g"]], list = { A: [[["A", "g"]], 14, 680], B: [[["B", "g"]], 14, 680], a: [[[`(${ax}, ${ay})`, "g"]], 14, 600], b: [[[`(${bx}, ${by})`, "g"]], 14, 600], x: [bars("x", Math.abs(bx - ax)), s], y: [bars("y", Math.abs(by - ay)), s], nx: [[["x", "i"]], 17], ny: [[["y", "i"]], 17] };
      for (const { key } of names(at.a, at.b)) list[key] = [[[key[0], "i"], [key[1], "s"]], 15];
      for (let i = 0; i <= Math.max(view.nx, view.ny); i++) { list[`n${i}`] = [num(i), 12.5, 480]; list[`N${i}`] = [num(i), 14, 680]; }
      const k = canvas.width / view.w, W = k > 2 ? 2048 : 1024, H = k > 3 ? 1024 : 512;
      if (!paper || paper.width !== W || paper.height !== H) paper = self.OffscreenCanvas ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
      words = sheet(paper, k, list);
      bind(6, sheet_); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, paper); gl.generateMipmap(gl.TEXTURE_2D); smooth(gl.LINEAR_MIPMAP_LINEAR);
    }

    /* --- after a change of A or B: new places for the labels and new heights for the houses */
    function settle(jump = false) {
      if (!view || !ready) return;
      write();
      const [ax, ay] = at.a, [bx, by] = at.b, old = place;
      place = arrange(base, view, at.a, at.b, words);
      const { x, y, a, b } = place, texts = [x, y, a, b].filter(Boolean).map((q) => q.box);
      lower(town, base, at.a, at.b, texts);
      Object.assign(goal, { ax, ay, bx, by, showX: x ? 1 : 0, showY: y ? 1 : 0, aOffX: a.off[0], aOffY: a.off[1], bOffX: b.off[0], bOffY: b.off[1] });
      for (const [q, k] of [[x, "x"], [y, "y"]]) if (q) {
        const list = { [`${k}Side`]: q.side, [`${k}At`]: q.at[0], [`${k}On`]: q.at[1], [`${k}OffX`]: q.off[0], [`${k}OffY`]: q.off[1] };
        Object.assign(goal, list);
        if (!old || !old[k]) Object.assign(now, list);        // a label that wasn't there appears in its place
      }
      // If there was no other place for a label than on a number of an axis, the number disappears.
      for (const n of numbers(base, view)) goal[`n${n.axis}${n.i}`] = texts.some((q) => over(q, box(n.at, 9, 10)) > 4) ? 0 : 1;
      if (!held) Object.assign(goal, { aX: ax, aZ: ay, aUp: 0, bX: bx, bZ: by, bUp: 0 });
      for (const { key, off } of names(at.a, at.b)) Object.assign(goal, { [`${key}U`]: off[0], [`${key}V`]: off[1] });
      for (const k in goal) { if (!(k in now) || jump) now[k] = goal[k]; speed[k] ??= 0; if (jump) speed[k] = 0; }
      sinking = true;
      if (jump) rest();
      post({ type: "points", n: asked, a: at.a, b: at.b, spots: ["a", "b"].map((k) => { const p = base.to(at[k][0], 0.05, at[k][1]); return [p[0] / view.w, p[1] / view.h]; }) });
    }
    function sink() {
      for (const h of town.houses) for (let i = 2 * h.first, e = i + 2 * h.n; i < e; i += 2) { town.down[i] = h.down; town.down[i + 1] = h.dim; }
      gl.bindBuffer(gl.ARRAY_BUFFER, sinks); gl.bufferSubData(gl.ARRAY_BUFFER, 0, town.down); moved = true;
    }
    const rest = () => { for (const h of town.houses) { h.down = h.goal; h.dim = h.off; h.speed = 0; } sinking = false; sink(); };       // all houses at once
    // One step of all springs. It returns whether something still moves.
    function move(dt) {
      let busy = false;
      for (const k in goal) {
        const w = /^[ab][XZ]$/.test(k) ? (held ? 30 : 17) : 15, d = goal[k] - now[k];
        if (!d && !speed[k]) continue;
        speed[k] += (d * w * w - 2 * w * speed[k]) * dt; now[k] += speed[k] * dt;
        if (Math.abs(d) < 5e-4 && Math.abs(speed[k]) < 5e-3) { now[k] = goal[k]; speed[k] = 0; } else busy = true;
      }
      if (sinking) {
        let more = false;
        for (const h of town.houses) {
          const d = h.goal - h.down, e = h.off - h.dim;
          if (Math.abs(d) < 4e-4 && Math.abs(h.speed) < 4e-3 && Math.abs(e) < 0.01) { h.down = h.goal; h.dim = h.off; h.speed = 0; continue; }
          more = true;
          if (h.wait > 0) { h.wait -= dt; continue; }
          h.speed += (d * 110 - 19 * h.speed) * dt; h.down += h.speed * dt; h.dim += e * (1 - Math.exp(-9 * dt));
        }
        sink(); sinking = more; busy ||= more;
      }
      const near = held ? [sway.yaw, sway.tilt] : eyes ? [(eyes[0] - 0.5) * -0.05, (eyes[1] - 0.5) * -0.035] : [0, 0], k = 1 - Math.exp(-dt * (begun ? 3.2 : 1.9));
      sway.yaw += (near[0] - sway.yaw) * k; sway.tilt += (near[1] - sway.tilt) * k;
      if (Math.hypot(near[0] - sway.yaw, near[1] - sway.tilt) < 2e-5) { [sway.yaw, sway.tilt] = near; begun = true; } else busy = true;
      if (dark !== wantDark) { dark = clamp(dark + (Math.sign(wantDark - dark) * dt) / 0.9, 0, 1); moved = busy = true; }
      return busy;
    }

    /* --- one picture */
    const mean = (k) => { const t = soft(dark); return Array.isArray(DAY[k]) ? blend(DAY[k], NIGHT[k], t) : mix(DAY[k], NIGHT[k], t); };
    function lightView(s) {
      const e1 = unit(cross([0, 1, 0], s)), e2 = cross(s, e1), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
      for (const x of [-4 - 0.8 * view.more, view.nx + 4.5 + 0.8 * view.more]) for (const y of [0, 1.7]) for (const z of [-0.4, view.ny + 3.4]) [e1, e2, s].forEach((e, i) => { const v = dot(e, [x, y, z]); lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
      const row = (e, i, sign) => { const k = sign / (hi[i] - lo[i]); return [...e.map((v) => v * k), sign > 0 ? -lo[i] * k : -hi[i] * k]; };
      set("sunX", row(e1, 0, 1)); set("sunY", row(e2, 1, 1)); set("sunZ", row(s, 2, -1));
      const wide = hi[0] - lo[0], long = hi[2] - lo[2];
      set("soft", 0.11 / wide, (0.16 * long) / wide, 0.006 / wide, 0.75);
    }
    function draw() {
      fit();
      const k = full.w / view.w, near = 2, far = 60, s = unit(mean("sun")), t = soft(dark), hop = (d) => 0.05 + 0.34 * soft(Math.min(1, Math.abs(d) * 1.5));
      cam = pose(L, sway.yaw, sway.tilt);
      set("eye", cam.eye, time); set("right", cam.r, 0); set("up", cam.u, 0); set("fwd", cam.f, 0);
      set("lens", (2 * L.F) / L.w, (2 * L.cx) / L.w - 1, (2 * L.F) / L.h, 1 - (2 * L.cy) / L.h);
      set("bend", L.bend, L.round, (far + near) / (far - near), (-2 * far * near) / (far - near));
      set("sun", s, head); set("sunC", mean("sunC"), 0); set("sky", mean("sky"), 0); set("floor", mean("floor"), 0);
      set("haze", mean("haze"), mean("fog")); set("sea", mean("sea"), 0); set("edge", linear(card), 0); set("field", view.nx, view.ny, view.arrow[0], view.arrow[1]);
      // The way jumps over the houses when it changes to another street.
      set("a", now.ax, 0.05, now.ay, hop(goal.ay - now.ay)); set("c", now.bx, 0.05, now.ay, hop(goal.bx - now.bx)); set("b", now.bx, 0.05, now.by, 0.036);
      set("hueX", linear(hue.x), mean("beam")); set("hueY", linear(hue.y), calm ? 0 : 1);
      let skyline = 9e9; for (let a = 0; a < 1.3; a += 0.02) skyline = Math.min(skyline, cam.to(L.x, 0, L.bend + a * L.round)[1]);
      set("size", full.w, full.h, L.F * k, (view.h - skyline) * k); set("look", t, k, L.far + 3.4, 1);
      lightView(s);
      gl.bindBuffer(gl.UNIFORM_BUFFER, store); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, scene);
      gl.bindSampler(3, null); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);

      if (moved) {        // the map of the heights, and the light's view
        moved = false;
        gl.bindVertexArray(blocks); gl.useProgram(P.map.p); gl.disable(gl.CULL_FACE);
        into(high); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.uniform1i(P.map.u.uPass, 2); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, town.n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
        bind(0, high.t); gl.generateMipmap(gl.TEXTURE_2D);
        into(deep); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform1i(P.map.u.uPass, 3); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, town.n);
      }
      bind(0, high.t); bind(1, null); bind(2, deep.t); bind(3, deep.t); gl.bindSampler(3, compare);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
      const things = (pass) => {
        gl.cullFace(pass ? gl.FRONT : gl.BACK);
        gl.useProgram(P.house.p); gl.uniform1i(P.house.u.uPass, pass); gl.bindVertexArray(blocks); gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, town.n);
        gl.disable(gl.CULL_FACE); gl.useProgram(P.way.p); gl.uniform1i(P.way.u.uPass, pass); gl.bindVertexArray(tube); gl.drawArrays(gl.TRIANGLES, 0, TUBE.length / 3); gl.enable(gl.CULL_FACE);
      };
      into(mirror); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); things(1); bind(1, mirror.t); gl.generateMipmap(gl.TEXTURE_2D);
      into(full); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); things(0);
      gl.disable(gl.CULL_FACE); gl.bindVertexArray(empty);
      gl.useProgram(P.ground.p); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 64);
      gl.depthMask(false); gl.useProgram(P.sky.p); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (t > 0.02) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P.lamp.p); gl.bindVertexArray(lights); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, town.lights); gl.disable(gl.BLEND); }
      gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, full.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flat.f);
      gl.blitFramebuffer(0, 0, full.w, full.h, 0, 0, full.w, full.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      // the glow: smaller and smaller pictures of the bright places, and back again
      gl.bindVertexArray(empty); gl.useProgram(P.down.p);
      let from = flat;
      blooms.forEach((q, i) => { bind(4, from.t); into(q); gl.uniform4f(P.down.u.uHow, i ? 0 : 1, mix(0.95, 0.55, t), 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); from = q; });
      gl.useProgram(P.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform4f(P.up.u.uHow, 0.8, 0, 0, 0);
      for (let i = blooms.length - 1; i > 0; i--) { bind(4, blooms[i].t); into(blooms[i - 1]); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.BLEND);
      // to the canvas, and the texts on top
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(P.last.p); bind(4, flat.t); bind(5, blooms[0].t); gl.uniform1f(P.last.u.uGlow, mean("bloom")); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const n = overlay(canvas.width / view.w);
      gl.useProgram(P.top.p); bind(6, sheet_); gl.uniform2f(P.top.u.uView, view.w, view.h); gl.uniform1f(P.top.u.uPx, view.w / canvas.width);
      gl.bindVertexArray(top); gl.bindBuffer(gl.ARRAY_BUFFER, topBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, quads, 0, TOP * n);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND);
    }

    /* --- the arrows of the axes, the braces, the points and the texts */
    function overlay(k) {
      let n = 0;
      const put = (x, y, w, h, kind, p1, p2, what, ink, o) => { if (n >= MOST || o <= 0.004) return; quads.set([x, y, w, h, kind, p1, p2, 0, ...what, ...ink, o], TOP * n++); };
      const spot = (x, z, y = 0) => cam.to(x, y, z), t = soft(dark), night = t > 0.5, ink = mean("ink"), mute = mean("mute"), tone = (c, m = 1) => blend(c, night ? [1, 1, 1] : [0, 0, 0], (night ? 0.4 : 0.24) * m), colour = { x: tone(hue.x), y: tone(hue.y) };
      const snap = (v) => (steady ? Math.round(v * k) / k : v);        // a text that rests stands on whole pixels
      const round = (kind, x, y, r, soft_, c, o) => { const m = r + soft_ + 1; put(x - m, y - m, 2 * m, 2 * m, kind, r, soft_, [x, y, 0, 0], c, o); }, disc = (...v) => round(2, ...v), ring = (...v) => round(3, ...v);
      const line = (p, q, half, c, o, halo = 0) => { const m = half + 2.2 * halo + 1; put(Math.min(p[0], q[0]) - m, Math.min(p[1], q[1]) - m, Math.abs(p[0] - q[0]) + 2 * m, Math.abs(p[1] - q[1]) + 2 * m, 4, half, halo, [p[0], p[1], q[0], q[1]], c, o); };
      const text = (key, x, y, c, o = 1, ground = 1) => { const w = words[key], l = snap(x - w.w / 2), u = snap(y - w.h / 2); if (ground) put(l, u, w.w, w.h, 1, 5.5, ground, w.u, card, 0.92 * o); put(l, u, w.w, w.h, 0, 0, 0, w.u, c, o); };

      const { nx, ny, arrow, name } = view, axis = mean("axis"), shift = (p) => { const a = base.to(...p), b = cam.to(...p); return [b[0] - a[0], b[1] - a[1]]; }, sx = shift([nx, 0, 0]), sy = shift([0, 0, ny]);
      for (const [p, q] of [[spot(nx + arrow[0], 0), spot(nx, 0)], [spot(0, ny + arrow[1]), spot(0, ny)]]) { const a = Math.atan2(q[1] - p[1], q[0] - p[0]); for (const s of [-0.5, 0.5]) line(p, [p[0] + 8 * Math.cos(a + s), p[1] + 8 * Math.sin(a + s)], 0.85, axis, 1); }
      text("nx", name.x[0] + sx[0], name.x[1] + sx[1], ink); text("ny", name.y[0] + sy[0], name.y[1] + sy[1], ink);
      for (const { axis: g, i, at: p } of numbers(cam, view)) { const mine = i === at.a[g] || i === at.b[g]; text(`${mine ? "N" : "n"}${i}`, p[0], p[1], mine ? colour[g ? "y" : "x"] : mute, now[`n${g}${i}`], 0.8); }
      for (const [key, v] of [["x1", now.ax], ["x2", now.bx], ["y1", now.ay], ["y2", now.by]]) { const g = key[0] === "y" ? 1 : 0, p = shore(cam, g, v); text(key, p[0] + now[`${key}U`], p[1] + now[`${key}V`], colour[key[0]], 1, 0.8); }

      for (const [key, from, to, on, along] of [["x", now.ax, now.bx, now.ay, true], ["y", now.ay, now.by, now.bx, false]]) {
        const o = now[key === "x" ? "showX" : "showY"], side = now[`${key}Side`] || 1, c = colour[key];
        if (o < 0.01) continue;
        const px = curl(from, to, (along ? DEEP : DEEP * 0.8) * clamp(side, -1, 1)).map(([u, v]) => (along ? spot(u, on + side * NEXT + v, ABOVE) : spot(on + side * NEXT + v, u, ABOVE)));
        for (let i = 0; i + 1 < px.length; i++) line(px[i], px[i + 1], 1.4, card, 0.3 * o, 3.2);
        for (let i = 0; i + 1 < px.length; i++) line(px[i], px[i + 1], 0.85, c, o);
        const p = spot(now[`${key}At`], now[`${key}On`], ABOVE); text(key, p[0] + now[`${key}OffX`], p[1] + now[`${key}OffY`], c, o, 1.5);
      }

      // A and B. A ring spreads from A when the light starts there, and from B when it arrives. Another ring shows where the keyboard is.
      const R = view.dot, all = Math.abs(now.bx - now.ax) + Math.abs(now.by - now.ay), points = [["a", "A", hue.x, head], ["b", "B", hue.y, head - all]];
      for (const [key, , c, h] of points) if (!calm && h > 0 && h < 2.4) { const p = spot(now[`${key}x`], now[`${key}y`], 0.05), q = h / 2.4; ring(p[0], p[1], R + 22 * (1 - (1 - q) ** 2), 1.1, tone(c, 0.5), 0.8 * (1 - q) ** 1.5); }
      if (focus) { const p = spot(now[`${focus}X`], now[`${focus}Z`], 0.05); ring(p[0], p[1], R + 6, 1.3, ink, 1); }
      for (const [key, letter, c] of points) {
        const up = now[`${key}Up`], p = spot(now[`${key}X`], now[`${key}Z`], 0.05 + 0.34 * up), foot = spot(now[`${key}x`], now[`${key}y`], 0.05), r = R * (1 + 0.1 * up + (hover === key ? 0.08 : 0));
        if (up > 0.02) { ring(foot[0], foot[1], 6, 1.2, tone(c, 0.6), up); line(foot, p, 0.8, tone(c, 0.6), 0.8 * up); }
        text(key, p[0] + now[`${key}OffX`], p[1] + now[`${key}OffY`], ink, 1, 1.5);
        disc(p[0], p[1] + 1.5 + 3 * up, r + 1, 6 + 4 * up, night ? [0, 0.01, 0.04] : [0.12, 0.17, 0.28], mix(0.34, 0.55, t));
        disc(p[0], p[1], r + 2.2, 0, [1, 1, 1], 1); disc(p[0], p[1], r, 0, night ? blend(c, [1, 1, 1], 0.06) : c, 1);
        text(letter, p[0], p[1], night ? [0.02, 0.05, 0.13] : [1, 1, 1], 1, 0);
      }
      return n;
    }

    /* --- the loop */
    /* If the pictures take too long, the city gets fewer pixels. If this doesn't help either, then it's the screen that shows only a
       few pictures per second (to save the battery, for example), so the pixels come back. */
    function govern(dt) {
      if (dt > 0.2 || pace.done) return;
      pace.sum += dt; pace.n++;
      if (pace.n < 45) return;
      const each = pace.sum / pace.n;
      pace.sum = pace.n = 0;
      if (each < 0.0177) return;      // 56 pictures in a second
      if (!pace.level) pace.first = each;
      if (pace.level < LEVELS.length - 1) pace.level++; else { pace.done = true; if (each > 0.93 * pace.first) pace.level = 0; }
    }
    const next = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
    const go = () => { if (!running && view && ready && !lost) { running = true; next(tick); } };
    /* The light runs from A to B again and again, and the water moves. After 20 seconds without the reader, both come to rest and the
       worker does nothing until the reader comes back. */
    const wake = () => { awake = 20; };
    function tick(ms) {
      running = false;
      if (!visible || lost) { last = 0; return; }
      const dt = last ? Math.min(0.034, (ms - last) / 1000) : 1 / 60, all = Math.abs(at.b[0] - at.a[0]) + Math.abs(at.b[1] - at.a[1]);
      let busy = false;
      if (last && flow > 0) govern((ms - last) / 1000);
      last = ms;
      if (calm) { Object.assign(now, goal); if (sinking) rest(); if (dark !== wantDark) moved = true; dark = wantDark; sway.yaw = sway.tilt = 0; begun = steady = true; }
      else {
        awake -= dt; busy = move(dt); steady = !busy;
        if (awake > 0 && head >= all + 3.4) head = -0.2;
        flow = awake > 0 || head < all + 2.4 ? Math.min(1, flow + 1.5 * dt) : Math.max(0, flow - dt);
        time += dt * flow; head = Math.min(all + 3.4, head + 2.6 * dt * flow);
        busy ||= flow > 0;
      }
      draw();
      if (!shown) { shown = true; post({ type: "ready" }); }
      if (busy) go(); else last = 0;
    }
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = setTimeout(() => post({ type: "error", message: "the context is lost" }), 4000); });
    canvas.addEventListener("webglcontextrestored", () => { clearTimeout(lost); lost = 0; make(); if (view) { build(); settle(); } go(); });

    /* --- the messages of the page. All places in the picture go from 0 to 1. */
    const back = (p) => [p[0] * view.w, p[1] * view.h];
    function lead(p) {
      const [x, z] = cam.ground(p[0] + held.off[0], p[1] + held.off[1], 0.05), { nx, ny } = view, k = held.key, q = [clamp(Math.round(x), 0, nx), clamp(Math.round(z), 0, ny)];
      Object.assign(goal, { [`${k}X`]: clamp(x, -0.4, nx + 0.4), [`${k}Z`]: clamp(z, -0.4, ny + 0.4), [`${k}Up`]: 1 });
      if (same(q, at.a) || same(q, at.b)) return;
      at[k] = q; settle(calm);
    }
    return (m) => {
      if (m.type === "size") {
        const old = view;
        ({ view, L, cam: base } = layout(m)); cam ||= base; inside(at, view);
        if (!old || old.w !== m.w || old.h !== m.h || old.nx !== m.nx) build();
        fit(); settle(true);
      } else if (m.type === "theme") { wantDark = m.dark ? 1 : 0; if (!shown) dark = wantDark; card = m.card; hue = { x: m.x, y: m.y }; }
      else if (m.type === "fonts") { ready = true; settle(true); }
      else if (m.type === "points") { asked = m.n; Object.assign(at, { a: m.a, b: m.b }); if (view) inside(at, view); settle(calm); }
      else if (m.type === "pointer") eyes = m.at;
      else if (m.type === "hover") hover = m.key;
      else if (m.type === "focus") focus = m.key;
      else if (m.type === "grab") { if (!cam || !("aX" in now)) return; const p = cam.to(now[`${m.key}X`], 0.05, now[`${m.key}Z`]), q = back(m.at); held = { key: m.key, off: [p[0] - q[0], p[1] - q[1]] }; goal[`${m.key}Up`] = 1; }
      else if (m.type === "drag") { if (held) lead(back(m.at)); }
      else if (m.type === "drop") { held = null; settle(calm); }
      else if (m.type === "calm") calm = m.on;
      else if (m.type === "visible") { visible = m.on; last = 0; clearTimeout(away); if (!visible) away = setTimeout(drop, 8000); }
      else if (m.type === "draw") { dark = wantDark; sway.yaw = sway.tilt = 0; settle(true); time = m.time || 3; head = m.head ?? -9; draw(); return; }
      else if (m.type === "end") { const e = gl.getExtension("WEBGL_lose_context"); if (e) e.loseContext(); return; }
      wake(); go();
    };
  }

  /* ================================================================ a flat map
     For a browser without WebGL 2, and for ?gpu=off. It understands the same messages and draws the streets from above, in SVG. */
  function plain(svg, post) {
    const el = (name, o, parent = svg) => { const q = document.createElementNS("http://www.w3.org/2000/svg", name); for (const k in o) q.setAttribute(k, o[k]); parent.append(q); return q; };
    const at = { a: [1, 2], b: [4, 6] };
    let view = null, one = 1, X0 = 0, Y0 = 0, asked = 0, held = null, loose = null, focus = "";
    const cam = { to: (x, y, z) => [X0 + one * x, Y0 - one * z] };
    // a text with the parts of write(), and its size
    function words(parts, size, weight, cls) {
      const t = el("text", { class: cls, "font-size": size, "text-anchor": "middle" });
      let low = 0, gap = 0;
      for (const p of parts) {
        if (typeof p === "number") { gap += p * size; continue; }
        const [face, style] = FACE[p[1]], q = el("tspan", { "font-family": `${face}, ${p[1] === "g" ? "sans-serif" : "serif"}`, "font-weight": p[1] === "g" ? weight : 400, "font-style": style ? "italic" : "normal", dx: gap }, t), down = p[1] === "s" ? 0.17 * size : 0;
        if (p[1] === "s") q.setAttribute("font-size", 0.72 * size);
        q.setAttribute("dy", down - low); q.textContent = p[0]; low = down; gap = 0;
      }
      return { t, wide: t.getBBox().width, high: 0.95 * size };
    }
    const stand = ({ t }, x, y, size) => { t.setAttribute("x", x); t.setAttribute("y", y + 0.35 * size); };
    function draw() {
      const { w, h, nx, ny } = view, [ax, ay] = at.a, [bx, by] = at.b, path = (list) => `M${list.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}`, P = (x, z) => cam.to(x, 0, z), s = view.small ? 16 : 17;
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`); svg.replaceChildren();
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const [x, y] = P(i, j + 1), q = one * STREET; el("rect", { class: "city-block", x: x + q, y: y + q, width: one - 2 * q, height: one - 2 * q, rx: 3 }); }
      for (let i = 1; i <= nx; i++) el("path", { class: "city-street", d: path([P(i, 0), P(i, ny)]) });
      for (let j = 1; j <= ny; j++) el("path", { class: "city-street", d: path([P(0, j), P(nx, j)]) });
      const ex = P(nx + 0.5, 0), ey = P(0, ny + 0.45);
      el("path", { class: "city-axis", d: `${path([ey, P(0, 0), ex])}M${ex[0] - 7} ${ex[1] - 4}L${ex[0]} ${ex[1]}L${ex[0] - 7} ${ex[1] + 4}M${ey[0] - 4} ${ey[1] + 7}L${ey[0]} ${ey[1]}L${ey[0] + 4} ${ey[1] + 7}` });
      stand(words([["x", "i"]], 17, 400, "city-ink"), view.name.x[0], view.name.x[1], 17); stand(words([["y", "i"]], 17, 400, "city-ink"), view.name.y[0], view.name.y[1], 17);
      const size = { x: words(bars("x", Math.abs(bx - ax)), s, 400, "city-x"), y: words(bars("y", Math.abs(by - ay)), s, 400, "city-y"), a: words([[`(${ax}, ${ay})`, "g"]], 14, 600, "city-ink"), b: words([[`(${bx}, ${by})`, "g"]], 14, 600, "city-ink") }, place = arrange(cam, view, at.a, at.b, size), texts = [place.x, place.y, place.a, place.b].filter(Boolean).map((q) => q.box);
      for (const n of numbers(cam, view)) { if (texts.some((q) => over(q, box(n.at, 9, 10)) > 4)) continue; const mine = n.i === at.a[n.axis] || n.i === at.b[n.axis]; stand(words([[String(n.i), "g"]], mine ? 14 : 12.5, mine ? 680 : 480, mine ? (n.axis ? "city-y" : "city-x") : "city-mute"), ...n.at, mine ? 14 : 12.5); }
      for (const { key, axis, i, off } of names(at.a, at.b)) { const p = shore(cam, axis, i); stand(words([[key[0], "i"], [key[1], "s"]], 15, 400, axis ? "city-y" : "city-x"), p[0] + off[0], p[1] + off[1], 15); }
      if (by !== ay) el("path", { class: "city-way is-y", d: path([P(bx, ay), P(bx, by)]) });
      if (bx !== ax) el("path", { class: "city-way is-x", d: path([P(ax, ay), P(bx, ay)]) });
      for (const [k, from, to, on, along] of [["x", ax, bx, ay, true], ["y", ay, by, bx, false]]) {
        const q = place[k]; if (!q) { size[k].t.remove(); continue; }
        el("path", { class: `city-brace is-${k}`, d: path(curl(from, to, (along ? DEEP : DEEP * 0.8) * q.side).map(([u, v]) => (along ? P(u, on + q.side * NEXT + v) : P(on + q.side * NEXT + v, u)))) });
        const p = P(...q.at); stand(size[k], p[0] + q.off[0], p[1] + q.off[1], s); svg.append(size[k].t);
      }
      if (focus) { const p = P(...at[focus]); el("circle", { class: "city-ring", cx: p[0], cy: p[1], r: view.dot + 6.5 }); }
      for (const [k, name, p] of [["a", "A", P(ax, ay)], ["b", "B", P(bx, by)]]) {
        const c = loose && loose.key === k ? loose.at : p;
        if (c !== p) el("circle", { class: `city-foot is-${k === "a" ? "x" : "y"}`, cx: p[0], cy: p[1], r: 6 });
        stand(size[k], c[0] + place[k].off[0], c[1] + place[k].off[1], 14); svg.append(size[k].t);
        el("circle", { class: `city-point is-${k === "a" ? "x" : "y"}`, cx: c[0], cy: c[1], r: view.dot + 1 });
        stand(words([[name, "g"]], 14, 680, "city-on"), c[0], c[1], 14);
      }
      post({ type: "points", n: asked, a: at.a, b: at.b, spots: [at.a, at.b].map((p) => { const q = P(...p); return [q[0] / w, q[1] / h]; }) });
    }
    const back = (p) => [p[0] * view.w, p[1] * view.h];
    return (m) => {
      if (m.type === "size") {
        ({ view } = layout(m)); one = Math.min((view.h - 84) / (view.ny + 0.45), (view.w - (view.small ? 120 : 220)) / view.nx); X0 = (view.w - one * view.nx) / 2 - (view.small ? 14 : 0); Y0 = view.h - 50;
        const x = cam.to(view.nx + 0.5, 0, 0), y = cam.to(0, 0, view.ny + 0.45); view.name = { x: [x[0] + 11, x[1] - 1], y: [y[0], y[1] - 12] }; inside(at, view);
      } else if (m.type === "points") { asked = m.n; Object.assign(at, { a: m.a, b: m.b }); if (view) inside(at, view); }
      else if (m.type === "grab") { const p = cam.to(at[m.key][0], 0, at[m.key][1]), q = back(m.at); held = { key: m.key, off: [p[0] - q[0], p[1] - q[1]] }; return; }
      else if (m.type === "drag" && held) {
        const p = back(m.at), c = [p[0] + held.off[0], p[1] + held.off[1]], q = [clamp(Math.round((c[0] - X0) / one), 0, view.nx), clamp(Math.round((Y0 - c[1]) / one), 0, view.ny)];
        loose = { key: held.key, at: c }; if (!same(q, at.a) && !same(q, at.b)) at[held.key] = q;
      } else if (m.type === "drop") held = loose = null;
      else if (m.type === "focus") focus = m.key;
      else if (m.type !== "fonts") return;
      if (view) draw();
    };
  }

  /* ================================================================ in the page, or as a worker */
  const load = (list, fonts) => Promise.allSettled(list.map(async ([family, url, how]) => { const f = new FontFace(family, `url(${url})`, how); await f.load(); fonts.add(f); }));
  if (typeof document !== "undefined") { window.TiraCity = { engine, plain, lens, pose, arrange, numbers, layout }; return; }
  const post = (m) => self.postMessage(m);
  let handle = null;
  const run = (f) => { try { f(); } catch (e) { handle = null; post({ type: "error", message: String((e && e.message) || e) }); } };
  self.onmessage = ({ data: m }) => run(() => {
    if (m.type !== "init") { if (handle) handle(m); return; }
    handle = engine(m.canvas, post);
    load(m.fonts, self.fonts).then(() => run(() => handle && handle({ type: "fonts" })));
  });
})();
