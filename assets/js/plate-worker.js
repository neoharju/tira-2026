/* A metal plate that's divided between two, three or four GPUs. The figure border-rows (viz-devices.js) starts this worker, and the
   GPU of the reader does here what the kernels of the chapter do: in each step, the new value of a square is the average of its four
   neighbours. The edge around the plate is always cold, so the heat leaves the plate there.

   All parts of the plate lie in one texture, one below the other. Each part has two rows more than it needs, one above and one below
   its own ones. They're the copies of the rows on the other side of the border. A step can calculate the new values, or renew the
   copies, or do both at once.

   The page sends the sizes, the colours, the number of GPUs, the speed and the place of the pointer. The worker answers with the
   number of steps and with the border that the magnified part shows, because the page writes all texts. If a browser can't do this
   (no WebGL 2, or no canvas in a worker), the functions at the end of this file run in the page and calculate everything in JavaScript. */
(() => {
  "use strict";
  const NX = 192, NY = 120, MOST = 4;                                  // squares in a row, rows, and the largest number of GPUs
  const RATE = 720, SLOW = 1.7;                                         // steps in a second, and seconds for one step in slow motion
  const CALC = 0.3, SEND = 0.34, THERE = 0.8;                           // in slow motion: the new values are ready, the rows leave, the rows arrive
  const COLUMNS = 9, NEAR = 3;                                          // the magnified part: columns, and rows on each side of the border
  const SPOT = 1 / (2 * 4.4 ** 2);                                      // the size of the torch, in squares
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, q) => a + (b - a) * q, soft = (x) => { const q = clamp(x, 0, 1); return q * q * (3 - 2 * q); };

  // From dark blue to yellow, with the colours of our other maps, and for paper from white to dark red. The brightness only goes in one direction, so one can also read the map without its hues.
  const HEAT = [[0, 18, 27, 46], [0.13, 21, 44, 84], [0.29, 27, 84, 156], [0.43, 24, 142, 186], [0.56, 34, 184, 140], [0.7, 146, 206, 66], [0.84, 252, 208, 70], [1, 255, 252, 224]];
  const INK = [[0, 243, 245, 249], [0.14, 255, 243, 168], [0.34, 252, 206, 58], [0.57, 240, 112, 46], [0.8, 206, 34, 40], [1, 112, 6, 18]];
  function ramp(stops) {
    const out = new Uint8ClampedArray(1024);
    for (let i = 0, k = 0; i < 256; i++) {
      const t = i / 255;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const [a, b] = [stops[k], stops[k + 1]], q = (t - a[0]) / (b[0] - a[0]);
      for (let c = 0; c < 3; c++) out[4 * i + c] = mix(a[c + 1], b[c + 1], q);
      out[4 * i + 3] = 255;
    }
    return out;
  }

  /* ================================================================ the plan of the picture, in the units of the board
     `open` goes from 0 (the plate is still whole) to 1 (the parts have their distance). */
  function plan(view, p, open) {
    const [x, y, w, h] = view.plate, gap = view.gap[p] * open, s = (h - (p - 1) * gap) / p, thin = view.thin[p] * open, off = 3 * open, strips = [], copies = [];
    for (let g = 0; g < p; g++) strips.push([x, y + g * (s + gap), w, s]);
    for (let g = 0; g < p - 1; g++) copies.push({ up: strips[g][1] + s + off, down: strips[g + 1][1] - off - thin, h: thin });
    return { gap, strips, copies, rows: NY / p };
  }
  // The square below a point of the board. A point in a gap belongs to the nearest row.
  function under(q, x, y) {
    const [x0, , w, h] = q.strips[0];
    let best = 0, far = Infinity;
    q.strips.forEach((s, g) => { const d = Math.max(s[1] - y, y - s[1] - h, 0); if (d < far) { far = d; best = g; } });
    return [clamp(((x - x0) / w) * NX, 0, NX), (best + clamp((y - q.strips[best][1]) / h, 0, 1)) * q.rows, best];
  }
  // The torch moves by itself when the reader doesn't lead it. Without the exchange, it stays in the first part, so that one can see that the heat doesn't leave it.
  function wander(view, q, s, swap) {
    const [x, y, w, h] = view.plate, one = q.strips[0];
    return [x + w * (0.5 + 0.36 * Math.sin(0.41 * s + 0.6)), swap ? y + h * (0.5 + 0.35 * Math.sin(0.59 * s + 2.5)) : one[1] + one[3] * (0.72 + 0.16 * Math.sin(0.9 * s))];
  }
  // The magnified part shows the border that is nearest to the torch.
  const nearest = (q, y) => { let best = 0, far = Infinity; q.copies.forEach((c, g) => { const d = Math.abs((c.up + c.down + c.h) / 2 - y); if (d < far) { far = d; best = g; } }); return best; };
  // The rows of the magnified part: [the height on the board, the GPU above (0) or below (1) the border, its row (NEAR is the copy)].
  const lensRows = ({ y, cell, gap, off }) => { const out = []; for (let r = 0; r <= NEAR; r++) out.push([y + r * cell + (r === NEAR ? off : 0), 0, r]); const y2 = y + (NEAR + 1) * cell + off + gap; for (let r = 0; r <= NEAR; r++) out.push([y2 + r * cell + (r ? off : 0), 1, r]); return out; };
  // The way of a row over the gap. The squares leave one after the other, so the row moves like a wave.
  const flight = (phase, k) => { const q = clamp((phase - SEND) / (THERE - SEND), 0, 1); return soft(q * 1.5 - 0.5 * k); };
  // The first picture: some places are still warm.
  const WARM = [[42, 34, 17, 0.62], [96, 63, 13, 0.8], [150, 88, 19, 0.56], [128, 26, 11, 0.42], [66, 92, 12, 0.46]];

  /* ================================================================ shaders */
  const FULL = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const int NX = ${NX}, NY = ${NY};
uniform int uP, uRows;
int line(int g, int r) { return g * (uRows + 2) + r + 1; }     // the row r of the GPU g in the texture; -1 and uRows are the copies
`;
  // uMode: 0 calculates and renews the copies, 1 only calculates, 2 only renews the copies, 3 cools, 4 divides the plate again, 5 begins.
  const STEP = `${HEAD}
uniform sampler2D uT; uniform int uMode, uWasRows; uniform vec4 uTorch; uniform float uGoal, uKeep; uniform vec4 uWarm[${WARM.length}];
out float o;
float at(ivec2 c) { return c.x < 0 || c.x >= NX ? 0. : texelFetch(uT, c, 0).r; }
// The average of the four neighbours, and the heat of the torch. y is the row in the whole plate.
float next(ivec2 c, int y) {
  float u = .25 * (at(c + ivec2(1, 0)) + at(c - ivec2(1, 0)) + at(c + ivec2(0, 1)) + at(c - ivec2(0, 1)));
  vec2 d = vec2(c.x, y) + .5 - uTorch.xy;
  return u + max(0., uGoal - u) * uTorch.w * exp(-dot(d, d) * uTorch.z);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int g = c.y / (uRows + 2), r = c.y - line(g, 0), y = g * uRows + r;
  if (g >= uP || y < 0 || y >= NY) { o = 0.; return; }                       // the cold edge
  if (uMode == 3) { o = at(c) * uKeep; return; }
  if (uMode == 4) { int a = y / uWasRows; o = at(ivec2(c.x, a * (uWasRows + 2) + y - a * uWasRows + 1)); return; }
  if (uMode == 5) { o = 0.; vec2 e = min(vec2(c.x, y) + .5, vec2(NX, NY) - vec2(c.x, y) - .5); for (int i = 0; i < ${WARM.length}; i++) { vec2 d = vec2(c.x, y) + .5 - uWarm[i].xy; o = max(o, 0.) + uWarm[i].w * exp(-dot(d, d) / (2. * uWarm[i].z * uWarm[i].z)); } o = min(o, 1.) * smoothstep(0., 14., min(e.x, e.y)); return; }
  if (r >= 0 && r < uRows) { o = uMode == 2 ? at(c) : next(c, y); return; }
  if (uMode == 1) { o = at(c); return; }                                      // the copy stays as it is
  ivec2 from = ivec2(c.x, r < 0 ? line(g - 1, uRows - 1) : line(g + 1, 0));   // the row on the other side of the border
  o = uMode == 2 ? at(from) : next(from, y);
}`;
  // The values for the picture, with their slopes. Two more rows on each side are only there for the smooth curve between the squares.
  const LOOK = `${HEAD}
uniform sampler2D uT; uniform bool uSwap; out vec4 o;
float val(int g, int x, int r) {
  x = clamp(x, 0, NX - 1);
  if (r < -1 || r > uRows) { int a = r < 0 ? g - 1 : g + 1; if (a >= 0 && a < uP && uSwap) { g = a; r = r < 0 ? uRows + r : r - uRows; } else r = clamp(r, -1, uRows); }
  return texelFetch(uT, ivec2(x, line(g, r)), 0).r;
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); int g = c.y / (uRows + 4), r = c.y - g * (uRows + 4) - 2;
  if (g >= uP) { o = vec4(0.); return; }
  o = vec4(val(g, c.x, r), .5 * (val(g, c.x + 1, r) - val(g, c.x - 1, r)), .5 * (val(g, c.x, r + 1) - val(g, c.x, r - 1)), 1.);
}`;
  // The light of the hot places, in a small picture that becomes blurred.
  const EMIT = `${HEAD}
