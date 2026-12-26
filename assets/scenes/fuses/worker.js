/* Breadth-first search with fuses. plan.js has the graph and the search, look.js the light, and this file moves the time and draws. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./plan.js" + VERSION, "./look.js" + VERSION);
const STOPS = [-0.3, 1.1, 2.1, 2.565, 3.12, 4.2], TAKES = [0, 5.4, 4, 4.2, 3.2, 3.2], AT = NODES.map(([x, y], i) => [x, y, i * 2.4, i]);
let dist = search(0), runs = fires(dist), start = 0, t = STOPS[0], clock = null, bodies = {}, tex = {}, baked = false, hover = -1, tell = 0;      // tell: how long the numbers have been coming up in the step that explains them
const over = NODES.map(() => spring(0, { half: 0.07 })), last = () => Math.max(...dist.filter((d) => d < 99)) + 1.2;
/* As light, the blue of the scale would turn a little violet when it gets bright. So it has more green in it, and less red.
   A weak yellow light on snow would be brown, so the yellow is a lemon yellow. */
const ramp = () => [[G.c.r0[0] * 0.55, G.c.r0[1] * 1.12, G.c.r0[2]], G.c.r1, G.c.r2, [G.c.r3[0] * 0.8, G.c.r3[1] * 1.06, G.c.r3[2]], [G.c.r4[0] * 0.7, G.c.r4[1] * 1.14, G.c.r4[2] * 0.7]], spread = () => 4 / Math.max(4, ...dist.filter((d) => d < 99)), hue = (k) => { const R = ramp(), x = Math.min(3.999, k * spread()), i = Math.floor(x); return V.mix(R[i], R[i + 1], x - i); };
/* The time runs evenly and then slows down until it stands still, with the sparks in the air */
const ease = (u) => { const v = 1 / 0.75, a = 0.1, b = 0.6; return u < a ? (v * u * u) / (2 * a) : u < b ? v * (a / 2 + (u - a)) : v * (a / 2 + (b - a) + (u - b) - (u - b) ** 2 / (2 * (1 - b))); };
function go(to, seconds) { if (Math.abs(to - t) < 1e-4) { clock = null; return; } clock = { from: t, to, at: 0, long: seconds }; }
function light(s) { start = s; dist = search(s); runs = fires(dist); }
/* How bright a lantern is: it flares up when the fire comes, and then it burns quietly */
const level = (n) => { const a = t - dist[n]; return a <= 0 ? 0 : smooth(0, 0.07, a) * (1 + 1.5 * Math.exp(-a * 11)) * (1 + 0.05 * Math.sin(t * 47 + n * 5) * Math.sin(t * 31 + n)); };

