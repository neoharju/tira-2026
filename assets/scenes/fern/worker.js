/* A fern as a picture of recursion. rule.js has the rule and the story, look.js the shaders. Going into a side leaf never ends: it becomes the new whole leaf, and the old one stays around it. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./rule.js" + VERSION, "./look.js" + VERSION);
const WIDE = 15.4, FAR = 27, EYE = [0, -FAR, 1], SUN = V.unit([0.46, 0.64, 0.61]), YEAR = 2027, STALK = 0.7;
let curve = null, tubes = [], blade = null, broad = null, line = null, S = null, age = 99, snap = true, cam = null, stale = true, over = -1, stack = [], goal = 0, parts = [], now = null, whole = null, again = false;
const settle = () => { S = { deep: spring(0, { half: 0.40 }), fine: spring(1, { half: 0.16 }), ghost: spring(0, { half: 0.16 }), open: spring(0, { half: 0.12 }), pick: spring(0, { half: 0.07 }), grow: spring(1, { half: 0.18 }) }; };

/* The place of the whole leaf in the picture. While it's rolled up, we see it from the side, and it leans over and turns to us as it opens */
function pose(turn, seed, grow = 1, deeper = 1) {
  const up = smooth(0.95, 0.15, grow), b = (turn > 0 ? 0.385 : 0.0) + 0.92 * up, Y = [Math.cos(b), 0, Math.sin(b)], n = [Math.sin(b), 0, -Math.cos(b)], r = mix(1.30, 0.20, smooth(0.30, 0.95, grow)), Z = V.add(V.mul([0, -1, 0], Math.cos(r)), V.mul(n, Math.sin(r)));
  return { p: deeper ? [-7.5, 0, turn > 0 ? -2.35 : -0.9] : [-7.9 + 2.3 * up, 0, -2.42 - 1.68 * up], m: [V.cross(Y, Z), Y, Z], size: (deeper ? 13.2 : 13.8) * mix(0.62, 1, grow * (2 - grow)), grow, turn, seed };
}
/* Which leaves are in the picture if we're `deep` calls deep. The numbers between two calls are the flight. A part knows its place in the whole fern, so its calls have the right numbers. */
function scene(deep, grow, fine) {
  const base = Math.min(stack.length, Math.floor(deep + 1e-4)), t = base < stack.length ? clamp(deep - base) : 0, line = [{ turn: BEND, seed: YEAR }]; for (const i of stack) { const a = line[line.length - 1]; line.push({ turn: i & 1 ? -BEND : BEND, seed: mixed(a.seed, i) }); }
  let A = pose(line[base].turn, line[base].seed, base ? 1 : grow, base), list = [], up = null; const dim = (x) => mix(0.13, 1, x), put = (F, d, more) => list.push({ F, skip: -1, dim: 1, fine: 1, call: d > 1 ? [2 + stack[0] * OF1 + stack[1] * OF2, 1, 1] : d ? [1 + stack[0] * OF1, OF2, 1] : [0, OF1, OF2], deep: d, ...more });
  if (t > 1e-3) { const i = stack[base], C = side(A, i), M = flight(C, pose(C.turn, C.seed)), k = smooth(0, 1, t) * 0.5 + t * 0.5, go = M(k); A = go(A); const B = go(C); put(A, base, { skip: i, dim: dim(1 - t), fine: base ? fine : 1 }); put(B, base + 1, { fine: fine * smooth(0.15, 0.95, t) }); now = t > 0.5 ? B : A; } else { put(A, base, { fine: base ? fine : 1 }); now = A; }
  up = A; for (let k = base - 1; k >= 0 && k > base - 4; k--) { up = parent(up, stack[k], line[k].seed, line[k].turn); put(up, k, { skip: stack[k], dim: dim(0) }); } whole = base < 4 ? up : null;
  for (const x of list) x.away = [...now.p, (x.F === now ? 0 : 9 * smooth(0, 0.6, deep - x.deep) + 5 * smooth(1, 2, deep - x.deep)) / FAR];
  return list;
}
const leafAt = (path, from = whole) => path.reduce((a, i) => side(a, i), from);

