/* A Bloom filter as a metal plate with 16 shutters and beams of light. plan.js has the data and the geometry, shaders.js what the GPU computes, and this
   file moves the light and the shutters and draws the passes.
   While something moves, there's a quick picture with as many pixels as this machine can carry. When everything stands still, a fine one in full resolution
   is made in strips, a small part in each frame, and collected from slightly shifted samples. After that only the haze moves until it has come to rest. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "./plan.js" + VERSION, "./shaders.js" + VERSION);

const SAMPLES = 12, STRIP = 0.3, DRIFT = 7;   // samples of the fine picture, the part of a quick picture that one strip may cost, seconds until the haze stands still
let L = WIDE, SIZE = null, known = "", at = 0, stale = true, quick = { w: 1, h: 1, k: 1 }, done = 0, strips = 1, sharp = 0, idle = 0, drift = 0;
const flat = (a) => Object.assign(a.flat(), { vec4: true }), changed = () => { stale = true; done = sharp = idle = 0; };

/* ------------------------------------------------------------------------------------------------------------------- the motion */
/* A value that goes to its goal at a planned time. A new plan may come in the middle of a motion, and it starts from where the value is then. */
const tracks = [];
function track(x = 0) {
  const t = { x, from: x, to: x, start: 0, end: 0,
    set(v) { t.x = t.from = t.to = v; t.start = t.end = 0; },
    go(to, wait = 0, time = 0.3) { if (t.to === to && (t.x === to || G.now < t.end)) return; t.from = t.x; t.to = to; t.start = G.now + wait; t.end = t.start + time; },
    run() { if (t.x === t.to) return false; const u = clamp((G.now - t.start) / Math.max(t.end - t.start, 1e-3)); t.x = u >= 1 ? t.to : mix(t.from, t.to, u * u * (3 - 2 * u)); return true; } };
  tracks.push(t); return t;
}
const lamp = KEYS.map(() => track()), word = KEYS.map(() => track()), front = KEYS.map(() => track()), shutter = range(HOLES).map(() => track()), tag = [0, 1, 2].map(() => track()), figure = track();
/* near: the camera of the first step. aside: it makes room for the number. wash: the light of the hall. rolled: the number itself. warm: what lies
   under the pointer, first the five words and then the holes. */
const near = spring(1, { half: 0.3 }), aside = spring(0, { half: 0.3 }), wash = spring(1.35, { half: 0.3 }), sway = spring([0, 0], { half: 0.3 }), rolled = spring(0, { half: 0.12 }), warm = spring(range(KEYS.length + HOLES).map(() => 0), { half: 0.07 });
const springs = [near, aside, wash, sway, rolled, warm];
/* For each beam: how far the light has come below the plate, and how red its end is, because it's blocked. */
const below = KEYS.map(() => [0, 0, 0]), alarm = KEYS.map(() => [0, 0, 0]);

/* Light goes on as soon as the way is free. So nothing has to be planned for it, and a click on a shutter works at any time. */
function light(dt) {
  let on = false; const asks = STEPS[at].asks;
  KEYS.forEach((key, k) => key.holes.forEach((h, j) => {
    const here = lamp[k].x > 0 && front[k].x >= 1, free = shutter[h].x > 0.04, stuck = here && asks && shutter[h].to === 0 && shutter[h].x < 0.02;
    const b = here && free ? Math.min(1, below[k][j] + dt / 0.14) : 0, a = stuck ? Math.min(1, alarm[k][j] + dt / 0.2) : Math.max(0, alarm[k][j] - dt / 0.12);
    if (b !== below[k][j] || a !== alarm[k][j]) on = true; below[k][j] = b; alarm[k][j] = a;
  }));
  return on;
}
const settle = () => { for (const s of [...tracks, ...springs]) s.set(s.to); light(10); };      // everything is where it wants to go
const count = () => { rolled.to = percentage(shutter.filter((s) => s.to === 1).length); };

