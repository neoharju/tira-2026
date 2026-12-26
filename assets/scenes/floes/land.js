/* The snow field and its rivers. Nothing in it moves, so it's made once for each size:
     1. how far every place is from the open water     2. the relief of the snow     3. what we see of it in the light of a low moon
   We look down from high above and a little from the south: a point at the height z is seen z * LEAN units further up. So every width in the picture is exact, and only banks on the far side show their walls.
   The third part is made of several pictures with small shifts, one for each frame, so edges and shadows get soft in the first half second. */
"use strict";
/* The noise of base.js takes floor(p) and fract(p). If a pixel lies exactly on the border of a cell, the two can disagree, and then a thin line goes through the picture. p - floor(p) can't do that */
const GRAIN = NOISE.replace("f = fract(p)", "f = p - i");
/* This noise has cells like a chessboard, and in snow one can see them as dark squares. Two of them, turned against each other, have no cells any more */
const SOFT = `float soft(vec2 p) { float s = (noise(mat2(.86, .51, -.51, .86) * p) + noise(mat2(.34, -.94, .94, .34) * p + 17.3) - 1.) * 1.44; return .5 + .5 * s / sqrt(1. + .52 * s * s); }
`;
const LEAN = 0.5, HIGH = 40, EDGE = 48;                    // HIGH: nothing is higher than this. EDGE: the maps reach so far beyond the picture
const MOONLIGHT = V.unit([-0.70, -0.52, 0.47]);            // to the moon: from the upper left, about 28 degrees above the ground. y goes down, as in the plan
const LOOKS = 10, MOON = [0.258, 0.385, 0.525], SKY = [0.0118, 0.0245, 0.0480];

/* Every place of the plan has its place in the maps */
const PLACE = `uniform vec4 uArea; uniform vec2 uPlan;     // uArea: the corner and the size of the maps, in units of the plan. uPlan: the size of the picture
vec2 onMap(vec2 p) { vec2 q = (p - uArea.xy) / uArea.zw; return vec2(q.x, 1. - q.y); }
vec2 fromMap(vec2 uv) { return uArea.xy + vec2(uv.x, 1. - uv.y) * uArea.zw; }
vec2 inPlan(vec2 uv) { return vec2(uv.x, 1. - uv.y) * uPlan; }
`;
const DISC_VS = `${HEAD}${PLACE}layout(location=0) in vec3 aDisc; uniform float uReach; out vec2 vD; flat out float vR;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vD = q * (aDisc.z + uReach); vR = aDisc.z; gl_Position = vec4(onMap(aDisc.xy + vD) * 2. - 1., 0., 1.); }`;
const DISC_FS = `${HEAD}in vec2 vD; flat in float vR; out vec4 o; void main() { o = vec4(length(vD) - vR); }`;
/* The banks get round where two rivers meet */
const ROUND_FS = `${HEAD}uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUV; out vec4 o;
void main() { float s = 0., w = 0.; for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) / 9.); s += texture(uTex, vUV + uStep * float(i)).r * g; w += g; } o = vec4(s / w); }`;

/* The relief: r the height above the water, g the distance to the open water, b the tone of the snow, a how much of it is ice */
const RELIEF = `${HEAD}${GRAIN}${SOFT}${PLACE}uniform sampler2D uFar; uniform vec3 uGate[7]; uniform float uTop; in vec2 vUV; out vec4 o;
void main() {
  vec2 p = fromMap(vUV); float d = texture(uFar, vUV).r, g = 1e3; for (int i = 0; i < 7; i++) g = min(g, length((p - uGate[i].xy) * vec2(.55, 1.)));
  /* The water eats bays into the banks, but never on the way of a floe, and not next to a gate */
  float calm = smoothstep(16., 62., g) * mix(.22, 1., smoothstep(uTop - 20., uTop + 70., p.y)), bay = 17. * pow(soft(p / 71. + 7.), 1.8) + 8. * pow(soft(p / 27. + 31.), 1.6) + 2.4 * soft(p / 9.5) + .9 * soft(p / 3.4); d -= bay * calm;
  float shelf = 1.6 + (11. * smoothstep(.52, .86, soft(p / 47. + 3.)) + 2.6 * soft(p / 10. + 13.)) * calm, wall = 11. + 10. * soft(p / 58. + 19.), high = 15. + 7. * soft(p / 66. + 5.), t = d - shelf;
  float bank = high * (1. - exp(-pow(max(t, 0.) / wall, 1.25))), on = smoothstep(12., 95., t);
  /* Soft hollows, and long low waves across the wind, which comes from the upper left like the moonlight. Nothing here has a sharp crest, because it would look like a crack */
  vec2 q = mat2(.80, -.60, .60, .80) * p, warp = vec2(soft(p / 210.), soft(p / 210. + 9.)); float hollow = (soft(p / 255. + warp * .8) - .5) * 58. + (soft(p / 118. + warp + 4.) - .5) * 17.;
  float drift = (soft(vec2(q.x / 52., q.y / 170.) + warp * 1.3) - .5) * 8.5 + (soft(vec2(q.x / 23., q.y / 84.) + warp * 2.) - .5) * 2.4, ripple = (soft(vec2(q.x / 5.4, q.y / 21.) + warp * 6.) - .5) * .55 * smoothstep(.25, .75, soft(q / 71. + 21.));
  float h = bank + on * (hollow + drift + ripple) + smoothstep(0., 16., t) * ((soft(p / 15.) - .5) * .9 + (soft(p / 5.2) - .5) * .26 + (soft(p / 1.8) - .5) * .13);
  float ice = smoothstep(-.3, .3, d) * (1. - smoothstep(-.9, .9, t)); float low = bank * .6, more = h - low; h = low + .5 * (more + sqrt(more * more + 110. * on)); h += smoothstep(-.4, .5, d) * 1.0 + ice * soft(p / 7.) * .5; h = h < 25. ? h : 25. + 13. * (1. - exp(-(h - 25.) / 13.));
  o = vec4(h, d, .5 * fbm(p / 34. + 2.) + .5 * soft(p / 3.3), ice);
}`;

