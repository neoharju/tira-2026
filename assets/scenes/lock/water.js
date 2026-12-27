/* The water. It lies in a plan of the canal, seen from straight above:
     ripples  made once: small waves in a loop without a seam, and the net of light that they throw on the walls and on the ground
     plan     r: stone and gates, g: how deep a hull presses into the water, b: how a moving leaf of a gate pushes the water, a: what stops the light
     waves    the height and the speed of the surface. The hulls and the gates make the waves, and walls send them back
     light    the light of the lamps in the locks, on its way through the water. It passes an open gate, and a hull stands in its way */
"use strict";
const FIELD = { w: 33, h: 6.6, nx: 720, ny: 144, x0: [-19.5, SECOND - 16.5], y0: -3.3 }, LOOP = 7, LAYERS = 32, TILE = 256;
const LAMPS = [[0, [0]], [1, [SECOND - LONG / 2, SECOND + LONG / 2]]].map(([, mids]) => mids.flatMap((m) => [-2.35, 0, 2.35].flatMap((d) => [1, -1].map((s) => [m + d, s * (INNER - 0.02), 1, 0]))));

/* ------------------------------------------------------------------ ripples */
const RIPPLES = (() => { const r = random(41), out = []; let sum = 0; for (let i = 0; i < 44; i++) { let m, n, l; do { const a = r() * 6.2832, q = 2 + 13 * r() ** 1.5; m = Math.round(Math.cos(a) * q); n = Math.round(Math.sin(a) * q); l = Math.hypot(m, n); } while (l < 1.9 || out.some((o) => o[0] === m && o[1] === n)); const A = (0.5 + r()) * l ** -0.42, turns = Math.max(1, Math.round(1.05 * Math.sqrt(l))); sum += (A * A) / 2; out.push([m, n, A, r() * 6.2832, turns]); } return out.map(([m, n, A, p, k]) => ({ m, n, A: A / Math.sqrt(sum), p, k })); })();
const SLOPE_FS = `${HEAD}in vec2 vUV; out vec4 o; uniform vec4 uW[44];
void main() { vec4 s = vec4(0.); for (int i = 0; i < 44; i++) { vec4 w = uW[i]; float x = 6.2831853 * dot(w.xy, vUV) + w.z, l = length(w.xy); s.xy += w.xy / l * w.w * cos(x); s.z += w.w * sin(x) / l; } o = s; }`;
const NET_VS = `${HEAD}uniform sampler2D uT; out vec2 vP; void main() { vP = mix(vec2(-.15), vec2(1.15), vec2(float(gl_VertexID >> 1), float(gl_InstanceID + (gl_VertexID & 1))) / 200.); vec2 s = textureLod(uT, vP, 0.).xy; gl_Position = vec4((vP + s * .0155) * 2. - 1., 0., 1.); }`;
const NET_FS = `${HEAD}in vec2 vP; out vec4 o; void main() { vec2 a = dFdx(vP) * ${TILE}., b = dFdy(vP) * ${TILE}.; o = vec4(min(abs(a.x * b.y - a.y * b.x), 6.)); }`;
const PACKED_FS = `${HEAD}uniform sampler2D uT, uC; in vec2 vUV; out vec4 o; void main() { vec4 s = texture(uT, vUV); o = vec4(s.xy * .16 + .5, texture(uC, vUV).r * .25, s.z * .5 + .5); }`;
function ripples() {
  const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, TILE, TILE, LAYERS);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); const an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const s = target("slopes", TILE, TILE, { wrap: true }), c = target("net", TILE, TILE, { format: "R16F", wrap: true });
  for (let l = 0; l < LAYERS; l++) {
    const W = RIPPLES.flatMap((w) => [w.m, w.n, (w.p - (6.2832 * w.k * l) / LAYERS) % 6.2832, w.A]); gl.disable(gl.BLEND); into(s); use(program("slope", FULL_VS, SLOPE_FS), { uW: W }); full();
    into(c); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("net", NET_VS, NET_FS), { uT: s }); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * 201, 200); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, l); gl.viewport(0, 0, TILE, TILE); use(program("packed", FULL_VS, PACKED_FS), { uT: s, uC: c }); full();
  }
  gl.deleteFramebuffer(fbo); drop(s); drop(c); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return { tex, kind: gl.TEXTURE_2D_ARRAY };
}