/* A lamp goes on: its light starts at the lamp and comes down. */
function shine(k, wait) {
  if (lamp[k].to === 1) return; if (lamp[k].x < 0.02) front[k].set(0);
  lamp[k].go(1, wait, 0.3); front[k].go(1, wait + 0.12, 0.42);
}
/* The plan of one step. A step forward tells the story: a lamp goes on, its beams come down, they rest on the closed shutters for a moment, and then the
   shutters open one after the other. Every other way to a step is a short change of light. */
function plan(i, instant) {
  const S = STEPS[i], story = !instant && i === at + 1 && !S.free, open = openAfter(S.added), busy = lamp.some((l, k) => l.to > 0 && !S.keys.includes(k)); at = i;
  KEYS.forEach((_, k) => { const on = S.keys.includes(k); if (!on) lamp[k].go(0, 0, 0.35); if (S.free) word[k].go(1, 0.1 + 0.07 * k, 0.4); else if (!on) word[k].go(0, 0, 0.3); });
  let t = near.x > 0.3 ? 0.5 : busy ? 0.3 : 0.05; const moved = new Set();      // the lamps come into the picture first, and an old light goes out first
  for (const k of S.keys) {
    shine(k, t); word[k].go(1, t, 0.3); if (!story) { t += 0.12; continue; }
    const closed = KEYS[k].holes.filter((h) => open[h] && !shutter[h].to); t += 0.54;
    closed.forEach((h, n) => { moved.add(h); shutter[h].go(1, t + 0.55 + 0.3 * n, 0.3); }); t += 0.95 + 0.3 * closed.length;
  }
  shutter.forEach((s, h) => { if (!moved.has(h)) s.go(open[h] ? 1 : 0, 0.02 * (h % 8), 0.26); });
  tag.forEach((s, n) => s.go(S.tags ? 1 : 0, S.tags ? 1.3 + 0.4 * n : 0, 0.4)); figure.go(S.free ? 1 : 0, S.free ? 0.5 : 0, S.free ? 0.5 : 0.2);
  near.to = i === 0 ? 1 : 0; aside.to = S.free ? 1 : 0; wash.to = i === 0 ? 1.35 : 0.72; warm.to = warm.to.map(() => 0); count(); if (instant) settle();
}

/* ---------------------------------------------------------------------------------------------------------------- the free play */
const view = () => camera(L, near.x, aside.x, sway.x);
/* What lies under a pixel: a word with its lamp (0 to 4), a hole with its number (5 to 20), or nothing (-1). */
function under(x, y) {
  const cam = view(), k = KEYS.findIndex((key, i) => { const [a, b] = wordAt(cam, i), [c, d] = cam.at([L.lamps[i], L.lampY, L.high]), w = wide(key.name, SIZE.word, 650) / 2 + 9, h = SIZE.word * 0.8; return x > Math.min(a - w, c - 12) && x < Math.max(a + w, c + 12) && y > Math.min(b - h, d - 12) && y < Math.max(b + h, d + 12); }); if (k >= 0) return k;
  const [u, v] = cam.onPlate(x, y), h = Math.floor(u + HOLES / 2); return h < 0 || h >= HOLES || v < L.front || v > L.back ? -1 : KEYS.length + h;
}
/* A click on a word: only this key shines, so the picture answers for it. The same click again turns it off. */
function ask(k) {
  const off = lamp[k].to === 1 && lamp.every((l, i) => i === k || l.to === 0);
  lamp.forEach((l, i) => { if (i !== k || off) l.go(0, 0, 0.25); }); if (!off) shine(k, 0);
}

/* ------------------------------------------------------------------------------------------------------------------ the colours */
const strong = (c, gain) => { const m = Math.max(...c); return c.map((v) => (v / m) * gain); }, tint = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const glass = (c, gain) => strong(c.map((v) => -Math.log(v)), gain);      // tinted glass that lets the colour c through takes away -ln(c)
const PAPER = [0.980, 1.018, 1.066];      // the light that film() turns into the colour of the light page
/* light: of the five lamps, tint: what it does to the air and to the surfaces (see ROOM), ink: of the words, tag: of the small words at the holes.
   In stuff, uWash is the light from above, and uSky the light from everywhere. uSun: see ROOM. */