function camera(jitter = [0, 0]) {
  const up = (44 * Math.PI) / 180, far = 30, at = [0.78, -0.12, 0.25], eye = [at[0], at[1] - far * Math.cos(up), at[2] + far * Math.sin(up)], a = G.W / G.H, half = Math.max(6.8 / a, 3.02);
  return lens({ eye, at, wide: (half * a) / far, high: half / far, near: 18, far: 44, jitter, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) });
}
function build() {
  Kit.start(); baked = false;
  const P = [], D = [], I = []; CURVES.forEach((c, e) => c.forEach((p, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(POINTS - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], k = P.length / 2; for (const s of [-1, 1]) { P.push(p[0] + n[0] * s * BAND, p[1] + n[1] * s * BAND); D.push(s, i / (POINTS - 1), e); } if (i) I.push(k - 2, k - 1, k, k - 1, k + 1, k); }));
  bodies.ribbon = mesh({ aPos: { at: 0, data: new Float32Array(P), size: 2 }, aData: { at: 1, data: new Float32Array(D), size: 3 } }, new Uint16Array(I));
  bodies.cords = body(join(CURVES.map((c, k) => { const fine = Array.from({ length: 150 }, (_, i) => [...onCurve(k, i / 149), 0.052 + 0.006 * Math.sin(i * 0.31 + k)]); return { ...tube(fine, 0.054, 12), k }; })));
  const rim = (r, z, w, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [r + w * Math.cos(a), z + 0.8 * w * Math.sin(a)]; }), wall = [[0.405, 0], [0.418, 0.1], [0.43, 0.3], [0.443, 0.5], [0.455, 0.7]];
  const ice = lathe([...wall, ...rim(0.385, 0.775, 0.075, 8), [0.295, 0.6], [0.265, 0.35], [0.235, 0.17], [0.17, 0.145], [0, 0.145]], 56); bodies.ice = body(ice, { aAt: { at: 4, data: new Float32Array(AT.flat()), size: 4, each: 1 } });
  bodies.haze = mesh({ aAt: { at: 0, data: new Float32Array(4), size: 4, each: 1, dynamic: true }, aTint: { at: 1, data: new Float32Array(4), size: 4, each: 1, dynamic: true } });
  const C = new Float32Array(POINTS * M * 4); CURVES.forEach((c, e) => c.forEach((p, i) => C.set([p[0], p[1], 0, 0], 4 * (e * POINTS + i)))); tex.curve = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.curve); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POINTS, M); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, M, gl.RGBA, gl.FLOAT, C); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const K = 32, rnd = random(7), cells = Uint8Array.from({ length: K ** 3 }, () => 255 * rnd()); tex.cloud = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, tex.cloud); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, K, K, K); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, K, K, K, gl.RED, gl.UNSIGNED_BYTE, cells); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
  tex.none = gl.createVertexArray();
}
/* The snow and the shadows of the moon don't change, so they're computed once. */
function bake() {
  const w = Math.round(DOMAIN[2] * DENSE), h = Math.round(DOMAIN[3] * DENSE), node = vec4s(NODES.map(([x, y]) => [x, y, 0, 0])), cords = target("cords", w, h, { format: "RGBA16F", near: true, depth: true });
  into(cords); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); use(program("ribbon", RIBBON_VS, RIBBON_FS), { uDomain: DOMAIN }); bodies.ribbon.draw(); gl.disable(gl.DEPTH_TEST);
  const height = target("snowheight", w, h, { format: "R16F" }); into(height); use(program("snowheight", FULL_VS, HEIGHT_FS), { uDomain: DOMAIN, uCords: cords, uNode: node }); full();
  const snow = target("snow", w, h, { format: "RGBA8", mips: true }); into(snow); use(program("snow", FULL_VS, NORMAL_FS), { uDomain: DOMAIN, uCords: cords, uHeight: height, uNode: node, uPixel: [1 / w, 1 / h] }); full(); smaller(snow); drop(height);
  const sun = sunView({ at: [0.8, 0, 0], dir: MOON, size: [7.4, 4.6], deep: 30, up: [0, 0, 1] }), map = Kit.map("moon", 2048, 1536); Kit.into(map); gl.colorMask(false, false, false, false);
  use(program("cordshade", BODY_VS, DEPTH_FS), { uVP: sun }); bodies.cords.draw(); use(program("iceshade", ICE_VS, DEPTH_FS), { uVP: sun }); bodies.ice.draw(gl.TRIANGLES, N); gl.colorMask(true, true, true, true); Kit.done(); gl.disable(gl.DEPTH_TEST);
  const shade = target("moonlight", w / 2, h / 2, { format: "R8" }); into(shade); use(program("moonlight", FULL_VS, MOON_FS), { uDomain: DOMAIN, uShadow: { tex: map.tex }, uSun: sun }); full(); baked = true;
}

