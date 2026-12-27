/* The queens on a chessboard as lasers. board.js has the search, look.js has the light, and this file moves the queens. Each step only says where the queens should be at which time, and springs bring them there. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./board.js" + VERSION, "./look.js" + VERSION);
const FAST = search(8, 1).boards, LASTS = [1.7, 3.7, 2.4, 1.8, 4.3, 5.9, 15, 0.1], RUN = [2.2, 11];
let bodies = {}, age = 99, time = 0, calmness = 0, play = null, S = {}, snap = true;
const Q = Array.from({ length: 8 }, () => ({}));
/* The search in fast motion: slowly at first, then about twelve boards in a second, and slowly again at the end */
const pace = (() => { const v = [0]; for (let i = 1; i <= 400; i++) { const u = i / 400; v.push(v[i - 1] + 0.16 + 0.84 * smooth(0.02, 0.30, u) * (1 - 0.86 * smooth(0.90, 1, u))); } return (u) => v[Math.round(clamp(u) * 400)] / v[400]; })();

/* ---- where everything should be in step i after t seconds */
function wanted(i, t) {
  const n = i > 5 ? 8 : 4, w = { size: n / 2, q: Array(8).fill(null), win: 0, bad: [0, 9, 0], aim: [0, 0, 0], mark: [0, 0, 0], no: [0, 0, 0], fast: false };
  const put = (k, r, c, at = -1) => { if (t >= at) { const [x, y] = place(n, r, c); w.q[k] = { x, y, on: t >= at + 0.45 ? 1 : 0 }; } }, look = (r, from, cs, last = 0.35) => { const k = Math.floor((t - from) / 0.35); if (k < 0) return; const [x, y] = place(n, r, cs[Math.min(k, cs.length - 1)]); w.aim = [x, y, t < from + 0.35 * (cs.length - 1) + last ? 1 : 0]; }, row = (r, bad = 0) => { w.mark = [place(n, r, 0)[1], 1, bad]; }, red = (r, from) => { const [x, y] = place(n, r, 0); w.bad = [y, x - 0.4 + (t - from) / 0.35, t > from - 0.2 ? 1 : 0]; };
  if (i === 0) put(0, 1, 1, 0.15);
  if (i === 1) { t < 0.25 ? put(0, 1, 1) : put(0, 0, 0); row(t < 1.2 ? 0 : 1); look(1, 1.3, [0, 1, 2], 0.8); put(1, 1, 2, 2.35); }
  if (i === 2) { put(0, 0, 0); put(1, 1, 2); look(2, 0.3, [0, 1, 2, 3]); red(2, 0.3); row(2, t > 1.6 ? 1 : 0); }
  if (i === 3) { put(0, 0, 0); put(1, 1, t < 0.7 ? 2 : 3); w.bad = [place(4, 2, 0)[1], 9, 0]; row(1); }
  if (i === 4) { put(0, 0, 0); put(1, 1, 3); if (t < 1.8) look(2, 0.25, [0, 1], 0.8); else { look(3, 2.1, [0, 1, 2, 3]); red(3, 2.1); } put(2, 2, 1, 0.95); row(t < 1.9 ? 2 : 3, t > 3.4 ? 1 : 0); }
  if (i === 5) { w.bad = [place(4, 3, 0)[1], 9, 0]; row(t < 0.9 ? 2 : t < 1.5 ? 1 : t < 2.3 ? 0 : t < 3.0 ? 1 : t < 3.7 ? 2 : 3); put(0, 0, t < 1.7 ? 0 : 1); if (t < 1.05) put(1, 1, 3); else put(1, 1, 3, 2.5); if (t < 0.45) put(2, 2, 1); else put(2, 2, 0, 3.2); put(3, 3, 2, 3.9); w.win = t > 5 ? 1 : 0; if (w.win) w.mark[1] = 0; }
  if (i === 6) {
    if (t < 0.7) w.size = 2; if (t >= RUN[0]) { const b = FAST[Math.min(FAST.length - 1, Math.floor(pace((t - RUN[0]) / RUN[1]) * (FAST.length - 1) + 1e-6))]; b.forEach((c, r) => put(r, r, c)); if (b.length) row(b.length - 1); w.fast = t < RUN[0] + RUN[1]; }
    w.win = t > RUN[0] + RUN[1] + 0.5 ? 1 : 0; if (w.win) w.mark[1] = 0;
  }
  if (i === 7) { play.list.forEach((q) => put(q.k, q.r, q.c)); w.win = play.list.length === 8 ? 1 : 0; if (play.over) w.aim = [...place(8, ...play.over), 0.75]; if (play.no) w.no = [...place(8, ...play.no.at), G.now - play.no.t < 0.45 ? 1 : 0]; }
  return w;
}

