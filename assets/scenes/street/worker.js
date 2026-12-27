/* A hash table as a street with ten parking places. table.js is the table, drive.js moves the cars, story.js says what is where at each moment of each step,
   car.js has the shape of the car, look.js the light, and this file draws. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./table.js" + VERSION, "./drive.js" + VERSION, "./car.js" + VERSION, "./look.js" + VERSION, "./story.js" + VERSION);
const UP = Math.PI / 4, FAR_AWAY = 54, MIDDLE = 0.5, LAST = script.acts.length - 1, OUT = 0.16, MELT = 0.36;
let ground = null, wall = null, haze = null, bare = null, paintTex = null, depth = null, shot = null, veil = null, now = null, moment = 0, step = 0, jump = false;

/* ------------------------------------------------------------------------------------------------ colours */
/* The colour of a place is its hash value: ten hues in even steps from blue (0) over cyan and green to lemon (9), and the lightness rises evenly too */
const RAMP = ["#5b9dfb", "#10b3f5", "#01c5c4", "#17d29c", "#4fd885", "#6fdd7a", "#88e272", "#a4e66b", "#c6e75e", "#eee453"].map(linear), colourOf = (p) => RAMP[p];

/* ----------------------------------------------------------------------------------- what is painted on the ground */
const fine = (t) => { gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 4); };
function paintGround() {
  const w = 4096, h = 1040, c = new OffscreenCanvas(w, h), x = c.getContext("2d"), sx = w / (2 * PAINT.x), sy = h / (PAINT.y1 - PAINT.y0), X = (m) => (m + PAINT.x) * sx, Y = (m) => (PAINT.y1 - m) * sy; x.fillStyle = "#000"; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "lighter";
  x.fillStyle = "#f00"; for (let k = 0; k <= PLACES; k++) x.fillRect(X((k - PLACES / 2) * PITCH - 0.055), Y(5.25), 0.11 * sx, 5.25 * sy);
  /* one arrow for the direction of the street */
  { const a = -11.0, m = LANE + 0.02; x.beginPath(); x.moveTo(X(a), Y(m + 0.13)); x.lineTo(X(a + 2.3), Y(m + 0.13)); x.lineTo(X(a + 2.3), Y(m + 0.52)); x.lineTo(X(a + 3.9), Y(m)); x.lineTo(X(a + 2.3), Y(m - 0.52)); x.lineTo(X(a + 2.3), Y(m - 0.13)); x.lineTo(X(a), Y(m - 0.13)); x.fill(); }
  /* the numbers. Each one leans a little towards the middle, so it stands upright for us */
  x.fillStyle = "#0f0"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = "700 200px Geist, system-ui, sans-serif"; const tall = 1.72, cap = 142, k = (tall * sy) / cap, flat = (k * sx) / sy * Math.sin(UP);
  for (let p = 0; p < PLACES; p++) { x.save(); x.translate(X(spotX(p)), Y(-1.52)); x.transform(1, 0, -((spotX(p) * Math.cos(UP)) / FAR_AWAY) * (sx / sy), 1, 0, 0); x.scale(flat, k); x.fillText(String(p), 0, cap / 2); x.restore(); }
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 12, gl.RGBA8, w, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); fine(t); return t;
}

/* ------------------------------------------------------------------------------------------------- camera */
/* px: pixels for one metre at the middle of the places. Ten places need 25 m of width, and the way from the lane to the wall 11.4 m of height, as we see it */
function camera(w, h, jitter = [0, 0]) {
  const px = Math.min(G.W / 25.2, G.H / 11.4), at = [0, MIDDLE, 0], eye =V.add(at, V.mul([0, -Math.cos(UP), Math.sin(UP)], FAR_AWAY)); return lens({ eye, at, wide: G.W / (2 * px * FAR_AWAY), high: G.H / (2 * px * FAR_AWAY), near: 26, far: 96, jitter, w, h });
}

/* ------------------------------------------------------------------------------------------------ at rest */
/* While something moves, base.js draws, and it finds the share G.q of the resolution that this machine can do. As soon as everything stands still, this small loop takes over:
   it draws in full resolution, collects 24 pictures and stops. base.js doesn't measure these pictures, because they take longer and say nothing about the motion.
   The light under the pointer (story.js calls it soft) is drawn here too, so the picture stays sharp when the pointer moves over it */