function build() {
  Kit.start(); stale = true; curve = target("curve", NS, NG, { format: "RGBA32F", near: true }); gl.bindTexture(gl.TEXTURE_2D, curve.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NS, NG, gl.RGBA, gl.FLOAT, table()); into(target("beams", BEAMS.w, BEAMS.h, { format: "R16F" })); use(program("beams", FULL_VS, BEAMS_FS)); full();
  tubes = [[90, 10], [26, 6], [9, 4]].map(([m, n]) => { const P = [], I = [], z = m > 80 ? -1 : 0; for (let i = z; i <= m; i++) for (let j = 0; j <= n; j++) { P.push(i < 0 ? -1 : i / m, (j / n) * 2 * Math.PI); if (i < m && j < n) { const a = (i - z) * (n + 1) + j; I.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } } return mesh({ aTube: { at: 0, data: new Float32Array(P), size: 2 } }, new Uint16Array(I)); });
  line = mesh({ aLine: { at: 0, data: new Float32Array([...Array(49)].flatMap((_, i) => [i / 48, -1, i / 48, 1])), size: 2 } }, new Uint16Array([...Array(98).keys()]));
  [blade, broad] = [[7, 1], [28, 3]].map(([m, h]) => { const P = [], I = [], n = 2 * h + 1; for (let i = 0; i <= m; i++) for (let j = -h; j <= h; j++) { P.push(j / h, i / m); if (i < m && j < h) { const a = n * i + j + h; I.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } } return mesh({ aLeaf: { at: 0, data: new Float32Array(P), size: 2 } }, new Uint16Array(I)); });
}
/* All leaves of the picture, once for the shadow and once for the light */
function plants(kind, all) {
  const light = kind === "light", stems = program(`stem ${kind}`, STEM_VS, light ? STEM_FS : DARK_FS), blades = program(`blade ${kind}`, BLADE_VS, light ? BLADE_FS : DARK_FS);
  for (const { F, skip, dim, fine, call, deep, main, away } of parts) {
    if (!light && away[3] > 0.3) continue;
    const real = Math.max(1, 3 - deep);
    const u = { ...all, uCurve: curve, uRule: RULE_SET, uFoot: F.p, uX: F.m[0], uY: F.m[1], uZ: F.m[2], uRoot: [F.size, F.grow, F.turn, 0], uSeed: [F.seed & 65535, F.seed >>> 16], uAway: away, uFrom: EYE, uSkip: skip, uDim: dim, uFine: fine, uPick: main ? over : -1, uCall: call, uReal: real, ...answers(deep, all.sums) };
    /* of the leaves above, only the side leaves that are in the picture */
    const seen = main || dim > 0.9 ? null : [...Array(SIDES).keys()].filter((i) => { const s = side(F, i), q = V.add(s.p, V.mul(s.m[1], s.size * 0.5)), r = s.size * 0.68; return i !== skip && Math.abs(q[0]) < 8.6 + r && Math.abs(q[2] - 0.15) < 4.7 + r; }), each = (n, go) => { if (!seen) go(0, SIDES * n); else for (const i of seen) go(i, n); };
    tubes.forEach((t, l) => { if (l > real && fine < 0.001) return; use(stems, { ...u, uLevel: l, uFirst: 0, uStalk: deep ? 0 : STALK }); if (light) shadowed(stems); if (l < 2) t.draw(gl.TRIANGLES, SIDES ** l); else each(SIDES, (i, n) => { gl.uniform1f(stems.u.uFirst, i); t.draw(gl.TRIANGLES, n); }); });
    const leaves = (m, deep) => { use(blades, { ...u, uDeep: deep, uFirst: 0 }); if (light) shadowed(blades); each(SIDES ** (deep - 1), (i, n) => { gl.uniform1f(blades.u.uFirst, i); m.draw(gl.TRIANGLES, n); }); };
    if (fine > 0.001) leaves(blade, 3); if (fine < 0.999) leaves(broad, real);
  }
}
/* Who has answered already: the smallest leaves of one small leaf, then all of one side leaf, then all. The stem of a leaf gets light when its own sum is there */
function answers(deep, [a, b, c]) { const late = (x) => smooth(0.76, 0.86, x), come = (x) => smooth(0, 0.18, x), A = come(a), B = come(b), C = come(c); return deep > 1 ? { uAnswer: [Math.max(A, B, C), 0, 0], uOwn: [Math.max(late(a), B, C), 0, 0], uWho: [-1, -1] } : deep ? { uAnswer: [Math.max(B, C), A, A], uOwn: [Math.max(late(b), C), late(a), 0], uWho: [stack[1] ?? SMALL, -1] } : { uAnswer: [C, B, A], uOwn: [late(c), late(b), late(a)], uWho: [stack[0] ?? FIRST, stack[1] ?? SMALL] }; }
const RULE_SET = vec4s(RULE), shadowed = (p, map = Kit.map("sun", 2048)) => { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, map.tex); gl.uniform1i(p.u.uShadow, 7); };