/* ------------------------------------------------------------------ bodies */
const ball = (c, r, n = 10) => { const b = lathe(Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / n; return [Math.max(0, r * Math.cos(a)), r * Math.sin(a)]; }), 14); for (let i = 0; i < b.P.length; i += 3) for (let k = 0; k < 3; k++) b.P[i + k] += c[k]; return b; };
function queen() {
  const P = [[0.262, 0], [0.262, 0], [0.284, 0.016], [0.284, 0.066], [0.260, 0.088], [0.260, 0.088], [0.214, 0.100], [0.222, 0.122], [0.206, 0.150], [0.206, 0.150], [0.160, 0.172]]; for (let i = 0; i <= 12; i++) { const u = i / 12; P.push([0.068 + 0.080 * (1 - u) ** 2.2, 0.178 + 0.405 * u]); }
  P.push([0.068, 0.585], [0.112, 0.598], [0.124, 0.614], [0.112, 0.630], [0.078, 0.642], [0.078, 0.642], [0.066, 0.658]); for (let i = 1; i <= 8; i++) { const u = i / 8; P.push([0.066 + 0.080 * u ** 1.5, 0.658 + 0.170 * u]); } P.push([0.150, 0.840], [0.154, 0.858], [0.148, 0.868], [0.138, 0.866], [0.138, 0.866], [0.122, 0.806], [0.092, 0.778], [0.062, 0.782], [0.040, 0.822], [0.028, 0.862], [0.026, 0.872]);
  return join([lathe(P, 52), ball([0, 0, 0.900], 0.036), ...Array.from({ length: 8 }, (_, k) => { const c = Math.cos((k * Math.PI) / 4), s = Math.sin((k * Math.PI) / 4); return [tube([[0.146 * c, 0.146 * s, 0.852], [0.152 * c, 0.152 * s, 0.886], [0.159 * c, 0.159 * s, 0.918]], (u) => 0.021 * (1 - 0.72 * u), 8), ball([0.160 * c, 0.160 * s, 0.924], 0.0125, 6)]; }).flat()]);
}
function build() { Kit.start(); dice(); bodies.plate = body(box([0, 0, -0.05], [0.485, 0.485, 0.05], 0.018, 3)); bodies.frame = body(box([0, 0, -0.022], [1, 0.054, 0.120], 0.014, 3)); bodies.queen = body(queen()); bodies.plate.side = bodies.frame.side = gl.BACK; }
const settle = () => { S = { size: spring(2, { half: 0.34 }), win: spring(0, { half: 0.22 }), bad: spring(0, { half: 0.09 }), aim: spring([0, 0], { half: 0.045 }), aimOn: spring(0, { half: 0.07 }), mark: spring(0, { half: 0.07 }), markOn: spring(0, { half: 0.12 }), markBad: spring(0, { half: 0.12 }), no: spring(0, { half: 0.06 }) }; for (const q of Q) Object.assign(q, { x: spring(0), y: spring(0), up: spring(0, { half: 0.13 }), on: spring(0, { half: 0.09 }) }); };

/* ------------------------------------------------------------------ camera: the whole board with its frame, and the queens in the last row */
function camera(size, jitter = [0, 0]) {
  const up = (47 * Math.PI) / 180, far = 5.6 * size + 2, a = G.W / G.H, at = [0, 0, 0], eye = [0, -far * Math.cos(up), far * Math.sin(up)], half = size * 1.2, o = { eye, at, wide: (half * a) / far, high: half / far, near: far - 2 * size - 2, far: far + 30, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }, c = lens(o), e = size + 0.17; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const q of [[-e, -e, -0.1], [e, -e, -0.1], [-e, e, 0.1], [e, e, 0.1], [0.5 - size, size - 0.5, 0.95], [size - 0.5, size - 0.5, 0.95]]) { const p = c.project(q), u = (2 * p[0]) / G.W - 1, v = 1 - (2 * p[1]) / G.H; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const k = Math.max((x1 - x0) / 2 / 0.93, (y1 - y0) / 2 / 0.875); return lens({ ...o, wide: o.wide * k, high: o.high * k, shift: [-(x0 + x1) / 2 / k, -(y0 + y1) / 2 / k], jitter });
}