uniform sampler2D uLook, uMap; uniform vec4 uStrip[${MOST}]; uniform vec2 uUnit; out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy * uUnit; o = vec4(0.);
  for (int g = 0; g < uP; g++) {
    vec2 q = (p - uStrip[g].xy) / uStrip[g].zw;
    if (min(q.x, q.y) < 0. || max(q.x, q.y) > 1.) continue;
    float t = texture(uLook, vec2(q.x, (q.y * float(uRows) + float(g * (uRows + 4) + 2)) / float(textureSize(uLook, 0).y))).r;
    o = vec4(texture(uMap, vec2(clamp(t, 0., 1.), .5)).rgb * pow(smoothstep(.34, 1.05, t), 1.6), 1.);
  }
}`;
  const BLUR = `${HEAD}
uniform sampler2D uFrom; uniform vec2 uWay; out vec4 o;
void main() {
  vec2 s = 1. / vec2(textureSize(uFrom, 0)), p = gl_FragCoord.xy * s; o = texture(uFrom, p) * .196;
  for (int i = 0; i < 4; i++) { float d = float[4](1.41, 3.29, 5.18, 7.06)[i], w = float[4](.2969, .0945, .0104, .0002)[i] * 1.0; o += (texture(uFrom, p + d * uWay * s) + texture(uFrom, p - d * uWay * s)) * w; }
}`;
  const ITEM_VS = `#version 300 es
layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aP; layout(location = 2) in vec4 aQ; layout(location = 3) in vec4 aA; layout(location = 4) in vec4 aB;
uniform vec2 uBoard; out vec2 vAt; flat out vec4 vP, vQ, vA, vB;
void main() {
  vAt = aBox.xy + vec2(gl_VertexID & 1, gl_VertexID >> 1) * aBox.zw; vP = aP; vQ = aQ; vA = aA; vB = aB;
  gl_Position = vec4(vAt.x / uBoard.x * 2. - 1., 1. - vAt.y / uBoard.y * 2., 0., 1.);
}`;
  /* One quad for each thing in the picture. vP.x says what it is:
     0 the light around the plate, 1 a part of the plate, 2 a copied row, 3 a row on its way, 4 many rows on their way, 5 a square of the
     magnified part, 6 the torch, 7 the scale, 8 a thin frame, 9 a thin line. */
  const ITEM_FS = `${HEAD}