/* ------------------------------------------------------------------ the plan */
const FIELD_GLSL = `uniform vec4 uField; vec2 plan(vec2 p) { return (p - uField.xy) / uField.zw; }`;
const PLAN_FS = `${HEAD}${FIELD_GLSL}${BREADTH}${HULL_GLSL}
uniform vec4 uLeaf[6], uPush[6], uHull[6]; uniform float uCell; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = uField.xy + vUV * uField.zw; float wall = smoothstep(-.5, .5, (abs(p.y) - breadth(p.x)) / uCell), gate = 0., push = 0., draft = 0., inside = 0.;
  for (int i = 0; i < 6; i++) {
    vec2 a = uLeaf[i].xy, d = uLeaf[i].zw - a, v = p - a; float l = length(d); if (l < .1) continue; d /= l; float u = dot(v, d), w = dot(v, vec2(-d.y, d.x)), q = length(vec2(max(max(-u, u - l), 0.), max(abs(w) - .085, 0.)));
    gate = max(gate, 1. - smoothstep(0., uCell, q)); push += uPush[i].x * max(u, 0.) * sign(w) * exp(-pow(max(abs(w) - .1, 0.) / .22, 2.)) * smoothstep(-.05, .1, u) * smoothstep(l + .15, l - .05, u);
  }
  for (int i = 0; i < 6; i++) { vec4 h = uHull[i]; vec2 v = p - h.xy, q = vec2(v.x * h.z + v.y * h.w, -v.x * h.w + v.y * h.z); float s = q.x / ${HULL.toFixed(2)} + .5; if (h.z == 0. && h.w == 0. || s < 0. || s > 1.) continue; float e = hullWide(s) - abs(q.y); e = min(e, s * ${HULL.toFixed(2)}); draft = max(draft, smoothstep(0., .34, e)); inside = max(inside, smoothstep(-.02, .05, e)); }
  o = vec4(max(wall, gate), draft, push, max(wall, inside * .62));
}`;
/* The waves. A hull presses the water down where it swims, so when it moves, its waves come by themselves, and stone and steel send them back. On real water long waves run faster than
   short ones: w² = G k tanh(k · depth). That's why the wake of a boat opens into a fan of soft crests. The kernel for this law was computed once for 13 x 13 cells. It splits into four pairs
   of filters, one along x and one along y. Each row holds the weights of the four filters at the distance 0, 1 … 6. A filter never looks through a wall or a gate, there it goes on with the last value.
   bend: a small extra pull that keeps the very shortest waves from growing by themselves. */