function colours() {
  const c = G.c;
  if (G.dark) {
    const light = [strong(c.cur, 1.7), strong(c.c1, 1.25), strong(c.c2, 1.1), [0.46, 0.78, 1.28], [0.46, 0.78, 1.28]];
    return {
      light, tint: light, ink: [c.cur, c.c1, c.c2, c.ink, c.ink], tag: [c.cur, c.c1, c.c2].map((v) => tint(v, [1, 1, 1], 0.12)), uBad: strong(c.bad, 1.9), uSun: [0, -0.12, 0.3, 0], veil: [0.020, 0.036, 0.070], thick: 0.36,
      stuff: { uMetal: [0.26, 0.34, 0.49], uSteel: [0.72, 0.82, 0.96], uFloor: [0.55, 0.62, 0.74], uWall: [0.0042, 0.0072, 0.0152], uWallFar: c.page, uWash: [0.40, 0.49, 0.63], uSky: [0.013, 0.022, 0.042], uFill: 1.2, uFront: [0.085, 0.115, 0.165],
        uUnder: [0.002, 0.0035, 0.007], uBlade: [0.08, 0.40, 1.00], uShade: [1, 1, 1], uPool: 0.80, uGrain: 0.5 },
    };
  }
  const light = [strong(c.cur, 1), strong(c.c1, 1), strong(c.c2, 1), [0.42, 0.70, 1], [0.42, 0.70, 1]], sky = [0.260, 0.345, 0.495];
  return {
    light, tint: [glass(c.cur, 1), glass(c.c1, 0.95), glass(c.c2, 1), [0.58, 0.28, 0], [0.58, 0.28, 0]], ink: [c.cur, c.done, c.ok, c.ink, c.ink], tag: [c.cur, c.done, c.ok], uBad: strong(c.bad, 0.95), uSun: [0.10, -1.14, 0.060, 1], veil: [0, 0, 0], thick: 1.7,
    stuff: { uMetal: [0.86, 0.91, 0.97], uSteel: [0.74, 0.81, 0.90], uFloor: [1, 1, 1], uWall: [0.84, 0.905, 0.985], uWallFar: PAPER, uWash: PAPER.map((v, i) => v * 1.04 - sky[i]), uSky: sky, uFill: 0.9, uFront: [0.30, 0.37, 0.47],
      uUnder: [0.45, 0.53, 0.64], uBlade: [0.12, 0.50, 0.30], uShade: [0.86, 0.90, 0.95], uPool: 1, uGrain: 0.22 },
  };
}

