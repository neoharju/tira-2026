/* The birds. One shader works out for all 3,000 of them where they are at the moment T, how they look and how their wings stand, and writes that into a buffer on the
   GPU. Then the birds, their shadows and their mirror images are one draw call each. The processor only says what time it is. */
"use strict";
const SIZE = 0.098;      // the length of a flying bird, from its bill to its tail. Its wings are 1.6 times as wide

/* ------------------------------------------------------------------ the body
   A swan in two poses with the same points: in the air with a long neck and open wings, and on the water with its neck up and its wings on its back. The shader goes
   from one to the other. Along the body: x, z, half width, half height */
const IN_AIR = [[-0.52, 0.010, 0.012, 0.006], [-0.44, 0.012, 0.050, 0.018], [-0.32, 0.004, 0.064, 0.046], [-0.16, 0.000, 0.088, 0.074], [0.00, 0.004, 0.080, 0.070], [0.11, 0.012, 0.050, 0.046], [0.19, 0.016, 0.027, 0.027], [0.30, 0.018, 0.021, 0.021], [0.39, 0.022, 0.024, 0.024], [0.435, 0.022, 0.027, 0.025], [0.47, 0.016, 0.014, 0.013], [0.52, 0.010, 0.006, 0.005]];
const ON_WATER = [[-0.40, 0.110, 0.012, 0.010], [-0.33, 0.092, 0.072, 0.030], [-0.22, 0.072, 0.120, 0.066], [-0.06, 0.060, 0.150, 0.088], [0.10, 0.062, 0.128, 0.084], [0.20, 0.090, 0.070, 0.066], [0.245, 0.150, 0.036, 0.036], [0.225, 0.250, 0.027, 0.027], [0.235, 0.335, 0.027, 0.028], [0.275, 0.372, 0.031, 0.029], [0.325, 0.360, 0.016, 0.015], [0.385, 0.338, 0.007, 0.006]];
/* The wing from the body to its tip: how far out, and its front and back edge */
const WING = [[0.00, 0.075, -0.205], [0.22, 0.120, -0.180], [0.42, 0.140, -0.160], [0.60, 0.100, -0.165], [0.78, 0.030, -0.175], [0.92, -0.045, -0.170], [1.00, -0.115, -0.155]], SPAN = 0.80, WRIST = 0.42;
const between = (L, t) => { const x = clamp(t) * (L.length - 1), i = Math.min(L.length - 2, Math.floor(x)), f = x - i, a = L[Math.max(0, i - 1)], b = L[i], c = L[i + 1], d = L[Math.min(L.length - 1, i + 2)]; return b.map((_, k) => b[k] + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k])))); };
function swan(rings, sides, spans, chords) {
  const A = [], N = [], S = [], M = [], I = [], ring = (L, t, w) => { const p = between(L, t), a = between(L, Math.max(0, t - 0.02)), b = between(L, Math.min(1, t + 0.02)), d = V.unit([b[0] - a[0], 0, b[1] - a[1]]), up = [-d[2], 0, d[0]], c = Math.cos(w), s = Math.sin(w), W = Math.max(p[2], 0.003), H = Math.max(p[3], 0.003), n = V.unit([up[0] * s / H, c / W, up[2] * s / H]); return [[p[0] + up[0] * s * H, c * W, p[1] + up[2] * s * H], n]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const t = i / (rings - 1), w = (j / sides) * 2 * Math.PI, [p, n] = ring(IN_AIR, t, w), [q, m] = ring(ON_WATER, t, w); A.push(...p, 0); N.push(...n, t); S.push(...q, 0); M.push(...m, 0); }
  for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + ((j + 1) % sides); I.push(a, b, a + sides, b, b + sides, a + sides); }
  for (const side of [-1, 1]) for (let i = 0; i < spans; i++) for (let j = 0; j < chords; j++) {      // the last number of the points: how far out on which wing, of the normals: from the front to the back edge
    const f = i / (spans - 1), c = j / (chords - 1), [, front, back] = between(WING, wingAt(f)), x = mix(front, back, c), arch = 0.030 * Math.sin(Math.PI * Math.min(1, c * 1.25)) * (1 - f * 0.7); A.push(x, side * (0.045 + f * SPAN), 0.045 + arch, side * Math.max(f, 1e-3)); N.push(0, 0, 1, 2 + c);
    S.push(0.10 - 0.44 * f - 0.05 * c, side * (0.118 - 0.080 * f - 0.045 * c * (1 - f)), 0.120 + 0.030 * c - 0.02 * f, 0); M.push(...V.unit([0.1, side * 0.55, 1]), 0);
    if (i && j) { const at = A.length / 4 - 1; I.push(at, at - 1, at - chords, at - 1, at - chords - 1, at - chords); }
  }
  return { A: new Float32Array(A), N: new Float32Array(N), S: new Float32Array(S), M: new Float32Array(M), I: new Uint16Array(I) };
}
/* WING has its points at uneven distances. This finds the place between them */
function wingAt(f) { let i = 0; while (i < WING.length - 2 && WING[i + 1][0] < f) i++; return (i + (f - WING[i][0]) / (WING[i + 1][0] - WING[i][0])) / (WING.length - 1); }
/* birds: a buffer with three times four numbers for each bird */
function flockMesh(m, birds) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); [m.A, m.N, m.S, m.M].forEach((d, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); });
  gl.bindBuffer(gl.ARRAY_BUFFER, birds); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(4 + i); gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 48, 16 * i); gl.vertexAttribDivisor(4 + i, 1); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, draw(n) { gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, m.I.length, gl.UNSIGNED_SHORT, 0, n); } };
}