const SWELL = 62, FILTERS = [[0.910915, -0.057472, 0.011966, 0.02733], [0.153016, 0.312955, -0.013102, -0.024683], [-0.14264, 0.144148, 0.02402, 0.061573], [0.022916, -0.029593, 0.045219, -0.010031], [-0.013899, 0.026047, 0.045786, -0.02111], [0.004847, -0.005331, 0.006548, 0.001745], [-0.005693, 0.014685, 0.079138, -0.00704]];
const ALONG_FS = `${HEAD}uniform sampler2D uOld, uPlan; uniform float uDraft; uniform vec4 uF[7]; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); int m = textureSize(uOld, 0).x - 1; float c = texelFetch(uOld, q, 0).x + texelFetch(uPlan, q, 0).g * uDraft; vec4 sum = uF[0] * c;
  for (int s = -1; s < 2; s += 2) { float last = c, open = 1.; for (int i = 1; i < 7; i++) { ivec2 e = ivec2(clamp(q.x + s * i, 0, m), q.y); vec4 k = texelFetch(uPlan, e, 0); open *= step(k.r, .5); last = mix(last, texelFetch(uOld, e, 0).x + k.g * uDraft, open); sum += uF[i] * last; } }
  o = sum;
}`;
const WAVES_FS = `${HEAD}${NOISE}${FIELD_GLSL}
uniform sampler2D uOld, uPlan, uAlong; uniform float uDt, uPull, uLoss, uThick, uDraft, uNow; uniform vec4 uStir[2], uF[7]; in vec2 vUV; out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), m = textureSize(uOld, 0) - 1; vec4 c = texelFetch(uOld, q, 0), k = texelFetch(uPlan, q, 0); float own = c.x + k.g * uDraft, n = 0., near = 0., speed = 0., bend = 0.;
  for (int i = 0; i < 4; i++) { ivec2 e = clamp(q + ivec2(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0), ivec2(0), m); vec4 b = texelFetch(uOld, e, 0), l = texelFetch(uPlan, e, 0); if (l.r > .5) speed += c.y; else { float h = b.x + l.g * uDraft; speed += b.y; n += 1.; near += h; bend += own - h; } }
  if (k.r > .5) { o = vec4(n > 0. ? near / n : c.x * .96, 0., 0., 1.); return; }
  vec4 mid = texelFetch(uAlong, q, 0), sum = uF[0] * mid; for (int s = -1; s < 2; s += 2) { vec4 last = mid; float open = 1.; for (int i = 1; i < 7; i++) { ivec2 e = ivec2(q.x, clamp(q.y + s * i, 0, m.y)); open *= step(texelFetch(uPlan, e, 0).r, .5); last = mix(last, texelFetch(uAlong, e, 0), open); sum += uF[i] * last; } }
  float pull = dot(sum, vec4(1., -1., -1., 1.)) + .00442 * own + .02 * bend; vec2 p = uField.xy + vUV * uField.zw; float v = c.y + uDt * (-uPull * pull + uThick * (speed - 4. * c.y) - uLoss * c.y - 1.1 * own + k.b * 5.);
  for (int i = 0; i < 2; i++) { vec4 s = uStir[i]; if (s.z > 0.) v += uDt * s.z * step(s.x, p.x) * step(p.x, s.y) * 5.5 * (noise(p * 2.1 + uNow * vec2(1.1, .7)) + noise(p * 4.3 - uNow * vec2(.9, 1.4)) - 1.); }
  float edge = smoothstep(0., .05, min(vUV.x, 1. - vUV.x)); v *= mix(.86, 1., edge); o = vec4(clamp(c.x + uDt * v, -.7, .7), clamp(v, -6., 6.), 0., 1.);
}`;
/* The light of each lamp gets weaker with the way through the water, and the red goes first, so white light becomes turquoise and then blue */
const LIGHT_FS = `${HEAD}${FIELD_GLSL}
uniform sampler2D uPlan; uniform vec4 uLamp[12], uLeaf[6]; uniform vec3 uTake; in vec2 vUV; out vec4 o;
/* How much of the lamp at p + d a leaf of a gate hides, seen from p. The lamp has a size, so the border of the shadow gets wider with the distance. */
float hides(vec2 p, vec2 d, vec4 g) {
  vec2 e = g.zw - g.xy; float l = length(e); if (l < .1) return 0.; vec2 u = e / l, a = g.xy - u * .35, w = a - p; float x = d.x * u.y - d.y * u.x; if (abs(x) < 1e-4) return 0.;
  float s = (w.x * u.y - w.y * u.x) / x, at = (w.x * d.y - w.y * d.x) / x, soft = clamp(.10 * s / max(1. - s, .02), .015, .8); return s > 0. && s < 1. ? smoothstep(-soft, soft, l + .42 - at) * smoothstep(-soft, soft, at) : 0.;
}
void main() {
  vec2 p = uField.xy + vUV * uField.zw; vec3 sum = vec3(0.);
  for (int i = 0; i < 12; i++) {
    vec4 l = uLamp[i]; if (l.z <= 0.) continue; vec2 d = l.xy - p; float r = length(d); if (r > 9.) continue; float open = 1.;
    for (int k = 0; k < 11; k++) { float s = (float(k) + .5) / 11.; vec2 q = p + d * s * .985; float wide = .03 + .10 * min(r * s, r * (1. - s)); open *= 1. - textureLod(uPlan, plan(q), log2(1. + wide * 22.)).a * min(1., r / 11. * 3.2); }
    for (int k = 0; k < 6; k++) open *= 1. - hides(p, d, uLeaf[k]);
    float w = sqrt(r * r + .16); sum += l.z * open * exp(-uTake * w) / (w * w + .42);
  }
  o = vec4(sum, dot(sum, vec3(.2, .5, .3)));
}`;

