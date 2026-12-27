/* What the bodies look like: the surfaces of the eight worlds (computed once), the suns with their moving cells, the crust that closes when a sun goes out,
   the dust in which one can see the light and the shadows, the corona, and the thin lines of the orbits. */
"use strict";
const Look = (() => {
  const SIDE = 256;      // pixels of one side of the six pictures that make the surface of a world

  /* ---------------------------------------------------------------- noise in space */
  /* rnd: three random numbers for a point with whole coordinates, the same on every chip. cells: the distance to the nearest and the second nearest point, and two numbers for this cell */
  const SPACE = `
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(vec3 c) { return vec3(pcg(uvec3(ivec3(c) + 4096))) * 2.3283064e-10; }
float noise3(vec3 p) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(rnd(i).x, rnd(i + vec3(1, 0, 0)).x, u.x), mix(rnd(i + vec3(0, 1, 0)).x, rnd(i + vec3(1, 1, 0)).x, u.x), u.y),
             mix(mix(rnd(i + vec3(0, 0, 1)).x, rnd(i + vec3(1, 0, 1)).x, u.x), mix(rnd(i + vec3(0, 1, 1)).x, rnd(i + vec3(1, 1, 1)).x, u.x), u.y), u.z);
}
float fbm3(vec3 p, int n) { float a = .5, s = 0., m = 0.; for (int i = 0; i < n; i++) { s += a * noise3(p); m += a; p = p.yzx * 2.03 + 17.3; a *= .5; } return s / m; }
vec4 cells(vec3 p, float t) {
  vec3 i = floor(p), f = p - i, id = i; float a = 9., b = 9.;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), r = g + .5 + .40 * sin(t + 6.2831853 * rnd(i + g)) - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = i + g; } else if (d < b) b = d; }
  return vec4(sqrt(a), sqrt(b), rnd(id + 77.).xy);
}`;

  /* -------------------------------------------------------------- the eight worlds */
  /* ground(q, …): the height, the colour and how soft (cloudy) the ground is at the point q of the unit sphere. Snow, ice, stone and deep water, everything in cool colours */
  const FACE = `uniform float uFace; vec3 towards(vec2 p) { return normalize(uFace < .5 ? vec3(1., -p.y, -p.x) : uFace < 1.5 ? vec3(-1., -p.y, p.x) : uFace < 2.5 ? vec3(p.x, 1., p.y) : uFace < 3.5 ? vec3(p.x, -1., -p.y) : uFace < 4.5 ? vec3(p.x, -p.y, 1.) : vec3(-p.x, -p.y, -1.)); }
`;
  const WORLD_FS = `${HEAD}${SPACE}${FACE}
uniform float uKind; in vec2 vUV; layout(location = 0) out vec4 oPaint; layout(location = 1) out vec4 oHigh;
const vec3 ICE = vec3(.74, .86, .96), STONE = vec3(.25, .31, .39), SLATE = vec3(.10, .135, .19), SEA = vec3(.012, .045, .10), DEEP = vec3(.05, .15, .28);
/* Craters of one size: a bowl with a wall around it. x: the height, y: 1 inside of a bowl, z: bright rays of a young one */
vec3 craters(vec3 q, float f, float share, float seed) {
  vec3 p = q * f + seed, i = floor(p); vec3 o = vec3(0.);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = i + vec3(x, y, z), h = rnd(g + 31.), c = g + .15 + .7 * rnd(g) - seed; if (h.x > share || abs(length(c) - f) > .5) continue;
    vec3 n = normalize(c); float R = mix(.28, .62, h.y * h.y) / f, d = acos(clamp(dot(q, n), -1., 1.)) / R; if (d > 4.) continue;
    float bowl = smoothstep(1., .35, d), wall = exp(-pow((d - 1.03) / .17, 2.)), out1 = d > 1. ? exp(-(d - 1.) * 2.6) : 0.;
    o.x += (wall * .55 + out1 * .18 - bowl) * R * 1.3 * smoothstep(1.02, .9, d * .25); o.y = max(o.y, bowl);
    if (h.z > .72) { vec3 a = normalize(cross(n, vec3(.3, .8, .5))), b = cross(n, a); float w = atan(dot(q, b), dot(q, a)); o.z = max(o.z, (d > 1. ? exp(-(d - 1.) * .75) : .75) * (.35 + .65 * smoothstep(.45, .8, noise3(vec3(cos(w), sin(w), seed) * 4.5)))); }
  }
  return o;
}
/* A crack that runs once round the world, with a little wall on both sides. x: the height, y: 1 in the crack */
vec2 crack(vec3 q, vec3 n, float wide, float bend) { float d = abs(dot(q, normalize(n)) + bend * (fbm3(q * 2.6 + n * 5., 3) - .5)) / wide; float here = smoothstep(.25, .5, noise3(q * 1.7 + n * 9.)); return vec2(exp(-pow((d - 1.5) / .7, 2.)) * .5 - exp(-d * d), exp(-d * d)) * here; }
void ground(vec3 q, out float h, out vec3 c, out float soft) {
  h = 0.; soft = 0.; float n = fbm3(q * 3.1 + uKind * 3.7, 5), fine = fbm3(q * 11. + uKind, 4);
  if (uKind < .5) {                                       // 0: ice with long cracks
    h = (n - .5) * .06 + (fine - .5) * .008; float l = 0.; for (int k = 0; k < 9; k++) { vec3 a = rnd(vec3(float(k), 3., 8.)) - .5; vec2 s = crack(q + .35 * a, a, mix(.010, .026, rnd(vec3(float(k), 1., 2.)).x), .22); h += s.x * .035; l = max(l, s.y); }
    c = mix(ICE * .92, vec3(.46, .60, .76), smoothstep(.45, .68, n)); c = mix(c, vec3(.05, .14, .27), l * .92); c *= .86 + .28 * fine;
  } else if (uKind < 1.5) {                               // 1: old stone, full of craters
    vec3 a = craters(q, 2.1, .75, 3.), b = craters(q, 4.3, .7, 11.), d = craters(q, 9., .6, 23.), e = craters(q, 18., .5, 41.); h = a.x + b.x + d.x * .9 + e.x * .7 + (n - .5) * .05;
    c = mix(STONE * 2.05, SLATE * 2.5, smoothstep(.42, .60, n)); c = mix(c, c * .72, a.y * .7); c = mix(c, vec3(.62, .72, .84), max(a.z, b.z) * .75); c *= .84 + .34 * fine;
  } else if (uKind < 2.5) {                               // 2: a frozen sea, broken into floes
    vec3 p = q * 3.6 + .55 * (vec3(noise3(q * 5.), noise3(q * 5. + 9.), noise3(q * 5. + 19.)) - .5); vec4 k = cells(p, 0.); float open = mix(.05, .24, smoothstep(.40, .62, n)), f = smoothstep(open, open + .05, k.y - k.x); vec4 s = cells(q * 9., 0.); float small = smoothstep(.10, .16, s.y - s.x);
    f *= mix(1., small, smoothstep(.45, .6, n) * .8); h = f * .035 + (fine - .5) * .012 * f; c = mix(SEA * (1.2 + n), ICE * (.72 + .30 * k.z) * (.9 + .2 * fine), f);
  } else if (uKind < 3.5) {                               // 3: dark stone with a great canyon and a cap of snow
    vec3 a = craters(q, 3.2, .55, 5.), b = craters(q, 7.5, .6, 17.); vec2 s = crack(q, vec3(.25, .30, .92), .050, .20), t = crack(q, vec3(-.5, .75, .35), .030, .26); h = a.x * .8 + b.x * .8 + (n - .5) * .10 + s.x * .10 + t.x * .06;
    c = mix(STONE * 1.95, SLATE * 2.2, smoothstep(.40, .62, n)); c = mix(c, SLATE * .7, max(s.y, t.y) * .85); float cap = smoothstep(.60, .68, abs(q.y) + .30 * (n - .5) + .10 * (fine - .5)); c = mix(c, ICE, max(cap, a.y * .35 * smoothstep(.2, .6, abs(q.y)))); c *= .84 + .34 * fine;
  } else if (uKind < 4.5) {                               // 4: a deep blue world with bands of wind
    float y = q.y + .10 * (fbm3(vec3(q.x, q.y * 2., q.z) * 2.2, 4) - .5), w = fbm3(vec3(q.x * 1.3, y * 11., q.z * 1.3) + 5., 5), v = fbm3(vec3(q.x * 3., y * 26., q.z * 3.) + 2., 4); vec3 e = normalize(vec3(.75, -.32, .55)); float eye = length((q - e) * vec3(1., 2.1, 1.)) / .30;
    c = mix(vec3(.05, .20, .42), vec3(.22, .52, .76), smoothstep(.32, .68, w)); c = mix(c, ICE, smoothstep(.60, .74, v) * smoothstep(.45, .62, w) * .8); c = mix(c, vec3(.03, .10, .24), smoothstep(1., .55, eye) * .85); c = mix(c, ICE, exp(-pow((eye - 1.08) / .10, 2.)) * smoothstep(.35, .7, v) * .9); h = 0.; soft = 1.;
  } else if (uKind < 5.5) {                               // 5: a sea with white storms
    vec3 p = q; for (int k = 0; k < 5; k++) { vec3 e = normalize(rnd(vec3(float(k), 7., 5.)) - .5); float d = length(q - e), a = 3.4 * exp(-d * d * 9.) * (e.y > 0. ? 1. : -1.), s = sin(a), g = cos(a); p = mix(p, p * g + cross(e, p) * s + e * dot(e, p) * (1. - g), step(d, 1.2)); }
    float w = fbm3(p * vec3(2.2, 3.6, 2.2) + 1.7, 6), v = fbm3(p * vec3(5., 8., 5.) + 4., 5), cloud = smoothstep(.47, .66, w * .72 + v * .30), land = smoothstep(.55, .60, fbm3(q * 1.9 + 8., 5));
    c = mix(mix(SEA * 3., vec3(.06, .24, .46), n), vec3(.27, .38, .50) * (.7 + .6 * fine), land * .9); float cap = smoothstep(.80, .87, abs(q.y) + .15 * (n - .5)); c = mix(c, ICE, cap); c = mix(c, vec3(.86, .92, .98), cloud * .95); h = cloud * .025 + land * .012; soft = max(cloud, .5);
  } else if (uKind < 6.5) {                               // 6: snow with blue ridges and a few large old craters
    vec3 a = craters(q, 1.7, .85, 7.), b = craters(q, 5., .55, 13.), d = craters(q, 12., .5, 29.); float r = 1. - abs(2. * fbm3(q * 2.7 + 3., 5) - 1.); r = smoothstep(.80, .99, r); h = a.x * .9 + b.x * .8 + d.x * .7 + r * .035 + (n - .5) * .06;
    c = mix(ICE * .95, vec3(.36, .52, .70), smoothstep(.44, .66, n)); c = mix(c, vec3(.20, .34, .52), a.y * .55); c = mix(c, ICE * 1.02, max(r * .8, b.z * .7)); c *= .84 + .32 * fine;
  } else {                                                // 7: dark stone with one young crater and its bright rays
    vec3 e = normalize(vec3(.35, .42, .82)), a = craters(q, 3.6, .6, 19.), b = craters(q, 8.5, .6, 37.); float d = acos(clamp(dot(q, e), -1., 1.)); vec3 s = normalize(cross(e, vec3(0, 1, 0))), t = cross(e, s); float w = atan(dot(q, t), dot(q, s)), x = d / .20;
    float ray = smoothstep(.52, .80, noise3(vec3(cos(w), sin(w), .3) * 11.) * .7 + .3 * noise3(vec3(cos(w), sin(w), .7) * 27.)) * exp(-max(d - .2, 0.) * mix(1.2, 4.5, noise3(vec3(cos(w), sin(w), .1) * 6.))) * smoothstep(.5, 1., x) * (.6 + .4 * fine); h = a.x * .8 + b.x * .8 + (n - .5) * .06 + (exp(-pow((x - 1.03) / .16, 2.)) * .55 - smoothstep(1., .4, x)) * .20 * .9;
    c = mix(SLATE * 2.9, SLATE * 1.7, smoothstep(.40, .62, n)); c = mix(c, ICE, max(ray * .85, smoothstep(1.35, .9, x) * .9)); c = mix(c, vec3(.55, .66, .80), max(a.z, b.z) * .5); c *= .82 + .36 * fine;
  }
}
void main() { vec3 q = towards(vUV * 2. - 1.), c; float h, s; ground(q, h, c, s); oPaint = vec4(sqrt(clamp(c, 0., 1.)), s); oHigh = vec4(h, 0., 0., 1.); }`;
  /* The slope of the ground, from the heights to both sides */
  const SLOPE_FS = `${HEAD}${FACE}uniform highp samplerCube uHigh; in vec2 vUV; out vec4 o;
float at(vec3 q) { return textureLod(uHigh, q, 0.).r; }
void main() {
  vec3 q = towards(vUV * 2. - 1.), a = normalize(cross(q, abs(q.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), b = cross(q, a); float e = 1.7 / ${SIDE}.; vec3 g = (a * (at(q + a * e) - at(q - a * e)) + b * (at(q + b * e) - at(q - b * e))) / (2. * e);
  o = vec4(clamp(g * .35, -.5, .5) + .5, clamp(at(q) * 2. + .5, 0., 1.));
}`;
  function cube(levels = Math.log2(SIDE) + 1, format = gl.RGBA8) {
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, format, SIDE, SIDE);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, v); return { tex, kind: gl.TEXTURE_CUBE_MAP };
  }
  /* Computes the eight surfaces: for each world the colours and the heights, and then the slopes from the heights */
  function bake() {
    const high = cube(1, gl.RGBA16F), worlds = []; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    const faces = (all, draw) => { const fbo = gl.createFramebuffer(); for (let f = 0; f < 6; f++) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); all.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, t.tex, 0)); gl.drawBuffers(all.map((_, k) => gl.COLOR_ATTACHMENT0 + k)); gl.viewport(0, 0, SIDE, SIDE); draw(f); full(); } gl.deleteFramebuffer(fbo); };
    for (let i = 0; i < 8; i++) {
      const paint = cube(), relief = cube(); faces([paint, high], (f) => use(program("world", FULL_VS, WORLD_FS), { uFace: f, uKind: i })); faces([relief], (f) => use(program("slope", FULL_VS, SLOPE_FS), { uFace: f, uHigh: high }));
      gl.activeTexture(gl.TEXTURE0); for (const t of [paint, relief]) { gl.bindTexture(gl.TEXTURE_CUBE_MAP, t.tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); } worlds.push({ paint, relief });
    }
    gl.deleteTexture(high.tex); return worlds;
  }

  /* ------------------------------------------------------------------- the light */
  /* uBody: place and radius of each body. uStar: how strong its own light is (0 for a world), its heat, its number of bodies. uFar: the colour of its light far away, uSkin: on the ground of a world.
     uLit: the two suns that light a body, as (number, share, number, share) */
  const SCENE = `uniform vec4 uBody[8], uStar[8], uFar[8], uSkin[8], uLit[8];`;
  /* The colour of the light of a sun depends on how strong it is. Weak yellow would look brown, so it goes over white to a cool blue. For the other suns, all three colours are the same */
  const TONE = `uniform vec3 uOwn, uMid, uCool, uPale; vec3 tone(float I) { return I < .62 ? mix(uCool, uMid, smoothstep(.12, .62, I)) : mix(uMid, uOwn, smoothstep(.62, .92, I)); }
/* From the colour of the light to white, over a pale colour that isn't cream */
vec3 white(vec3 c, float k) { return mix(mix(c, uPale, k), mix(uPale, vec3(1.), k), k); }`;
  /* How much of the light of the sun s arrives at the point p, if the body k is in between. The sun isn't a point, so a shadow has soft edges and ends at some distance */
  const DUST_FS = `${HEAD}${SCENE}uniform vec3 uEye; uniform vec2 uSize; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  vec3 p = uEye - vRay * (uEye.z / vRay.z), sum = vec3(0.), E = normalize(uEye - p);
  for (int j = 0; j < 8; j++) {
    float L = uStar[j].x; if (L < .003) continue; vec2 d = p.xy - uBody[j].xy; float r = length(d), R = uBody[j].w, light = L * (.26 / (1. + 1.25 * r * r) + .030 * exp(-r * .45)); if (light < 5e-5) continue;
    float c = dot(d / max(r, 1e-3), E.xy), g = .38; light *= .46 + .62 * (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5);      // fine dust sends most of the light onwards, so it's brighter between us and the sun than behind the sun
    for (int k = 0; k < 8; k++) { vec4 l = uLit[k]; float share = (l.x == float(j) ? l.y : 0.) + (l.z == float(j) ? l.w : 0.); if (k == j || share < .01) continue;
      vec2 e = uBody[k].xy - uBody[j].xy; float D = length(e); e /= D; float along = dot(d, e), behind = along - D; if (behind < -uBody[k].w) continue; behind = max(behind, 0.);
      float w = uBody[k].w * .96, side = abs(d.x * e.y - d.y * e.x), s = R * .62, core = w - behind * (s - w) / D, soft = w + behind * (s + w) / D, much = min(1., pow(w * along / max(s * behind, 1e-3), 2.)); light *= 1. - share * .90 * much * (1. - smoothstep(min(core, w * .90), soft, side)) * smoothstep(-w, 0., along - D); }
    sum += light * uFar[j].rgb;
  }
  o = vec4(sum, 1.);
}`;
  /* The grooves of the discs: a strip of noise that repeats, from broad bands down to fine lines */
  const GROOVE_FS = `${HEAD}${SPACE}in vec2 vUV; out vec4 o;
float line(float x, float n, float s) { float a = x * n, i = floor(a), f = a - i; f = f * f * (3. - 2. * f); return mix(rnd(vec3(mod(i, n), s, 1.)).x, rnd(vec3(mod(i + 1., n), s, 1.)).x, f); }
void main() { float x = vUV.x, a = line(x, 22., 3.) * .40 + line(x, 57., 5.) * .27 + line(x, 131., 7.) * .19 + line(x, 290., 9.) * .14; o = vec4(vec3(smoothstep(.22, .78, a)), 1.); }`;
  /* The whole ground of the picture. uDisc: the radius of the disc around each body, and how dense it is. uGap: the orbits (body in the middle, radius, how clear). A planet sweeps its orbit clean */
  const BACK_FS = `${HEAD}uniform vec4 uBody[8], uDisc[8], uGap[10]; uniform sampler2D uDust, uGroove; uniform vec3 uEye; uniform vec2 uSize, uEdge; uniform float uUnit; in vec3 vRay; in vec2 vUV; out vec4 o;
void main() {
  vec2 q = min(vUV, 1. - vUV) * uSize; float edge = smoothstep(0., uEdge.x, q.x) * smoothstep(0., uEdge.y, q.y); vec3 p = uEye - vRay * (uEye.z / vRay.z), light = texture(uDust, vUV).rgb; float dust = .16;
  for (int i = 0; i < 8; i++) {
    vec4 D = uDisc[i]; if (D.y < .004) continue; vec2 d = p.xy - uBody[i].xy; float r = length(d), out1 = 1. - smoothstep(D.x - .45, D.x + .30, r); if (out1 <= 0.) continue;
    float fine = uUnit * mix(1., 2., abs(d.y) / max(r, 1e-3)), a = textureLod(uGroove, vec2(r * .125 + float(i) * .37, .5), max(0., log2(fine * 256.))).r, gap = 1.;
    for (int k = 0; k < 10; k++) { vec4 G = uGap[k]; if (G.z < .01 || G.x != float(i)) continue; float x = (r - G.y) / .055; gap *= 1. - .80 * G.z / (1. + x * x * x * x); }
    dust = max(dust, D.y * out1 * smoothstep(uBody[i].w * 1.05, uBody[i].w * 1.05 + .30, r) * mix(.40, 1.12, a) * gap);
  }
  o = vec4(light * dust * edge, 1.);
}`;

  /* ------------------------------------------------------------------ the bodies */
  /* A square that always faces us, uGrow times as large as the body, and in it a ray for each pixel */
  const BODY_VS = `${HEAD}uniform mat4 uVP; uniform vec3 uR, uU, uEye, uAt; uniform float uRadius, uGrow; out vec3 vDir; out vec2 vQ; void main() { vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * uGrow; vec3 p = uAt + (uR * vQ.x + uU * vQ.y) * uRadius; vDir = p - uEye; gl_Position = uVP * vec4(p, 1.); }`;
  const BODY_FS = `${HEAD}${SPACE}${SCENE}${TONE}
uniform highp samplerCube uPaint, uRelief; uniform vec3 uEye, uAt; uniform mat3 uTurn; uniform float uRadius, uHeat, uTime, uPixel, uMe, uSeed, uAir, uPulse, uMark; in vec3 vDir; in vec2 vQ; out vec4 o;
/* The light of a sun that isn't a point: it reaches a little round the edge of the day */
float day(float c, float w) { return c > w ? c : c < -w ? 0. : (c + w) * (c + w) / (4. * w); }
float shadow(vec3 p, vec3 s, float R, int own) {
  vec3 L = s - p; float D = length(L), all = 1.; L /= D;
  for (int k = 0; k < 8; k++) { if (k == own || uStar[k].y > .5) continue; vec3 c = uBody[k].xyz - p; float t = dot(c, L); if (t < .02 || t > D) continue; float h = length(c - L * t), w = uBody[k].w, pen = R * t / D; all *= mix(1. - min(1., pow(w / max(pen, 1e-3), 2.)), 1., smoothstep(w - pen, w + pen, h)); }
  return all;
}
void main() {
  vec3 d = normalize(vDir), oc = uEye - uAt; float b = dot(oc, d), far = sqrt(max(dot(oc, oc) - b * b, 0.)), px = uPixel * -b, cover = sat((uRadius - far) / px + .5), t = -b - sqrt(max(uRadius * uRadius - far * far, 0.));
  vec3 p = uEye + d * t, N = normalize(p - uAt), q = N * uTurn; float mu = sat(-dot(N, d));      // q: the same point on the turning body
  int me = int(uMe + .5); vec3 light = vec3(0.), halo = vec3(0.);
  vec4 paint = texture(uPaint, q), relief = texture(uRelief, q); vec3 base = pow(paint.rgb, vec3(2.7)), G = (relief.rgb - .5) / .35; G -= q * dot(G, q); G *= 1.05 / (1. + .75 * length(G)); vec3 M = normalize(uTurn * normalize(q - G));
  /* The crust: 1 where the surface is hard already. It begins on the plates and closes in patches, some early and some late. lane: how near a crack is */
  float crust = 1., lane = 0.; vec4 cell = vec4(0.); vec3 wind = vec3(0.);
  if (uHeat > .001) {
    vec3 u = q * 2.7 + uSeed; wind = vec3(noise3(u + vec3(0., 0., uTime * .16)), noise3(u + 11.3 + vec3(uTime * .13, 0., 0.)), noise3(u + 23.1 + vec3(0., uTime * .15, 0.))) - .5; cell = cells(q * 5.6 + uSeed + wind * 1.3, uTime);
    float gone = 1. - uHeat, land = smoothstep(.26, .74, noise3(q * 1.7 + uSeed * 1.7) * .66 + noise3(q * 4.3 + uSeed) * .34), here = sat((gone * 1.62 - land * 1.02 - .08) / .40), open = mix(.62, -.06, pow(here, .60)), v = cell.y - cell.x; crust = smoothstep(open, open + .08, v) * smoothstep(0., .10, here); lane = (.55 * exp(-max(v - max(open, 0.), 0.) * 6.) + 1.1 * exp(-max(v - max(open, 0.), 0.) * 26.)) * smoothstep(0., .15, here);
  }
  if (crust > .001 || cover < .999) {      // outside of the edge there's only the thin air of the world, and it doesn't have the gaps of the crust
    vec4 l = uLit[me]; for (int k = 0; k < 2; k++) {
      int s = int((k == 0 ? l.x : l.z) + .5); float share = k == 0 ? l.y : l.w, L = uStar[s].x; if (share < .003 || L < .003) continue; vec3 c = uBody[s].xyz - p; float D = length(c); c /= D; float w = min(.75, uBody[s].w / D);
      float m = day(dot(N, c), w), r = day(dot(M, c), w * .8), moon = mix(r, 1.7 * r / (r + mu + .12), .34 * (1. - paint.a)), at = 1.42 / (.80 + .12 * D); vec3 T = uSkin[s].rgb, sky = mix(uFar[s].rgb, vec3(.55, .8, 1.), .5);
      light += (base * moon * smoothstep(0., .10, m + .02) * T + uAir * pow(1. - mu, 3.2) * sky * smoothstep(-.35, .55, dot(N, c)) * .9) * L * share * at * shadow(p, uBody[s].xyz, uBody[s].w, me);
      if (cover < .999) { float over = (far - uRadius) / uRadius; halo += uAir * exp(-max(over, 0.) * 22.) * sky * smoothstep(-.45, .75, dot(N, c)) * L * share * at * .40 * smoothstep(.95, .35, uHeat); }
    }
    float top = max(light.r, max(light.g, light.b)); if (top > .44) light *= (.44 + .30 * (1. - exp(-(top - .44) / .30))) / top;      // a world never gets as bright as a sun, and one can still see its ground on the day side
    /* The day side of a planet lights the night side of its moons, as the earth does with our new moon. S: from the planet to its sun, lit: how much of its day side one can see from here.
       dim: the colour of the ground in this weak light, where dark stone isn't quite as dark, so that one can find every world */
    vec3 dim = base * .85 + vec3(.045, .060, .080); if (cover > .001 && crust > .001) for (int k = 0; k < 8; k++) {
      float cold = 1. - uStar[k].y, r = uBody[k].w; if (k == me || cold < .02) continue; vec3 c = uBody[k].xyz - p; float D = length(c), near = smoothstep(10., 5., D / r); if (near < .001) continue; c /= D; float n = day(dot(M, c), min(.75, r / D)); if (n < .001) continue;
      int s = int(uLit[k].x + .5); vec3 S = uBody[s].xyz - uBody[k].xyz; float away = length(S), a = clamp(-dot(S, c) / away, -1., 1.), lit = (sqrt(1. - a * a) + (3.14159 - acos(a)) * a) / 3.14159; light += dim * vec3(.95, 1.42, 1.70) * uSkin[s].rgb * n * lit * r * r / (D * D) * cold * near * uStar[s].x * uLit[k].y * 1.42 / (.80 + .12 * away);
    }
    light += dim * vec3(.019, .042, .064) + vec3(.028, .058, .092) * pow(1. - mu, 2.6) * .9;      // the night side is never quite black, and a thin line of light shows its edge
    light *= crust; if (uHeat > .001) light += uCool * mix(uCool, vec3(1.), .55) * lane * crust * .46 * smoothstep(0., .22, uHeat);      // the cracks shine onto the edges of the plates
  }
  if (uHeat > .001) {                                      // the surface of a sun: slow cells, fine grains, and bright threads between them. In the middle it's white-hot, and towards the edge one sees more of its colour
    float hot = smoothstep(.45, 1., uHeat), px1 = px / uRadius, dome = 1. - smoothstep(.10, .95, cell.x), gap = 1. - smoothstep(.0, .24, cell.y - cell.x), big = fbm3(q * 1.7 + wind * .9 + uSeed, 3) - .5, thread = 1. - abs(2. * fbm3(q * 4.2 + wind * 2.6 + uSeed, 4) - 1.);
    vec4 s = cells(q * 11. + uSeed + wind * 3.4, uTime * 1.7); float fine = smoothstep(.12, .03, px1), grain = (smoothstep(.80, .1, s.x) - .5) * .10 * fine - (1. - smoothstep(0., .22, s.y - s.x)) * .09 * fine;
    float old = 1. + .10 * (dome - .5) - .13 * gap + grain * 1.2 + .50 * big + .24 * (smoothstep(.70, 1., thread) - .25), cold = max(.14, .40 + .95 * (old - 1.) + .42 * smoothstep(.58, .95, thread)) * mix(.70, 1.08, pow(mu, .6));
    /* white-hot: fine granules with soft lanes between them, each with a brightness of its own. Large regions are brighter or calmer, and the hottest threads are white */
    float tiny = smoothstep(.030, .006, px1), body = smoothstep(.0, .46, cell.y - cell.x), white1 = .87 + .16 * (body - .6) + .16 * (cell.z - .5) * body + tiny * (.30 * (smoothstep(.0, .40, s.y - s.x) - .62) + .14 * (s.z - .5)) + .46 * big + .30 * (smoothstep(.72, 1., thread) - .12);
    white1 *= mix(.66, 1.05, pow(mu, .58)); float T = mix(cold, white1, hot); vec3 own = mix(tone(T * 1.12), uOwn, hot), glow = white(own, smoothstep(mix(.62, .54, hot), mix(1.17, 1.12, hot), T) * .95); light += glow * mix(T, .40 + .60 * T, hot) * mix(.92, 1.03, hot) * (1. + .30 * uPulse) * (1. - crust) * smoothstep(0., .16, uHeat);
  }
  if (uMark > .001) { vec3 k = vec3(.12, .38, .98) * uMark * (1. - uHeat); light += k * pow(1. - mu, 2.2) * .9; halo += k * exp(-max(far - uRadius, 0.) / uRadius * 9.) * .8; }      // the body that somebody has chosen
  o = vec4(light * cover + halo * (1. - cover), cover);
}`;
  /* Only the depth of the bodies, for the lines that pass behind them */
  const DEPTH_FS = `${HEAD}${DEPTH}uniform vec3 uEye, uAt; uniform float uRadius; in vec3 vDir; void main() { vec3 d = normalize(vDir), oc = uEye - uAt; float b = dot(oc, d), k = uRadius * uRadius - dot(oc, oc) + b * b; if (k < 0.) discard; gl_FragDepth = depthOf(uEye + d * (-b - sqrt(k))); }`;
  /* The streams of the coronas depend only on the direction. So they're computed in a small strip, one row for each sun, and the large squares of the coronas just read it.
     x: how strong the stream in this direction is, y: how high the light stands above the surface */
  const RAYS_FS = `${HEAD}${SPACE}uniform float uTime; in vec2 vUV; out vec4 o;
void main() {
  float w = vUV.x * 6.2831853, seed = floor(vUV.y * 8.) * 7.3; vec2 a = vec2(cos(w), sin(w));
  float s = noise3(vec3(a * 2.3, seed + uTime * .05)) * .5 + noise3(vec3(a * 6., seed + 5. - uTime * .07)) * .3 + noise3(vec3(a * 15., seed + 9. + uTime * .09)) * .2, arch = noise3(vec3(a * 5.5, seed + 3. + uTime * .10));
  o = vec4(.62 + 1.45 * s * s, .045 + .13 * arch * arch, 0., 1.);
}`;
  /* The corona: soft light around a sun, with a few faint streams in it */
  const CORONA_FS = `${HEAD}${TONE}uniform sampler2D uRays; uniform vec2 uFull; uniform float uGrow, uPower, uPulse, uMe; in vec3 vDir; in vec2 vQ; out vec4 o;
void main() {
  float r = length(vQ); if (r > uGrow || r < .95) discard; vec2 e = gl_FragCoord.xy / uFull; e = min(e, 1. - e); float edge = smoothstep(0., .10, e.x) * smoothstep(0., .16, e.y), x = max(r - .985, 0.);
  vec2 ray = textureLod(uRays, vec2(atan(vQ.y, vQ.x) / 6.2831853, (uMe + .5) / 8.), 0.).xy; float stream = mix(1., ray.x, smoothstep(.05, 1.2, x));
  float I = (.52 * exp(-x / ray.y) + (.25 * exp(-x * 1.7) * stream + .055 / (.55 + x * x) * stream) * edge) * smoothstep(uGrow, uGrow * .3, r) * uPower * (1. + .8 * uPulse);
  o = vec4(white(tone(I), .55 * smoothstep(.60, 1.25, I)) * I * smoothstep(.95, 1.0, r), 0.);
}`;

  /* ------------------------------------------------------------------- the lines */
  /* Thin lines of light. Each point brings its place on the picture (x, y, z, w), its side of the line, its half width in pixels, and its light */
  const LINE_VS = `${HEAD}layout(location=0) in vec4 aAt; layout(location=1) in vec4 aMore; layout(location=2) in vec3 aLight; out vec2 vSide; out vec3 vLight; void main() { vSide = aMore.xy; vLight = aLight; gl_Position = aAt; }`;
  const LINE_FS = `${HEAD}in vec2 vSide; in vec3 vLight; out vec4 o; void main() { float d = abs(vSide.x) * (vSide.y + 1.), a = sat(vSide.y + .5 - d + .5); o = vec4(vLight * a, 0.); }`;
  /* A spark: the light that jumps from body to body */
  const SPARK_VS = `${HEAD}uniform mat4 uVP; uniform vec3 uR, uU, uAt; uniform float uRadius; out vec2 vQ; void main() { vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = uVP * vec4(uAt + (uR * vQ.x + uU * vQ.y) * uRadius, 1.); }`;
  const SPARK_FS = `${HEAD}uniform vec3 uOwn; in vec2 vQ; out vec4 o; void main() { float r = length(vQ); if (r > 1.) discard; o = vec4((vec3(1.) * exp(-r * r * 110.) * 3.2 + uOwn * exp(-r * 7.) * .75) * smoothstep(1., .5, r), 0.); }`;

  /* The last pass of the kit, with two more rules. The tone curve changes the hue of very dark colours a little, and one could see that as a frame around the picture, so where there's no light, it's exactly
     the page. And at the edge of the picture only the light fades into the page. A body that stands near the edge keeps all of its light. uDiscs: the place and the radius of each body on the picture */
  const SHOW_FS = `${HEAD}${FILM}uniform sampler2D uTex, uGlow; uniform float uShare, uRim, uLift; uniform vec2 uSize; uniform vec3 uPage; uniform vec4 uDiscs[8]; in vec2 vUV; out vec4 o;
void main() {
  vec3 c = texture(uTex, vUV).rgb + texture(uGlow, vUV).rgb * uShare, page = srgb(uPage); float light = max(c.r, max(c.g, c.b)); vec3 all = film(c + uLift * uPage) + (page - srgb(clean(uPage))) * exp(-light * 70.);
  vec2 q = min(vUV, 1. - vUV) * uSize, at = vec2(vUV.x, 1. - vUV.y) * uSize; float here = smoothstep(0., uRim, q.x) * smoothstep(0., uRim, q.y); if (here < .999) for (int k = 0; k < 8; k++) here = max(here, smoothstep(.22 * uRim, 0., distance(at, uDiscs[k].xy) - uDiscs[k].z));
  o = vec4(mix(page, all, here), 1.);
}`;

  return { bake, SHOW_FS, DUST_FS, GROOVE_FS, BACK_FS, BODY_VS, BODY_FS, DEPTH_FS, RAYS_FS, CORONA_FS, LINE_VS, LINE_FS, SPARK_VS, SPARK_FS };
})();