const Rest = {
  on: false, wait: 0, raf: 0, last: 0, get q() { return this.on ? 1 : G.q; },
  begin() { if (!this.on && !this.wait) this.wait = setTimeout(() => { this.wait = 0; this.on = true; Kit.moved(); this.go(); }, 100); },
  go() { if (this.on && !this.raf) { this.last = 0; this.raf = requestAnimationFrame((ms) => this.draw(ms)); } },
  end() { clearTimeout(this.wait); cancelAnimationFrame(this.raf); this.on = false; this.wait = this.raf = 0; Kit.moved(); },
  draw(ms) { this.raf = 0; if (!this.on || gl.isContextLost()) return; if (G.full()) { this.raf = requestAnimationFrame((t) => this.draw(t)); return; } moment += this.last ? Math.min(0.1, (ms - this.last) / 1000) : 1 / 60; this.last = ms; const S = state(); if (!S.still) { if (!S.soft) { this.end(); G.wake(); return; } Kit.moved(); } const more = picture(S); G.sent(); if (more || !S.still) this.raf = requestAnimationFrame((t) => this.draw(t)); },
};
const state = () => (now = story(step, moment, jump));

/* ---------------------------------------------------------------------------------------------- one picture */
const f4 = (n) => Object.assign(new Float32Array(4 * n), { vec4: true });
function carSet(cars) {
  const A = f4(MAX), B = f4(MAX), C = f4(MAX), D = f4(MAX), E = f4(MAX), P = f4(MAX);
  cars.forEach((c, i) => { const n = Math.cos(c.h), s = Math.sin(c.h); A.set([c.x, c.y, n, s], 4 * i); B.set([c.pitch || 0, c.roll || 0, 0, c.steer || 0], 4 * i); C.set([...colourOf(c.key % PLACES), c.spin || 0], 4 * i); D.set([c.tail, c.brake || 0, c.head, c.back || 0], 4 * i);
    let left = 0, right = 0; for (const o of cars) { if (o === c) continue; const dx = o.x - c.x, dy = o.y - c.y, side = -dx * s + dy * n, along = dx * n + dy * s, k = smooth(3.4, 2.2, Math.abs(side)) * smooth(4.2, 1.0, Math.abs(along)); if (side > 0) left = Math.max(left, k); else right = Math.max(right, k); } E.set([left, right, 1, ((Math.abs(c.v || 0) / RADIUS / (2 * Math.PI)) * 10) / 60], 4 * i);
    const t = Type.get(String(c.key), { size: 30, weight: 700, scale: 1 }); P.set([t.u0, t.v0, t.u1, t.v1], 4 * i); });
  return { uCarA: A, uCarB: B, uCarC: C, uCarD: D, uCarE: E, uPlate: P };
}
/* The light that searches hangs high over the lane. It's moved a little to the middle, so its beam stands upright in the picture */
const lampAt = (x) => { const y = -8.2, z = 18, far = FAR_AWAY + ((y - MIDDLE) * Math.cos(UP) - z * Math.sin(UP)); return [(x * far) / FAR_AWAY, y, z]; }, AIM = 1.30;
/* The lamps with shadows: the light that searches, and the cars whose lamps are brightest */
function spotSet(S) {
  const A = f4(4), B = f4(4), C = f4(4), M = f4(16), list = []; if (S.search && S.search.level > 0.003) list.push({ search: S.search });
  S.cars.filter((c) => c.head > 0.21).sort((a, b) => b.head - a.head).slice(0, 4 - list.length).forEach((c) => list.push({ car: c }));
  const m = list.map((l, i) => {
    let v; if (l.car) { const c = l.car, n = Math.cos(c.h), s = Math.sin(c.h), e = [c.x + 3.44 * n, c.y + 3.44 * s, 0.64]; v = lens({ eye: e, at: [e[0] + n, e[1] + s, e[2] - 0.12], wide: 1.05, high: 0.62, near: 0.22, far: 26, w: 1, h: 1 }); A.set([...e, 1], 4 * i); B.set([n, s, (c.head - 0.2) * 6.5, 0.05], 4 * i); C.set([0.60, 0.82, 1, 0], 4 * i); }
    else { const q = l.search, e = lampAt(q.x); v = lens({ eye: e, at: [q.x, AIM, 0], wide: 0.10, high: 0.25, near: 9, far: 27, w: 1, h: 1 }); A.set([...e, 2], 4 * i); B.set([q.x, AIM, q.level * mix(2.8, q.found ? 2.1 : 3.8, q.done), 0.010], 4 * i); C.set([...q.tint, mix(0.080, 0.17, q.done)], 4 * i); }
    M.set(v.m, 16 * i); return v.m;
  });
  return { list, m, set: { uSpotA: A, uSpotB: B, uSpotC: C, uSpotM: M } };
}
/* The part of the light map and of the picture that a lamp can reach: a car shines about 15 m far and 45 degrees to both sides */
const boxOf = (Q, w, h) => { const X = Q.map((q) => q[0]), Y = Q.map((q) => q[1]), a = Math.max(0, Math.floor(Math.min(...X) * w) - 2), b = Math.max(0, Math.floor(Math.min(...Y) * h) - 2); return [a, b, Math.max(0, Math.min(w, Math.ceil(Math.max(...X) * w) + 2) - a), Math.max(0, Math.min(h, Math.ceil(Math.max(...Y) * h) + 2) - b)]; };
const reach = (c) => { const n = Math.cos(c.h), s = Math.sin(c.h), x = c.x + 3.3 * n, y = c.y + 3.3 * s; return [[0, 0.8], [0, -0.8], [6, 7], [6, -7], [15, 13], [15, -13]].map(([a, b]) => [x + a * n - b * s, Math.min(WALL, y + a * s + b * n)]); };
const onPlan = (l, t) => boxOf((l.car ? [...reach(l.car), ...reach(l.car).map(([x, y]) => [x, y >= WALL - 0.01 ? WALL + PLAN.z : y])] : [[l.search.x - 1.5, AIM - 5], [l.search.x + 1.5, WALL]]).map(([x, y]) => [x / (2 * PLAN.x) + 0.5, (y - PLAN.y0) / PLAN_H]), t.w, t.h);
const onScreen = (l, cam, t) => boxOf((l.car ? reach(l.car).flatMap(([x, y]) => [[x, y, 0], [x, y, 1.15]]) : [[l.search.x - 1.7, AIM - 5, 0], [l.search.x + 1.7, WALL, 0], [l.search.x - 1, -7, 16], [l.search.x + 1, -7, 16]]).map((p) => { const [x, y] = cam.project(p); return [x / G.W, 1 - y / G.H]; }), t.w, t.h);
const coneSet = (cones) => { const A = f4(CONES), B = f4(CONES); cones.slice(0, CONES).forEach((c, i) => { A.set([spotX(c.place), 1.75, c.z || 0, c.tilt || 0], 4 * i); B.set([c.glow, c.seen ?? 1, 0, 0], 4 * i); }); return { uConeA: A, uConeB: B }; };
/* The parts of all cars. rough: the simple bodies, for the maps of depths and for the mirror */
const PARTS = [["hull", 0], ["cabin", 1], ["wheel", 2], ["pods", 3], ["inside", 4]];
function bodies(make, n, set, { rough = false, some = PARTS, cut = false } = {}) { if (!n) return; for (const [k, part] of some) { use(make(part, k), set); if (cut && k === "hull") gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); Car[rough && part < 3 ? `${k}2` : k].draw(gl.TRIANGLES, k === "wheel" ? 4 * n : n); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } }
const depthCopy = (w, h) => { if (depth && depth.w === w && depth.h === h) return depth; if (depth) { gl.deleteTexture(depth.tex); gl.deleteFramebuffer(depth.fbo); } const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); return (depth = { tex, fbo, w, h }); };
/* The part of the ground that never changes. It's drawn when the size of the picture is another one, and for each of the pictures that are collected at rest */
let stillKey = "";
function stillGround(w, h, cam) {
  const t = target("still", w, h, { near: true, count: 4, format: ["RGBA16F", "RGBA16F", "RGBA8", "RGBA8"] }), key = [w, h, ...cam.m].join(); if (key === stillKey) return t; stillKey = key;
  const digits = f4(10); for (let p = 0; p < PLACES; p++) digits.set([...colourOf(p), 0], 4 * p); into(t); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); use(program("still", FLAT_VS, STILL_FS), { ...cam.set, uGrain: target("grain", 1024, 1024), uWet: target("wet", 2048, 1024), uPaint: { tex: paintTex }, uDigit: digits }); ground.draw(); return t;
}
function picture(S) {
  const w = Math.round(G.w * Rest.q), h = Math.round(G.h * Rest.q), cam = camera(w, h, Kit.jitter), order = S.cars.slice(0, MAX).sort((a, b) => a.y - b.y), n = order.length, cones = S.cones.filter((c) => (c.seen ?? 1) > 0.01), many = Math.min(CONES, cones.length), cars = carSet(order), spots = spotSet(S), r = S.row, coneU = coneSet(cones); Type.ready();
  const mask = Kit.map("mask", 2048, 512), light = target("plan", 640, 360, { mips: true }), all = { ...cars, ...coneU, ...spots.set, uMask: { tex: mask.tex }, uTurn: (Kit.n * 0.618) % 1, uLight: light, uRed: [1.0, 0.030, 0.026], uType: { tex: Type.tex }, uFoot: Car.foot, uRow: vec4s([r ? [r.from, r.to, r.head, r.level] : [0, 0, 0, 0]]), uGoal: vec4s([r ? [spotX(r.last), r.end, 0, 0] : [0, 0, 0, 0]]) };
  const calmGround = stillGround(w, h, cam);
  /* what each lamp sees */
  gl.disable(gl.CULL_FACE); if (spots.m.length) { Kit.into(mask); gl.colorMask(false, false, false, false);
    spots.m.forEach((m, i) => { gl.viewport(512 * i, 0, 512, 512); bodies((part) => program(`depth${part}`, CAR_VS(part), `${HEAD}void main() {}`), n, { ...cars, uVP: m }, { rough: true, some: PARTS.slice(0, 3) }); if (many) { use(program("depthCone", CONE_VS, `${HEAD}void main() {}`), { ...coneU, uVP: m }); Car.cone.draw(gl.TRIANGLES, many); } }); gl.colorMask(true, true, true, true); Kit.done(); } gl.disable(gl.DEPTH_TEST);
  /* the light on the ground and on the wall, in the plan of the street */
  into(light); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.bindVertexArray(bare); const strips = (k) => k && gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.SRC_ALPHA); use(program("foot2", FOOT_VS, FOOT2_FS), all); strips(n); use(program("foot3", FOOT3_VS, FOOT3_FS), all); strips(many);
  gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); if (r) { use(program("planFlow", FULL_VS, PLANFLOW_FS), all); full(); }
  if (spots.list.length) { const p = program("plan", FULL_VS, PLAN_FS); use(p, all); gl.enable(gl.SCISSOR_TEST); spots.list.forEach((l, i) => { gl.scissor(...onPlan(l, light)); gl.uniform1i(p.u.uOne, i); full(); }); gl.disable(gl.SCISSOR_TEST); } gl.disable(gl.BLEND); smaller(light);
  /* the street in the mirror of the wet ground */
  const mirror = target("mirror", w / 2, h / 2, { depth: true }), flip = cam.m.slice(); for (let j = 0; j < 4; j++) flip[8 + j] = -flip[8 + j]; const below = { ...all, uVP: flip, uEye: [cam.eye[0], cam.eye[1], -cam.eye[2]], uMirror: 1 }, coneP = program("cone", CONE_VS, CONE_FS), wallP = program("wall", WALL_VS, WALL_FS);
  into(mirror); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); bodies((part, k) => program(`mirror-${k}`, CAR_VS(part), CAR_FS(part, 0, 1)), n, below, { rough: true }); if (many) { use(coneP, below); Car.cone.draw(gl.TRIANGLES, many); } use(wallP, below); wall.draw(); gl.disable(gl.DEPTH_TEST);
  const s1 = target("streakA", w / 4, h / 4), s2 = target("streakB", w / 4, h / 4), unit = cam.scale(FAR_AWAY) / 10; [[mirror, s2, 0, 0.24], [s2, s1, 0, 0.80], [s1, s2, 0.66, 0]].forEach(([from, to, x, y]) => { into(to); use(program("streak", FULL_VS, STREAK_FS), { uTex: from, uStep: [(x * unit) / G.W, (y * unit) / G.H] }); full(); });
  /* the picture */
  const set = { ...all, ...cam.set, uMirror: 0 }; Kit.begin(w, h); gl.depthFunc(gl.LEQUAL); bodies((part, k) => program(`car-${k}`, CAR_VS(part), CAR_FS(part, 0)), n, set, { cut: true }); if (many) { use(coneP, set); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); Car.cone.draw(gl.TRIANGLES, many); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); } use(wallP, set); wall.draw(); use(program("haze", FLAT_VS, HAZE_FS), set); haze.draw();
  const digits = f4(10); for (let p = 0; p < PLACES; p++) digits.set([...colourOf(p), S.digits[p]], 4 * p); const hit = S.search;
  use(program("ground", FLAT_VS, GROUND_FS), { ...set, uStillA: { tex: calmGround.all[0] }, uStillB: { tex: calmGround.all[1] }, uStillC: { tex: calmGround.all[2] }, uStillD: { tex: calmGround.all[3] }, uMirrorT: mirror, uStreak: s2, uSize: [w, h], uDigit: digits, uHit: vec4s([hit ? [hit.place, hit.done * hit.level, 0, 0] : [-1, 0, 0, 0]]), uHitC: hit && !hit.found ? [1, 0.090, 0.048] : [0.09, 0.86, 0.28] }); ground.draw(); Kit.open();
  /* the beams in the damp air */
  if (spots.list.length) {
    const deep = depthCopy(w, h); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, Kit.main.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, deep.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    const air = target("air", w / 2.6, h / 2.6), p = program("air", FULL_VS, AIR_FS); into(air); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(p, { ...set, uDepth: deep, uF: cam.f, uNearFar: [26, 96] }); gl.enable(gl.SCISSOR_TEST); spots.list.forEach((l, i) => { gl.scissor(...onScreen(l, cam, air)); gl.uniform1i(p.u.uOne, i); full(); }); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); const mist = target("mist", w / 2.6, h / 2.6); into(mist); use(program("calm", FULL_VS, CALM_FS), { uTex: air }); full();
    into(Kit.main); if (S.search && S.search.done > 0 && !S.search.found) { gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); gl.disable(gl.DEPTH_TEST); use(program("drain", FULL_VS, DRAIN_FS), { uTex: mist }); full(); gl.disable(gl.BLEND); } Kit.add(() => { use(program("copy", FULL_VS, COPY_FS), { uTex: mist, uAlpha: 0 }); full(); }, false);
  }
  const more = Kit.show({ glow: 0.11, over: 1.0, rim: 62, lift: 1 }); words(S, cam); return more;
}