/* ------------------------------------------------------------------ one step of the water */
const Water = {
  waves: null, place: -1, left: 0, uv: null,
  field(k) { return [FIELD.x0[k], FIELD.y0, FIELD.w, FIELD.h]; },
  start() { this.waves = null; this.place = -1; this.left = 0; },
  leaves(s) { const g0 = this.place ? 2 : 0, out = [], push = []; for (let i = 0; i < 3; i++) for (const side of [1, -1]) { const n = g0 + i; if (n > (this.place ? 4 : 1)) { out.push([0, 0, 0, 0]); push.push([0, 0, 0, 0]); continue; } const a = mix(CLOSED, Math.PI / 2, s.gates[n]), x = GATES[n], y = side * (INNER + 0.1); out.push([x, y, x + Math.sin(a) * LEAF, y - side * Math.cos(a) * LEAF]); push.push([this.spin ? this.spin[n] * side : 0, 0, 0, 0]); } return [out, push]; },
  /* The plan and the light for the state s. before: the state a moment ago, for the speed of the gates */
  lay(s, place, before, dt) {
    this.place = place; this.uv = this.field(place); this.spin = before && dt > 0 ? s.gates.map((g, n) => clamp(((g - before.gates[n]) / dt) * (Math.PI / 2 - CLOSED), -2, 2)) : null;
    const plan = target("plan", FIELD.nx, FIELD.ny, { format: "RGBA8", mips: true }), planF = target("planF", FIELD.nx, FIELD.ny, { near: true }), [leaf, push] = this.leaves(s), hull = s.boats.filter((b) => Math.abs(b.x - this.uv[0] - FIELD.w / 2) < FIELD.w / 2 + 3).slice(0, 6).map((b) => [b.x, b.y, Math.cos(b.turn), Math.sin(b.turn)]); while (hull.length < 6) hull.push([0, 0, 0, 0]);
    const set = { uField: this.uv, uLeaf: vec4s(leaf), uPush: vec4s(push), uHull: vec4s(hull), uCell: FIELD.w / FIELD.nx }; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); if (Same.as("plan", plan, planF, set)) return;
    into(planF); use(program("plan", FULL_VS, PLAN_FS), set); full(); into(plan); use(program("plan", FULL_VS, PLAN_FS), set); full(); smaller(plan);
    const light = target("light2d", FIELD.nx / 2, FIELD.ny / 2, { mips: true }), lamps = LAMPS[place].slice(); while (lamps.length < 12) lamps.push([0, 0, 0, 0]);
    into(light); use(program("light", FULL_VS, LIGHT_FS), { uField: this.uv, uPlan: plan, uLamp: vec4s(lamps), uLeaf: vec4s(leaf), uTake: TAKE }); full(); smaller(light); this.light = light; this.plan = plan;
  },
  /* Flat water, with every hull already in its place */
  flat() { const p = (this.waves = pair("waves", FIELD.nx, FIELD.ny, { format: "RG16F" })); into(p.a); use(program("flat", FULL_VS, `${HEAD}uniform sampler2D uPlan; uniform float uDraft; out vec4 o; void main() { o = vec4(-texelFetch(uPlan, ivec2(gl_FragCoord.xy), 0).g * uDraft, 0., 0., 1.); }`), { uPlan: target("planF", FIELD.nx, FIELD.ny, { near: true }), uDraft: PRESS }); full(); },
  /* dt seconds in steps of 1/60. calm: 0 for free waves, 1 when they have to come to rest */
  run(dt, s, calm, now) {
    if (!this.waves) this.flat(); this.left = Math.min(this.left + dt * 60, 6); const n = Math.floor(this.left + 0.01), h = 1 / 60, cell = FIELD.w / FIELD.nx; this.left = Math.max(0, this.left - n);
    const stir = this.place ? [[GATES[2], GATES[3], s.stir[1], 0], [GATES[3], GATES[4], s.stir[2], 0]] : [[GATES[0], GATES[1], s.stir[0], 0], [0, 0, 0, 0]], plan = target("planF", FIELD.nx, FIELD.ny, { near: true }), along = target("along", FIELD.nx, FIELD.ny, { near: true }), set = { uField: this.uv, uPlan: plan, uDraft: PRESS, uF: vec4s(FILTERS) }; gl.disable(gl.BLEND);
    for (let i = 0; i < n; i++) { into(along); use(program("along", FULL_VS, ALONG_FS), { ...set, uOld: this.waves.a }); full(); into(this.waves.b); use(program("waves", FULL_VS, WAVES_FS), { ...set, uOld: this.waves.a, uAlong: along, uDt: h, uPull: SWELL / cell, uLoss: mix(0.30, 5, calm), uThick: 4.5, uNow: now + i * h, uStir: vec4s(stir) }); full(); this.waves.swap(); }
  },
};
const PRESS = 0.085, TAKE = [1.05, 0.155, 0.095];
