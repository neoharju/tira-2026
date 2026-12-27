/* Two small galaxies that meet. The figure pair-forces (viz-lanes.js) starts this worker, and the GPU of the reader does here
   what the kernel of the chapter does: it computes the acceleration of each body from all n bodies, so n² pairs in each step.

   Each body is one pixel of a texture. A step has two passes. The first one computes the accelerations and changes the
   velocities, and the second one moves the bodies (this is the leapfrog method, with a fixed time step). If the GPU can't
   compute all pairs during one picture, a step is divided into several parts, and the picture shows the way between the last
   two steps. So the page never has to wait for this figure.

   The page sends the sizes, the number of bodies and what the reader does. In the plane of the galaxies, x and y are the
   directions, and z goes up from it. */
(() => {
  "use strict";
  const STEP = 1 / 100, RATE = 30, LONG = 1800, SOFT = 0.028;          // the time of a step, steps in a second, steps until it begins again, and the softening
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function rng(seed) {   // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ================================================================ the beginning
     A galaxy has a heavy centre, a round cloud of a few heavier bodies, and a thin disc of many light bodies that turn around
     the centre. In the list of the bodies, the centre comes first, then the cloud, and then the disc from the inside to the
     outside, ring after ring. The two galaxies follow an ellipse around each other, and the clouds slow them down when they
     meet, so they come back and grow together. */
  const PAIR = [{ mass: 1, size: 1.15, tilt: 0.1, node: 0.7 }, { mass: 1, size: 0.98, tilt: 0.45, node: 2.2 }];
  const CENTRE = 0.35, CLOUD = 0.4, DISC = 0.25, WIDE = 0.7;             // the parts of the mass, and the size of the cloud
  function begin(n) {
    const place = new Float32Array(4 * n), speed = new Float32Array(4 * n), first = Math.round(0.53 * n), clouds = [], rand = rng(41), bell = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    const round = (r) => { const z = 2 * rand() - 1, a = 2 * Math.PI * rand(), w = Math.sqrt(1 - z * z); return [r * w * Math.cos(a), r * w * Math.sin(a), r * z]; };
    const M = PAIR[0].mass + PAIR[1].mass, near = 1.1, far = 5, e = 0.9, p = near * (1 + e), cos = (p / far - 1) / e, sin = -Math.sqrt(1 - cos * cos), v = Math.sqrt(M / p);
    // The place and the velocity of the first galaxy as the second one sees it.
    const way = [far * cos, far * sin, 0], go = [-v * sin, v * (e + cos), 0];
    PAIR.forEach((g, which) => {
      const from = which ? first : 0, count = which ? n - first : first, sign = which ? PAIR[0].mass / M : -PAIR[1].mass / M, few = Math.round(0.12 * count), many = count - 1 - few, rings = Math.max(4, Math.round(Math.sqrt(many) / 2.2));
      const h = 0.34 * g.size, full = 1 - (1 + g.size / h) * Math.exp(-g.size / h), b2 = (WIDE * g.size) ** 2, [ci, si, cn, sn] = [Math.cos(g.tilt), Math.sin(g.tilt), Math.cos(g.node), Math.sin(g.node)];
      const turn = ([x, y, z]) => { const a = cn * x + sn * y, b = -sn * x + cn * y, c = ci * b - si * z, d = si * b + ci * z; return [cn * a - sn * c, sn * a + cn * c, d]; };      // around an axis in the plane
      // The velocity of a circle with the radius r, and the one with which a body could leave the galaxy.
      const circle = (r, share) => Math.sqrt(g.mass * r * r * ((CENTRE + DISC * share) / (r * r + SOFT) ** 1.5 + CLOUD / (r * r + b2) ** 1.5)), escape = (r) => Math.sqrt(2 * g.mass * (CENTRE / Math.sqrt(r * r + SOFT) + CLOUD / Math.sqrt(r * r + b2) + DISC / Math.sqrt(r * r + 0.3 * g.size ** 2)));
      clouds.push(few);
      for (let k = 0; k < count; k++) {
        const o = 4 * (from + k);
        let q = [0, 0, 0], u = [0, 0, 0], m = g.mass * CENTRE;
        if (k > few) {
          const i = k - few - 0.5, share = clamp(i / many + ((rand() - 0.5) * 1.7) / rings, 0.0005, 0.9995);
          let a = 0, b = g.size;
          for (let t = 0; t < 26; t++) { const c = (a + b) / 2; if ((1 - (1 + c / h) * Math.exp(-c / h)) / full < share) a = c; else b = c; }
          const r = a + 0.004, angle = 2 * Math.PI * ((i * rings) / many + 0.02 * bell()), c = circle(r, share), warm = 0.05 + 0.2 * Math.exp(-r / (0.16 * g.size)), thick = 0.02 + 0.05 * Math.exp(-r / (0.2 * g.size)), x = Math.cos(angle), y = Math.sin(angle), out = warm * c * bell(), along = c * (1 - warm * warm + 0.6 * warm * bell());
          q = turn([r * x, r * y, thick * bell()]); u = turn([out * x - along * y, out * y + along * x, 0.5 * warm * c * bell()]); m = (g.mass * DISC) / many;
        } else if (k) {
          const r = Math.sqrt(b2 / (((0.93 * (k - 0.5)) / few) ** (-2 / 3) - 1));
          let x = 0, y = 1;
          while (y > x * x * (1 - x * x) ** 3.5) { x = rand(); y = 0.1 * rand(); }
          q = round(r); u = round(0.95 * x * escape(r)); m = (g.mass * CLOUD) / few;
        }
        for (let i = 0; i < 3; i++) { place[o + i] = q[i] + sign * way[i]; speed[o + i] = u[i] + sign * go[i]; }
        place[o + 3] = m;
      }
    });
    return { place, speed, first, clouds };
  }

  /* ================================================================ the camera */
  const HOME = { yaw: -0.5, pitch: 0.92, half: 3.6, far: 11, x: 0, y: 0, z: 0 };
  const view = (cam) => [Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)];
  // From the space into the picture: from -1 to 1 in both directions. `k` is its width divided by its height. The shaders do the same.
  function project(cam, k, x, y, z) { const [c, s, cp, sp] = view(cam); x -= cam.x; y -= cam.y; z -= cam.z; const a = c * x - s * y, b = s * x + c * y, w = 1 + (b * cp - z * sp) / cam.far; return [a / cam.half / w, ((b * sp + z * cp) * k) / cam.half / w, w]; }
  // How much of the space we see: first both galaxies, then the arms, and then the new galaxy.
  const WIDTH = [[0, 3.55], [420, 3], [560, 3.35], [740, 4.6], [950, 4.9], [1250, 3.9], [1500, 3], [LONG, 2.8]];
  function width(step) { let i = 1; while (i < WIDTH.length - 1 && step > WIDTH[i][0]) i++; const [a, u] = WIDTH[i - 1], [b, v] = WIDTH[i], t = clamp((step - a) / (b - a), 0, 1); return u + (v - u) * t * t * (3 - 2 * t); }
  const pose = (step) => ({ ...HOME, yaw: HOME.yaw + step * 0.00045, half: width(step) });
  // The camera looks at the point between the two centres, and it sees both.
  function aim(cam, a, b, step) { cam.half = Math.max(width(Math.min(step, LONG)), 0.5 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + 1.05); cam.x = (a[0] + b[0]) / 2; cam.y = (a[1] + b[1]) / 2; cam.z = (a[2] + b[2]) / 2; }

  /* ================================================================ what the reader asks for, from the places of all bodies */
  // The body at a point of the picture, or -1.
  function nearest(place, n, cam, pic, u, v) {
    let best = -1, d = 24 ** 2;
    for (let i = 0; i < n; i++) { const [x, y] = project(cam, pic[2] / pic[3], place[4 * i], place[4 * i + 1], place[4 * i + 2]), q = (((x - u) * pic[2]) / 2) ** 2 + (((y - v) * pic[3]) / 2) ** 2; if (q < d) { d = q; best = i; } }
    return best;
  }
  // The bodies that pull the body `me` the most, and their parts of all pulls.
  function strongest(place, n, first, me) {
    const list = [];
    let total = 0;
    for (let j = 0; j < n; j++) { if (j === me) continue; const dx = place[4 * j] - place[4 * me], dy = place[4 * j + 1] - place[4 * me + 1], dz = place[4 * j + 2] - place[4 * me + 2], r = dx * dx + dy * dy + dz * dz, q = (place[4 * j + 3] * Math.sqrt(r)) / (r + SOFT) ** 1.5; total += q; list.push([j, q]); }
    list.sort((p, q) => q[1] - p[1]);
    return { pulls: list.slice(0, 14).map(([j, q]) => [j, Math.sqrt(q / list[0][1])]), told: { type: "chosen", i: me, two: me >= first, centre: me === 0 || me === first, first, list: list.slice(0, 2).map(([j, q]) => [j, q / total]) } };
  }

  /* ================================================================ the colours
     Old stars in the middle are warm, and young stars outside are blue or turquoise. */
  const WARM = [[1, 0.74, 0.42], [1, 0.6, 0.48]], COOL = [[0.26, 0.54, 1], [0.133, 0.722, 0.812]];
  const glsl = (c) => `vec3(${c.map((v) => v.toFixed(3)).join()})`;

  /* ================================================================ shaders */
  const HEAD = "#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n";
  const FULL = "#version 300 es\nvoid main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }";
  // One thread for each body: this is the loop of the chapter.
  const FORCE = `${HEAD}uniform sampler2D place, speed; uniform int n, shift; uniform float dt, soft; out vec4 o;
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy);
  vec3 p = texelFetch(place, me, 0).xyz, a = vec3(0.);
  int mask = (1 << shift) - 1;
  for (int j = 0; j < n; j++) {
    vec4 q = texelFetch(place, ivec2(j & mask, j >> shift), 0);
    vec3 d = q.xyz - p;
    float r = inversesqrt(dot(d, d) + soft);
    a += d * (q.w * r * r * r);
  }
  o = vec4(texelFetch(speed, me, 0).xyz + a * dt, length(a));
}`;
  const MOVE = `${HEAD}uniform sampler2D place, speed; uniform int shift; uniform ivec2 held; uniform vec3 push; uniform float dt; out vec4 o;
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy);
  int i = me.x + (me.y << shift);
  vec4 p = texelFetch(place, me, 0);
  o = vec4(p.xyz + texelFetch(speed, me, 0).xyz * dt + (i >= held.x && i < held.y ? push : vec3(0.)), p.w);
}`;
  const CAMERA = `uniform sampler2D place, speed; uniform int n, first, shift; uniform ivec2 clouds; uniform float back; uniform vec4 turn; uniform vec3 aim, lens;
vec4 body(int i) { ivec2 c = ivec2(i & ((1 << shift) - 1), i >> shift); vec4 p = texelFetch(place, c, 0); return vec4(p.xyz - texelFetch(speed, c, 0).xyz * back, p.w); }
vec4 seen(vec3 p) {
  p -= aim;
  float x = turn.x * p.x - turn.y * p.y, y = turn.y * p.x + turn.x * p.y, up = y * turn.w + p.z * turn.z, away = y * turn.z - p.z * turn.w;
  return vec4(x / lens.x, up * lens.y / lens.x, 0., 1. + away / lens.z);
}
uint mix32(uint h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ (h >> 16); }
float chance(int i, uint k) { return float(mix32(uint(i) * 7919u + k) >> 8) / 16777216.; }
// 2: the centre, 1: a body of the cloud, 0: a body of the disc, and its place from the inside (0) to the outside (1)
vec2 kind(int i) { bool two = i >= first; int k = two ? i - first : i, all = two ? n - first : first, few = two ? clouds.y : clouds.x; return k == 0 ? vec2(2., 0.) : k <= few ? vec2(1., 0.) : vec2(0., float(k - few) / float(all - few)); }
vec3 tone(int i) {
  vec2 q = kind(i);
  float h = chance(i, 3u);
  vec3 c = i >= first ? mix(${glsl(WARM[1])}, ${glsl(COOL[1])}, q.x > .5 ? 0. : smoothstep(.04, .5, q.y + .14 * (h - .5))) : mix(${glsl(WARM[0])}, ${glsl(COOL[0])}, q.x > .5 ? 0. : smoothstep(.04, .5, q.y + .14 * (h - .5)));
  return h > .97 ? mix(c, vec3(.95, .51, .31), .65) : h < .06 ? mix(c, vec3(1.), .55) : c;
}
`;
  const STAR_VS = `${HEAD}${CAMERA}uniform float unit, light; out vec3 tint;
void main() {
  vec2 q = kind(gl_VertexID);
  float h = chance(gl_VertexID, 11u), shine = h > .975 ? 1. : 0.;
  gl_Position = seen(body(gl_VertexID).xyz);
  gl_PointSize = unit / gl_Position.w * (q.x > 1.5 ? 12. : 4.4 + 1.6 * h + 2.6 * shine);
  vec3 c = tone(gl_VertexID); float much = q.x > .5 ? .5 : .55 + .9 * h * h + 3. * shine;
  if (q.x < 1.5) c = mix(c, vec3(.92, 1., 1.14) * dot(c, vec3(.3, .55, .15)), .8 * smoothstep(.02, .3, c.r - c.b) * smoothstep(1.3, .6, much));      // a faint warm star is white: a dark orange would be brown
  tint = c * (q.x > 1.5 ? 1.8 : light * much);
}`;
  const STAR_FS = `${HEAD}in vec3 tint; out vec4 o;
void main() { vec2 d = gl_PointCoord * 2. - 1.; float r = dot(d, d); if (r > 1.) discard; o = vec4(tint * (exp(-4.6 * r) - .01005), 1.); }`;
  // Lines from the chosen body to the ones that pull it the most.
  const PULL_VS = `${HEAD}${CAMERA}uniform int me; uniform int others[16]; uniform float part[16]; uniform vec2 area; uniform float unit; out vec2 at; flat out float bright, far;
void main() {
  vec4 a = seen(body(me).xyz), b = seen(body(others[gl_InstanceID]).xyz);
  vec2 p = a.xy / a.w, q = b.xy / b.w, d = (q - p) * area;
  far = length(d) + 1e-4;
  vec2 s = vec2(-d.y, d.x) / far / area;
  float u = float(gl_VertexID & 1), v = float(gl_VertexID >> 1) * 2. - 1.;
  bright = part[gl_InstanceID];
  at = vec2(u * far / unit, v);
  gl_Position = vec4(mix(p, q, u) + s * v * unit * (.9 + 1.7 * bright), 0., 1.);
}`;
  const PULL_FS = `${HEAD}in vec2 at; flat in float bright, far; uniform float time; out vec4 o;
void main() { float edge = 1. - at.y * at.y, run = .6 + .4 * sin(at.x * .28 + time); o = vec4(vec3(1., .84, .5) * edge * run * (.3 + 1.1 * bright), 1.); }`;
  const RING_VS = `${HEAD}${CAMERA}uniform int me; uniform float unit; void main() { gl_Position = seen(body(me).xyz); gl_PointSize = unit; }`;
  const RING_FS = `${HEAD}out vec4 o; void main() { float r = length(gl_PointCoord * 2. - 1.); o = vec4(vec3(1., .92, .75) * 2. * smoothstep(.17, .05, abs(r - .8)), 1.); }`;
  const TWO = `${HEAD}uniform sampler2D place; uniform int first, shift; out vec4 o; void main() { int i = gl_FragCoord.x < 1. ? 0 : first; o = texelFetch(place, ivec2(i & ((1 << shift) - 1), i >> shift), 0); }`;
  const SMALL = `${HEAD}uniform sampler2D from; uniform vec2 px; out vec4 o;
void main() { vec2 uv = gl_FragCoord.xy * px * 4.; vec3 c = vec3(0.); for (int y = -1; y <= 1; y += 2) for (int x = -1; x <= 1; x += 2) c += min(texture(from, uv + vec2(x, y) * px).rgb, 6.); o = vec4(c * .25, 1.); }`;
  const BLUR = `${HEAD}uniform sampler2D from; uniform vec2 dir; out vec4 o;
void main() { vec2 uv = gl_FragCoord.xy / vec2(textureSize(from, 0)); vec3 c = texture(from, uv).rgb * .204; c += (texture(from, uv + dir * 1.407).rgb + texture(from, uv - dir * 1.407).rgb) * .304; c += (texture(from, uv + dir * 3.294).rgb + texture(from, uv - dir * 3.294).rgb) * .094; o = vec4(c, 1.); }`;
  // The picture: the bodies, a glow around them, and a dark sky with a few faint stars that don't move.
  const SKY = `${HEAD}uniform sampler2D bodies, glow, wide; uniform vec4 box; uniform float bend, show, unit; out vec4 o;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = gl_FragCoord.xy - box.xy, uv = p / box.zw, m = uv - .5;
  vec3 c = mix(vec3(.026, .034, .085), vec3(.008, .011, .03), smoothstep(.1, .8, length(m)));
  vec2 cell = floor(p / (unit * 17.)), f = fract(p / (unit * 17.)) - .5, s = vec2(grain(cell), grain(cell + 7.)) - .5;
  float h = grain(cell + 3.);
  if (h > .72) c += vec3(.55, .65, .9) * (h - .7) * .6 * exp(-dot(f - s * .7, f - s * .7) * 520.);
  vec3 b = (texture(bodies, uv).rgb + texture(glow, uv).rgb * .7 + texture(wide, uv).rgb * .8) * show;
  float top = max(b.r, max(b.g, b.b)) + 1e-6, t = 1. - exp(-1.5 * top), white = .8 * (1. - exp(-.17 * top));
  b *= t / top;
  c = c * (1. - t) + b + (1. - b) * white + (grain(gl_FragCoord.xy) - .5) / 255.;
  vec2 q = abs(p - .5 * box.zw) - .5 * box.zw + bend;
  o = vec4(c, 1.) * clamp(.5 - (length(max(q, 0.)) - bend), 0., 1.);
}`;
  // The square of all pairs: a row is a thread, and a column is a body that attracts. Its light is the acceleration of this pair.
  const PAIRS = `${HEAD}uniform sampler2D place; uniform int n, first, shift, me; uniform vec4 box; uniform float bend, line, unit, soft, show; out vec4 o;
vec4 at(int i) { i = clamp(i, 0, n - 1); return texelFetch(place, ivec2(i & ((1 << shift) - 1), i >> shift), 0); }
float pull(int i, int j) { vec4 a = at(i), b = at(j); vec3 d = b.xyz - a.xyz; float r = dot(d, d); return b.w * sqrt(r) / pow(r + soft, 1.5); }
void main() {
  vec2 p = gl_FragCoord.xy - box.xy, size = box.zw;
  p.y = size.y - p.y;
  float N = float(n), jw = N / size.x, iw = N / size.y, sum = 0., j0 = floor(p.x) * jw, i0 = floor(p.y) * iw, mine = me < 0 ? 1e6 : abs(p.y - (float(me) + .5) / N * size.y);
  bool row = mine < 4. * unit;
  for (int k = 0; k < 4; k++) sum += pull(row ? me : int(i0 + iw * (float(k) + .5) * .25), int(j0 + jw * (float(k ^ 2) + .5) * .25));
  float level = clamp((log2(sum * .25 * N + 1e-6) + 5.6) / 9.4, 0., 1.), x = p.x / size.x;
  vec3 c = mix(vec3(.02, .028, .075), x * N < float(first) ? ${glsl(COOL[0])} : ${glsl(COOL[1])}, smoothstep(.05, .85, level)) + vec3(1., .9, .85) * pow(level, 7.) * .55;
  // The two heavy centres are single columns, so they are drawn a bit wider.
  for (int k = 0; k < 2; k++) { int j = k * first; float d = abs(p.x - (float(j) / N * size.x + .8 * unit)); if (d < 1.6 * unit) c = mix(c, vec3(1., .78, .4) * clamp(pull(row ? me : int(i0), j) * 1.4, .15, 1.), 1. - d / (1.6 * unit)); }
  // On the diagonal, a body would attract itself.
  c = mix(c, vec3(.95, .97, 1.), .9 * clamp(1.2 - abs(p.x - p.y) / unit, 0., 1.));
  float s = p.x - line * size.x;
  c *= s > 0. ? .5 : .85 + .5 * exp(s / (24. * unit));
  c += vec3(.6, .85, 1.) * exp(-s * s / (2. * unit * unit)) * 1.1;
  if (me >= 0) { c = row ? c * 1.15 + .04 : c * .6; c = mix(c, vec3(1., .85, .5), .9 * smoothstep(1. * unit, .3 * unit, abs(mine - 4.6 * unit))); }
  c = clamp(c, 0., 1.) * show;
  vec2 q = abs(p - .5 * size) - .5 * size + bend;
  o = vec4(c, 1.) * clamp(.5 - (length(max(q, 0.)) - bend), 0., 1.);
}`;

  /* ================================================================ engine */
  function engine(canvas, post) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2");
    if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float textures");
    /* All programs are started first, and only then does ask() wait for the results. So the browser can compile them side by side. */
    const program = (vs, fs) => {
      const p = gl.createProgram();
      const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); gl.attachShader(p, q); return q; });
      gl.linkProgram(p);
      return { p, u: {}, parts };
    };
    const ask = ({ p, u, parts }) => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(parts.map((q) => gl.getShaderInfoLog(q)).join(" ") + gl.getProgramInfoLog(p));
      for (const q of parts) gl.deleteShader(q);
      for (let i = 0, k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < k; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace("[0]", "")] = gl.getUniformLocation(p, name); }
    };
    const texture = (w, h, inner, filter) => {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, gl.RGBA, inner === gl.RGBA32F ? gl.FLOAT : gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };
    const free = (q) => { if (q) { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); } };
    const P = { force: program(FULL, FORCE), move: program(FULL, MOVE), star: program(STAR_VS, STAR_FS), pull: program(PULL_VS, PULL_FS), ring: program(RING_VS, RING_FS), two: program(FULL, TWO), small: program(FULL, SMALL), blur: program(FULL, BLUR), sky: program(FULL, SKY), pairs: program(FULL, PAIRS) };
    Object.values(P).forEach(ask);
    const pair = texture(2, 1, gl.RGBA32F, gl.NEAREST), bytes = gl.createBuffer(), many = gl.createBuffer(), centres = new Float32Array(8);
    gl.bindVertexArray(gl.createVertexArray());

    let n = 0, first = 0, clouds = [0, 0], shift = 6, rows = 1, place = [], speed = [], kept = [], steps = 0, row = 0;
    let size = null, S = {}, visible = false, paused = false, still = false, goal = 0, running = false, last = 0, now = 0;
    let since = 0, begun = 0, gap = 1000 / RATE, budget = 1, fence = null, calm = 0, slow = 0, count = [], show = 0, end = LONG, wake = 0, told = 0, born = 0, line = 0;
    let me = -1, pulls = [], wanted = false, held = null, push = null, said = {}, over = false, pace = 0;
    const cam = { ...HOME }, soon = { ...HOME };

    const quiet = () => { count = []; born = 0; };       // after a pause, the steps in a second are counted anew
    const upload = (q, d) => { const all = new Float32Array(4 * q.w * q.h); all.set(d); gl.bindTexture(gl.TEXTURE_2D, q.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, q.w, q.h, gl.RGBA, gl.FLOAT, all); };
    function start(bodies) {
      const b = begin(bodies);
      if (bodies !== n) {
        for (const q of [...place, ...speed, ...kept.flatMap((k) => [k.place, k.speed])]) free(q);
        n = bodies; shift = n > 4096 ? 7 : 6; rows = Math.ceil(n / (1 << shift)); kept = [];
        const make = () => texture(1 << shift, rows, gl.RGBA32F, gl.NEAREST);
        place = [make(), make()]; speed = [make(), make()];
        budget = rows; slow = 0;
      }
      if (fence) { gl.deleteSync(fence); fence = null; wanted = false; }
      first = b.first; clouds = b.clouds; steps = row = 0; since = begun = 0; me = -1; pulls = []; held = null; end = LONG; show = 0; quiet();
      upload(place[0], b.place); upload(speed[0], b.speed);
      centres.set(b.place.subarray(0, 4)); centres.set(b.place.subarray(4 * first, 4 * first + 4), 4);
      Object.assign(cam, pose(0)); Object.assign(soon, cam);
      post({ type: "chosen", i: -1 });
    }
    const bind = (unit, q) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, q.t); };
    function use(q, target, w, h) { gl.useProgram(q.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target); if (w) gl.viewport(0, 0, w, h); return q.u; }

    /* ------------------------------------------------------------ a step */
    function compute(most, dt = STEP) {
      const u = use(P.force, speed[1].f, 1 << shift, rows), to = Math.min(rows, row + most);
      bind(0, place[0]); bind(1, speed[0]);
      gl.uniform1i(u.place, 0); gl.uniform1i(u.speed, 1); gl.uniform1i(u.n, n); gl.uniform1i(u.shift, shift); gl.uniform1f(u.dt, dt); gl.uniform1f(u.soft, SOFT);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, row, 1 << shift, to - row);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      row = to;
      if (row < rows) return false;
      speed.reverse();
      move(dt, [0, 0], [0, 0, 0]);
      row = 0; steps += Math.round(dt / STEP);
      return true;
    }
    function move(dt, which, by) {
      const u = use(P.move, place[1].f, 1 << shift, rows);
      bind(0, place[0]); bind(1, speed[0]);
      gl.uniform1i(u.place, 0); gl.uniform1i(u.speed, 1); gl.uniform1i(u.shift, shift); gl.uniform1f(u.dt, dt); gl.uniform2i(u.held, ...which); gl.uniform3f(u.push, ...by);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      place.reverse();
      if (which[1]) for (let i = 0; i < 3; i++) centres[(which[0] ? 4 : 0) + i] += by[i];
    }
    // The places of all bodies as numbers. The worker has to wait for the GPU, so this is only for what the reader does.
    function read() { const a = new Float32Array(4 * rows * (1 << shift)); gl.bindFramebuffer(gl.FRAMEBUFFER, place[0].f); gl.readPixels(0, 0, 1 << shift, rows, gl.RGBA, gl.FLOAT, a); return a; }
    // The places of the two centres. The camera follows them, and it doesn't matter if they come one picture later.
    function askCentres() {
      const u = use(P.two, pair.f, 2, 1);
      bind(0, place[0]); gl.uniform1i(u.place, 0); gl.uniform1i(u.first, first); gl.uniform1i(u.shift, shift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      later(bytes, 2, 1);
    }
    const later = (buffer, w, h) => { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16 * w * h, gl.STREAM_READ); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); };
    const fetched = (buffer, out) => { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return out; };
    const follow = () => aim(soon, centres.subarray(0, 3), centres.subarray(4, 7), steps);

    /* ------------------------------------------------------------ the picture */
    // The point of the plane of the galaxies below the pointer.
    function ground(u, v) { const [c, s, cp, sp] = view(cam), k = size.pic[2] / size.pic[3], Y = (v * cam.half) / k, b = Y / Math.max(0.12, sp - (Y * cp) / cam.far), a = u * cam.half * (1 + (b * cp) / cam.far); return [c * a + s * b, -s * a + c * b, 0]; }
    function resize(m) {
      size = m;
      const w = Math.max(2, Math.round(m.w * m.dpr)), h = Math.max(2, Math.round(m.h * m.dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const pw = Math.max(4, Math.round(m.pic[2] * m.dpr)), ph = Math.max(4, Math.round(m.pic[3] * m.dpr));
      if (!S.bodies || S.bodies.w !== pw || S.bodies.h !== ph) {
        Object.values(S).forEach(free);
        const a = [Math.ceil(pw / 4), Math.ceil(ph / 4)], b = [Math.ceil(pw / 16), Math.ceil(ph / 16)];
        S = { bodies: texture(pw, ph, gl.RGBA16F, gl.LINEAR), glow: texture(...a, gl.RGBA16F, gl.LINEAR), glow2: texture(...a, gl.RGBA16F, gl.LINEAR), wide: texture(...b, gl.RGBA16F, gl.LINEAR), wide2: texture(...b, gl.RGBA16F, gl.LINEAR) };
      }
    }
    function camera(u, back) {
      bind(0, place[0]); bind(1, speed[0]);
      gl.uniform1i(u.place, 0); gl.uniform1i(u.speed, 1); gl.uniform1i(u.n, n); gl.uniform1i(u.first, first); gl.uniform1i(u.shift, shift); gl.uniform2i(u.clouds, ...clouds); gl.uniform1f(u.back, back);
      gl.uniform4f(u.turn, ...view(cam)); gl.uniform3f(u.aim, cam.x, cam.y, cam.z); gl.uniform3f(u.lens, cam.half, size.pic[2] / size.pic[3], cam.far);
    }
    function draw() {
      // Between two steps, the bodies are drawn on the line from their last place to the new one.
      const back = held !== null || !steps || still ? 0 : STEP * (1 - clamp(since / gap, 0, 1)), dpr = size.dpr, few = clamp(4096 / n, 0.25, 8), unit = dpr * clamp(size.pic[2] / 560, 0.72, 2.4), near = HOME.half / cam.half;
      let u = use(P.star, S.bodies.f, S.bodies.w, S.bodies.h);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      camera(u, back);
      gl.uniform1f(u.unit, unit * near ** 0.5 * few ** 0.16); gl.uniform1f(u.light, 0.24 * few ** 0.7);
      gl.drawArrays(gl.POINTS, 0, n);
      if (me >= 0) {
        if (pulls.length) {
          u = use(P.pull, S.bodies.f);
          camera(u, back);
          const ids = new Int32Array(16), part = new Float32Array(16);
          pulls.forEach(([j, q], k) => { ids[k] = j; part[k] = q; });
          gl.uniform1i(u.me, me); gl.uniform1iv(u.others, ids); gl.uniform1fv(u.part, part); gl.uniform2f(u.area, S.bodies.w / 2, S.bodies.h / 2); gl.uniform1f(u.unit, unit); gl.uniform1f(u.time, still ? 1 : now / 160);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pulls.length);
        }
        u = use(P.ring, S.bodies.f);
        camera(u, back);
        gl.uniform1i(u.me, me); gl.uniform1f(u.unit, 22 * unit);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
      gl.disable(gl.BLEND);
      const shrink = (from, to) => { const b = use(P.small, to.f, to.w, to.h); bind(0, from); gl.uniform1i(b.from, 0); gl.uniform2f(b.px, 1 / from.w, 1 / from.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      const blur = (a, b) => { for (const [from, to, dir] of [[a, b, [1, 0]], [b, a, [0, 1]]]) { const v = use(P.blur, to.f, to.w, to.h); bind(0, from); gl.uniform1i(v.from, 0); gl.uniform2f(v.dir, dir[0] / to.w, dir[1] / to.h); gl.drawArrays(gl.TRIANGLES, 0, 3); } };
      shrink(S.bodies, S.glow); blur(S.glow, S.glow2);
      shrink(S.glow, S.wide); blur(S.wide, S.wide2);
      // Both parts of the figure.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const box = ([x, y, w, h]) => [Math.round(x * dpr), canvas.height - Math.round((y + h) * dpr), Math.round(w * dpr), Math.round(h * dpr)], a = box(size.pic), b = box(size.square);
      u = use(P.sky, null);
      gl.viewport(...a); bind(0, S.bodies); bind(1, S.glow); bind(2, S.wide);
      gl.uniform1i(u.bodies, 0); gl.uniform1i(u.glow, 1); gl.uniform1i(u.wide, 2); gl.uniform4f(u.box, ...a); gl.uniform1f(u.bend, 9 * dpr); gl.uniform1f(u.show, show * show); gl.uniform1f(u.unit, dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      u = use(P.pairs, null);
      gl.viewport(...b); bind(0, place[0]);
      gl.uniform1i(u.place, 0); gl.uniform1i(u.n, n); gl.uniform1i(u.first, first); gl.uniform1i(u.shift, shift); gl.uniform1i(u.me, me); gl.uniform4f(u.box, ...b); gl.uniform1f(u.bend, 6 * dpr); gl.uniform1f(u.line, line); gl.uniform1f(u.unit, dpr * clamp(size.square[2] / 240, 0.8, 2)); gl.uniform1f(u.soft, SOFT); gl.uniform1f(u.show, 0.3 + 0.7 * show);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function tell(places) { if (me < 0) return; const q = strongest(places, n, first, me); pulls = q.pulls; post(q.told); }
    function choose(i) { me = i; pulls = []; wake = now; if (i >= 0) tell(read()); else post({ type: "chosen", i: -1 }); }

    /* ------------------------------------------------------------ the loop */
    const done = () => { if (!fence) return true; if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false; gl.deleteSync(fence); fence = null; return true; };
    const tick = (time) => {
      running = false;
      if (over || gl.isContextLost() || !size || !n) return;
      const dt = Math.min(100, last ? time - last : pace);
      last = now = time; pace = 0;
      if (still) { stillTo(); return; }
      if (!visible) { last = 0; return; }
      const busy = fence !== null, ready = done();
      if (busy) {
        // The GPU needs longer than one picture for its part of a step, so the parts become smaller.
        if (!ready) { calm = 0; if (++slow > 1) { budget = Math.max(1, Math.floor(budget * 0.6)); slow = 0; } }
        else {
          slow = 0;
          fetched(bytes, centres);
          if (wanted) tell(fetched(many, new Float32Array(4 * rows * (1 << shift))));
          wanted = false;
          if (++calm > 3) { calm = 0; budget = Math.min(rows, Math.ceil(budget * 1.5)); }
        }
      }
      if (!paused && held === null) {
        since += dt;
        if (ready && (row || time - begun > 1000 / RATE - 6)) {
          if (!row) begun = time;
          if (compute(Math.min(budget, Math.max(1, Math.ceil((rows * dt * RATE) / 800))))) { gap = clamp(0.8 * gap + 0.2 * since, 1000 / RATE, 400); since = 0; count.push(time); }
          askCentres();
          if (me >= 0 && time - wake > 350) { wake = time; wanted = true; gl.bindFramebuffer(gl.FRAMEBUFFER, place[0].f); later(many, 1 << shift, rows); }
          fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        }
        show = steps > end - 45 ? Math.max(0, show - dt / 1200) : Math.min(1, show + dt / 900);
        if (steps >= end) start(n);
        line = (line + dt / 3200) % 1;
        soon.yaw += dt * 0.0000135;
        follow();
      } else show = Math.min(1, show + dt / 900);
      // The camera only comes closer and closer to its goal. While the bodies stand still, it also arrives there: the last 0.000001 is far less than a pixel.
      const halt = paused || held !== null, k = 1 - Math.exp(-dt / 160), l = 1 - Math.exp(-dt / 900);
      let rest = halt && show === 1 && !fence && !(me >= 0 && pulls.length);      // a light runs along the lines to the chosen body
      for (const [q, part] of [["yaw", k], ["pitch", k], ...(held !== null ? [] : [["half", l], ["x", l], ["y", l], ["z", l]])]) {
        const d = soon[q] - cam[q];
        if (halt && Math.abs(d) < 1e-6) cam[q] = soon[q]; else { cam[q] += d * part; rest = false; }
      }
      draw();
      while (count.length > 2 && count[0] < time - 1500) count.shift();
      if (!born) born = time;
      if (time - told > 500) {
        told = time;
        const rate = count.length > 1 ? (1000 * (count.length - 1)) / (count[count.length - 1] - count[0]) : 0;
        const news = rate !== said.rate || steps !== said.step || n !== said.n;
        post((said = { type: "stats", n, rate, step: steps }));
        // The next picture would be the same one, and the page knows all numbers. So the loop waits for the next message.
        if (rest && !news) { last = 0; pace = dt; return; }      // the first picture after the rest is one frame later than this one
        // With less than 8 steps in a second, the bodies would jump. So it begins again with as many bodies as this GPU can do.
        const lame = rate < 8 && time - born > 2600 && !paused && held === null;
        if (lame && n <= 256) { post({ type: "slow" }); return; }        // then the page draws a still picture
        if (lame) { start(Math.max(256, Math.min(n / 2, 2 ** Math.floor(Math.log2(n * Math.sqrt(Math.max(rate, 1) / 15)))))); post({ type: "less", n }); }
      }
      go();
    };
    // Without motion: the bodies go to one moment, and only then there's a new picture. From time to time, a copy is kept, so that the way back is short.
    const copy = (a, b) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b.f); gl.blitFramebuffer(0, 0, a.w, a.h, 0, 0, a.w, a.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); };
    function stillTo() {
      if (!done()) { go(); return; }
      if (steps > goal) { const k = kept.filter((q) => q.step <= goal).pop(); if (k) { copy(k.place, place[0]); copy(k.speed, speed[0]); steps = k.step; row = 0; } else { const i = me; start(n); me = i; } }
      if (steps < goal) {
        for (let k = Math.max(1, Math.round(12e6 / (n * n))); k > 0 && steps < goal; k--) {
          compute(rows, 2 * STEP);
          if (steps % 200 === 0 && !kept.some((q) => q.step === steps)) { const q = { step: steps, place: texture(1 << shift, rows, gl.RGBA32F, gl.NEAREST), speed: texture(1 << shift, rows, gl.RGBA32F, gl.NEAREST) }; copy(place[0], q.place); copy(speed[0], q.speed); kept.push(q); kept.sort((a, b) => a.step - b.step); }
        }
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        go();
        return;
      }
      const a = read();
      centres.set(a.subarray(0, 4)); centres.set(a.subarray(4 * first, 4 * first + 4), 4);
      show = 1; line = 0.64;
      const { yaw, pitch } = soon;
      follow();
      Object.assign(cam, soon, { yaw: yaw + goal * 0.00045, pitch });
      tell(a);
      draw();
      post({ type: "stats", n, rate: 0, step: steps });
    }
    const next = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
    const go = () => { if (!running) { running = true; next(tick); } };

    canvas.addEventListener("webglcontextlost", () => { over = true; }, { once: true });
    return (m) => {
      if (m.type === "size") resize(m);
      else if (m.type === "visible") { visible = m.on; last = pace = 0; quiet(); }
      else if (m.type === "pause") { paused = m.on; quiet(); }
      else if (m.type === "still") { still = m.on; goal = m.step; last = pace = 0; }
      else if (m.type === "bodies") start(m.n);
      else if (m.type === "again") start(n);
      else if (m.type === "press") {        // the pointer goes down: is there a galaxy?
        const k = size.pic[2] / size.pic[3], d = [0, 4].map((i) => { const [x, y] = project(cam, k, centres[i], centres[i + 1], centres[i + 2]); return Math.hypot(((x - m.u) * size.pic[2]) / 2, ((y - m.v) * size.pic[3]) / 2); }), which = d[0] < d[1] ? 0 : 1;
        push = { which: !still && d[which] < Math.max(26, 0.09 * size.pic[2]) ? which : -1, from: ground(m.u, m.v), u: m.u, v: m.v, yaw: soon.yaw, pitch: soon.pitch };
      } else if (m.type === "drag" && push) {
        if (push.which >= 0) { held = push.which; const g = ground(m.u, m.v), by = g.map((q, i) => q - push.from[i]); push.from = g; row = 0; move(0, held ? [first, n] : [0, first], by); }
        else { soon.yaw = push.yaw + (push.u - m.u) * 1.4; soon.pitch = clamp(push.pitch + (push.v - m.v) * 0.8, 0.12, 1.5); }
      } else if (m.type === "drop") { if (held !== null) { end = Math.max(end, steps + 1200); since = 0; quiet(); } held = null; }
      else if (m.type === "turn") { soon.yaw += m.yaw; soon.pitch = clamp(soon.pitch + m.pitch, 0.12, 1.5); }
      else if (m.type === "shift") { row = 0; move(0, m.which ? [first, n] : [0, first], m.by); end = Math.max(end, steps + 1200); }
      else if (m.type === "click") choose(nearest(read(), n, cam, size.pic, m.u, m.v));
      else if (m.type === "row") choose(clamp(Math.floor(m.v * n), 0, n - 1));
      else if (m.type === "body") choose(m.i < 0 ? -1 : m.i % n);
      go();
    };
  }

  /* ================================================================ without WebGL 2, and on paper
     The page loads this file as a script, too. Then the processor computes the bodies, a few steps in each picture of the
     screen, and there's only a still picture of one moment. It understands the same messages. */
  // The places of the bodies after 0, 20, 40, … steps. A processor computes each pair only once and uses it for both bodies.
  function* moments(b, n, list) {
    const p = Float64Array.from(b.place), v = Float64Array.from(b.speed), a = new Float64Array(3 * n), dt = 2 * STEP;
    list.push(Float32Array.from(p));
    for (let step = 2; step <= LONG; step += 2) {
      a.fill(0);
      for (let i = 0; i < n; i++) {
        const x = p[4 * i], y = p[4 * i + 1], z = p[4 * i + 2], m = p[4 * i + 3];
        let ax = 0, ay = 0, az = 0;
        for (let j = i + 1; j < n; j++) {
          const dx = p[4 * j] - x, dy = p[4 * j + 1] - y, dz = p[4 * j + 2] - z, r = dx * dx + dy * dy + dz * dz + SOFT, q = 1 / (r * Math.sqrt(r)), s = q * p[4 * j + 3], t = q * m;
          ax += dx * s; ay += dy * s; az += dz * s;
          a[3 * j] -= dx * t; a[3 * j + 1] -= dy * t; a[3 * j + 2] -= dz * t;
        }
        a[3 * i] += ax; a[3 * i + 1] += ay; a[3 * i + 2] += az;
      }
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { v[4 * i + c] += a[3 * i + c] * dt; p[4 * i + c] += v[4 * i + c] * dt; }
      if (step % 20 === 0) list.push(Float32Array.from(p));
      yield;
    }
  }
  // The colour, the light and the size of each body, as in the shader.
  function looks(b, n, ink) {
    const rand = rng(7), dark = [[[0.92, 0.41, 0.2], [0.93, 0.63, 0]], [[0.08, 0.32, 0.8], [0.008, 0.475, 0.541]]];
    return Array.from({ length: n }, (_, i) => {
      const two = i >= b.first ? 1 : 0, k = two ? i - b.first : i, all = two ? n - b.first : b.first, few = b.clouds[two], h = rand(), g = rand(), rank = k <= few ? 0 : (k - few) / (all - few), t = clamp((rank + 0.14 * (h - 0.5) - 0.04) / 0.46, 0, 1), s = k <= few ? 0 : t * t * (3 - 2 * t), [warm, cool] = ink ? [dark[0][two], dark[1][two]] : [WARM[two], COOL[two]];
      return { c: warm.map((w, q) => w + (cool[q] - w) * s), light: k === 0 ? 1 : k <= few ? 0.36 : (0.55 + 0.45 * g) * (ink ? 1 : 0.42 + 0.58 * s), size: k === 0 ? 12 : 4.6 + 1.6 * g + (g > 0.975 ? 2.4 : 0) };
    });
  }
  function flat(canvas, { n, first, place, look, cam, size, me = -1, pulls = [], ink = false }) {
    const g = canvas.getContext("2d"), { dpr, pic, square } = size, w = Math.max(2, Math.round(size.w * dpr)), h = Math.max(2, Math.round(size.h * dpr)), unit = clamp(pic[2] / 560, 0.72, 2.4) * (HOME.half / cam.half) ** 0.5 * clamp(4096 / n, 0.25, 8) ** 0.16, k = pic[2] / pic[3];
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, size.w, size.h);
    const box = ([x, y, a, b], r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, a, b, r); else g.rect(x, y, a, b); }, css = (c, a = 1) => `rgba(${c.map((v) => Math.round(255 * v)).join()},${a})`;
    // The picture.
    g.save(); box(pic, 9); g.clip();
    const [x0, y0, pw, ph] = pic, sky = g.createRadialGradient(x0 + pw / 2, y0 + ph / 2, 0, x0 + pw / 2, y0 + ph / 2, 0.62 * pw);
    sky.addColorStop(0, ink ? "#fff" : "#070917"); sky.addColorStop(1, ink ? "#f4f6fb" : "#02030a");
    g.fillStyle = sky; g.fillRect(x0, y0, pw, ph);
    const at = (i) => { const [x, y, d] = project(cam, k, place[4 * i], place[4 * i + 1], place[4 * i + 2]); return [x0 + ((x + 1) / 2) * pw, y0 + ((1 - y) / 2) * ph, d]; }, balls = new Map();
    // A soft ball for each colour, drawn once and then used many times.
    const ball = (c) => { const key = c.map((v) => Math.round(v * 12)).join(); if (!balls.has(key)) { const b = document.createElement("canvas"); b.width = b.height = 32; const q = b.getContext("2d"), r = q.createRadialGradient(16, 16, 0, 16, 16, 16); for (let i = 0; i <= 8; i++) r.addColorStop(i / 8, css(c, Math.max(0, Math.exp(-4.6 * (i / 8) ** 2) - 0.01))); q.fillStyle = r; q.fillRect(0, 0, 32, 32); balls.set(key, b); } return balls.get(key); };
    if (!ink) {
      g.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) { const [x, y, d] = at(i), r = (17 * unit) / d; g.globalAlpha = 0.055 * look[i].light; g.drawImage(ball(look[i].c), x - r, y - r, 2 * r, 2 * r); }
    }
    for (let i = 0; i < n; i++) { const [x, y, d] = at(i), r = (0.5 * look[i].size * unit * (ink ? 0.8 : 1)) / d; g.globalAlpha = look[i].light * (ink ? 0.95 : 0.9); g.drawImage(ball(look[i].c), x - r, y - r, 2 * r, 2 * r); }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    if (me >= 0) {
      const [x, y] = at(me);
      g.strokeStyle = ink ? "#0f172a" : "#ffdc96";
      for (const [j, q] of pulls) { const [a, b] = at(j); g.globalAlpha = 0.3 + 0.7 * q; g.lineWidth = 0.7 + 1.9 * q; g.beginPath(); g.moveTo(x, y); g.lineTo(a, b); g.stroke(); }
      g.globalAlpha = 1; g.lineWidth = 1.8; g.beginPath(); g.arc(x, y, 9 * clamp(pic[2] / 560, 0.72, 2.4), 0, 2 * Math.PI); g.stroke();
    }
    g.restore();
    if (ink) { g.lineWidth = 0.8; g.strokeStyle = "#9aa4b8"; box([x0 + 0.4, y0 + 0.4, pw - 0.8, ph - 0.8], 8.6); g.stroke(); }
    // The square of all pairs.
    const s = Math.max(4, Math.round(square[2] * dpr)), data = new ImageData(s, s), out = data.data, ground = ink ? [1, 1, 1] : [0.02, 0.028, 0.075], cool = ink ? [[0.08, 0.32, 0.8], [0.008, 0.475, 0.541]] : COOL, mid = me < 0 ? -1e6 : ((me + 0.5) / n) * s;
    for (let y = 0; y < s; y++) {
      const row = Math.abs(y + 0.5 - mid) < 4 * dpr, i = 4 * (row ? me : Math.min(n - 1, Math.floor(((y + 0.5) * n) / s)));
      for (let x = 0; x < s; x++) {
        const j = Math.min(n - 1, Math.floor(((x + 0.5) * n) / s)), dx = place[4 * j] - place[i], dy = place[4 * j + 1] - place[i + 1], dz = place[4 * j + 2] - place[i + 2], r = dx * dx + dy * dy + dz * dz, level = clamp((Math.log2((n * place[4 * j + 3] * Math.sqrt(r)) / (r + SOFT) ** 1.5 + 1e-6) + 5.6) / 9.4, 0, 1), t = clamp((level - 0.05) / 0.8, 0, 1), q = t * t * (3 - 2 * t), line = clamp(1.2 - Math.abs(x - y) / dpr, 0, 1), o = 4 * (y * s + x), dim = me >= 0 && !row ? 0.55 : 1;
        for (let c = 0; c < 3; c++) { let v = ground[c] + (cool[j < first ? 0 : 1][c] - ground[c]) * q; v += ((ink ? 0.1 : 1) - v) * 0.9 * line; out[o + c] = 255 * (ink ? 1 - (1 - v) * dim : v * dim); }
        out[o + 3] = 255;
      }
    }
    const small = document.createElement("canvas"); small.width = small.height = s; small.getContext("2d").putImageData(data, 0, 0);
    g.save(); box(square, 6); g.clip(); g.drawImage(small, square[0], square[1], square[2], square[3]); g.restore();
    if (me >= 0) { g.lineWidth = 1.2; g.strokeStyle = ink ? "#0f172a" : "#ffd980"; for (const d of [-4.6, 4.6]) { g.beginPath(); g.moveTo(square[0], square[1] + mid / dpr + d); g.lineTo(square[0] + square[2], square[1] + mid / dpr + d); g.stroke(); } }
    if (ink) { g.lineWidth = 0.8; g.strokeStyle = "#9aa4b8"; box([square[0] + 0.4, square[1] + 0.4, square[2] - 0.8, square[3] - 0.8], 5.6); g.stroke(); }
  }
  function plain(canvas, post) {
    let n = 0, b = null, look = null, list = [], work = null, size = null, goal = 0, me = -1, pulls = [], push = null, busy = false, yaw = 0, pitch = 0, dirty = true, said = -1;
    const cam = { ...HOME }, now = () => list[Math.round(goal / 20)];      // the moment that the reader wants to see, as soon as it's computed
    function draw() {
      const place = now(), f = b.first;
      aim(cam, place.subarray(0, 3), place.subarray(4 * f, 4 * f + 3), goal); cam.yaw = HOME.yaw + goal * 0.00045 + yaw; cam.pitch = HOME.pitch + pitch;
      pulls = me < 0 ? [] : strongest(place, n, f, me).pulls;
      flat(canvas, { n, first: f, place, look, cam, size, me, pulls });
    }
    const ask = () => post(me < 0 || !now() ? { type: "chosen", i: -1 } : strongest(now(), n, b.first, me).told);
    function go() {
      if (busy) return;
      busy = true;
      requestAnimationFrame(() => {
        busy = false;
        if (!n || !size) return;
        if (work) { const end = performance.now() + 9; while (performance.now() < end) if (work.next().done) { work = null; break; } }
        if (now() && dirty) { dirty = false; draw(); if (me >= 0) ask(); }
        const step = Math.min(goal, 20 * (list.length - 1));
        if (step !== said) post({ type: "stats", n, rate: 0, step: (said = step) });
        if (work) go();
      });
    }
    return (m) => {
      if (m.type === "size") size = m;
      else if (m.type === "still") goal = m.step;
      else if (m.type === "bodies") { n = m.n; b = begin(n); look = looks(b, n); list = []; me = -1; ask(); work = moments(b, n, list); work.next(); }
      else if (m.type === "press") push = { u: m.u, v: m.v, yaw, pitch };
      else if (m.type === "drag" && push) { yaw = push.yaw + (push.u - m.u) * 1.4; pitch = clamp(push.pitch + (push.v - m.v) * 0.8, 0.12 - HOME.pitch, 1.5 - HOME.pitch); }
      else if (m.type === "turn") { yaw += m.yaw; pitch = clamp(pitch + m.pitch, 0.12 - HOME.pitch, 1.5 - HOME.pitch); }
      else if (m.type === "click") { if (now()) me = nearest(now(), n, cam, size.pic, m.u, m.v); ask(); }
      else if (m.type === "row") { me = clamp(Math.floor(m.v * n), 0, n - 1); ask(); }
      else if (m.type === "body") { me = m.i < 0 ? -1 : m.i % n; ask(); }
      else return;
      dirty = true;
      go();
    };
  }
  // One moment on white paper, all at once.
  function paper(canvas, size, n, step) {
    const b = begin(n), list = [], work = moments(b, n, list), cam = pose(step);
    while (list.length <= step / 20) work.next();
    const place = list[step / 20];
    aim(cam, place.subarray(0, 3), place.subarray(4 * b.first, 4 * b.first + 3), step);
    flat(canvas, { n, first: b.first, place, look: looks(b, n, true), cam, size, ink: true });
  }
  if (typeof document !== "undefined") { window.TiraGalaxy = { plain, paper }; return; }

  /* After a lost context, a new engine begins again with the newest message of each of these kinds. If the context does not
     come back, the page draws a still picture. */
  const KEPT = ["size", "still", "bodies", "visible", "pause"], newest = {};
  const post = (m) => { if (m.type === "less") newest.bodies = { type: "bodies", n: m.n }; self.postMessage(m); };
  let handle = null, canvas = null, wait = 0;
  const attempt = (f) => { try { f(); } catch (e) { handle = null; post({ type: "error", message: String((e && e.message) || e) }); } };
  self.onmessage = ({ data: m }) => attempt(() => {
    if (m.type === "init") {
      canvas = m.canvas;
      canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();      // without this, the context never comes back
        handle = null;
        wait = setTimeout(() => post({ type: "error", message: "the context is lost" }), 4000);
      });
      canvas.addEventListener("webglcontextrestored", () => attempt(() => {
        clearTimeout(wait);
        handle = engine(canvas, post);
        for (const k of KEPT) if (newest[k]) handle(newest[k]);
      }));
      handle = engine(canvas, post);
      return;
    }
    if (KEPT.includes(m.type)) newest[m.type] = m;
    if (handle) handle(m);
  });
})();