/* What we see. uShift: the shift of this picture, in pixels. o: light and how much of the pixel is water. n: the slope, the height, and whether the moon shines there */
const SIGHT = `${HEAD}${GRAIN}${SOFT}${PLACE}uniform sampler2D uRelief, uFar; uniform vec2 uShift, uSize; uniform vec3 uMoonDir, uMoon, uSky; uniform float uTurn, uUnit; in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 n;
float high(vec2 p) { return textureLod(uRelief, onMap(p), 0.).r; }
void main() {
  vec2 at = inPlan(vUV + uShift / uSize), p = at; float z = 0., last = ${HIGH.toFixed(1)}, a = hash1(gl_FragCoord.xy + uTurn * 17.);
  for (int i = 1; i <= 20; i++) { float t = ${HIGH.toFixed(1)} * (1. - float(i) / 20.); vec2 q = at + vec2(0., ${LEAN.toFixed(2)} * t); if (high(q) >= t) { float a = t, b = last; for (int k = 0; k < 5; k++) { float m = .5 * (a + b); if (high(at + vec2(0., ${LEAN.toFixed(2)} * m)) >= m) a = m; else b = m; } z = a; break; } last = t; }
  p = at + vec2(0., ${LEAN.toFixed(2)} * z); vec4 r = textureLod(uRelief, onMap(p), 0.); float water = r.g < 0. ? 1. : 0., e = max(.8, .75 * uUnit); vec3 N = normalize(vec3(vec2(high(p - vec2(e, 0.)) - high(p + vec2(e, 0.)), high(p - vec2(0., e)) - high(p + vec2(0., e))) / (2. * e), 1.));
  /* the shadow: how far something on the way to the moon reaches over the ray */
  float lit = 1., tan_ = uMoonDir.z / length(uMoonDir.xy); vec2 to = normalize(uMoonDir.xy); for (int i = 0; i < 20; i++) { float t = 1.4 + 100. * pow((float(i) + a) / 20., 1.7), over = high(p + to * t) - z - t * tan_; lit = min(lit, 1. - over / (.8 + .16 * t)); } lit = clamp(lit, 0., 1.);
  /* Thin clouds: the moonlight is a little weaker in some places. It's never weak on the rivers */
  float near = exp(-pow(max(texture(uFar, onMap(p)).r - 6., 0.) / 74., 1.35)), cloud = mix(mix(.50, .86, near), 1.12, smoothstep(.28, .72, soft(p / 290. + 3.7))); lit *= cloud; if (water > .5) { o = vec4(0., 0., 0., 1.); n = vec4(0., 0., 0., lit); return; }
  float wide = textureLod(uRelief, onMap(p), 5.).r - z, mid = textureLod(uRelief, onMap(p), 3.2).r - z, open = 1. / (1. + .085 * max(wide, 0.) + .10 * max(mid, 0.));
  float ndl = dot(N, uMoonDir), sun = max((ndl + .06) / 1.06, 0.); vec3 snow = vec3(.84, .89, .95) * (.88 + .24 * r.b);
  /* light goes a little way into the snow and comes out blue */
  vec3 c = snow * (uMoon * sun * lit + uMoon * vec3(.12, .38, .95) * .085 * smoothstep(-.6, .5, ndl) * (.25 + .75 * lit) + uSky * open * (.42 + .40 * N.z));
  /* the rim of ice: thin and glassy over black water, white where it has broken, and full of frost next to the snow */
  float ice = r.a; if (ice > .002) { float frost = smoothstep(.38, .74, soft(p / 6.) * .6 + soft(p / 2.1) * .4), edge = exp(-abs(r.g - .4) / .6) * smoothstep(.25, .7, soft(p / 19. + 60.)); vec3 glass = vec3(.012, .030, .054) + uMoon * vec3(.24, .31, .36) * (.25 + .75 * lit) * (.10 + .9 * frost) + vec3(.70, .84, .96) * uMoon * edge * (.35 + .65 * lit); c = mix(c, glass, ice * .94); }
  c *= mix(vec3(.105, .185, .285), vec3(1.), near); o = vec4(c, 0.);      // the moonlight falls on the rivers and gets lost further away
  n = vec4(N.xy, z, lit);
}`;