/* ------------------------------------------------------------------------------------------------------------------- the letters */
const wide = (s, size, weight) => Type.get(s, { size, weight }).width, LABEL = ["of strange keys", "get through"];
/* The middle of a word, in CSS pixels: above its lamp, or on a phone to the left of it. */
const wordAt = (cam, k) => { const [x, y] = cam.at([L.lamps[k], L.lampY, L.high + 0.56]); return L.turned ? [x - 3 - wide(KEYS[k].name, SIZE.word, 650) / 2, y] : [x, y - SIZE.word * 0.62]; };
/* All letters that can appear are drawn at the start, so that no motion has to wait for them. */
function load() {
  for (const { name } of KEYS) { wide(name, SIZE.word, 650); wide(name, SIZE.number, 650); } for (const h of range(HOLES)) wide(String(h), SIZE.number, 600);
  for (const s of "0123456789.%") wide(s, SIZE.share, 650); for (const s of LABEL) wide(s, SIZE.label, 500); Type.ready();
}
function letters(cam, c) {
  const T = [], hit = new Map(), K = G.c; KEYS.forEach((key, k) => key.holes.forEach((h, j) => { if (lamp[k].x > 0.5 && front[k].x >= 1) hit.set(h, Math.max(hit.get(h) ?? 0, alarm[k][j])); }));
  for (const h of range(HOLES)) {
    const [x] = placeOf(h), [a, b] = cam.at([x, L.number, 0]), n = KEYS[FOX].holes.indexOf(h), open = Math.max(shutter[h].x, hit.has(h) ? 1 : 0, warm.x[KEYS.length + h]), t = n < 0 ? 0 : tag[n].x;
    // the word of the key that opened this hole comes beside the number. In a row of holes both together stay in the middle
    const name = KEYS[Math.max(opener[h], 0)].name, more = t > 0 ? wide(name, SIZE.number, 650) + SIZE.number * 0.3 : 0, left = L.turned ? a : a - (t * more) / 2;
    T.push({ s: String(h), x: left, y: b, size: SIZE.number, weight: 600, color: tint(tint(K.soft, K.ink, mix(0.4, 1, open)), K.bad, hit.get(h) ?? 0) });
    if (t > 0) T.push({ s: name, x: left + wide(String(h), SIZE.number, 600) / 2 + SIZE.number * 0.3, y: b, size: SIZE.number, weight: 650, align: "left", color: c.tag[opener[h]], alpha: smooth(0.4, 1, t) });
  }
  KEYS.forEach((key, k) => { const [x, y] = wordAt(cam, k); T.push({ s: key.name, x, y, size: SIZE.word, weight: 650, color: tint(K.soft, c.ink[k], Math.max(lamp[k].x, 0.8 * warm.x[k])), alpha: word[k].x }); });
  if (figure.x > 0) {
    const [x0, y0] = L.turned ? [16, 40] : (([x, y]) => [x + 0.55 * cam.scale, y - 0.32 * cam.scale])(cam.at([L.half, -0.2, 0])), size = SIZE.share; let x = x0;
    for (const s of percent(rolled.x)) { if (s !== " ") T.push({ s, x, y: y0, size, weight: 650, align: "left", color: K.ink, alpha: figure.x }); x += s === " " ? size * 0.16 : wide(s, size, 650); }
    LABEL.forEach((s, i) => T.push({ s, x: x0 + 1, y: y0 + size * 0.5 + SIZE.label * (0.75 + 1.25 * i), size: SIZE.label, weight: 500, align: "left", color: tint(K.soft, K.ink, 0.35), alpha: figure.x }));
  }
  Type.put(T);
}

/* ------------------------------------------------------------------------------------------------------------------- the passes */
function fit() {
  const key = [G.w, G.h, G.W, G.dpr].join(); if (key === known) return; known = key;      // the base also calls this when only G.q has changed
  const small = G.H > G.W, s = camera((L = roomFor(G.W, G.H)), 0, 0, [0, 0]).scale;
  SIZE = { number: small ? clamp(s * 0.44, 13, 16) : clamp(s * 0.29, 15, 19), word: clamp(s * 0.64, 22, 40), share: clamp(s * 0.64, 28, 40), label: small ? 13 : clamp(G.W / 70, 13, 15) }; load(); changed();
}
const pass = (name, fs, values, vs = FULL_VS) => { use(program(name, vs, fs), values); full(); };
const pad = (a, n) => flat([...a, ...range(n - a.length).map(() => [0, 0, 0, 0])]);