/* ------------------------------------------------------------------------------------------------ letters */
const WHITE = [0.94, 0.975, 1], PALE = [0.50, 0.62, 0.76];
/* A number of two digits. The last one says where the car belongs, so it's brighter */
function number(T, key, x, y, size, { alpha = 1, color = WHITE, halo = 0.8 } = {}) { const o = { size, weight: 700, halo, alpha }, a = String(Math.floor(key / 10)), b = String(key % 10), wa = Type.get(a, o).width, wb = Type.get(b, o).width; T.push({ ...o, s: a, x: x - wb / 2, y, color: V.mix(color, V.mul(color, 0.55), 0.55) }, { ...o, s: b, x: x + wa / 2, y, color }); }
function words(S, cam) {
  const T = [], k = clamp(cam.scale(FAR_AWAY) / 48.8, 0.84, 1.25);
  for (const c of S.cars) { const [x, y] = cam.project([c.x + 0.80 * Math.cos(c.h), c.y + 0.80 * Math.sin(c.h), 1.45]); if (x > -40 && x < G.W + 40) number(T, c.key, x, y, 31 * k); }
  /* the light carries the number that it's looking for */
  if (S.search) { const q = S.search, e = lampAt(q.x), [x, y] = cam.project(V.mix([q.x, AIM, 0], e, 0.80)); number(T, q.key, x, Math.max(y, 24 * k + 6), 36 * k, { alpha: q.level, color: V.mix(WHITE, q.found ? G.c.ok : G.c.bad, q.done * 0.85) }); }
  Type.put(T);
}