/* The banks on their way: uBank0 and uBank1 say how far every place is from the old and from the new bank, and in between the bank is where the mean of both is 0.
   So snow grows into a brook that gets narrower, and water goes into the snow when it gets wider */
const MOVE = `${HEAD}${PLACE}uniform sampler2D uWas, uWasN, uNew, uNewN, uBank0, uBank1; uniform float uE, uK; uniform vec3 uMoon; in vec2 vUV; layout(location=0) out vec4 o; layout(location=1) out vec4 n;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uWas, q, 0), b = texelFetch(uNew, q, 0), an = texelFetch(uWasN, q, 0), bn = texelFetch(uNewN, q, 0); vec2 at = onMap(inPlan(vUV)); float to = texture(uBank1, at).r, d = mix(texture(uBank0, at).r, to, uE), wet = smoothstep(.8, -.8, d), k = uK * smoothstep(9., 20., to);      // the rim of the new bank must not shine through before the water is there
  vec3 A = a.rgb / max(1. - a.a, .02), B = b.rgb / max(1. - b.a, .02); bool was = a.a < .9, new = b.a < .9; vec3 snow = new ? (was ? mix(A, B, k) : B) : was ? A : vec3(0.);
  float line = .8 * smoothstep(0., .14, uE) * exp(-d * d / 1.4), end = smoothstep(.72, 1., uE);      // a thin clean line of ice while they move, and at the end the rough rim of the new land
  o = mix(vec4(mix(snow, vec3(.55, .70, .82) * uMoon, line) * (1. - wet), wet), b, end); n = mix(new ? mix(an, bn, was ? k : 1.) : an, bn, end);
}`;
const COPY = `${HEAD}uniform sampler2D uA, uB; layout(location=0) out vec4 o; layout(location=1) out vec4 n; void main() { ivec2 q = ivec2(gl_FragCoord.xy); o = texelFetch(uA, q, 0); n = texelFetch(uB, q, 0); }`;