/* What the shaders have to know about this moment. */
function moment(cam, c) {
  const on = KEYS.map((_, k) => k).filter((k) => lamp[k].x > 0.002), soft = G.dark ? wash.x : 1, dim = Math.min(soft, 1), four = (f) => flat(range(4).map((i) => range(4).map((k) => f(4 * i + k))));
  const room = { ...cam, uSize: [G.W, G.H], uJitter: [0, 0], uDark: G.dark, uBad: c.uBad, uHole: L.hole, uPlate: [L.half, L.front, L.back, L.corner], uRoom: [L.high, L.deep, L.thick, L.blades], uOpen: four((h) => shutter[h].x), uHot: four((h) => warm.x[KEYS.length + h]),
    uSun: [c.uSun[0], mix(c.uSun[1] * L.sun, G.dark ? 0 : 0.5, near.x), ...c.uSun.slice(2)], uLamps: on.length, uLamp: pad(on.map((k) => [L.lamps[k], L.lampY, mix(0.12, L.high, front[k].x), lamp[k].x]), 5), uTint: pad(on.map((k) => [...c.tint[k], 0]), 5),
    uBeam: pad(on.flatMap((k) => KEYS[k].holes.map((h, j) => [...placeOf(h), alarm[k][j] > 0 ? -alarm[k][j] : shutter[h].x, L.high + L.deep * below[k][j]])), 15) };
  return { room, stuff: { ...c.stuff, uWall: tint(c.stuff.uWallFar, c.stuff.uWall, 0.35 + 0.65 * dim), uWash: c.stuff.uWash.map((v) => v * soft), uSky: c.stuff.uSky.map((v) => v * (0.4 + 0.6 * soft)) }, veil: c.veil.map((v) => v * dim ** 3) };
}
/* The beams and the solid things, for the quick picture (0) or for a strip of the fine one (1). n: the number of the sample */
const set = (i) => { const { w, h, k } = i ? { w: G.w, h: G.h, k: 1 } : quick; return { w, h, rays: target(`rays${i}`, w * k, h * k, { count: 2 }), solid: target(`solid${i}`, w, h) }; };
function paint({ w, h, rays, solid }, { room, stuff }, strip = 0, strips = 1, n = 0) {
  const only = (t) => { into(t); const a = Math.round((t.h * strip) / strips); gl.scissor(0, a, t.w, Math.round((t.h * (strip + 1)) / strips) - a); }, [floor, plate] = low().all;
  gl.enable(gl.SCISSOR_TEST); if (!n) { only(rays); pass("rays", RAYS_FS, { ...room, uPixel: G.W / rays.w }); } only(solid);
  if (n) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
  pass("solid", SOLID_FS, { ...room, ...stuff, uPixel: G.W / w, uJitter: n ? [((n * 0.7548776662 + 0.5) % 1) - 0.5, ((n * 0.5698402910 + 0.5) % 1) - 0.5] : [0, 0], uOnFloor: { tex: floor }, uOnPlate: { tex: plate } }); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
}
/* The lamps, and in the dark theme the words as a source of light. */
function lamps(main, cam, c, { room, stuff }) {
  const shown = range(KEYS.length).filter((k) => word[k].x > 0.004); if (!shown.length) return; const m = 0.27 * cam.scale;
  const box = shown.map((k) => { const [x0, y0] = cam.at([L.lamps[k], L.lampY, L.high + 0.54]), [x1, y1] = cam.at([L.lamps[k], L.lampY, L.high]); return [Math.min(x0, x1) - m, Math.min(y0, y1) - m, Math.max(x0, x1) + m, Math.max(y0, y1) + m]; });
  const cell = shown.map((k) => Type.get(KEYS[k].name, { size: SIZE.word, weight: 650 })), tex = Type.ready(); into(main); gl.enable(gl.BLEND); gl.bindVertexArray(empty);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); use(program("lamp", LAMP_VS, LAMP_FS), { ...room, ...stuff, uWash: c.stuff.uWash, uPixel: G.W / main.w, uBox: pad(box, 5), uCan: pad(shown.map((k) => [L.lamps[k], L.lampY, lamp[k].x, word[k].x]), 5), uGlow: pad(shown.map((k) => [...c.light[k], 0]), 5) });
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown.length);
  if (G.dark) {
    const at = shown.map((k, i) => { const [x, y] = wordAt(cam, k), q = cell[i]; return [x - q.w / 2, y - q.middle, x + q.w / 2, y - q.middle + q.h]; });
    gl.blendFunc(gl.ONE, gl.ONE); use(program("glyph", GLYPH_VS, GLYPH_FS), { uTex: { tex }, uSize: [G.W, G.H], uBox: pad(at, 5), uUV: pad(cell.map((q) => [q.u0, q.v0, q.u1, q.v1]), 5), uInk: pad(shown.map((k) => [...c.light[k], lamp[k].x * word[k].x * 1.6]), 5) }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown.length);
  }
  gl.disable(gl.BLEND);
}
/* The glare of the lens: the picture gets smaller four times, and then all sizes are added. */
function glare(main) {
  const N = 4, D = range(N).map((i) => target(`down${i}`, G.w / 2 ** (i + 2), G.h / 2 ** (i + 2))), U = range(N - 1).map((i) => target(`up${i}`, G.w / 2 ** (i + 2), G.h / 2 ** (i + 2)));
  D.forEach((t, i) => { into(t); pass("down", DOWN_FS, { uTex: i ? D[i - 1] : main, uTop: 24 }); });
  for (let i = N - 2; i >= 0; i--) { into(U[i]); pass("up", UP_FS, { uTex: i === N - 2 ? D[N - 1] : U[i + 1], uFine: D[i], uMore: 0.9 }); } return U[0];
}