/* ------------------------------------------------------------- where they are */
const WAY_GLSL = `
uniform highp sampler2D uWays;
float soft(float x) { x = sat(x); return x * x * x * (x * (6. * x - 15.) + 10.); }
float pace(float u) { u = sat(u); return .35 * u + .65 * u * u * (3. - 2. * u); }
vec4 wayPart(int way, int i) { return texelFetch(uWays, ivec2(i, way), 0); }
vec2 onWay(vec4 a, vec4 b, float s) { float q = 1. - s; return a.xy * q * q * q + a.zw * 3. * q * q * s + b.xy * 3. * q * s * s + b.zw * s * s * s; }
vec2 alongWay(vec4 a, vec4 b, float s) { float q = 1. - s; return (a.zw - a.xy) * q * q + 2. * (b.xy - a.zw) * q * s + (b.zw - b.xy) * s * s; }
float rise(float s) { return soft(s / .30) * (1. - soft((s - .66) / .34)); }
`;
/* The state of all birds. uLife is the table that life() in web.js has made, with 1,000 birds in each line */
const FLY_VS = `${HEAD}${WAY_GLSL}uniform highp sampler2D uLife; uniform float uT, uRound, uRounds, uSolo; out vec4 vA, vB, vC;
vec4 life(int row) { return texelFetch(uLife, ivec2(gl_VertexID % 1000, row * 3 + gl_VertexID / 1000), 0); }
float rnd(float k) { vec3 q = fract(vec3(float(gl_VertexID) * .1031 + k * 7.13, float(gl_VertexID) * .0973 + k * 3.71, k * 1.37)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 from, to, F, P, Q, M;
vec3 at(float u) {
  float s = pace(u), join = soft(s / .34), leave = soft((s - .66) / .34); vec2 t = normalize(alongWay(P, Q, s)), n = vec2(-t.y, t.x); float wave = .018 * sin(u * 9. + rnd(3.) * 6.3);
  return vec3(onWay(P, Q, s) + n * (F.z + wave) * join * (1. - leave) + (from.xy - P.xy) * (1. - join) + (to.xy - Q.zw) * leave, M.x * (.80 + .40 * rnd(4.)) * rise(s));
}
float turn(float a, float b, float k) { float d = mod(b - a + PI, 2. * PI) - PI; return a + d * k; }
float compass(vec2 d) { return atan(d.y, d.x); }
void main() {
  /* F: the flight that it has begun last, N: the next one. Rows of the table: 2k has the places before round k, and 2k + 1 has its flights */
  int k = int(uRound); F = vec4(-1e9, 0., 0., 1.); vec4 N = vec4(1e9, 0., 0., 1.); bool flew = false; if (k >= 0) { N = life(2 * k + 1); if (uT < N.x) k--; else N = float(k) < uRounds - 1.5 ? life(2 * k + 3) : vec4(1e9, 0., 0., 1.); if (k >= 0) { F = life(2 * k + 1); flew = true; } } else if (uRounds > .5) N = life(1);
  float size = (.93 + .14 * rnd(1.)) * (uSolo > .5 && gl_VertexID == 0 ? 0. : 1.), phase = uT * 6.2831853 * (3.0 + .7 * rnd(2.)) + rnd(5.) * 6.2831853, u = flew ? (uT - F.x) / F.w : 1.; int way = int(F.y + .5); P = wayPart(way, 0); Q = wayPart(way, 1); M = wayPart(way, 2);
  from = life(2 * max(k, 0)); to = flew ? life(2 * k + 2) : from;
  /* On the water: it has landed in the direction of its flight and turns to its place, and before the next flight it turns to its way */
  if (u >= 1.) {
    float head = to.z; if (flew) head = turn(compass(Q.zw - Q.xy), head, soft((uT - F.x - F.w) / .40)); vec4 a = wayPart(int(N.y + .5), 0); head = turn(head, compass(a.zw - a.xy), soft((uT - N.x + .42) / .40)); vA = vec4(to.xy, 0., head); vB = vec4(0.); vC = vec4(phase, size, 1., rnd(6.));
  } else {
    vec3 p = at(u), a = at(max(u - .03, 0.)), b = at(min(u + .03, 1.)), d = b - a, bend = b + a - 2. * p; float flat_ = max(length(d.xy), 1e-4);
    float open = soft(u / .055) * (1. - soft((u - .955) / .045)), beat = mix(.78, .50, soft(u / .25)); beat = mix(beat, .10, soft((u - .62) / .16)); beat = mix(beat, .62, soft((u - .84) / .08));
    float bank = clamp((d.x * bend.y - d.y * bend.x) / flat_ * 26., -.7, .7); vA = vec4(p, compass(d.xy)); vB = vec4(bank, atan(d.z, flat_) * .7, open, beat); vC = vec4(phase, size, 1., rnd(6.));
  }
  gl_Position = vec4(0., 0., 0., 1.);
}`;