const Land = {
  key: "", n: 0, row: 0, rows: 1, area: null, uni: null, seen: "", strip: null,
  go: null, e: 1,                                          // go: how many seconds the banks have been on their way to new numbers, or null. e: how much of the way they have made
  /* The maps for this plan and this size of the canvas */
  lay(P, nums) {
    const w = Math.min(2560, G.w), h = Math.round((w * G.h) / G.w), key = `${P.w}|${P.h}|${w}|${h}|${nums}`; if (key === this.key) return false; this.key = key; this.n = this.row = 0; this.w = w; this.h = h; const change = !!this.shown && this.seen === this.size(P);      // change: only the numbers are new
    const A = (this.area = [-EDGE, -EDGE, P.w + 2 * EDGE, P.h + 2 * EDGE]), U = (this.uni = { uArea: Object.assign(A.slice(), { vec4: true }), uPlan: [P.w, P.h] });
    const discs = rivers(P, nums).flatMap((q) => q.filter((_, i) => i % 2 === 0 || i === q.length - 1)), D = new Float32Array(discs.flat()), v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, D, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 1);
    const cell = 3, fw = A[2] / cell, fh = A[3] / cell, f = target("far", fw, fh), g = target("farB", fw, fh); gl.disable(gl.DEPTH_TEST);
    into(f); gl.clearColor(140, 140, 140, 140); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MIN); gl.blendFunc(gl.ONE, gl.ONE); use(program("disc", DISC_VS, DISC_FS), { ...U, uReach: 140 }); gl.bindVertexArray(v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, discs.length); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.deleteBuffer(b); gl.deleteVertexArray(v);
    const p = program("round", FULL_VS, ROUND_FS); into(g); use(p, { uTex: f, uStep: [1 / f.w, 0] }); full(); into(f); use(p, { uTex: g, uStep: [0, 1 / f.h] }); full(); this.far = f;
    const rw = Math.round((w * A[2]) / P.w), rh = Math.round((h * A[3]) / P.h), r = (this.relief = target("relief", rw, rh, { mips: true })); into(r); use(program("relief", FULL_VS, RELIEF), { ...U, uFar: f, uTop: P.gates[0].y, uGate: P.gates.flatMap((q) => [q.x, q.y, q.level]) }); full(); smaller(r);
    /* where the banks are now, and where they have to go */
    const S = [0, 1, 2].map((i) => target(`bank${i}`, A[2] / 1.5, A[3] / 1.5, { format: "R16F" })); if (!this.banks || this.banks.some((x) => !S.includes(x))) this.banks = S; let [old, now, free_] = this.banks;
    if (change && this.go !== null) { into(free_); use(program("between", FULL_VS, `${HEAD}uniform sampler2D uA, uB; uniform float uE; in vec2 vUV; out vec4 o; void main() { o = vec4(mix(texture(uA, vUV).r, texture(uB, vUV).r, uE)); }`), { uA: old, uB: now, uE: this.e }); full(); [old, now, free_] = [free_, old, now]; } else [old, now] = [now, old];
    into(now); use(program("bank", FULL_VS, `${HEAD}uniform sampler2D uTex; in vec2 vUV; out vec4 o; void main() { o = vec4(textureLod(uTex, vUV, 0.).g); }`), { uTex: r }); full(); this.banks = [old, now, free_]; this.go = change && !G.calm ? 0 : null; this.e = this.go === null ? 1 : 0; return change;
  },
  /* The land gets better strip by strip, so that a weak chip has enough time for everything that moves. Only the very first picture is made at once. Returns true as long as it gets better */
  look(P, moving) {
    if (this.n >= LOOKS) return false; const t = (this.sight = target("sight", this.w, this.h, { count: 2 })), k = 1 / (this.n + 1), j = HALTON[(this.n * 5) % 32], s = this.shown, all = !this.n && (!s || s.w !== t.w || s.h !== t.h || this.seen !== this.size(P) || G.calm);
    if (!this.row) this.rows = all ? 1 : Math.max(1, Math.ceil((t.w * t.h) / (!this.n ? 5.2e5 : G.ms > 0 && G.ms < 4 ? 1e6 : moving ? 7e4 * G.q * G.q : 2.6e5))); const y0 = Math.floor((t.h * this.row) / this.rows), y1 = Math.floor((t.h * (this.row + 1)) / this.rows);
    into(t); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, t.w, y1 - y0); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, k); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    use(program("sight", FULL_VS, SIGHT), { ...this.uni, uRelief: this.relief, uFar: this.far, uShift: this.n ? j : [0, 0], uSize: [this.w, this.h], uTurn: this.n, uUnit: P.w / this.w, uMoonDir: MOONLIGHT, uMoon: MOON, uSky: SKY }); full(); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    this.strip = [y0, y1]; if (++this.row >= this.rows) { this.row = 0; this.n++; } return this.n < LOOKS;
  },
  size(P) { return `${P.w}|${P.h}|${this.w}|${this.h}`; },
  /* The land that we see. When the numbers change, the banks move to their new places in about half a second */
  follow(P, dt) {
    const s = this.sight; let part = this.strip; this.strip = null; if (this.seen !== this.size(P)) { this.seen = this.size(P); this.go = null; this.e = 1; part = [0, s.h]; }
    if (this.go !== null) {
      if (!this.n) return; this.go += dt; this.e = smooth(0, 0.42, this.go);      // they wait until the new land has been drawn once
      if (this.e < 1) { const a = this.shown, b = target(a.name === "shownA" ? "shownB" : "shownA", s.w, s.h, { count: 2 }); into(b); use(program("move", FULL_VS, MOVE), { ...this.uni, uWas: a, uWasN: { tex: a.all[1] }, uNew: s, uNewN: { tex: s.all[1] }, uBank0: this.banks[0], uBank1: this.banks[1], uE: this.e, uK: 1 - Math.exp(-dt / 0.10), uMoon: MOON }); full(); this.shown = b; return; }
      this.go = null; part = [0, s.h]; const other = targets.get(this.shown.name === "shownA" ? "shownB" : "shownA"); if (other) drop(other);
    }
    if (!part) return; const t = (this.shown = target(this.shown ? this.shown.name : "shownA", s.w, s.h, { count: 2 })); into(t); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, part[0], t.w, part[1] - part[0]); use(program("copy", FULL_VS, COPY), { uA: s, uB: { tex: s.all[1] } }); full(); gl.disable(gl.SCISSOR_TEST);
  },
};