const zero = () => { into(target("zero", 1, 1)); pass("zero", ZERO_FS, { uPage: G.c.page }); }, low = () => target("low", G.w / 6, G.h / 6, { count: 2 });

Scene({
  build() { const t = target("haze", 512, 512, { format: "RGBA8", mips: true, wrap: true }); into(t); pass("haze", HAZE_FS, {}); smaller(t); zero(); known = ""; fit(); },
  longest: 0.1, size: fit, theme() { zero(); changed(); },
  step(i, instant) { plan(i, instant); changed(); },
  pointer(p) {
    sway.to = p.on && !G.calm && !L.turned ? [p.x / G.W - 0.5, p.y / G.H - 0.5] : [0, 0]; idle = Math.min(idle, DRIFT - 2); if (!STEPS[at].free) return;
    const i = p.on || p.click ? under(p.x, p.y) : -1; warm.to = warm.to.map((_, n) => (n === i && p.on ? 1 : 0)); if (!p.click || i < 0) return;
    if (i < KEYS.length) ask(i); else { const s = shutter[i - KEYS.length]; s.go(s.to ? 0 : 1, 0, 0.26); count(); } if (G.calm) settle(); changed();
  },
  draw(dt) {
    let moved = false; for (const t of tracks) moved = t.run() || moved; moved = light(dt) || moved; for (const s of springs) moved = s.go(dt) || moved;
    if (moved) { if (G.calm) settle(); changed(); } else idle += dt;
    const c = colours(), cam = view(), M = moment(cam, c);

    if (stale) {
      stale = false; quick = { w: Math.round(G.w * G.q), h: Math.round(G.h * G.q), k: G.q > 0.95 ? 1 : 0.5 }; strips = Math.ceil(1 / (STRIP * G.q * G.q));
      into(low()); pass("low", LOW_FS, { ...M.room, uPixel: 6 * G.W / G.w, uPool: M.stuff.uPool }); paint(set(0), M);
    } else if (done < strips * SAMPLES) { paint(set(1), M, done % strips, strips, Math.floor(done / strips)); done++; }
    if (done >= strips) sharp = G.calm ? 1 : Math.min(1, sharp + dt / 0.15);

    const age = G.calm ? 0 : clamp((DRIFT - idle) / 2.5), a = set(0), b = sharp > 0 ? set(1) : a, main = target(sharp > 0 ? "main1" : "main0", b.w, b.h); drift += dt * age; into(main);
    pass("air", AIR_FS, { ...M.room, uSharp: sharp, uQuick: a.solid, uQuickUp: { tex: a.rays.all[0] }, uQuickDown: { tex: a.rays.all[1] }, uFine: b.solid, uFineUp: { tex: b.rays.all[0] }, uFineDown: { tex: b.rays.all[1] }, uHaze: { tex: target("haze", 512, 512).tex },
      uDrift: [drift * 0.0042, -drift * 0.0015, -drift * 0.0060, drift * 0.0021], uVeil: M.veil, uThick: c.thick });
    lamps(main, cam, c, M); const shine = G.dark ? glare(main) : main;
    into(null); pass("out", OUT_FS, { uTex: main, uGlare: shine, uZero: target("zero", 1, 1), uBloom: G.dark ? 0.055 : 0, uSize: [G.W, G.H], uPage: G.c.page, uGround: G.dark ? G.c.page : PAPER, uDark: G.dark, uRim: L.rim });
    letters(cam, c);
    return moved || stale || done < strips * SAMPLES || sharp < 1 || age > 0;
  },
});