in vec2 vAt; flat in vec4 vP, vQ, vA, vB;
uniform sampler2D uLook, uMap, uGlow, uGrain; uniform vec2 uBoard; uniform float uPx, uTime, uDark, uPhase;
out vec4 o;
float box(vec2 p, vec2 size, float r) { vec2 q = abs(p - .5 * size) - .5 * size + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float cover(float d) { return clamp(.5 - d / uPx, 0., 1.); }
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 heat(float t) { return texture(uMap, vec2((clamp(t, 0., 1.) * 255. + .5) / 256., .5)).rgb; }
// A smooth surface through the squares: a cubic B-spline with four reads of the texture (Sigg and Hadwiger, 2005).
vec4 smoothly(vec2 p) {
  vec2 i = floor(p - .5) + .5, f = p - i, g = 1. - f, w0 = g * g * g / 6., w3 = f * f * f / 6., w1 = (4. - 3. * f * f * (2. - f)) / 6., w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, s = 1. / vec2(textureSize(uLook, 0)), pa = (i - 1. + w1 / a) * s, pb = (i + 1. + w3 / b) * s;
  return a.y * (a.x * texture(uLook, pa) + b.x * texture(uLook, vec2(pb.x, pa.y))) + b.y * (a.x * texture(uLook, vec2(pa.x, pb.y)) + b.x * texture(uLook, pb));
}
// Brushed steel with a lamp above its left corner. The temperature is a very low relief, and thin lines join the places with the same temperature.
vec3 metal(vec4 s, float size, float lines) {
  float t = s.r, glow = smoothstep(.35, .8, t);
  vec3 c = heat(t), n = normalize(vec3(-s.gb * 11., 1.)), l = normalize(vec3(-.42, -.62, .8)), e = normalize(l + vec3(0., 0., 1.));
  c *= 1. + (texture(uGrain, vAt / vec2(220., 96.)).r - .5) * .34 * (1. - glow);
  c *= mix(1., dot(n, l) / l.z, .5 * (1. - .45 * glow));
  c += (pow(max(dot(n, e), 0.), 48.) - pow(e.z, 48.)) * .16 * (1. - .6 * glow);
  float f = t * 12., w = max(length(s.gb) * 12. * uPx / size, 1e-5), a = (1. - smoothstep(.45, 1.35, abs(fract(f + .5) - .5) / w)) * smoothstep(.5, .9, f) * smoothstep(.0012, .004, w) * lines;
  return mix(c, mix(vec3(1.), c * .62, smoothstep(.5, .72, t)), a * mix(.17, .4, smoothstep(.5, .72, t)));
}
void over(vec3 c, float a) { o = vec4(c * a, a) + o * (1. - a); }
void main() {
  int kind = int(vP.x + .5); o = vec4(0.);
  if (kind == 0) {
    vec2 e = min(vAt, uBoard - vAt); vec3 g = texture(uGlow, vAt / uBoard).rgb * mix(.8, .95, uDark) * smoothstep(0., 14., min(e.x, e.y));
    o = vec4(g, clamp(max(g.r, max(g.g, g.b)) * mix(.95, .7, uDark), 0., 1.));
  } else if (kind == 1) {
    // vP: the GPU, the distance of the parts, the blocks of the kernel; vQ: the part itself; vA: the hue of its GPU; vB: the corners at the top and at the bottom
    vec2 q = vAt - vQ.xy, mid = q - .5 * vQ.zw; float r = mid.y < 0. ? vB.x : vB.y, d = box(q, vQ.zw, r), size = vQ.z / float(NX), rows = float(uRows);
    vec2 cell = q / vQ.zw * vec2(NX, rows);
    vec4 s = smoothly(vec2(clamp(cell.x, 0., float(NX)), clamp(cell.y, 0., rows) + vP.y * (rows + 4.) + 2.));
    vec3 c = metal(s, size, 1.);
    // The edge of the metal: light at the top, and a shadow at the bottom.
    vec2 k2 = abs(mid) - .5 * vQ.zw; float up = smoothstep(-3., 3., k2.y - k2.x), cutted = (mid.y < 0. ? vB.x : vB.y) / 7.;
    c = mix(c, mid.y < 0. ? c * 1.25 + .05 : c * .6, smoothstep(-2.4, -.4, d) * .55 * up * cutted);
    c += texture(uGlow, vAt / uBoard).rgb * .16;
    // In slow motion, one can see the blocks of the kernel.
    vec2 block = floor(cell / vec2(16., 10.)); float when = (vP.w - .62 * rand(block + 7. * vP.y)) / .38;
    if (vP.w > 0. && when > 0. && when < 1.) { vec2 k = abs(fract(cell / vec2(16., 10.)) - .5); c += sin(when * 3.1416) * (.13 + .2 * smoothstep(.44, .5, max(k.x, k.y))); }
    over(vA.rgb, cover(abs(d - 3.1) - 1.05) * vA.a);
    over(c, cover(d));
  } else if (kind == 2) {
    // vP: the row in the texture of the picture, stale, alpha; vQ: the row; vA: the GPU that keeps it; vB: the GPU that made it
    vec2 q = vAt - vQ.xy; float d = box(q, vQ.zw, 1.6), t = texture(uLook, vec2(q.x / vQ.z, vP.y / float(textureSize(uLook, 0).y))).r;
    vec3 c = mix(heat(t), vA.rgb * .75, .3 * vP.z);
    if (vP.z > 0.) c = mix(c, vA.rgb, .55 * vP.z * step(.62, fract((q.x + q.y) / 7.)));
    over(vA.rgb, cover(d - 1.5));
    over(c, cover(d));
    float side = q.x < .5 * vQ.z ? q.x + 11.5 : vQ.z + 11.5 - q.x;           // two small marks with the hue of the maker
    over(vB.rgb, cover(box(vec2(side, q.y), vec2(6.5, vQ.w), 1.8)) * (1. - .75 * vP.z));
    o *= vP.w;
  } else if (kind == 3) {
    // vP: the row in the texture, the direction; vQ: left, width, from, to; vA: the hue; vB: the height at the beginning and at the end
    float u = (vAt.x - vQ.x) / vQ.y; if (u < 0. || u > 1.) discard;
    float q = clamp((uPhase - ${SEND.toFixed(2)}) / ${(THERE - SEND).toFixed(2)}, 0., 1.), k = vP.z > 0. ? u : 1. - u, t = clamp(q * 1.5 - .5 * k, 0., 1.);
    if (t <= 0. || t >= 1.) discard;
    t = t * t * (3. - 2. * t);
    float d = abs(vAt.y - mix(vQ.z, vQ.w, t)) - .5 * mix(vB.x, vB.y, t);
    over(vA.rgb, cover(d - 1.4)); over(heat(texture(uLook, vec2(u, vP.y / float(textureSize(uLook, 0).y))).r), cover(d));
  } else if (kind == 4) {
    // vP: alpha; vQ: left, width, top, bottom; vA: goes up; vB: goes down
    float x = (vAt.x - vQ.x) / 7., i = floor(x), s = fract(uTime * 1.35 + rand(vec2(i, 3.))); bool up = mod(i, 2.) < .5;
    vec2 d = vec2((fract(x) - .5) * 7., vAt.y - (up ? mix(vQ.w, vQ.z, s) : mix(vQ.z, vQ.w, s)));
    over((up ? vA : vB).rgb, cover(length(vec2(d.x, max(abs(d.y) - 2.6, 0.))) - 1.) * sin(s * 3.1416) * vP.y);
  } else if (kind == 5) {
    // vP: the column, the row in the texture, stale; vQ: the square; vA: its frame, vB: the mark of its maker
    vec2 q = vAt - vQ.xy; float d = box(q, vQ.zw, 4.); vec4 s = texelFetch(uLook, ivec2(vP.y, vP.z), 0);
    vec3 c = metal(vec4(s.r, s.gb * .6, 1.), 1., 0.); c = mix(c, mid2(c, q.y / vQ.w), .5);
    if (vP.w > 0.) c = mix(c, vA.rgb, .22 + .3 * step(.6, fract((q.x + q.y) / 7.)));
    over(vA.rgb, cover(d - 1.5) * vA.a); over(c, cover(d));
    float m = length(q - vec2(vQ.z - 7., 7.)); over(vec3(1.), cover(m - 4.1) * vB.a); over(vB.rgb, cover(m - 2.9) * vB.a);
  } else if (kind == 6) {
    vec2 q = vAt - vQ.xy; float r = length(q), a = vP.y;
    over(vec3(1., .86, .6), exp(-r * r / 90.) * .5 * a);
    over(vec3(0.), cover(abs(r - 13.) - 1.7) * .35 * a); over(vec3(1.), cover(abs(r - 13.) - .85) * a);
  } else if (kind == 7) {
    vec2 q = vAt - vQ.xy; over(heat(q.x / vQ.z), cover(box(q, vQ.zw, .5 * vQ.w)));
  } else if (kind == 8) {
    float d = box(vAt - vQ.xy, vQ.zw, 3.);
    over(vec3(0.), cover(abs(d) - 1.6) * .4 * vA.a); over(vA.rgb, cover(abs(d) - .75) * vA.a);
  } else {
    vec2 a = vQ.xy, b = vQ.zw - a, q = vAt - a; over(vA.rgb, cover(length(q - b * clamp(dot(q, b) / dot(b, b), 0., 1.)) - .55) * vA.a);
  }
}`.replace("void over", "vec3 mid2(vec3 c, float y) { return y < .5 ? c * 1.1 + .02 : c * .86; }\nvoid over");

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
    const texture = (w, h, inner, format, type, filter, data = null, wrap = gl.CLAMP_TO_EDGE) => {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w, h };
    };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const P = { step: program(FULL, STEP), look: program(FULL, LOOK), emit: program(FULL, EMIT), blur: program(FULL, BLUR), item: program(ITEM_VS, ITEM_FS) };
    Object.values(P).forEach(ask);
    const sim = [0, 1].map(() => texture(NX, NY + 2 * MOST, gl.R32F, gl.RED, gl.FLOAT, gl.NEAREST)), look = texture(NX, NY + 4 * MOST, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const map = texture(256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, new Uint8Array(ramp(HEAT).buffer)), grain = texture(256, 256, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR, scratches(), gl.REPEAT);
    let glow = null;
    const empty = gl.createVertexArray(), quads = gl.createVertexArray(), store = gl.createBuffer(), F = new Float32Array(20 * 256);
    gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, store); gl.bufferData(gl.ARRAY_BUFFER, F.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 80, 16 * i); gl.vertexAttribDivisor(i, 1); }

    let view = null, p = 2, want = 2, cut = 0, hold = 0.9, swap = true, speed = 2, phase = 0, debt = 0, steps = 0, cool = 0, visible = false, running = false, last = 0, clock = 0, path = 0, traffic = 0, stale = 0, column = 96, border = 0, said = "", ahead = 0, sharp = 1, count = 0, dirty = true;
    let tint = { hues: [[0.2, 0.5, 0.9], [0.9, 0.4, 0.2], [0.1, 0.6, 0.4], [0.4, 0.3, 0.8]], bad: [0.9, 0.2, 0.2], line: [0.6, 0.65, 0.75], dark: 1 };
    const torch = { x: 0, y: 0, heat: 0, on: false }, WHITE = [1, 1, 1], pace = { sum: 0, n: 0 };
    let pointer = null, away = 9;

    const use = (q, target) => { gl.useProgram(q.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null); gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height); return q.u; };
    const bind = (unit, t, where) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(where, unit); };
    const triangle = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

    /* --- the calculation */
    function pass(mode, { parts = p, was = p, keep = 1, heat = 0, spot = null } = {}) {
      const u = use(P.step, sim[1]);
      gl.viewport(0, 0, NX, NY + 2 * parts);
      bind(0, sim[0], u.uT);
      gl.uniform1i(u.uMode, mode); gl.uniform1i(u.uP, parts); gl.uniform1i(u.uRows, NY / parts); gl.uniform1i(u.uWasRows, NY / was); gl.uniform1f(u.uKeep, keep);
      if (mode < 2) { gl.uniform4f(u.uTorch, spot ? spot[0] : 0, spot ? spot[1] : 0, SPOT, heat); gl.uniform1f(u.uGoal, pointer ? 1.1 : 0.98); }
      if (mode === 5) gl.uniform4fv(u.uWarm, WARM.flat());
      triangle();
      sim.reverse();
    }
    // `n` steps at once. The torch gives the same heat in a second, no matter how many steps there are.
    function advance(n, q, rate) {
      const heat = torch.heat * Math.min(pointer ? 0.5 : 0.1, 1 - Math.exp(-11 / rate)), spot = under(q, torch.x, torch.y);
      for (let i = 0; i < n; i++) pass(swap ? 0 : 1, { heat, spot });
      steps += n;
    }

    /* --- the picture */
    // One thing of the picture: its box, its kind with three numbers, four more numbers, and two colours.
    function put(x, y, w, h, kind, p1, p2, p3, q0, q1, q2, q3, a, ao, b, bo) {
      if (count >= 256) return;
      const i = 20 * count++;
      F[i] = x; F[i + 1] = y; F[i + 2] = w; F[i + 3] = h; F[i + 4] = kind; F[i + 5] = p1; F[i + 6] = p2; F[i + 7] = p3; F[i + 8] = q0; F[i + 9] = q1; F[i + 10] = q2; F[i + 11] = q3;
      F[i + 12] = a[0]; F[i + 13] = a[1]; F[i + 14] = a[2]; F[i + 15] = ao; F[i + 16] = b[0]; F[i + 17] = b[1]; F[i + 18] = b[2]; F[i + 19] = bo;
    }
    function draw() {
      const open = soft(cut), q = plan(view, p, open), rows = NY / p, slow = speed === 1 && swap, tall = rows + 4;
      let u = use(P.look, look);
      gl.viewport(0, 0, NX, NY + 4 * p); bind(0, sim[0], u.uT); gl.uniform1i(u.uP, p); gl.uniform1i(u.uRows, rows); gl.uniform1i(u.uSwap, swap ? 1 : 0); triangle();
      u = use(P.emit, glow[0]);
      bind(0, look, u.uLook); bind(1, map, u.uMap); gl.uniform1i(u.uP, p); gl.uniform1i(u.uRows, rows); gl.uniform2f(u.uUnit, view.W / glow[0].w, view.H / glow[0].h);
      gl.uniform4fv(u.uStrip, q.strips.flat()); triangle();
      for (const [x, y] of [[1, 0], [0, 1], [2.1, 0], [0, 2.1]]) { u = use(P.blur, glow[1]); bind(0, glow[0], u.uFrom); gl.uniform2f(u.uWay, x, y); triangle(); glow.reverse(); }

      count = 0;
      const [x, , w] = q.strips[0], h = q.strips[0][3], { hues, bad } = tint, unit = w / NX;
      put(0, 0, view.W, view.H, 0, 0, 0, 0, 0, 0, 0, 0, WHITE, 0, WHITE, 0);
      q.strips.forEach((s, g) => put(s[0] - 6, s[1] - 6, w + 12, h + 12, 1, g, open, speed === 1 ? clamp(phase / CALC, 0, 1) % 1 : 0, s[0], s[1], w, h, hues[g], open, [g ? 7 * open : 7, g < p - 1 ? 7 * open : 7, 0], 0));
      q.copies.forEach((c, g) => {
        if (open < 0.05) return;
        const top = c.up, low = c.down, mark = stale > 0.02;
        // The copy at the upper part comes from the GPU below it, and the other way round.
        put(x - 14, top - 3, w + 28, c.h + 6, 2, g * tall + rows + 2.5, stale, open, x, top, w, c.h, mark ? blend(hues[g], bad, stale) : hues[g], 1, hues[g + 1], 1);
        put(x - 14, low - 3, w + 28, c.h + 6, 2, (g + 1) * tall + 1.5, stale, open, x, low, w, c.h, mark ? blend(hues[g + 1], bad, stale) : hues[g + 1], 1, hues[g], 1);
        if (traffic > 0.01) put(x, top + c.h, w, low - top - c.h, 4, 0.85 * traffic * open, 0, 0, x, w, top + c.h + 3, low - 3, hues[g + 1], 1, hues[g], 1);
        if (slow && phase > SEND && phase < THERE) {
          const a = q.strips[g][1] + h - unit / 2, b = q.strips[g + 1][1] + unit / 2;
          put(x - 2, top - 8, w + 4, low - top + c.h + 16, 3, g * tall + rows + 1.5, 1, 0, x, w, a, low + c.h / 2, hues[g], 1, [unit, c.h, 0], 0);
          put(x - 2, top - 8, w + 4, low - top + c.h + 16, 3, (g + 1) * tall + 2.5, -1, 0, x, w, b, top + c.h / 2, hues[g + 1], 1, [unit, c.h, 0], 0);
        }
      });
      if (open > 0.5) lens(q, 2 * open - 1, slow, rows, tall, unit);
      const [bx, by, bw, bh] = view.bar;
      put(bx - 2, by - 2, bw + 4, bh + 4, 7, 0, 0, 0, bx, by, bw, bh, WHITE, 1, WHITE, 0);
      if (torch.on) put(torch.x - 34, torch.y - 34, 68, 68, 6, clamp(0.45 + 0.55 * torch.heat, 0, 1), 0, 0, torch.x, torch.y, 0, 0, WHITE, 1, WHITE, 0);

      u = use(P.item, null);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      bind(0, look, u.uLook); bind(1, map, u.uMap); bind(2, glow[0], u.uGlow); bind(3, grain, u.uGrain);
      gl.uniform1i(u.uP, p); gl.uniform1i(u.uRows, rows); gl.uniform2f(u.uBoard, view.W, view.H); gl.uniform1f(u.uPx, view.W / canvas.width); gl.uniform1f(u.uTime, clock % 1000); gl.uniform1f(u.uDark, tint.dark); gl.uniform1f(u.uPhase, phase);
      gl.bindVertexArray(quads); gl.bindBuffer(gl.ARRAY_BUFFER, store); gl.bufferSubData(gl.ARRAY_BUFFER, 0, F, 0, 20 * count);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
    }
    const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    // The squares at the border, magnified, and their place in the plate.
    function lens(q, show, slow, rows, tall, unit) {
      const { x, cell } = view.lens, first = column - (COLUMNS - 1) / 2, d = cell - 2, { hues, bad, line } = tint, g = border;
      const [px, , pw, ph] = q.strips[0], top = q.strips[g][1] + ph - NEAR * unit, low = q.strips[g + 1][1] + NEAR * unit, left = px + first * unit, right = left + COLUMNS * unit, y0 = view.lens.y, list = lensRows(view.lens), y1 = list[list.length - 1][0] + cell;
      put(left - 5, top - 5, right - left + 10, low - top + 10, 8, 0, 0, 0, left - 1, top - 1, right - left + 2, low - top + 2, WHITE, 0.95 * show, WHITE, 0);
      if (view.small) { put(Math.min(left, x) - 3, low, Math.abs(left - x) + 6, y0 - low, 9, 0, 0, 0, left, low + 2, x, y0 - 4, line, 0.8 * show, WHITE, 0); const e = x + COLUMNS * cell; put(Math.min(right, e) - 3, low, Math.abs(right - e) + 6, y0 - low, 9, 0, 0, 0, right, low + 2, e, y0 - 4, line, 0.8 * show, WHITE, 0); }
      else for (const [a, b] of [[top - 1, y0], [low + 1, y1]]) put(right, Math.min(a, b) - 3, x - right, Math.abs(a - b) + 6, 9, 0, 0, 0, right + 2, a, x - 5, b, line, 0.8 * show, WHITE, 0);
      for (const [y, side, r] of list) {
        const mine = side === 0 ? r < NEAR : r > 0, me = g + side, row = side === 0 ? me * tall + 2 + (mine ? rows - NEAR + r : rows) : me * tall + 2 + r - 1;
        for (let k = 0; k < COLUMNS; k++) put(x + k * cell - 3, y - 3, cell + 6, cell + 6, 5, clamp(first + k, 0, NX - 1), row, mine ? 0 : stale, x + k * cell + 1, y + 1, d, d, mine ? hues[me] : blend(hues[me], bad, stale), mine ? 0 : show, hues[side === 0 ? g + 1 : g], mine ? 0 : show * (1 - stale));
      }
      if (slow && phase > SEND && phase < THERE) for (let k = 0; k < COLUMNS; k++) for (const side of [0, 1]) {
        const t = flight(phase, side === 0 ? k / (COLUMNS - 1) : 1 - k / (COLUMNS - 1));
        if (t <= 0 || t >= 1) continue;
        const [from, to] = side === 0 ? [list[NEAR - 1][0], list[NEAR + 1][0]] : [list[NEAR + 2][0], list[NEAR][0]], y = mix(from, to, t), row = side === 0 ? g * tall + 2 + rows - 1 : (g + 1) * tall + 2;
        put(x + k * cell - 3, y - 3, cell + 6, cell + 6, 5, clamp(first + k, 0, NX - 1), row, 0, x + k * cell + 1, y + 1, d, d, hues[g + side], show, WHITE, 0);
      }
    }

    /* --- the loop */
    function divide(n) { pass(4, { parts: n, was: p }); p = n; border = Math.min(border, p - 2); }
    function lead(dt, q) {
      const goal = pointer || (path += speed === 1 ? 0.03 * dt : dt, wander(view, q, path, swap)), k = 1 - Math.exp(-dt * (pointer ? 22 : 2.6));
      if (!torch.on) { [torch.x, torch.y] = goal; torch.on = true; }
      torch.x += (goal[0] - torch.x) * k; torch.y += (goal[1] - torch.y) * k;
      torch.heat += ((pointer ? 1 : 0.72) - torch.heat) * (1 - Math.exp(-dt * 6));
      if (!pointer) away += dt;
    }
    function tick(now) {
      running = false;
      if (!visible || !view) { last = 0; return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      if (last) govern((now - last) / 1000);
      last = now; clock += dt;
      if (ahead > 0) for (let i = 0; i < 30 && ahead > 0; i++) { const q = plan(view, p, 1); lead(8 / RATE, q); advance(8, q, RATE); ahead -= 8; }
      if (want !== p) { cut -= 3.2 * dt; if (cut <= 0) { cut = 0; divide(want); } }
      else if (hold > 0) hold -= dt;
      else if (cut < 1) cut = Math.min(1, cut + 1.7 * dt);
      const q = plan(view, p, soft(cut));
      if (speed) lead(dt, q); else torch.on = false;
      if (cool > 0) { cool -= dt; pass(3, { keep: Math.exp(-dt * 7.5) }); }
      if (speed === 2) { debt += dt * RATE; const n = Math.min(36, Math.floor(debt)); debt = Math.min(1, debt - n); advance(n, q, RATE); }
      else if (speed === 1) {
        const a = phase;
        phase += dt / SLOW;
        if (a < CALC && phase >= CALC) { const s = swap; swap = false; advance(1, q, 2 / SLOW); swap = s; }
        if (a < THERE && phase >= THERE && swap) pass(2);
        if (phase >= 1) phase -= 1;
      }
      traffic += ((speed === 2 && swap ? 1 : 0) - traffic) * (1 - Math.exp(-dt * 7));
      stale += ((swap ? 0 : 1) - stale) * (1 - Math.exp(-dt * 9));
      if (Math.abs(stale - (swap ? 0 : 1)) < 0.01) stale = swap ? 0 : 1;
      if (torch.on) {
        border = nearest(q, torch.y);
        const far = under(q, torch.x, torch.y)[0] - column;
        if (Math.abs(far) > 3) column = clamp(column + Math.sign(far) * Math.max(1, Math.round(Math.abs(far) * 6 * dt)), COLUMNS >> 1, NX - 1 - (COLUMNS >> 1));
      }
      draw();
      dirty = false;
      const text = `${speed === 2 ? Math.floor(clock * 5) : steps} ${border} ${p} ${cut > 0.6}`;
      if (text !== said) { said = text; post({ type: "stats", steps, border, p, cut: cut > 0.6 }); }
      if (speed || want !== p || cut < 1 || cool > 0 || ahead > 0 || traffic > 0.01 || stale !== (swap ? 0 : 1)) go();
    }
    // If a picture takes too long, the next ones have fewer pixels.
    function govern(dt) {
      if (dt > 0.2) return;
      pace.sum += dt; pace.n++;
      if (pace.n < 45) return;
      if (pace.sum / pace.n > 0.027 && canvas.width > view.w) { sharp = Math.max(0.5, sharp * 0.8); fit(); }
      pace.sum = pace.n = 0;
    }
    function fit() {
      const k = Math.max(1, view.dpr * sharp);
      canvas.width = Math.max(2, Math.round(view.w * k)); canvas.height = Math.max(2, Math.round(view.h * k));
    }
    const next = self.requestAnimationFrame ? (f) => self.requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
    const go = () => { if (!running) { running = true; next(tick); } };

    pass(5);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); post({ type: "error", message: "the context is lost" }); });
    return (m) => {
      if (m.type === "size") {
        view = m; fit();
        const gw = Math.ceil(m.W / 4), gh = Math.ceil(m.H / 4);
        if (!glow) glow = [0, 1].map(() => texture(gw, gh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR));
      } else if (m.type === "tint") tint = m;
      else if (m.type === "parts") want = m.p;
      else if (m.type === "swap") { swap = m.on; if (swap && !speed) pass(2); }
      else if (m.type === "speed") { if (speed === 1 && swap) pass(2); speed = m.v; phase = 0; debt = 0; if (m.still) { hold = 0; cut = 1; ahead = m.ahead; } }
      else if (m.type === "cool") cool = 0.9;
      else if (m.type === "pointer") { pointer = m.at; if (!pointer) away = 0; }
      else if (m.type === "visible") { visible = m.on; last = 0; }
      go();
    };
  }
  // Long, thin scratches in the steel: noise that is blurred in one direction.
  function scratches() {
    const n = 256, a = new Float32Array(n * n), out = new Uint8Array(n * n);
    let seed = 7;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let y = 0; y < n; y++) {
      const line = Float32Array.from({ length: n }, rand), long = 18 + Math.floor(rand() * 60), shift = (rand() - 0.5) * 0.35;
      let s = 0;
      for (let k = 0; k < long; k++) s += line[k];
      for (let x = 0; x < n; x++) { a[y * n + x] = (s / long - 0.5) * Math.sqrt(long) * 0.9 + shift; s += line[(x + long) % n] - line[x]; }
    }
    for (let i = 0; i < n * n; i++) out[i] = 255 * clamp(0.5 + 0.42 * a[i], 0, 1);
    return out;
  }

  /* ================================================================ without a GPU, and for paper
     The same plate in JavaScript. There's one more column on each side, which is always cold. */
  const WIDE = NX + 2;
  class Model {
    constructor(p) { this.p = p; this.u = new Float32Array(WIDE * (NY + 2 * MOST)); this.v = this.u.slice(); this.begin(); }
    line(g, r, p = this.p) { return (g * (NY / p + 2) + r + 1) * WIDE + 1; }
    begin() {
      const rows = NY / this.p;
      for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
        let t = 0;
        for (const [a, b, s, w] of WARM) t += w * Math.exp(-((x + 0.5 - a) ** 2 + (y + 0.5 - b) ** 2) / (2 * s * s));
        this.u[this.line(Math.floor(y / rows), y % rows) + x] = Math.min(t, 1) * soft(Math.min(x + 0.5, y + 0.5, NX - x - 0.5, NY - y - 0.5) / 14);
      }
      this.renew();
    }
    renew() { for (let g = 0; g + 1 < this.p; g++) { const rows = NY / this.p; this.copy(this.u, this.line(g + 1, 0), this.line(g, rows)); this.copy(this.u, this.line(g, rows - 1), this.line(g + 1, -1)); } }
    copy(a, from, to) { a.copyWithin(to, from, from + NX); }
    step(swap, spot, heat, goal) {
      const { u, v, p } = this, rows = NY / p;
      for (let g = 0; g < p; g++) {
        for (let r = 0; r < rows; r++) { const a = this.line(g, r); for (let i = a, e = a + NX; i < e; i++) v[i] = 0.25 * (u[i - 1] + u[i + 1] + u[i - WIDE] + u[i + WIDE]); }
        if (heat) for (let r = Math.max(0, Math.floor(spot[1] - g * rows - 14)); r < Math.min(rows, spot[1] - g * rows + 14); r++) for (let x = Math.max(0, Math.floor(spot[0] - 14)), a = this.line(g, r); x < Math.min(NX, spot[0] + 14); x++) v[a + x] += Math.max(0, goal - v[a + x]) * heat * Math.exp(-SPOT * ((x + 0.5 - spot[0]) ** 2 + (g * rows + r + 0.5 - spot[1]) ** 2));
        for (const r of [-1, rows]) { const a = this.line(g, r); v.set(u.subarray(a, a + NX), a); }
      }
      this.u = v; this.v = u;
      if (swap) this.renew();
    }
    divide(n) {
      const old = this.u.slice(), p = this.p;
      this.u.fill(0);
      for (let y = 0; y < NY; y++) { const a = this.line(Math.floor((y * p) / NY), y % (NY / p), p); this.u.set(old.subarray(a, a + NX), this.line(Math.floor((y * n) / NY), y % (NY / n), n)); }
      this.p = n; this.renew();
    }
  }
  // The whole picture with a 2D canvas.
  function sketch(canvas, view, model, tint, s) {
    const g = canvas.getContext("2d"), k = canvas.width / view.W, q = plan(view, model.p, soft(s.cut)), rows = NY / model.p, map = s.map, { hues, bad } = tint, open = soft(s.cut);
    const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(255 * v)).join()},${a})`, shade = (t) => { const i = 4 * Math.round(255 * clamp(t, 0, 1)); return `rgb(${map[i]},${map[i + 1]},${map[i + 2]})`; };
    const round = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
    const image = (from, n) => {
      const c = document.createElement("canvas"); c.width = NX; c.height = n;
      const d = new ImageData(NX, n);
      for (let r = 0; r < n; r++) for (let x = 0, a = from + r * WIDE; x < NX; x++) { const i = 4 * Math.round(255 * clamp(model.u[a + x], 0, 1)), o = 4 * (r * NX + x); d.data[o] = map[i]; d.data[o + 1] = map[i + 1]; d.data[o + 2] = map[i + 2]; d.data[o + 3] = 255; }
      c.getContext("2d").putImageData(d, 0, 0);
      return c;
    };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(k, 0, 0, k, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    q.strips.forEach(([x, y, w, h], i) => {
      const c = [i ? 7 * open : 7, i ? 7 * open : 7, i < model.p - 1 ? 7 * open : 7, i < model.p - 1 ? 7 * open : 7];
      g.save(); round(x, y, w, h, c); g.clip(); g.drawImage(image(model.line(i, 0), rows), x, y, w, h); g.restore();
      if (open > 0.05) { g.lineWidth = 2.1; g.strokeStyle = css(hues[i], open); round(x - 3.1, y - 3.1, w + 6.2, h + 6.2, 9); g.stroke(); }
    });
    if (open < 0.6) return;
    const [x, , w] = q.strips[0];
    q.copies.forEach((c, i) => {
      for (const [y, me, from, row] of [[c.up, i, i + 1, model.line(i, rows)], [c.down, i + 1, i, model.line(i + 1, -1)]]) {
        g.drawImage(image(row, 1), x, y, w, c.h);
        g.lineWidth = 1.5; g.strokeStyle = css(s.swap ? hues[me] : bad); round(x - 0.8, y - 0.8, w + 1.6, c.h + 1.6, 2); g.stroke();
        g.fillStyle = css(hues[from], s.swap ? 1 : 0.3); for (const a of [x - 11.5, x + w + 5]) { round(a, y, 6.5, c.h, 1.8); g.fill(); }
      }
    });
    // the squares at the border
    const { x: lx, cell } = view.lens, first = s.column - (COLUMNS - 1) / 2, b = Math.min(s.border, model.p - 2), unit = w / NX, h = q.strips[0][3], list = lensRows(view.lens), top = q.strips[b][1] + h - NEAR * unit, low = q.strips[b + 1][1] + NEAR * unit, left = x + first * unit, right = left + COLUMNS * unit, y1 = list[list.length - 1][0] + cell;
    g.lineWidth = 1.5; g.strokeStyle = s.ink ? "#222" : "#fff"; round(left - 1, top - 1, right - left + 2, low - top + 2, 3); g.stroke();
    g.lineWidth = 1.1; g.strokeStyle = css(tint.line, 0.8); g.beginPath();
    for (const [a, e] of view.small ? [[[left, low + 2], [lx, view.lens.y - 4]], [[right, low + 2], [lx + COLUMNS * cell, view.lens.y - 4]]] : [[[right + 2, top - 1], [lx - 5, view.lens.y]], [[right + 2, low + 1], [lx - 5, y1]]]) { g.moveTo(...a); g.lineTo(...e); }
    g.stroke();
    for (const [y, side, r] of list) {
      const mine = side === 0 ? r < NEAR : r > 0, me = b + side, row = model.line(me, side === 0 ? (mine ? rows - NEAR + r : rows) : r - 1);
      for (let i = 0; i < COLUMNS; i++) {
        const X = lx + i * cell + 1, d = cell - 2;
        g.fillStyle = shade(model.u[row + clamp(first + i, 0, NX - 1)]); round(X, y + 1, d, d, 4); g.fill();
        if (s.ink && mine) { g.lineWidth = 0.6; g.strokeStyle = "rgba(0,0,0,.25)"; g.stroke(); }
        if (!mine) { g.lineWidth = 1.5; g.strokeStyle = css(s.swap ? hues[me] : bad); round(X - 0.8, y + 0.2, d + 1.6, d + 1.6, 4.8); g.stroke(); if (s.swap) for (const [r, c] of [[4.1, "#fff"], [2.9, css(hues[side === 0 ? b + 1 : b])]]) { g.fillStyle = c; g.beginPath(); g.arc(X + d - 7, y + 8, r, 0, 7); g.fill(); } }
      }
    }
    // The scale. (Not with a gradient of the canvas: Chromium prints it too pale.)
    const [bx, by, bw, bh] = view.bar;
    g.save(); round(bx, by, bw, bh, bh / 2); g.clip();
    for (let i = 0, n = Math.ceil(bw); i < n; i++) { g.fillStyle = shade(i / (n - 1)); g.fillRect(bx + i, by, 1.5, bh); }
    g.restore();
    if (s.torch) { g.lineWidth = 1.8; g.strokeStyle = "#fff"; g.beginPath(); g.arc(s.torch[0], s.torch[1], 13, 0, 7); g.stroke(); }
  }
  function plain(canvas, post) {
    const s = { cut: 1, swap: true, column: 96, border: 0, map: ramp(HEAT), torch: null };
    let model = new Model(2), view = null, tint = null, speed = 0, visible = false, running = false, pointer = null, path = 0, last = 0, steps = 0, debt = 0, said = "", ahead = 0;
    const go = () => { if (!running) { running = true; requestAnimationFrame(tick); } };
    function run(n, dt) {
      const q = plan(view, model.p, 1), goal = pointer || (path += dt, wander(view, q, path, s.swap)), spot = under(q, ...goal);
      s.torch = goal; s.border = nearest(q, goal[1]);
      if (Math.abs(spot[0] - s.column) > 3) s.column = clamp(Math.round(mix(s.column, spot[0], 0.1)), COLUMNS >> 1, NX - 1 - (COLUMNS >> 1));
      for (let i = 0; i < n; i++) model.step(s.swap, spot, (pointer ? 1 : 0.72) * (1 - Math.exp(-11 / (n / dt))), pointer ? 1.1 : 0.98);
      steps += n;
    }
    function tick(now) {
      running = false;
      if (!visible || !view || !tint) { last = 0; return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      if (ahead > 0) { for (let i = 0; i < 40 && ahead > 0; i++, ahead -= 8) run(8, 8 / RATE); }
      else if (speed === 2) { debt = Math.min(18, debt + dt * RATE); const n = Math.floor(debt); debt -= n; if (n) run(n, dt); }
      else if (speed === 1) { debt += dt / SLOW; if (debt >= 1) { debt = 0; run(1, 0.05); } }
      if (!speed) s.torch = null;
      sketch(canvas, view, model, tint, s);
      const text = `${speed === 2 ? Math.floor(now / 200) : steps} ${s.border} ${model.p}`;
      if (text !== said) { said = text; post({ type: "stats", steps, border: s.border, p: model.p, cut: true }); }
      if (speed || ahead > 0) go();
    }
    return (m) => {
      if (m.type === "size") { view = m; canvas.width = Math.max(2, Math.round(m.w * m.dpr)); canvas.height = Math.max(2, Math.round(m.h * m.dpr)); }
      else if (m.type === "tint") tint = m;
      else if (m.type === "parts") { if (m.p !== model.p) model.divide(m.p); }
      else if (m.type === "swap") { s.swap = m.on; if (m.on) model.renew(); }
      else if (m.type === "speed") { speed = m.v; debt = 0; if (m.still) ahead = m.ahead; }
      else if (m.type === "cool") { model.u.fill(0); }
      else if (m.type === "pointer") pointer = m.at;
      else if (m.type === "visible") { visible = m.on; last = 0; }
      go();
    };
  }
  // One moment on white paper, all at once.
  function paper(canvas, view, tint, p) {
    const model = new Model(p), q = plan(view, p, 1), s = { cut: 1, swap: true, column: 96, border: 0, map: ramp(INK), torch: null, ink: true };
    for (let i = 0; i < 900; i++) model.step(true, under(q, ...wander(view, q, 1 + i / RATE, true)), 0.012, 0.98);
    canvas.width = Math.round(view.w * view.dpr); canvas.height = Math.round(view.h * view.dpr);
    s.border = Math.floor((p - 1) / 2);
    sketch(canvas, view, model, tint, s);
  }
  if (typeof document !== "undefined") { window.TiraPlate = { plain, paper }; return; }

  const post = (m) => self.postMessage(m);
  let handle = null;
  self.onmessage = ({ data: m }) => {
    try { if (m.type === "init") handle = engine(m.canvas, post); else if (handle) handle(m); } catch (e) { handle = null; post({ type: "error", message: String((e && e.message) || e) }); }
  };
})();