/* ------------------------------------------------------------------------------------------ jumps and clicks */
/* After a jump the old picture melts into the new one, like in a film. If a light was looking for a car, it goes out first (OUT), and then the pictures melt (MELT). Both at once would mix red with blue, and that's purple */
const fading = (S, k) => ({ ...S, search: S.search && { ...S.search, level: S.search.level * k }, row: S.row && { ...S.row, level: S.row.level * k }, digits: S.digits.map((d) => d * k) });
function keep() { if (!now || G.calm || (veil && veil.from)) return; if (!veil && (now.search || now.row)) veil = { u: 0, from: now }; else copy(now); }
function copy(S) {
  picture(S); melt(); if (!shot || shot.w !== G.w || shot.h !== G.h) { if (shot) gl.deleteTexture(shot.tex); const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB8, G.w, G.h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); shot = { tex, w: G.w, h: G.h }; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shot.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, G.w, G.h); veil = { u: 0 };
}
function melt() { if (!veil || veil.from) return; into(null); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); use(program("copy", FULL_VS, COPY_FS), { uTex: { tex: shot.tex }, uAlpha: 1 - smooth(0, MELT, veil.u) }); full(); gl.disable(gl.BLEND); }
/* What is under the pointer: a car that stands, or a place with its number */
function pick(x, y) {
  const cam = camera(G.w, G.h); for (const z of [1.40, 1.05, 0.7, 0.35]) { const [a, b] = cam.ground(x, y, z); for (const c of now ? now.cars : []) if (Math.abs(c.h - Math.PI / 2) < 0.01 && Math.abs(a - c.x) < 0.95 && b > c.y - 0.82 && b < c.y + 3.46) return { key: c.key, place: -1 }; }
  const [a, b] = cam.ground(x, y), p = Math.floor(a / PITCH + PLACES / 2); return p >= 0 && p < PLACES && b > -3.1 && b < WALL ? { key: -1, place: p } : null;
}