/* ------------------------------------------------------------------ the free play */
const begin = () => ({ list: [], over: null, no: null });
/* A queen is taller than its square, so a click on its body counts too */
function under(x, y) {
  const c = camera(4); let best = null, near = 1e9; for (const q of play.list) { const [u, v] = place(8, q.r, q.c), a = c.project([u, v, 0.05]), b = c.project([u, v, 0.92]), t = clamp((y - a[1]) / (b[1] - a[1] || 1)), d = Math.hypot(x - mix(a[0], b[0], t), y - mix(a[1], b[1], t)); if (d < mix(0.28, 0.17, t) * c.scale(a[2]) + 3 && d < near) { near = d; best = [q.r, q.c]; } }
  if (best) return best; const g = c.ground(x, y, 0), k = Math.floor(g[0] + 4), r = Math.floor(4 - g[1]); return k >= 0 && k < 8 && r >= 0 && r < 8 ? [r, k] : null;
}
const WORDS = ["", "one queen", "two queens", "three queens", "four queens", "five queens", "six queens", "seven queens", "eight queens"], cells = () => play.list.map((q) => [q.r, q.c]);
const SANAT = ["", "yksi kuningatar", "kaksi kuningatarta", "kolme kuningatarta", "neljä kuningatarta", "viisi kuningatarta", "kuusi kuningatarta", "seitsemän kuningatarta"];
function kerro(n, d) {
  if (n === 8) return "Löysit yhden 92 ratkaisusta. Mikään kahdeksasta kuningattaresta ei ole säteessä.";
  if (!n) return "Lauta on taas tyhjä. Klikkaa mitä tahansa ruutua, niin siihen tulee kuningatar."; if (!d) return `Säteet osuvat nyt jokaiseen ruutuun, mutta laudalla on vasta ${SANAT[n]}. Klikkaa kuningatarta, niin se lähtee pois.`;
  return `Laudalla on ${SANAT[n]}, ja ${d === 1 ? "yksi ruutu on" : `${d} ruutua on`} vielä pimeänä.`;
}
function told() {
  const n = play.list.length, d = dark(8, cells()).length; if (G.lang === "fi") return kerro(n, d);
  if (n === 8) return "You've found one of the 92 solutions. None of the eight queens stands in a beam.";
  if (!n) return "The board is empty again. Click on any square to put a queen there."; if (!d) return `Now every square is hit, although there ${n === 1 ? "is" : "are"} only ${WORDS[n]}. Click on one of them to take it away.`;
  return `That's ${WORDS[n]}, and ${d === 1 ? "one square is" : `${d} squares are`} still dark.`;
}