/* --------------------------------------------------------------- how they look */
const BIRD_POSE = `
layout(location=0) in vec4 aAir; layout(location=1) in vec4 aAirN; layout(location=2) in vec4 aSit; layout(location=3) in vec4 aSitN; layout(location=4) in vec4 bA; layout(location=5) in vec4 bB; layout(location=6) in vec4 bC; uniform float uSize;
/* The point p of a bird and its normal n in the world. A wing has two parts, and the outer one follows the inner one a little later */
void pose(out vec3 p, out vec3 n) {
  float open = bB.z, f = abs(aAir.w), side = sign(aAir.w); p = aAir.xyz; n = aAirN.xyz;
  if (f > 0.) {
    float in_ = .10 + bB.w * sin(bC.x), out_ = in_ - .06 + bB.w * .75 * sin(bC.x - 1.15), a = f < ${WRIST} ? in_ : mix(in_, out_, smoothstep(${WRIST}, .62, f)); float r = min(f, ${WRIST}) * ${SPAN}, q = max(f - ${WRIST}, 0.) * ${SPAN};
    p = vec3(p.x - .10 * q * max(out_ - in_, 0.), side * (.045 + r * cos(in_) + q * cos(out_)), p.z + r * sin(in_) + q * sin(out_)); n = vec3(0., -side * sin(a), cos(a));
  }
  p = mix(aSit.xyz, p, open); n = normalize(mix(aSitN.xyz, n, open)); p *= uSize * bC.y;
  float cp = cos(bB.y), sp = sin(bB.y), cb = cos(-bB.x), sb = sin(-bB.x), ch = cos(bA.w), sh = sin(bA.w); mat3 R = mat3(ch, sh, 0., -sh, ch, 0., 0., 0., 1.) * mat3(cp, 0., sp, 0., 1., 0., -sp, 0., cp) * mat3(1., 0., 0., 0., cb, sb, 0., -sb, cb); p = R * p + bA.xyz; n = R * n;
}
`;
const PLUMAGE = `
uniform vec3 uMoon;
/* White feathers in the light of the moon. A wing also lets some light through */
vec3 feathers(vec3 N, vec3 V, float wing) { if (wing > 0. && dot(N, V) < 0.) N = -N; float nl = dot(N, uMoon), day = sat(nl * 1.02 + .10), through = wing * sat(-nl) * .40; return vec3(.93, .97, 1.) * (vec3(1.24, 1.38, 1.50) * (day + through) + vec3(.085, .150, .255) * (.55 + .45 * N.z)); }
`;
const BIRD_VS = `${HEAD}${BIRD_POSE}uniform mat4 uVP; out vec3 vN, vP; out vec2 vWhat; flat out float vLight; void main() { vec3 p, n; pose(p, n); vN = n; vP = p; vWhat = vec2(abs(aAir.w), aAirN.w); vLight = bC.z * mix(.80, 1.06, bB.z); gl_Position = uVP * vec4(p, 1.); }`;
const BIRD_FS = `${HEAD}${PLUMAGE}in vec3 vN, vP; in vec2 vWhat; flat in float vLight; out vec4 o; uniform vec3 uEye; uniform float uFine;
void main() {
  bool wing = vWhat.x > 0.; vec3 V = normalize(uEye - vP), c = feathers(normalize(vN), V, wing ? 1. : 0.);
  if (uFine > .5) {
    if (wing) {
      float f = vWhat.x, b = vWhat.y - 2., n = f * 21., g = abs(fract(n) - .5) * 2.; if (f > .80 && b > .30 && g > 1.15 - (f - .80) * 2.2 * b) discard;
      c *= 1. - .16 * smoothstep(.72, 1., g) * smoothstep(.25, .6, b) - .10 * smoothstep(.52, .50, b) * smoothstep(.40, .44, b);
    } else if (vWhat.y > .905) c *= vec3(.16, .17, .19);
  }
  o = vec4(c * vLight, 1.);
}`;
/* What the still water shows: the same birds upside down, much darker. seen: only on the open water */
const MIRROR_VS = `${HEAD}${BIRD_POSE}uniform mat4 uVP; uniform vec3 uEye; out vec2 vGround; out float vHigh; void main() { vec3 p, n; pose(p, n); p.z = -p.z; gl_Position = uVP * vec4(p, 1.); vHigh = -p.z; vGround = uEye.xy + (p.xy - uEye.xy) * uEye.z / (uEye.z - p.z); }`;
const MIRROR_FS = `${HEAD}${ON_LAND}in vec2 vGround; in float vHigh; out vec4 o; uniform sampler2D uShore; void main() { float s = texture(uShore, landAt(vGround)).r; o = vec4(vec3(.050, .072, .100) * smoothstep(-.03, -.07, s) * exp(-vHigh * 1.2), 0.); }`;
/* The shadow on the land: soft, and softer the higher the bird is */
const SHADOW_VS = `${HEAD}layout(location=4) in vec4 bA; layout(location=5) in vec4 bB; layout(location=6) in vec4 bC; uniform mat4 uVP; uniform vec3 uMoon; uniform float uSize; out vec2 vQ; out vec2 vP; flat out float vDark;
void main() { vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; float z = bA.z, r = uSize * bC.y * (.62 + z * .9), ch = cos(bA.w), sh = sin(bA.w); vec2 c = bA.xy - uMoon.xy / uMoon.z * z * .55, q = vec2(vQ.x * .75, vQ.y) * r; vP = c + vec2(ch * q.x - sh * q.y, sh * q.x + ch * q.y); vDark = step(.004, z) * .80 / (1. + z * 1.7); gl_Position = uVP * vec4(vP, .03, 1.); }`;
const SHADOW_FS = `${HEAD}${ON_LAND}in vec2 vQ; in vec2 vP; flat in float vDark; out vec4 o; uniform sampler2D uShore; void main() { float a = exp(-dot(vQ, vQ) * 2.6) * vDark * smoothstep(-.02, .02, texture(uShore, landAt(vP)).r); o = vec4(0., 0., 0., a); }`;