Scene({
  longest: 0.12,      // the state depends on the time only, so on a slow machine a long step does no harm, and the film keeps its speed
  build() {
    Kit.start(); depth = shot = veil = now = null; stillKey = ""; Rest.end(); bare = gl.createVertexArray(); Car.build(V.unit([-0.16, 0.70, 0.69])); paintTex = paintGround();
    const g = target("grain", 1024, 1024, { format: "RGBA8", mips: true, wrap: true }); into(g); use(program("grain", FULL_VS, GRAIN_FS)); full(); smaller(g); fine(g.tex); const w = target("wet", 2048, 1024, { format: "RGBA8", mips: true }); into(w); use(program("wet", FULL_VS, WET_FS)); full(); smaller(w); fine(w.tex);
    ground = mesh({ aPos: { at: 0, data: new Float32Array([-18, -16, 0, 18, -16, 0, 18, WALL, 0, -18, WALL, 0]), size: 3 } }, new Uint16Array([0, 1, 2, 0, 2, 3])); const H = WALL_HIGH, D = WALL + 0.24;
    haze = mesh({ aPos: { at: 0, data: new Float32Array([-18, D, H, 18, D, H, 18, D, 12, -18, D, 12]), size: 3 } }, new Uint16Array([0, 1, 2, 0, 2, 3]));
    wall = mesh({ aPos: { at: 0, data: new Float32Array([-18, WALL, 0, 18, WALL, 0, 18, WALL, H, -18, WALL, H, -18, WALL, H, 18, WALL, H, 18, D, H, -18, D, H]), size: 3 }, aNormal: { at: 1, data: new Float32Array([0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), size: 3 } }, new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]));
  },
  size() { if (shot && (shot.w !== G.w || shot.h !== G.h)) veil = null; Rest.end(); },      // base.js calls it too when it changes G.q
  step(i, instant) { jump = !!now && !(i === step + 1 && now.still); if (jump || (now && instant)) keep(); step = i; moment = instant ? 1e3 : 0; if (i === LAST) { play.start(); play.over = null; } Rest.end(); },
  pointer(p) {
    if (step !== LAST) return; const old = play.over, hit = p.on || p.click ? pick(p.x, p.y) : null; play.over = p.on ? hit : null;
    if (p.click && hit) { if (hit.key >= 0) play.away(hit.key, moment); else play.send(hit.place, moment); Rest.end(); } else if ((old && old.key) !== (play.over && play.over.key) || (old && old.place) !== (play.over && play.over.place)) Rest.go();
  },
  draw(dt) {
    moment += dt; const S = state(), quiet = (S.still || S.soft) && !veil; if (quiet && Rest.on) { Rest.go(); return false; } if (!S.still || veil) Kit.moved();
    if (veil && veil.from) { const old = veil.from; veil.u += dt; if (veil.u < OUT) { picture(fading(old, 1 - smooth(0, OUT, veil.u))); return true; } veil = null; copy({ ...fading(old, 0), search: null, row: null }); Kit.moved(); }
    picture(S); if (veil) { veil.u += dt; melt(); if (veil.u > MELT) veil = null; return true; } if (quiet) { Rest.begin(); return false; } return true;
  },
});