const speech = (d) => (G.lang === "fi" ? (d === 0 ? "Ollaan taas koko lehdessä. Klikkaa jotakin sivulehteä." : d === 1 ? "Nyt ollaan yhtä kutsua syvemmällä, ja lehti näyttää taas samalta." : `Nyt kutsuja on ${d} sisäkkäin, ja lehti näyttää yhä samalta. Ylemmät kutsut odottavat, kunnes palataan takaisin.`)
  : d === 0 ? "We're back at the whole leaf. Click on one of its side leaves." : d === 1 ? "Now we're one call deeper, and the leaf looks the same again." : `Now we're ${d} calls deep, and it still looks the same. The other calls wait until we come back.`);
Scene({
  build() { build(); if (!S) settle(); snap = true; }, longest: 0.06, size() { Kit.moved(); },
  step(i, instant) {
    Kit.moved(); stale = true; over = -1; goal = 0; age = 0; again = !i; if (instant || G.calm) { age = 99; snap = true; stack = story(i, 99).deep ? [FIRST] : []; }
  },
  pointer(p) {
    if (G.step !== 6 || !cam || Math.abs(S.deep.x - goal) > 0.05 || S.grow.x < 0.99) return; let best = 1, k = -1; if (p.on || p.click) for (let i = 0; i < SIDES; i++) { const a = side(now, i), wide = 0.30 * a.size * cam.scale(FAR); for (let j = 0; j <= 10; j++) { const q = cam.project(stem(a, j / 10).p), d = Math.hypot(q[0] - p.x, q[1] - p.y) / Math.max(10, wide * (j < 2 ? 0.5 : 1 - 0.06 * j)); if (d < best) { best = d; k = i; } } }
    if (k !== over) { over = k; Kit.moved(); } if (!p.click) return; if (k >= 0) { stack = [...stack.slice(0, goal), k]; goal++; } else if (goal) goal--; else return; over = -1; stale = true; Kit.moved(); if (G.calm) snap = true; postMessage({ type: "say", text: speech(goal) });
  },
  draw(dt) {
    let on = false; if (age < LASTS[G.step] + 0.05) { age += dt; on = true; } const w = story(G.step, age), go = (s, to) => { s.to = to; if (snap) s.set(to); else if (s.go(dt)) on = true; return s.x; }; let home = false;
    /* the story is always in the same leaves. If we're somewhere else, we first go back to the whole leaf */
    if (G.step < 6) { const want = [FIRST, SMALL], k = Math.max(0, Math.ceil(S.deep.x - 0.004)), fits = snap || stack.slice(0, k).every((x, i) => x === want[i]); goal = fits ? w.deep : 0; if (fits) stack = want.slice(0, Math.max(snap ? 0 : k, goal)); else { age = 0; on = home = true; } }
    /* the leaf rolls up before it opens again, and we only fly while it's open */
    if (snap) again = false; else if (G.step ? S.grow.x < 0.99 : again) { age = 0; on = true; if (G.step) goal = 0; else again = S.deep.x > 0.004 || S.grow.x > 0.2; }
    const deep = go(S.deep, goal), grow = go(S.grow, again ? (deep > 0.03 ? 1 : story(0, 0).grow) : story(G.step, age).grow), fine = go(S.fine, (home || again) && deep > 0.02 ? S.fine.to : w.fine), ghost = go(S.ghost, w.ghost), open = go(S.open, w.open) * smooth(0.9, 0.99, grow), pick = go(S.pick, over >= 0 ? 1 : 0); if (G.step === 6 && !on && stack.length > goal) stack = stack.slice(0, goal); snap = false;
    if (on) { Kit.moved(); stale = true; } parts = scene(deep, grow, fine); parts.forEach((x) => (x.main = x.F === now));
    /* the camera: while nothing moves, its place changes a little in each picture, and what isn't at the distance of the leaf gets soft */
    const a = G.W / G.H, wide = Math.max(WIDE / 2, 3.95 * a) / FAR, high = wide / a, n = Kit.n, r = n ? 0.26 * Math.sqrt((n - 0.5) / Kit.many) : 0, e = [r * Math.cos(n * 2.39996), r * Math.sin(n * 2.39996)], look = (d, jitter) => lens({ eye: V.add(EYE, [d[0], 0, d[1]]), at: [d[0], 0, 0.15 + d[1]], wide, high, near: FAR - 16, far: FAR + 40, shift: [d[0] / (FAR + 1.1) / wide, d[1] / (FAR + 1.1) / high], jitter, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); cam = look([0, 0], [0, 0]); const c = look(e, Kit.jitter);
    const speed = (w.drawn - story(G.step, Math.max(0, age - 0.05)).drawn) / 0.05, sums = w.sums, all = { uGhost: ghost, uDrawn: w.drawn, uQuick: speed * 0.06, uSmall: w.small, uPickK: pick, sums };
    if (stale) { const m = Kit.map("sun", 2048), sun = sunView({ at: [0, 0, 0], dir: SUN, size: [9.6, 6.4], deep: 40, up: [0, 0, 1] }); this.sun = sun; Kit.into(m); plants("dark", { ...all, uVP: sun }); Kit.done(); Kit.less(m, Kit.map("haze", 512)); stale = false; }
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), o = smooth(0.2, 0.9, grow), lights = { ...c.set, uF: c.f, uSun: this.sun, uSunDir: SUN, uSunCol: [0.62, 0.90, 1.0], uFill: [0.05, 0.10, 0.15], uSky: [0.012, 0.030, 0.050], uSoft: 0.0011, uTurn: (n * 0.618) % 1, uBias: 0, uBeams: target("beams", BEAMS.w, BEAMS.h), uPage: G.c.page, uSize: [G.W, G.H], uGlow: [mix(0.28, 0.56, o), mix(0.40, 0.56, o)] };
    Kit.begin(W, H); gl.disable(gl.DEPTH_TEST); use(program("night", RAY_VS, NIGHT_FS), lights); full(); gl.enable(gl.DEPTH_TEST); plants("light", { ...all, ...lights }); Kit.open();
    const pic = target("joined", W, H, { near: true }), air = target("air", Math.ceil(W / 2), Math.ceil(H / 2)), p = program("air", RAY_VS, AIR_FS); gl.disable(gl.DEPTH_TEST); into(air); use(p, { ...lights, uPic: pic }); shadowed(p, Kit.map("haze", 512)); full(); into(Kit.main); Kit.add(() => { use(program("airup", FULL_VS, AIR_UP_FS), { uAir: air, uPixel: [1 / air.w, 1 / air.h], uShare: 0.0011 }); full(); }, false);
    /* the calls that are open: the line goes along each stem up to the place of the next call. In the free play it's only in the leaves above, because their calls wait */
    const path = way(w.drawn), rate = [0, OF1, OF2, 1].map((k) => (k ? clamp(1.6 - speed / k / 16) : 1)), wait = G.step === 6 ? clamp(deep) : 0, draw = (F, to, px, light, stalk, away = [0, 0, 0, 0]) => { const l = program("line", LINE_VS, LINE_FS); use(l, { uCurve: curve, uAway: away, uFrom: EYE, uRule: RULE_SET, uFoot: F.p, uX: F.m[0], uY: F.m[1], uZ: F.m[2], uRoot: [F.size, F.grow, F.turn, 0], uSeed: [F.seed & 65535, F.seed >>> 16], uVP: c.set.uVP, uSize: [G.W, G.H], uLine: [to, px, light], uStalk: stalk }); line.draw(gl.TRIANGLE_STRIP); };
    if (open > 0.01 && whole && w.drawn > 0) Kit.add(() => { for (let k = 0; k <= path.length; k++) { const F = leafAt(path.slice(0, k)); draw(F, k < path.length ? side(F, path[k]).at : w.drawn - Math.ceil(w.drawn) + 1, k === 3 ? 6 : 8 - k, open * rate[k], k ? 0 : STALK); } }, false);
    if (wait > 0.01) Kit.add(() => { for (const { F, skip, deep: d, away } of parts) if (skip >= 0) draw(F, side(F, skip).at, 7, 0.8 * clamp(deep - d), d ? 0 : STALK, away); }, false);
    const rest = Kit.show({ glow: 0.10, rim: 84 });
    /* the numbers */
    const L = [], put = (s, q, size, color, alpha, more) => { if (alpha > 0.01) L.push({ s, x: q[0], y: q[1], size, weight: 700, color, alpha, halo: 0.9, ...more }); }, at = (F, u, dx = 0, dy = 0) => { const q = cam.project(stem(F, u).p); return [q[0] + dx, q[1] + dy]; };
    if (w.marks > 0.01) { const blue = [0.62, 0.84, 1], F = [0, 1, 2, 3].map((k) => leafAt(path.slice(0, k))); [[0.215, -6, -24], [side(F[1], path[1] ?? 0).at * 0.5, -22, 0], [side(F[2], path[2] ?? 0).at * 0.6, 4, 24], [1, 20, -2]].forEach(([u, dx, dy], k) => put(String(k + 1), at(F[k], u, dx, dy), 24, blue, w.marks * open)); }
    /* at the tip, the leaves are small and close together. Their numbers move apart until none of them touches another one */
    const apart = (Q) => { for (let k = 0, hit = true; hit && k < 40; k++) { hit = false; for (let i = 0; i < Q.length; i++) for (let j = 0; j < i; j++) { const a = Q[i], b = Q[j], dx = a.q[0] - b.q[0], dy = a.q[1] - b.q[1], x = (a.w + b.w) / 2 - Math.abs(dx), y = (a.h + b.h) / 2 - Math.abs(dy); if (x <= 0 || y <= 0) continue; hit = true; const n = x < y ? 0 : 1, by = (Math.min(x, y) / 2 + 0.05) * Math.sign((n ? dy : dx) || 1); a.q[n] += by; b.q[n] -= by; } } return Q; };
    /* each side leaf has an answer, and all of them flow to the foot and make one number */
    const tally = (F, one, all, t, small, big, spot, seen, gone, next) => {
      /* the sum travels with its leaf while the camera goes back, and there it's one of the 20 answers */
      const sum = smooth(0.76, 0.86, t) * smooth(0.16, 0.10, next), foot = at(F, 0.02, ...spot), end = at(F, 0.52); put(all, [mix(foot[0], end[0], gone), mix(foot[1], end[1], gone)], mix(big * (1 + 0.12 * smooth(0.80, 0.86, t) * smooth(1, 0.88, t)), small, gone), V.mix(G.c.ok, G.c.ink, gone), sum);
      if (t <= 0 || seen < 0.01) return; const come = smooth(0, 0.18, t) * seen, homes = apart(Array.from({ length: SIDES }, (_, i) => { const a = side(F, i), px = small * clamp(a.size / F.size / 0.2, 0.74, 1); return { a, px, q: at(a, mix(0.52, 0.95, smooth(0.5, 0.95, a.at))), w: px * (0.62 * one.length + 0.22), h: px * 0.92 }; })); for (const { a, px, q: home } of homes) { const by = Math.sign(home[1] - at(a, 0)[1]) * px * 0.56, root = at(a, 0, 0, by), g = clamp((t - 0.30 - 0.12 * a.at) / 0.42), e = smooth(0, 1, g); put(one, home, px, G.c.ink, come); if (g > 0 && g < 1) { const q = e < 0.4 ? [mix(home[0], root[0], e / 0.4), mix(home[1], root[1], e / 0.4)] : at(F, a.at * (1 - (e - 0.4) / 0.6), 0, by); put(one, q, px, G.c.ok, smooth(0.16, 0.34, g) * smooth(0.96, 0.78, g) * seen); } } };
    if (G.step === 5 && whole) { const near = (d) => smooth(0.45, 0.12, Math.abs(deep - d)), F = [whole, leafAt(stack.slice(0, 1)), leafAt(stack.slice(0, 2))]; [["1", "21", 2, 34], ["21", "421", 1, 40], ["421", "8421", 0, 46]].forEach(([one, all, d, big], k) => { if (stack.length >= d) tally(F[d], one, all, w.sums[k], 18, big, d ? [76, 58] : [84, 62], near(d), smooth(d, d - 0.9, deep), w.sums[k + 1] ?? 0); }); }
    Type.put(L); return on || rest;
  },
});