Scene({
  build() { build(); if (!S.size) settle(); snap = true; }, longest: 0.06,
  size() { Kit.moved(); },
  step(i, instant) { Kit.moved(); play = i === 7 ? begin() : null; if (instant || G.calm) { age = 99; snap = true; } else age = 0; },
  pointer(p) {
    if (G.step !== 7 || !play) return; const at = p.on || p.click ? under(p.x, p.y) : null, own = at && play.list.find((q) => q.r === at[0] && q.c === at[1]), free = at && !own && !play.list.some((q) => hits([q.r, q.c], at)), over = own || free ? at : null; if (String(over) !== String(play.over)) { play.over = over; Kit.moved(); } if (!p.click || !at) return;
    if (own) play.list = play.list.filter((q) => q !== own); else if (free) { const k = [0, 1, 2, 3, 4, 5, 6, 7].filter((j) => !play.list.some((q) => q.k === j)).sort((a, b) => Q[a].up.x - Q[b].up.x)[0]; play.list.push({ k, r: at[0], c: at[1] }); play.over = null; } else { play.no = { at, t: G.now }; postMessage({ type: "say", text: G.lang === "fi" ? "Säde osuu tähän ruutuun, joten kuningatar ei voi olla siinä. Valitse pimeä ruutu." : "A beam hits this square, and no queen may stand here. Take a dark one." }); Kit.moved(); return; }
    postMessage({ type: "say", text: told() }); Kit.moved(); if (G.calm) snap = true;
  },
  draw(dt) {
    let on = false; if (age < LASTS[G.step] + 0.05) { age += dt; on = true; } const w = wanted(G.step, age), go = (s, to) => { s.to = to; if (snap) s.set(to); else if (s.go(dt)) on = true; return s.x; };
    Q.forEach((q, k) => { const t = w.q[k], f = w.fast; q.x.half = q.y.half = f ? 0.045 : 0.12; q.up.half = f ? 0.04 : 0.13; q.on.half = f ? 0.05 : 0.09; if (t && (q.up.x < 0.05 || snap)) { q.x.set(t.x); q.y.set(t.y); } go(q.x, t ? t.x : q.x.to); go(q.y, t ? t.y : q.y.to); go(q.on, t ? t.on : 0); go(q.up, t ? 1 : f || q.on.x < 0.3 ? 0 : q.up.to); if (!t && q.up.to > 0) on = true; });
    const size = go(S.size, w.size), win = go(S.win, w.win), bad = go(S.bad, w.bad[2]), aim = go(S.aimOn, w.aim[2]), no = go(S.no, w.no[2]); if (aim < 0.02) S.aim.set([w.aim[0], w.aim[1]]); const at = go(S.aim, [w.aim[0], w.aim[1]]); if (S.markOn.x < 0.02) S.mark.set(w.mark[0]); if (w.no[2]) on = true;
    const mark = [go(S.mark, w.mark[1] ? w.mark[0] : S.mark.to), go(S.markOn, w.mark[1]), go(S.markBad, w.mark[2])]; snap = false;
    calmness = G.calm ? 0 : clamp(calmness + (on ? dt / 0.4 : -dt / 2.6)); if (calmness > 0) on = true; time += on ? dt * smooth(0, 1, calmness) : 0; if (on) Kit.moved();
    const c = camera(size, Kit.jitter), W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), all = { ...c.set, uDice: dice(), uQ: vec4s(Q.map((q) => [q.x.x, q.y.x, clamp(q.up.x), clamp(q.on.x, 0, 1.2)])), uLaser: V.mix([0.030, 0.46, 0.95], V.mul(G.c.ok, 0.56), win), uRed: [1.0, 0.115, 0.125], uMoonDir: V.unit([-0.42, 0.34, 0.80]), uMoon: [0.30, 0.42, 0.56], uSky: [0.016, 0.032, 0.056], uPage: G.c.page, uTime: time, uSize: size, uView: [W, H], uBad: [w.bad[0], w.bad[1], bad, 0], uNo: [w.no[0], w.no[1], no, 0] };
    const mirror = target("mirror", W / 2, H / 2, { depth: true, mips: true }), more = { ...all, uMirror: mirror, uAim: [at[0], at[1], aim, 0], uMark: [...mark, 0] };
    const queens = (flip) => { use(program("queen", QUEEN_VS, QUEEN_FS), { ...all, uFlip: flip }); bodies.queen.draw(gl.TRIANGLES, 8); }, frame = (flip) => { use(program("frame", FRAME_VS, FRAME_FS), { ...more, uMirror: 0, uFlip: flip }); bodies.frame.draw(gl.TRIANGLES, 4); }, beams = (flip) => { use(program("beam", BEAM_VS, BEAM_FS), { ...all, uFlip: flip }); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 64); };
    into(mirror); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); queens(-1); frame(-1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); beams(-1); gl.disable(gl.BLEND); gl.depthMask(true); smaller(mirror);
    Kit.begin(W, H); use(program("ground", GROUND_VS, GROUND_FS), { ...more, uFlip: 1 }); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); use(program("plate", PLATE_VS, PLATE_FS), { ...more, uFlip: 1 }); bodies.plate.draw(gl.TRIANGLES, 64); frame(1); queens(1);
    Kit.open(); Kit.add(() => beams(1)); const rest = Kit.show({ glow: 0.085, rim: 54 }); return on || rest;
  },
});