/* The fine line that the single bird leaves in the air: as thin on the screen everywhere, brighter where it has just been, and with dashes for a bored flight */
const LINE_VS = `${HEAD}${WAY_GLSL}uniform mat4 uVP; uniform vec4 uLine[16]; uniform vec2 uView; uniform float uThick; out float vS; out float vSide; out float vU; flat out vec4 vLine;
vec3 at(vec4 a, vec4 b, vec4 m, float u) { float s = pace(u); return vec3(onWay(a, b, s), m.x * rise(s)); }
void main() {
  vec4 l = uLine[gl_InstanceID]; int way = int(l.x + .5); vec4 a = wayPart(way, 0), b = wayPart(way, 1), m = wayPart(way, 2); float u = float(gl_VertexID >> 1) / 95. * l.y, side = float(gl_VertexID & 1) * 2. - 1.; vec4 p = uVP * vec4(at(a, b, m, u), 1.), q = uVP * vec4(at(a, b, m, min(u + .01, 1.)), 1.), r = uVP * vec4(at(a, b, m, max(u - .01, 0.)), 1.);
  vec2 d = normalize((q.xy / q.w - r.xy / r.w) * uView + 1e-5), n = vec2(-d.y, d.x); vS = pace(u) * m.y; vU = u; vSide = side * (uThick * 4. + 1.); vLine = l; gl_Position = vec4(p.xy + n * side * (uThick * 4. + 1.) / uView * 2. * p.w, p.z, p.w);
}`;
const LINE_FS = `${HEAD}in float vS; in float vSide; in float vU; flat in vec4 vLine; out vec4 o; uniform float uThick;
void main() {
  float d = abs(vSide), a = sat(uThick + .5 - d), glow = exp(-d * d / (uThick * uThick * 5.)) * .22, dash = 1.; if (vLine.w > .5) dash = smoothstep(.052, .070, abs(fract(vS / .26) - .5) * .26);
  float new_ = mix(.50, 1., vU) * (1. - .85 * smoothstep(vLine.y - .075, vLine.y - .02, vU) * step(vLine.y, .999)); o = vec4(vec3(.62, .82, 1.) * (a + glow) * dash * vLine.z * new_, 0.);
}`;