Scene({
  build,
  size() { Kit.moved(); },
  step(i, instant) {
    if (i < 6 && start !== 0) { light(0); t = Math.min(t, STOPS[i]); } const to = i < 6 ? STOPS[i] : last(), one = to > t && i > 0 && t >= STOPS[Math.max(0, i - 1)] - 0.02; hover = -1; over.forEach((s) => { s.to = 0; });
    tell = i === 5 && (instant || G.calm) ? 9 : 0; if (instant || G.calm) { t = to; clock = null; } else go(to, one && i < 6 ? TAKES[i] : Math.min(4, 0.7 + 0.9 * Math.abs(to - t))); Kit.moved();
  },
  pointer(p) {
    if (G.step !== 6) return; const cam = camera(); let best = [62 * (G.H / 640), -1]; if (p.on) NODES.forEach(([x, y], n) => { const [a, b] = cam.project([x, y, 0.4]), d = Math.hypot(a - p.x, b - p.y); if (d < best[0]) best = [d, n]; });
    if (best[1] !== hover) { hover = best[1]; over.forEach((s, n) => { s.to = n === hover ? 1 : 0; }); } if (p.click && best[1] >= 0) { light(best[1]); t = -0.25; const e = last(); if (G.calm) { t = e; clock = null; Kit.moved(); } else go(e, 0.9 + 1.05 * e); }
  },
  draw(dt) {
    let on = false; if (clock) { clock.at += dt; const u = Math.min(1, clock.at / clock.long); t = clock.from + (clock.to - clock.from) * ease(u); if (u >= 1) { t = clock.to; clock = null; } Kit.moved(); on = true; } if (G.step === 5 && tell < 3) { if (t > 3.55) tell += dt; Kit.moved(); on = true; } for (const s of over) if (s.go(dt)) { Kit.moved(); on = true; }
    if (!baked) bake(); const cam = camera(Kit.jitter), c = G.c;
    /* ---- what burns now */
    const lamp = NODES.map(([x, y], n) => [x, y, level(n) + 0.10 * over[n].x, 0]), lampTint = NODES.map((_, n) => (dist[n] < 99 ? hue(dist[n]) : c.r0)), live = runs.filter((r) => t > r.t0 && t < r.t1 + 0.05).slice(0, 10);
    const place = (r) => { const s = clamp(t - r.t0, 0, r.t1 - r.t0); return onCurve(r.e, r.from ? 1 - s : s); }, meet = (r) => (r.t1 - r.t0 < 0.9 ? 1 + 1.1 * smooth(r.t1 - 0.06, r.t1, t) : 1), fire = live.map((r, i) => [...place(r), 0.15, (0.92 + 0.16 * Math.sin(t * 173 + i * 9) * Math.sin(t * 91 + i)) * smooth(r.t0, r.t0 + 0.02, t) * (t > r.t1 ? Math.exp(-(t - r.t1) * 90) : 1) * meet(r) * 0.40]), fireTint = live.map((r) => V.mix(hue((r.from ? dist[EDGES[r.e][1]] : dist[EDGES[r.e][0]]) + Math.min(t, r.t1) - r.t0), [0.78, 0.98, 1], 0.42));
    const pad = (a, n, z) => [...a, ...Array.from({ length: n - a.length }, () => z)], burn = { uBurn: vec4s(EDGES.map(([a, b]) => { const p = dist[a], q = dist[b]; return p > 98 ? [9e3, 9e3, -1, -1] : p === q ? [p, q, 0.5, 0.5] : p < q ? [p, q, 1, -1] : [p, q, -1, 1]; })), uT: t, uRamp: ramp().flat(), uSpread: spread() };
    const base = { ...cam.set, ...burn, uDomain: DOMAIN, uMiddle: [0.8, 0], uPage: c.page, uMoonDir: MOON, uMoon: [0.026, 0.053, 0.096], uSky: [0.0075, 0.0145, 0.030], uLamp: vec4s(lamp), uLampTint: lampTint.flat(), uFire: vec4s(pad(fire, 10, [0, 0, -9, 0])), uFireTint: pad(fireTint, 10, [0, 0, 0]).flat(), uEnds: vec4s(pad(live.map((r) => [...NODES[EDGES[r.e][0]], ...NODES[EDGES[r.e][1]]]), 10, [0, 0, 0, 0])), uSnow: target("snow", Math.round(DOMAIN[2] * DENSE), Math.round(DOMAIN[3] * DENSE), { mips: true }), uShade: target("moonlight", Math.round(DOMAIN[2] * DENSE) / 2, Math.round(DOMAIN[3] * DENSE) / 2), uCords: target("cords", Math.round(DOMAIN[2] * DENSE), Math.round(DOMAIN[3] * DENSE)) };
    const set = (name, vs, fs, more) => { const p = program(name, vs, fs); use(p, { ...base, ...more }); if (p.u.uFires) gl.uniform1i(p.u.uFires, live.length); const v3 = (k, a) => { if (p.u[k]) gl.uniform3fv(p.u[k], new Float32Array(a)); }; v3("uRamp", burn.uRamp); v3("uLampTint", base.uLampTint); v3("uFireTint", base.uFireTint); return p; };
    /* ---- the bodies */
    Kit.begin(); gl.depthFunc(gl.LEQUAL); set("ground", RAY_VS, GROUND_FS); full(); set("cord", CORD_VS, CORD_FS); bodies.cords.draw(); set("ice", ICE_VS, ICE_FS, { uCloud: { tex: tex.cloud, kind: gl.TEXTURE_3D }, uAt: vec4s(AT), uShift: (Kit.n * 0.618) % 1 }); bodies.ice.draw(gl.TRIANGLES, N);
    /* ---- the light that's added */
    Kit.open(); const A = [], T = []; lamp.forEach(([x, y, k], n) => { if (k > 0.003) { A.push(x, y, 0.45, 2.1); T.push(...V.mul(lampTint[n], 0.05 * k), 0); } }); fire.forEach(([x, y, z, k], i) => { A.push(x, y, z, 1.7, x, y, z, 0.42); T.push(...V.mul(fireTint[i], 0.10 * k), 0, ...V.mul(V.mix(fireTint[i], [0.86, 1, 1], 0.6), 2.6 * k), 0); });
    Kit.add(() => { use(program("flame", FLAME_VS, FLAME_FS), base); { const p = program("flame", FLAME_VS, FLAME_FS); if (p.u.uLampTint) gl.uniform3fv(p.u.uLampTint, new Float32Array(base.uLampTint)); } gl.bindVertexArray(tex.none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); });
    Kit.add(() => { if (A.length) { bodies.haze.set("aAt", new Float32Array(A)); bodies.haze.set("aTint", new Float32Array(T)); use(program("haze", HAZE_VS, HAZE_FS), base); gl.bindVertexArray(bodies.haze.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, A.length / 4); } }, false);
    const smoke = runs.filter((r) => t > r.t0 && t < r.t1 + 0.86).slice(-14); if (smoke.length) Kit.add(() => { set("smoke", SMOKE_VS, SMOKE_FS, { uCurve: { tex: tex.curve }, uRun: vec4s(pad(smoke.map((r) => [r.e, r.from, r.t0, r.t1]), 14, [-1, 0, 0, 0])) }); gl.bindVertexArray(tex.none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 16 * smoke.length); });
    const sparks = runs.filter((r) => t > r.t0 && t < r.t1 + 0.27).slice(0, 14); if (sparks.length) Kit.add(() => { set("spark", SPARK_VS, SPARK_FS, { uCurve: { tex: tex.curve }, uRun: vec4s(pad(sparks.map((r) => [r.e, r.from, r.t0, r.t1]), 14, [-1, 0, 0, 0])), uSize: [Kit.w / 2, Kit.h / 2], uPx: 0.62 * G.dpr * G.q }); gl.bindVertexArray(tex.none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 360 * sparks.length); });
    const more = Kit.show({ glow: 0.085, rim: 110, wide: 1 });
    this.text(cam, lamp); return on || more || !!clock;
  },
  text(cam, lamp) {
    const L = [], k = G.W / 1280, big = Math.round(clamp(27 * k, 24, 31)), small = Math.round(clamp(30 * k, 25, 34));
    NODES.forEach(([x, y], n) => { const lit = clamp(lamp[n][2]), up = G.step === 5 ? smooth(0, 0.45, tell - 0.4 * dist[n]) : G.step === 6 ? smooth(0, 0.08, t - dist[n]) : 0, [a, b] = cam.project([x, y - 0.44, 0.40]), [r, s] = cam.project([x, y + 0.1, 0.86]); L.push({ s: String(n), x: a, y: b, size: big, weight: 700, color: V.mix(G.c.ink, [0.004, 0.012, 0.03], smooth(0.15, 0.6, lit)) }); if (dist[n] < 99) L.push({ s: String(dist[n]), x: r, y: s - 31 * k + 16 * k * (1 - up), size: small, weight: 800, color: V.mix(hue(dist[n]), [0.86, 0.97, 1], 0.5), alpha: up, halo: 1 }); });
    Type.put(L);
  },
});
