/* What the light does. Every lantern is a lamp, and there is no other light in the picture:
     paper    the flame shines through a thin hull. Near the flame it's bright and almost white, and farther up it's soft and deep in its colour. Folds, fibres, seams
              and the hem at the ring change how much gets through
     haze     the light that hangs in the cold air around each lantern, computed in a small picture, because nothing in it is sharp
     ice      long reflections. The lamp and the roughness of the ice are both soft spots, so their product has a closed formula and needs no samples
     threads  they have no light of their own, they only catch the light of the lanterns near them
   What doesn't move (the crumpled paper, the ice, the clouds in the haze) is made once in build(). */
"use strict";
const Look = (() => {
  const { TALL } = Tale, LAMPS = 20;

  /* ------------------------------------------------------------------ the body */
  /* The outline of the paper from the ring to the crown: radius and height. It's narrow at the ring and wide at its shoulders */
  const OUTLINE = [[0.300, 0], [0.318, 0.05], [0.356, 0.20], [0.404, 0.40], [0.449, 0.60], [0.488, 0.80], [0.516, 0.96], [0.526, 1.08], [0.513, 1.19], [0.463, 1.285], [0.365, 1.352], [0.205, 1.39], [0, 1.4]];
  /* Four sheets of paper are glued together, so the hull is a bit square, more at its shoulders than at the ring. The seams are at the corners. */
  function lantern(across = 48, along = 34) {
    const at = (s) => { const n = OUTLINE.length - 1, i = Math.min(n - 1, Math.floor(s * n)), t = s * n - i, b = OUTLINE[i], c = OUTLINE[i + 1], a = OUTLINE[i - 1] || [2 * b[0] - c[0], 2 * b[1] - c[1]], d = OUTLINE[i + 2] || [-b[0], b[1]]; return [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
    const fine = 400, Q = Array.from({ length: fine + 1 }, (_, i) => at(i / fine)), L = [0]; for (let i = 1; i <= fine; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    const far = (s) => { const w = clamp(s) * L[fine]; let i = 1; while (i < fine && L[i] < w) i++; const t = (w - L[i - 1]) / (L[i] - L[i - 1] || 1); return [Math.max(0, mix(Q[i - 1][0], Q[i][0], t)), mix(Q[i - 1][1], Q[i][1], t)]; };
    const point = (a, s) => { const [r, z] = far(s), sq = smooth(0.02, 0.6, s), p = 2 + 0.75 * sq, k = (Math.abs(Math.cos(a)) ** p + Math.abs(Math.sin(a)) ** p) ** (-1 / p); return [r * k * Math.cos(a), r * k * Math.sin(a), z]; };
    const P = [], N = [], A = [], I = [];
    for (let i = 0; i <= along; i++) for (let j = 0; j <= across; j++) {
      const s = i / along, a = (j / across) * 2 * Math.PI, e = 1e-3, p = point(a, s), u = V.sub(point(a + e, Math.min(s, 0.997)), point(a - e, Math.min(s, 0.997))), v = V.sub(point(a, Math.min(1, s + e)), point(a, Math.max(0, s - e))), n = s > 0.998 ? [0, 0, 1] : V.unit(V.cross(u, v)); P.push(...p); N.push(...n); A.push(j / across, s * L[fine]);
      if (i < along && j < across) { const k = i * (across + 1) + j; I.push(k, k + 1, k + across + 2, k, k + across + 2, k + across + 1); }
    }
    const paper = { P: new Float32Array(P), N: new Float32Array(N), S: new Float32Array(A), I: new Uint16Array(I), k: 0 }, bend = (r, z, w, n) => Array.from({ length: n + 1 }, (_, i) => [r + w * Math.sin((i / n) * 2 * Math.PI), z - w * Math.cos((i / n) * 2 * Math.PI)]);
    const wire = (m) => ({ ...m, S: new Float32Array((m.P.length / 3) * 2), k: 1 });      // the ring, two wires across it, and the small cup with the flame
    return join([paper, wire(lathe(bend(0.302, -0.004, 0.0165, 8), 56)), wire(tube([[-0.3, 0, -0.004], [0, 0, -0.012], [0.3, 0, -0.004]], 0.0062, 6)), wire(tube([[0, -0.3, -0.004], [0, 0, -0.012], [0, 0.3, -0.004]], 0.0062, 6)), wire(lathe([[0, -0.034], [0.05, -0.034], [0.05, -0.034], [0.062, 0.012], [0.062, 0.012], [0, 0.012]], 20))]);
  }

  /* ------------------------------------------------- made once: paper, ice, haze */
  /* Noise that has no edge when it's laid side by side. per: how many cells until it repeats */
  const TILED = `${NOISE}
vec2 r2(vec2 c, vec2 per, float s) { return hash2(mod(c, per) + s * 37.7); }
float tnoise(vec2 p, vec2 per, float s) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(r2(i, per, s).x, r2(i + vec2(1, 0), per, s).x, u.x), mix(r2(i + vec2(0, 1), per, s).x, r2(i + 1., per, s).x, u.x), u.y); }
float tfbm(vec2 p, vec2 per, float s) { float a = .5, v = 0.; for (int i = 0; i < 5; i++) { v += a * tnoise(p, per, s); p *= 2.; per *= 2.; a *= .5; } return v / .97; }`;
  /* Crumpled paper. FACES: each point pulls a tilted cone out of the sheet, and the highest one wins, so there are faces with folds between them. CREASES: straight folds of a
     limited length, each like the ridge of a roof that gets lower at its ends and sides */
  const FACES = `float faces(vec2 p, vec2 per, float s) {
  vec2 i = floor(p); float m = -9.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = i + vec2(x, y), d = p - c - r2(c, per, s), g = (r2(c, per, s + 3.1) * 2. - 1.) * .62; m = max(m, dot(d, g) - length(d) * 1.15 + .3 * r2(c, per, s + 5.3).x); }
  return m;
}
vec2 rough(vec2 uv) { return uv + .010 * (vec2(tnoise(uv * 9., vec2(9.), 4.), tnoise(uv * 9., vec2(9.), 5.)) - .5); }`;
  const FOLD_FS = `${HEAD}${TILED}${FACES}in vec2 vUV; out vec4 o;
float creases(vec2 p, vec2 per, float s) {
  vec2 i = floor(p); float h = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), d = p - c - r2(c, per, s), q = r2(c, per, s + 1.7); float a = q.x * 3.14159, u = dot(d, vec2(cos(a), sin(a))), v = abs(dot(d, vec2(-sin(a), cos(a)))), f = max(0., 1. - u * u * .9 - v * v * 1.1); h += (q.y < .5 ? -1. : 1.) * (.35 + .65 * fract(q.y * 7.)) * v * f * f; }
  return h;
}
void main() {
  vec2 q = rough(vUV);
  float h = faces(q * vec2(7., 5.), vec2(7., 5.), 1.) / 6. * .8 + creases(q * vec2(6., 5.), vec2(6., 5.), 11.) / 5.5 * 1.2 - faces(q * vec2(15., 12.), vec2(15., 12.), 2.) / 13. * .55 + creases(q * vec2(13., 11.), vec2(13., 11.), 12.) / 12. * 1.1 + creases(q * vec2(29., 27.), vec2(29., 27.), 13.) / 28. * .8;
  o = vec4(h, 0., 0., 1.); }`;
  /* rg: the slope of the paper, b: the folds as fine lines (dark below .5, bright above), a: how dense the paper is */
  const PAPER_FS = `${HEAD}${TILED}uniform sampler2D uFold, uFibre; uniform float uPx; in vec2 vUV; out vec4 o; float h(vec2 d) { return texture(uFold, vUV + d * uPx).r; }
void main() {
  float l = h(vec2(-1, 0)), r = h(vec2(1, 0)), d = h(vec2(0, -1)), u = h(vec2(0, 1)), m = h(vec2(0)); vec2 g = vec2(r - l, u - d) / (2. * uPx); float bend = (l + r + u + d - 4. * m) / uPx;
  float cloud = tfbm(vUV * 14., vec2(14.), 8.), fibre = texture(uFibre, vUV).r; o = vec4(sat(.5 + g * .17), sat(.5 + bend * .20), sat(.5 + (cloud - .5) * .8 + (fibre - .5) * .9)); }`;
  /* The long fibres of handmade paper */
  function fibres(size) {
    const c = new OffscreenCanvas(size, size), x = c.getContext("2d"), r = random(5); x.fillStyle = "#808080"; x.fillRect(0, 0, size, size); x.lineCap = "round";
    for (let i = 0; i < 1100; i++) {
      const a = r() * 2 * Math.PI, b = a + (r() - 0.5) * 1.6, l = size * (0.012 + 0.05 * r() * r()), px = r() * size, py = r() * size; x.strokeStyle = r() < 0.6 ? `rgba(0,0,0,${0.06 + 0.24 * r()})` : `rgba(255,255,255,${0.05 + 0.2 * r()})`; x.lineWidth = (size / 1024) * (0.8 + 2 * r() * r());
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { const X = px + ox, Y = py + oy; if (X < -0.2 * size || X > 1.2 * size || Y < -0.2 * size || Y > 1.2 * size) continue; x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + Math.cos(a) * l, Y + Math.sin(a) * l, X + (Math.cos(a) + Math.cos(b)) * l, Y + (Math.sin(a) + Math.sin(b)) * l); x.stroke(); }
    }
    return c;
  }
  /* The ice. r: where the wind has left snow on it, g: cracks, ba: its slope */
  const ICE_FS = `${HEAD}${TILED}in vec2 vUV; out vec4 o;
float crack(vec2 p, vec2 per, float s) {
  p += .22 * (vec2(tnoise(p * 2., per * 2., s + 1.), tnoise(p * 2., per * 2., s + 2.)) - .5) + .05 * (vec2(tnoise(p * 9., per * 9., s + 3.), tnoise(p * 9., per * 9., s + 4.)) - .5);
  vec2 i = floor(p), b = vec2(0.), k = vec2(0.); float m = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), d = c + r2(i + c, per, s) - fract(p); float e = dot(d, d); if (e < m) { m = e; b = d; k = c; } }
  float e = 9.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = k + vec2(x, y), d = c + r2(i + c, per, s) - fract(p); if (dot(d - b, d - b) > 1e-4) e = min(e, dot(.5 * (b + d), normalize(d - b))); } return e;
}
float swell(vec2 p) { return tfbm(p * vec2(9., 9.), vec2(9.), 11.) + .35 * tfbm(p * vec2(34., 34.), vec2(34.), 12.); }
void main() {
  float snow = smoothstep(.50, .74, tfbm(vUV * vec2(4., 7.), vec2(4., 7.), 3.) * .75 + tfbm(vUV * vec2(13., 21.), vec2(13., 21.), 6.) * .33);
  float a = crack(vUV * 5., vec2(5.), 1.), b = crack(vUV * 12., vec2(12.), 2.), part = smoothstep(.42, .62, tnoise(vUV * 7., vec2(7.), 9.)), lines = exp(-a * a / (.014 * .014)) * .9 + exp(-a / .06) * .22 + exp(-b * b / (.018 * .018)) * .5 * part;
  vec2 e = vec2(.002, 0.); vec2 g = vec2(swell(vUV + e.xy) - swell(vUV - e.xy), swell(vUV + e.yx) - swell(vUV - e.yx)) / .004; o = vec4(snow, sat(lines), sat(.5 + g * .055)); }`;
  /* rg: two layers of haze. b: the large dents of the paper, for the outline of the lanterns */
  const MIST_FS = `${HEAD}${TILED}${FACES}in vec2 vUV; out vec4 o; void main() { vec2 w = vec2(tfbm(vUV * 5., vec2(5.), 1.), tfbm(vUV * 5., vec2(5.), 2.)) - .5; o = vec4(sat(.5 + 1.5 * (tfbm(vUV * 4. + w * 1.6, vec2(4.), 3.) - .5)), sat(.5 + 1.5 * (tfbm(vUV * 7. + w * 1.2, vec2(7.), 4.) - .5)), sat(.5 + .9 * (faces(rough(vUV) * vec2(7., 5.), vec2(7., 5.), 1.) + .30)), 1.); }`;
  function bake() {
    const near = gl.getExtension("EXT_texture_filter_anisotropic"), sharp = (t, n) => { smaller(t); if (near && n) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameterf(gl.TEXTURE_2D, near.TEXTURE_MAX_ANISOTROPY_EXT, n); } return t; }, make = (t, name, fs, u) => { into(t); use(program(name, FULL_VS, fs), u || {}); full(); return t; }, N = 1024;
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, fibres(N)); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    const fold = make(target("fold", N, N, { wrap: true }), "fold", FOLD_FS), paper = sharp(make(target("paper", N, N, { format: "RGBA8", mips: true, wrap: true }), "paper", PAPER_FS, { uFold: fold, uFibre: { tex }, uPx: 1 / N }), 4); drop(fold); gl.deleteTexture(tex);
    return { paper, ice: sharp(make(target("ice", N, N, { format: "RGBA8", mips: true, wrap: true }), "ice", ICE_FS), 16), mist: sharp(make(target("mist", 256, 256, { format: "RGBA8", mips: true, wrap: true }), "mist", MIST_FS)) };
  }

  /* ------------------------------------------------------------------ the light */
  /* uLamp: the middle of the glow and its strength. uTone: its colour */
  const LIGHT = `const int LAMPS = ${LAMPS}; uniform vec4 uLamp[LAMPS], uTone[LAMPS]; uniform float uMany; uniform vec3 uEye; const vec3 NIGHT = vec3(.055, .25, .80), PALE = vec3(.42, .76, 1.);
/* What a lantern sends out. Weak yellow light is a cool white here, because it would look brown in the dark */
vec3 pale(vec4 tone) { return mix(tone.rgb, PALE, tone.a * .92); }
`;
  /* A small picture for everything that's soft: the air, and the light that falls on the ice (oPool).
     The air: a ray passes each lamp at the distance h, and the light that the haze sends to us from there gets weaker with h. Far from the lamp it's the blue of the night. */
  const HAZE_FS = `${HEAD}${LIGHT}uniform sampler2D uMist; uniform vec4 uRows, uLevels; in vec3 vRay; in vec2 vUV; layout(location = 0) out vec4 o; layout(location = 1) out vec4 oPool;
void main() {
  vec3 rd = normalize(vRay), s = vec3(0.), pool = vec3(0.), q = uEye - vRay * (uEye.y / vRay.y); float ground = rd.z < -1e-4 ? -uEye.z / rd.z : 1e4; vec3 ice = uEye + rd * ground;
  vec4 m = texture(uMist, q.xz * vec2(.050, .080)), m2 = texture(uMist, q.xz * vec2(.13, .21) + .37); float mist = .30 + .95 * m.r + .45 * m2.g;
  for (int i = 0; i < LAMPS; i++) {
    if (float(i) >= uMany) break; vec3 c = uLamp[i].xyz - uEye; float b = dot(c, rd), h2 = max(dot(c, c) - b * b, 0.), h = sqrt(h2), seen = uLamp[i].w * (.25 + .75 * smoothstep(-3., 3., ground - b)); vec3 p = rd * b - c, tone = pale(uTone[i]);
    float near = .044 / (.24 + h2) * exp(-h * .50), far = .0165 / (.9 + h) * exp(-h * .32);
    float down = -p.z - .40, cone = smoothstep(.0, .6, down) * exp(-p.x * p.x / (.12 + down * down * .50)) * .022 / (.40 + down * down);
    s += seen * (tone * near + NIGHT * far + mix(tone, vec3(.80, .92, 1.), .5) * cone);
    if (rd.z < -1e-4) { vec3 l = uLamp[i].xyz - ice; float d2 = dot(l, l); pool += mix(tone, NIGHT, .45) * uLamp[i].w * max(l.z, 0.) / (sqrt(d2) * (d2 + 1.6)); }
  }
  /* each row of the tree can have its own thin layer of mist. The lanterns in it light it up, so a row is brightest around them */
  float layer = 0.; for (int r = 0; r < 4; r++) { float d = (q.z - uLevels[r] + .10 * (m.g - .5)) / .43; layer += uRows[r] * exp(-d * d); }
  if (layer > .001) { float veil = layer * (.55 + .9 * texture(uMist, q.xz * vec2(.030, .26) + .11).r) * exp(-pow(abs(q.x) / 8.4, 6.)); s = s * (1. + 1.15 * veil) + vec3(.0075, .0205, .0530) * veil; }
  o = vec4(s * mist, 1.); oPool = vec4(pool, 1.); }`;
  /* The ice as we see it in each pixel. It never changes, so this is computed only once for each size of the canvas. r: snow, g: cracks, ba: the slope */
  const FLOOR_FS = `${HEAD}uniform sampler2D uIce; uniform vec3 uEye; in vec3 vRay; out vec4 o;
void main() {
  vec3 rd = normalize(vRay); if (rd.z >= -1e-4) { o = vec4(0., 0., .5, .5); return; } vec2 p = uEye.xy - rd.xy * uEye.z / rd.z; vec4 k = texture(uIce, p * vec2(.095, .070)), k2 = texture(uIce, p * vec2(.031, .023) + .4); float snow = sat(k.r * .75 + k2.r * .75 - .20);
  o = vec4(snow, k.g * (1. - snow), .5 + (k.ba - .5) * vec2(.52, .47) + (k2.ba - .5) * vec2(.48, .53)); }`;
  /* Sky and ice without any mesh. The last blue light of the day lies low over the far shore. */
  const GROUND_FS = `${HEAD}${PACK}${LIGHT}${NOISE}uniform sampler2D uHaze, uPool, uFloor, uMist; uniform vec3 uPage; uniform vec2 uSize; in vec3 vRay; in vec2 vUV; out vec4 o;
/* Two soft spots: the lamp as it's seen from the ice, and the many small slopes of the ice itself. m: the slope that a mirror would need. a: how large the lamp is, measured as slopes */
float gleam(vec2 m, vec2 a, vec2 rough) { vec2 v = a * a + rough * rough; return a.x * a.y / sqrt(v.x * v.y) * exp(-.5 * dot(m * m, 1. / v)); }
vec3 dusk(vec3 d) { float x = d.x / d.y, z = max(d.z / d.y, 0.); return uPage * .8 + vec3(.0022, .0125, .0470) * exp(-x * x * 7. - z * 7.5) * (.75 + .5 * texture(uMist, vec2(x * .8, z * 2.4)).r); }
void main() {
  vec3 rd = normalize(vRay), haze = texture(uHaze, vUV).rgb, c = dusk(vRay);
  float z = vRay.z / vRay.y; if (z > 0. && z < .022) { float x = vRay.x / vRay.y * 60., high = .0100 + .0050 * noise(vec2(x * .35, 1.)) + .0030 * noise(vec2(x * 1.7, 4.)); c = mix(c, c * .42 + vec3(.0006, .0016, .0048), smoothstep(high + .0012, high - .0012, z) * .85); }
  if (rd.z < 0.) {
    float t = -uEye.z / rd.z; vec3 p = uEye + rd * t; vec4 k = texelFetch(uFloor, ivec2(gl_FragCoord.xy), 0); float snow = k.r, lines = k.g; vec2 slope = (k.ba - .5) * vec2(.042, .095), f = normalize(rd.xy); vec3 mirror = vec3(0.), soft = texture(uPool, vUV).rgb, gold = vec3(0.), v = -rd; float warm = 0.;
    for (int i = 0; i < LAMPS; i++) {
      if (float(i) >= uMany) break; vec3 l = uLamp[i].xyz - p; if (abs(l.x * f.y - l.y * f.x) > 1.25 || l.y < 0.) continue;      // no reflection far to the side, or behind the foot of the lamp
      float d = length(l); l /= d; vec3 h = normalize(v + l); vec2 m = h.xy / h.z - slope; m = vec2(dot(m, vec2(-f.y, f.x)), dot(m, f)); float up = max(l.z + v.z, .02), fres = .03 + .97 * pow(1. - sat(dot(v, h)), 5.);
      /* the paper gives a wide and soft streak. Through the open ring the ice sees the flame itself, and that's the narrow bright core */
      float near = uLamp[i].w * fres * smoothstep(0., 5.5, uLamp[i].y - p.y), w = uTone[i].a, k = near * (gleam(m, vec2(.24 / (d * up), .20 / d), vec2(.030, .17)) * 2.3 + gleam(m, vec2(.24 / (d * up), .20 / d), vec2(.090, .42)) * 3.0), f0 = near * gleam(m, vec2(.075 / (d * up), .06 / d), vec2(.020, .19)) * 13.;
      mirror += uTone[i].rgb * k * (1. - w) + mix(uTone[i].rgb, vec3(1.), .30) * f0 * (1. - w); gold += uTone[i].rgb * k * w + mix(uTone[i].rgb, vec3(1.), .45) * f0 * w; warm += (k + f0) * w;
    }
    mirror += mix(PALE * warm, gold, .75 * smoothstep(.30, .80, warm)); vec3 sky = dusk(vec3(vRay.xy, max(-vRay.z, 0.) + vRay.y * abs(slope.y) * .6)); c = mix(mirror * mix(1., .22, snow) + soft * (snow * .16 + lines * .20 + .004) + sky * mix(.55, .80, snow), sky, 1. - exp(-t * .010));
  }
  o = pack(c + haze); }`;
  /* The last thing: the light ends like a dome in the colour of the page, so there's no frame, but a lantern near the edge stays clear. uNear: the middle of each lantern and how far this reaches, uGlow: how bright it is.
     It's soft, so it's computed in a small picture (MASK), and EDGE only puts it over the whole. */
  const MASK_FS = `${HEAD}uniform vec2 uSize; uniform vec4 uNear[${LAMPS}], uGlow[5]; uniform float uMany; in vec2 vUV; out vec4 o;
void main() { vec2 p = vec2(vUV.x, 1. - vUV.y) * uSize, q = min(p, uSize - p), r = vec2(abs(p.x / uSize.x - .5) * 2., max(.62 - p.y / uSize.y, 0.) / .62); float k = smoothstep(1., .60, pow(pow(r.x, 2.3) + pow(r.y, 2.3), 1. / 2.3)) * smoothstep(0., .085 * uSize.y, uSize.y - p.y);
  for (int i = 0; i < ${LAMPS}; i++) { if (float(i) >= uMany) break; vec2 d = (p - uNear[i].xy) / abs(uNear[i].zw); k = max(k, smoothstep(1.7, .75, length(d)) * uGlow[i >> 2][i & 3]); } k *= smoothstep(0., .035 * uSize.y, q.y);
  o = vec4(k, 0., 0., 1.); }`;
  const EDGE_FS = `${HEAD}uniform sampler2D uMask; uniform vec3 uPage; in vec2 vUV; out vec4 o;
vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() { float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; o = vec4(srgb(uPage), sat(1. - texture(uMask, vUV).r + g * .02)); }`;

  /* ---------------------------------------------------------------- the lantern */
  /* iPlace: middle and size. iTurn: turned round itself, leaning to the side, leaning back, a number that makes it different from the others. iLag: how far the crown is behind, and
     how full of warm air it is. iLight: colour and strength */
  const LANTERN_VS = `${HEAD}${LIGHT}layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec2 aAlong; layout(location = 3) in float aKind;
layout(location = 4) in vec4 iPlace; layout(location = 5) in vec4 iTurn; layout(location = 6) in vec4 iLag; layout(location = 7) in vec4 iLight; uniform mat4 uVP; uniform sampler2D uMist;
out vec3 vP, vN, vOut; out vec2 vAt; out float vKind; flat out vec3 vEye, vTone; flat out vec2 vMore; const float TALL = ${TALL.toFixed(2)};
void main() {
  float cs = cos(iTurn.x), sn = sin(iTurn.x), cx = cos(iTurn.y), sx = sin(iTurn.y), cy = cos(iTurn.z), sy = sin(iTurn.z), full = iLag.w;
  mat3 spin = mat3(cs, sn, 0., -sn, cs, 0., 0., 0., 1.), side = mat3(cx, 0., -sx, 0., 1., 0., sx, 0., cx), back = mat3(1., 0., 0., 0., cy, -sy, 0., sy, cy), R = side * back * spin;
  vec3 p = aPos; float h = clamp(p.z / TALL, 0., 1.), a = aAlong.x * 6.2831853;
  if (aKind < .5) { float s = iTurn.w * 6.28; p.xy *= 1. + h * (.030 * sin(2. * a + s + 2.6 * h) + .020 * sin(5. * a + 2.3 * s - 4. * h) + .013 * sin(9. * a + 3.1 * s + 7. * h) + .008 * sin(14. * a + 1.3 * s - 9. * h)) + (1. - full) * h * .16 * sin(7. * a + s); p.z += .018 * h * h * sin(2. * a + 1.7 * s); p += aNormal * (textureLod(uMist, vec2(aAlong.x, aAlong.y * .27) + iTurn.w * vec2(.731, .417), 1.).b - .5) * .055 * smoothstep(.04, .40, aAlong.y); }
  vP = p; p.z *= mix(.06, 1., full); p.xy *= mix(mix(1., .72, h), 1., full); vec3 q = R * (p - vec3(0., 0., TALL * .5 * mix(.06, 1., full))) * iPlace.w; q += iLag.xyz * h * h;
  vec3 w = iPlace.xyz + q - vec3(0., 0., TALL * .5 * (1. - mix(.06, 1., full))); vN = aNormal; vec3 n = R * aNormal; vEye = transpose(R) * (uEye - iPlace.xyz) / iPlace.w + vec3(0., 0., TALL * .5);
  /* the light of the other lanterns */
  vOut = vec3(0.); for (int i = 0; i < LAMPS; i++) { if (float(i) >= uMany) break; vec3 l = uLamp[i].xyz - w; float d2 = dot(l, l); if (distance(uLamp[i].xyz, iPlace.xyz) < .3) continue; vOut += pale(uTone[i]) * uLamp[i].w * max(0., dot(n, l) / sqrt(d2) * .8 + .2) / (d2 + .3); }
  vAt = aAlong; vKind = aKind; vTone = iLight.rgb; vMore = vec2(iLight.w, iTurn.w); gl_Position = uVP * vec4(w, 1.); }`;
  /* vTone is the colour of the scale, and the paper shows exactly this colour where it gets normal light (glow = 1). More light makes it pale, channel by channel, as on film. With less
     light it gets darker in its own hue. Dark yellow would be brown, so the yellow never gets much darker than the colour itself, and its folds turn to lime instead.
     Yellow also needs a strong flame. While the flame is weak, the paper is cold and pale, and from there it goes to yellow by way of green and lime. */
  const LANTERN_FS = `${HEAD}${PACK}uniform sampler2D uPaper, uHaze; uniform vec2 uView; in vec3 vP, vN, vOut; in vec2 vAt; in float vKind; flat in vec3 vEye, vTone; flat in vec2 vMore; out vec4 o;
/* how bright the flame is at the point of the view ray that's nearest to it */
float flame(vec3 e, vec3 v) { float t = -dot(e.xy, v.xy) / max(dot(v.xy, v.xy), 1e-4); vec3 q = e + v * t; float y = (q.z - .015) / .34; if (y < -.1 || y > 1.) return 0.; float w = .062 * pow(max(y + .10, 0.), .45) * pow(1. - y, .8) + .004, r = length(q.xy) / w; return exp(-r * r); }
void main() {
  vec3 v = normalize(vP - vEye), haze = texture(uHaze, gl_FragCoord.xy / uView).rgb, N = normalize(vN); float yellow = smoothstep(.05, .55, vTone.r - vTone.b), strong = mix(1., smoothstep(.12, .70, vMore.x), yellow), light = vMore.x < 1. ? mix(vMore.x, pow(max(vMore.x, 1e-4), .6), yellow) : vMore.x;
  vec3 tone = vec3(mix(.50, vTone.r, smoothstep(.35, 1., strong)), mix(.80, vTone.g, strong), mix(.95, vTone.b, smoothstep(0., .7, strong)));
  if (vKind > .5) { vec3 d = vec3(0., 0., .12) - vP; float k = max(dot(N, normalize(d)), 0.) / (dot(d, d) + .02); o = pack(vec3(.008, .014, .028) + mix(tone, vec3(1.), .4) * light * k * .010 + vOut * .02 + haze * .5); return; }
  float a = vAt.x * 6.2831853, s = vAt.y, sc = vMore.y; vec3 T = vec3(-sin(a), cos(a), 0.), B = cross(N, T); bool inner = !gl_FrontFacing;
  /* the crumpled paper, and long folds that start at the ring and at the crown, where the paper is gathered */
  vec2 uv = vec2(vAt.x, s * .27) + sc * vec2(.731, .417); vec4 c = texture(uPaper, uv), w = texture(uPaper, vec2(vAt.x * 2. + .31, s * .045) + sc * vec2(.37, .59)); vec2 g = (c.xy - .5) * 2.; float pull = exp(-s / .42) + .7 * smoothstep(1.05, 1.7, s) + .16, long_ = (w.x - .5) * 2.;
  vec3 n = normalize(N + T * (g.x * 1.05 + long_ * 1.8 * pull) + B * g.y * 1.05);
  /* the flame as three points: how much light arrives at the paper, and how well we see the flame itself through it. Inside the hull the light is thrown to and fro, so it gets weaker more slowly than in the open */
  float e = 0., hot = 0.; for (int i = 0; i < 3; i++) { vec3 d = vP - vec3(0., 0., .06 + .10 * float(i)); float r2 = dot(d, d) + .03, k = inversesqrt(r2), q = i == 1 ? .42 : .29; e += q * max(dot(n, d) * k + .06, 0.) * pow(k, 1.35); hot += q * exp((dot(v, -normalize(d - n * .10)) - 1.) * 15.) / (r2 + .10); }
  float seam = min(min(abs(vAt.x - .125), abs(vAt.x - .375)), min(abs(vAt.x - .625), abs(vAt.x - .875))) * 6.2831853 * length(vP.xy), hem = 1. - smoothstep(.030, .044, s), edge = 1. - abs(dot(N, v)), slant = dot(n - N, v);
  float glow = (.26 + e * .66) * mix(1.06, .70, smoothstep(.35, 1.65, s)) * exp((c.b - .5) * 2.5 + (w.b - .5) * 1.7 * pull - (.5 - c.a) * .5 + slant * .55) * (1. - .36 * (1. - smoothstep(.014, .024, seam))) * (1. - .55 * hem) * (1. - .52 * pow(edge, 1.7));
  float warm = smoothstep(.05, .55, tone.r - tone.b), g_ = mix(glow, .56 + 1.0 * max(glow - .42, 0.) + .08 * min(glow - .42, 0.), warm) * light; vec3 dense = -log(1. - min(tone, vec3(.985))), film = 1. - exp(-dense * g_), col = mix(film, tone * g_ * mix(vec3(.64, 1., 1.), vec3(1.), g_), warm * step(g_, 1.));
  if (inner) col = mix(1. - exp(-mix(dense, vec3(1.1), .38) * (.55 + e * .34)), vec3(.90, .94, .46), warm) * light * (.85 + .5 * hot) + light * flame(vEye, v) * 7.;
  else col += mix(tone, vec3(1.), .62) * light * hot * .38;
  col += (vOut * .055 + vec3(.0014, .0036, .0095)) * (.6 + .4 * dot(n, N));
  o = pack(col + haze * mix(.40, .16, warm)); }`;

  /* ---------------------------------------------------------------- the threads */
  /* A thread hangs from the ring of a lantern (iA) to the crown of the one below it (iB). iA.w: how far it has grown, iB.w: how deep it hangs, iMore: how far a light has run up on it,
     how clearly it's seen, and in the last one whether it fades out at its end */
  const PARTS = 28, THREAD_VS = `${HEAD}${LIGHT}layout(location = 0) in vec4 iA; layout(location = 1) in vec4 iB; layout(location = 2) in vec4 iMore; uniform mat4 uVP; uniform vec2 uSize; uniform float uThick; out float vX; out vec3 vLit;
vec3 at(float t) { return mix(iA.xyz, iB.xyz, t) - vec3(0., 0., iB.w * 4. * t * (1. - t)); }
void main() {
  float t = float(gl_VertexID >> 1) / ${PARTS}. * iA.w, side = float(gl_VertexID & 1) * 2. - 1.; vec3 p = at(t); vec4 c = uVP * vec4(p, 1.), a = uVP * vec4(at(t - .01), 1.), b = uVP * vec4(at(t + .01), 1.); vec2 d = normalize((b.xy / b.w - a.xy / a.w) * uSize); vX = side;
  vec3 s = vec3(0.); for (int i = 0; i < LAMPS; i++) { if (float(i) >= uMany) break; vec3 l = uLamp[i].xyz - p; s += mix(pale(uTone[i]), vec3(.8, .92, 1.), .35) * uLamp[i].w / (dot(l, l) + .25); }
  float front = 1.14 - 1.28 * iMore.x, run = smoothstep(-.12, .12, t - front), spark = (t - front) / .075;      // the light that runs up the thread
  float end = smoothstep(0., .02, iA.w) * (iA.w < .999 ? smoothstep(iA.w, iA.w - .08, t) : smoothstep(1., mix(.985, .15, iMore.w), t)); vLit = (s * .13 + vec3(.085, .140, .215) + (run + 1.6 * exp(-spark * spark)) * vec3(.34, .66, 1.05)) * iMore.y * end;
  c.xy += vec2(-d.y, d.x) * side * uThick / uSize * 2. * c.w; gl_Position = c; }`;
  const THREAD_FS = `${HEAD}in float vX; in vec3 vLit; out vec4 o; void main() { o = vec4(vLit * exp(-vX * vX * 4.5), 0.); }`;

  /* -------------------------------------------------------------- the numbers */
  /* Ink on the paper: sharp, upright and in the full resolution. A lantern that passes in front of a number hides it exactly. uFront: middle, half of the width and of the height in pixels.
     aMore: how many of them are in front of this number */
  const INK_VS = `${HEAD}layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aUV; layout(location = 2) in vec4 aColor; layout(location = 3) in vec4 aMore; uniform vec2 uSize; out vec2 vUV, vPx; flat out vec4 vColor; flat out float vFront;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1), p = aBox.xy + aBox.zw * q; vUV = mix(aUV.xy, aUV.zw, q); vPx = p; vColor = aColor; vFront = aMore.x; p /= uSize; gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); }`;
  const INK_FS = `${HEAD}${FILM}uniform sampler2D uTex; uniform vec4 uFront[${LAMPS}]; in vec2 vUV, vPx; flat in vec4 vColor; flat in float vFront; out vec4 o;
void main() { float a = texture(uTex, vUV).r * vColor.a; for (int i = 0; i < ${LAMPS}; i++) { if (float(i) >= vFront) break; vec2 d = abs(vPx - uFront[i].xy) / uFront[i].zw; a *= smoothstep(.97, 1.02, pow(pow(d.x, 3.2) + pow(d.y, 3.2), 1. / 3.2)); } if (a < .003) discard; o = vec4(srgb(vColor.rgb) * a, a); }`;
  return { LAMPS, PARTS, lantern, bake, HAZE_FS, FLOOR_FS, GROUND_FS, MASK_FS, EDGE_FS, LANTERN_VS, LANTERN_FS, THREAD_VS, THREAD_FS, INK_VS, INK_FS };
})();