/* The rings on the water where the single bird has landed or started. uRings: x, y, how old they are in seconds, how strong */
const RING_VS = `${HEAD}uniform mat4 uVP; uniform vec4 uRings[6]; out vec2 vQ; flat out vec2 vAge; void main() { vec4 r = uRings[gl_InstanceID]; vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * .75; vAge = r.zw; gl_Position = uVP * vec4(r.xy + vQ, 0., 1.); }`;
const RING_FS = `${HEAD}in vec2 vQ; flat in vec2 vAge; out vec4 o; void main() {
  float d = length(vQ), t = vAge.x, front = .06 + .30 * t, w = .020 + .016 * t, s = 0.; for (int i = 0; i < 3; i++) { float e = (d - front + float(i) * (.050 + .030 * t)) / w; s += exp(-e * e) * (1. - .3 * float(i)); }
  float side = .45 + .55 * dot(vQ / max(d, 1e-3), vec2(-.62, .68)); o = vec4(vec3(.110, .175, .250) * s * smoothstep(.02, .06, d) * vAge.y * exp(-t * 1.25) * (1. - smoothstep(.5, .74, d)) * side, 0.);
}`;

/* ------------------------------------------------------- the birds on the GPU */
const Flock = {
  now: null, rows: 0, tex: null,
  start() {      // in build(): after a lost context everything is made again
    this.now = null; this.rows = 0; this.tex = null; this.all = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.all); gl.bufferData(gl.ARRAY_BUFFER, 48 * BIRDS, gl.DYNAMIC_COPY); this.one = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.one); gl.bufferData(gl.ARRAY_BUFFER, 48, gl.DYNAMIC_DRAW);
    this.back = gl.createTransformFeedback(); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.back); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, this.all); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
    this.many = flockMesh(swan(10, 6, 8, 3), this.all); this.single = flockMesh(swan(46, 18, 64, 14), this.one);
  },
  /* The table of the lives goes to the GPU once for each episode, and again after a click */
  load(ep, first) {
    if (this.now === ep) return; this.now = ep; if (ep.rows > this.rows) { if (this.tex) gl.deleteTexture(this.tex); this.rows = Math.max(ep.rows, 25); this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 1000, 3 * this.rows); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1000, 3 * ep.rows, gl.RGBA, gl.FLOAT, ep.data);
  },
  /* Where are all of them at the moment T? solo: bird 0 is drawn on its own */
  run({ ep, t }, solo) {
    this.load(ep); let k = -1; ep.list.forEach((q, i) => { if (t >= q.t0) k = i; });
    use(program("fly", FLY_VS, `${HEAD}out vec4 o; void main() { o = vec4(0.); }`, { varyings: ["vA", "vB", "vC"] }), { uLife: { tex: this.tex }, uWays: { tex: ways }, uT: t, uRound: k, uRounds: ep.list.length, uSolo: solo ? 1 : 0 });
    gl.bindVertexArray(none); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.back); gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, BIRDS); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
  },
  put(h) { gl.bindBuffer(gl.ARRAY_BUFFER, this.one); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(h)); },
};
/* The single bird: the same flight as in the shader, but it's so large that one sees every beat. h: from look(T) */
const turnTo = (a, b, k) => a + (((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI) * k, headOf = (w, s) => { const d = along(WAYS[w].P, s); return Math.atan2(d[1], d[0]); };
function single({ w, u, next, wait, big, t }) {
  const size = mix(1, 3.1, big), [fx, fy, fh] = placeOf(5, 0), home = w === JUMP, phase = t * 2 * Math.PI * mix(3.3, 2.5, big); if (u >= 1) { const head = home ? fh : turnTo(headOf(w, 1), next == null ? headOf(w, 1) : headOf(next, 0), soft(wait)); return [home ? fx : WAYS[w].P[3][0], home ? fy : WAYS[w].P[3][1], 0, head, 0, 0, 0, 0, phase, size, 1, 0]; }
  const at = (v) => { const p = airAt(w, v), k = home ? soft((pace(v) - 0.58) / 0.42) : 0; return [p[0] + k * (fx - LAKES[5].x), p[1] + k * (fy - LAKES[5].y), p[2]]; }, p = at(u), a = at(Math.max(u - 0.02, 0)), b = at(Math.min(u + 0.02, 1)), d = V.sub(b, a), bend = V.sub(V.add(a, b), V.mul(p, 2)), flat = Math.max(Math.hypot(d[0], d[1]), 1e-4);
  let head = Math.atan2(d[1], d[0]); if (home) head = turnTo(head, fh, soft((u - 0.9) / 0.1)); const open = soft(u / 0.07) * (1 - soft((u - 0.955) / 0.045)), beat = mix(mix(mix(0.80, 0.52, soft(u / 0.25)), 0.10, soft((u - 0.66) / 0.14)), 0.60, soft((u - 0.86) / 0.07));
  return [...p, head, clamp(((d[0] * bend[1] - d[1] * bend[0]) / flat) * 55, -0.7, 0.7), Math.atan2(d[2], flat) * 0.7, open, beat, phase, size, 1, 0];
}
