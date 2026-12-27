/* Merge sort lets rivers flow together. story.js says what happens, land.js has the snow field, water.js the rivers and the light on them, ice.js the floes, the gates and the numbers,
   trace.js the lines of light in step 5. This file knows which step it is and draws one picture after the other. When nothing moves any more, nothing is drawn. */
"use strict";
const VERSION = self.location.search;      // all files of a scene have the version of this one
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./story.js" + VERSION, "./land.js" + VERSION, "./water.js" + VERSION, "./ice.js" + VERSION, "./trace.js" + VERSION);
const LIGHT = { uMoon: MOON, uSky: SKY, uMoonDir: MOONLIGHT }, RIM = 16, DT = TICK * KEEP;
const OUT = 0.36, IN = [0.30, 0.80], START = 0.44;         // a jump, in seconds: the old floes go out, the new ones come, and then the clock of the new step starts
let P = null, R = {}, step = 0, u = 0, t = 0;              // u: the time in the run of the steps 0 to 3. t: the time in every other step
let finish = false, back = false, jump = null, shown = null, free = null, clock = 0, flowing = 0, visible = 1, half = null, was = null, focus = null, still = false;      // still: the picture on the screen shows a state in which nothing moves

/* ------------------------------------------------------------------ the plan for this canvas */
/* In a chapter the canvas is always twice as wide as high, so the plan and its runs stay the same while its size changes */
const plans = new Map();
function planned() {
  const two = Math.abs(G.W / G.H - 2) < 0.013, key = two ? "2" : `${G.W}|${G.H}`; let q = plans.get(key); if (!q) { q = two ? plan(1280, 640) : plan(G.W, G.H); if (plans.size > 3) plans.delete(plans.keys().next().value); plans.set(key, q); } const k = G.W / q.w;
  if (P !== q) { if (P) { const at = step < 4 ? u - begin(P) : 0; jump = null; P = q; if (step < 4) u = begin(P) + at; if (free) { const n = free.run.out.frames; free.run = started(P, free.nums, FREE); until(free.run, (o) => o.frames >= n); } } P = q; half = focus = null; clearTimeout(ahead); ahead = setTimeout(prepare, 100); } P.k = k;
}
/* Both runs are computed in advance, a few milliseconds at a time. So a jump to any step can begin at once */
let ahead = 0; const prepare = () => { const r = ["river", "wrong"].map((n) => running(P, n)).find((r) => !r.out.done); if (r) { until(r, () => false, 4); ahead = setTimeout(prepare, 8); } };
const begin = (P) => (step ? until(running(P, "river"), (o) => o.ends.length >= step).ends[step - 1] : 0);

/* ------------------------------------------------------------------ what is there now: the floes, the gaps, the lamp and the lines */
const NONE = { lamp: 0, trace: 0, lines: 1, shine: [1, 1, 1, 1, 1, 1, 1], speed: 1 };
function onRiver(dt) {                                     // steps 0 to 3 are one run. If somebody is quicker than the floes, they hurry until the next step begins
  const r = running(P, "river"), from = begin(P); if (back) u = from; if (finish) u = until(r, (o) => o.ends.length > step).ends[step]; const late = from - u, rate = late > 0 ? clamp(6 * late, 1, 14) : 1; u += dt * rate;
  const end = until(r, (o) => o.ends.length > step || o.frames * DT > u + 0.1).ends[step] ?? Infinity; u = Math.min(u, end); until(r, () => false, 3); return { ...NONE, ...moment(r.out, u), busy: u < end, speed: Math.min(rate, 2.5) };
}
function onWrong(dt) {
  const r = running(P, "wrong"), from = until(r, (o) => o.ends.length).ends[0]; if (back) t = 0; if (finish) { until(r, () => false); t = r.out.ends[1] - from; } t += dt; const end = until(r, (o) => o.ends.length > 1 || o.frames * DT > from + t + 0.1).ends[1] ?? Infinity; t = Math.min(t, end - from); until(r, () => false, 3);
  const stuck = r.out.done ? r.out.passed[r.out.passed.length - 1].t - from : 99; return { ...NONE, ...moment(r.out, from + t), lamp: smooth(stuck + 1.1, stuck + 1.7, t), busy: from + t < end };
}
/* The lines run from gate to gate, and at each gate they wait a little, so that one can count: one, two, three */
const LEGS = [[0.15, 1.25], [1.45, 2.75], [2.95, 4.25], [4.25, 5.9]];
function onTrace(dt) {
  const r = until(running(P, "river"), () => false); if (back) t = 0; const end = LEGS[3][1] + 0.1; if (finish) t = end; t = Math.min(end, t + dt); const now = LEGS.reduce((s, [a, b]) => s + clamp((t - a) / (b - a)), 0), m = moment(r, r.ends[3]); Trace.lay(P, LIST, m.floes); const first = P.routes.map((o, i) => ({ i, n: LIST[i], x: o.X[o.start], y: o.Y[o.start], turn: 0, light: 0, show: 0, ink: smooth(0, 0.5, t), ink_: shining({ tint: TINTS[LIST[i]], light: smooth(0, 0.5, t), show: 1 }).map((v) => v * 0.92 + 0.06), mute: true, ghost: true }));      // the numbers of the list, at the beginning of their lines
  return { ...NONE, ...m, floes: [...m.floes, ...first], gaps: P.gates.map((g, i) => 2 * (half[i] - 5) * smooth(g.level - 0.62, g.level - 0.10, now)), shine: NONE.shine.map(() => 0.34), trace: now, busy: t < end, speed: 0.55 };
}
function onPlay(dt) {
  const f = free, r = f.run; if (finish && f.on) { until(r, () => false); f.wait = 0; f.t = r.out.ends[0]; } f.s = f.s.map((s) => s + (G.calm ? 9 : dt)); if (f.on) { f.wait -= dt; if (f.wait < 0) { f.t += Math.min(dt, -f.wait); f.wait = 0; } } until(r, (o) => o.frames * DT > f.t + 0.1); until(r, () => false, 3);
  const end = r.out.done ? r.out.ends[0] : Infinity; f.t = Math.min(f.t, end); if (f.on && !f.said && f.t >= end - 0.4) { f.said = true; const row = r.out.order[6].map((i) => f.nums[i]).join(", "); postMessage({ type: "say", text: G.lang === "fi" ? `Tällä kertaa järjestys on ${row}.` : `This time the floes come out as ${row}.` }); }
  const m = moment(r.out, f.t), floes = []; m.floes.forEach((q) => { const i = q.i, e = smooth(0, 0.36, f.s[i]); if (e >= 1) { floes.push(q); return; } const v = mix(f.from[i], f.nums[i], e), a = Math.floor(v), k = v - a, body = { ...q, wide: wide(v), cut: wide(v) / 2, tint: TINTS[a].map((x, j) => mix(x, TINTS[Math.min(9, a + 1)][j], k)) };      // while its number changes, the floe is as wide as the number in between, and it has its colour
    floes.push({ ...body, n: f.was[i], ink: 1 - smooth(0, 0.45, e) }, { ...body, show: smooth(0.3, 0.9, e), ink: smooth(0.6, 0.98, e), mute: true }); });
  return { ...NONE, ...m, floes, busy: (f.on && (f.wait > 0 || f.t < end)) || f.s.some((s) => s < 0.36), speed: f.wait > 0 ? 0.35 : 1 };
}
const fresh = (nums) => ({ nums, was: nums.slice(), from: nums.slice(), s: Array(8).fill(9), run: started(P, nums, FREE), t: 0, wait: 0, on: false, said: false });

/* A jump: the old floes go out, and only then the new ones come, so no two of them ever lie on each other. A floe that's in the same place before and after just stays there */
function joined(s) {
  const own = (f) => ({ wide: wide(f.n), tint: TINTS[f.n], show: 1, ...f }), list = s.floes.map(own); if (!jump) return { ...s, floes: list }; const q = jump.s, o = jump.old, out = 1 - smooth(0, OUT, q), come = smooth(...IN, q), floes = [];
  for (const f of o.floes) { const g = list.find((g) => g.i === f.i && g.n === f.n && !g.mute && !f.mute && !f.ghost && Math.hypot(g.x - f.x, g.y - f.y) < 3); if (g && !g.kept) g.kept = f; else if (out > 0.01) floes.push({ ...f, show: f.show * out, ink: (f.ink ?? f.show) * out * out }); }
  for (const g of list) floes.push(g.kept ? { ...g, show: mix(g.kept.show, 1, come), light: mix(g.kept.light, g.light, smooth(0, 0.5, q)) } : { ...g, show: g.show * come, ink: (g.ink ?? g.show) * come * come }); const e = smooth(0.05, 0.7, q);
  return { ...s, floes: floes.filter((f) => f.show > 0.01 || f.ink > 0.01).slice(-24), gaps: s.gaps.map((g, i) => mix(o.gaps[i], g, e)), shine: s.shine.map((g, i) => mix(o.shine[i], g, e)), lamp: Math.max(o.lamp * out, s.lamp), ...(o.trace > 0 && out > 0.01 ? { trace: o.trace, lines: o.lines * out } : {}) };
}

/* ------------------------------------------------------------------ the picture */
/* Half of the breadth of the river at each gate */
const halves = (n) => [0, 1, 2, 3, 4, 5, 6].map((g) => room(Math.max(...(g < 4 ? n.slice(2 * g, 2 * g + 2) : g < 6 ? n.slice(4 * (g - 4), 4 * (g - 4) + 4) : n))));
/* The darkest places of the picture get the colour of the page. The film makes weak light a little bluer than the page, and one could see that as a dark frame. The colour is the same everywhere, so the corners know it */
const EVEN_VS = `${HEAD}${FILM.slice(0, FILM.indexOf("vec3 film("))}uniform float uLift; uniform vec3 uPage; out vec2 vUV; flat out vec3 vAdd; void main() { vUV = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vAdd = max(srgb(uPage) - srgb(clean(uLift * uPage)), 0.); gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;
const even = (lift, rim) => { into(null); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(program("even", EVEN_VS, `${HEAD}uniform float uRim; uniform vec2 uSize; in vec2 vUV; flat in vec3 vAdd; out vec4 o; void main() { vec2 q = min(vUV, 1. - vUV) * uSize; o = vec4(vAdd * smoothstep(0., uRim, q.x) * smoothstep(0., uRim, q.y), 0.); }`), { uLift: lift, uRim: rim, uSize: [G.W, G.H], uPage: G.c.page }); full(); gl.disable(gl.BLEND); };
/* The snow and the water, and the light on them */
function ground(s, moving) {
  const m = Kit.main, q = moving && G.q < 0.97 ? G.q : 1, T = q < 1 ? target("ground", G.w * q, G.h * q) : m, F = [], C = []; for (const f of s.floes) if (!f.mute && f.show > 0.003 && F.length < 16) { F.push([f.x, f.y, f.wide / 2, f.show * (0.10 + 0.90 * f.light) * (1 + 0.35 * (f.over || 0))]); C.push([...shining(f), f.show]); } const n = F.length; while (F.length < 16) { F.push([0, 0, 0, 0]); C.push([0, 0, 0, 0]); }
  const light = { ...Land.uni, uFloe: F.flat(), uTint: C.flat(), uFloes: n }, L = target("lamps", P.w / 2, P.h / 2, { count: 2 }); into(L); use(program("lamps", FULL_VS, LAMPS), { ...light, uGap: s.gaps.flatMap((g, i) => [g, Math.min(1, g / 5) * s.shine[i], 0]), uGate: P.gates.flatMap((g) => [g.x, g.y, 0]) }); full();
  into(T); use(program("picture", FULL_VS, PICTURE), { ...light, uSight: Land.shown, uShape: { tex: Land.shown.all[1] }, uStream: Stream.map, uStreaks: R.streaks, uLamps: { tex: L.all[0] }, uNear: { tex: L.all[1] }, uFocus: focus, uClock: clock, uFlow: visible, uUnit: P.w / T.w, uSplit: T === m ? 0 : 1, uMoonlight: MOON }); full();
  if (T !== m) { into(m); use(program("join", FULL_VS, JOIN), { uTex: T, uSight: Land.shown }); full(); }
}
/* Where the moonlight is a little stronger: where something happens */
const spots = () => { const g = P.gates; return [[P.w / 2, g[0].y - 60, 0.75], [P.w / 2, g[0].y, 0.75], [P.w / 2, g[4].y - 20, 0.75], [g[6].x - 60, g[6].y - 10, 0.75], [g[6].x - 60, g[6].y - 40, 0.75], [P.w / 2, P.h / 2, 0], [P.w / 2, P.h / 2, 0]][step]; };
/* Which floe is under the pointer. A narrow one has a wider place, so that it's easy to hit */
const under = (p) => { if (step !== 6 || !shown || !P || !p.on) return -1; let best = -1, d = 1; for (const f of shown.floes) if (!f.mute && f.show > 0.5) { const e = Math.max(Math.abs(p.x / P.k - f.x) / Math.max(f.wide / 2 + 5, 17 / P.k), Math.abs(p.y / P.k - f.y) / 33); if (e < d) { d = e; best = f.i; } } return best; };
const over = new Float32Array(8);

Scene({
  longest: 0.1,
  build() {
    Kit.start(); still = false; Land.key = Land.seen = Stream.key = ""; Ice.start(); Trace.start(); const S = target("streaks", 1024, 512, { format: "RGBA8", mips: true, wrap: true }); into(S); use(program("streaks", FULL_VS, STREAKS)); full(); smaller(S); R = { streaks: S }; program("move", FULL_VS, MOVE);      // it's needed at the first click in step 6, and then nobody should wait for it
  },
  step(i, instant) {
    const was = step; step = i; if (i === 6 && was === 6 && instant && free) return; back = finish = false; if (i !== 6) free = null;      // after a lost context the free play goes on with its numbers
    if (instant) { finish = true; jump = null; if (i === 6) free = null; return; } if (!shown) return; const on = i < 4 && was < i && !jump && begin(P) - u < 12; if (on) return; jump = { old: shown, s: 0 }; back = true; if (i === 6) free = null;
  },
  pointer(p) {
    const i = under(p); if (i < 0 || !p.click || !free) return; const f = free, away = f.on && f.t > 0; f.was[i] = f.nums[i]; f.from[i] = f.nums[i] + (f.s[i] < 0.36 ? (f.from[i] - f.nums[i]) * (1 - smooth(0, 0.36, f.s[i])) : 0); f.nums[i] = (f.nums[i] % 9) + 1; f.s[i] = away ? 9 : 0;
    if (away) jump = { old: shown, s: 0 }; Object.assign(f, { run: started(P, f.nums, FREE), t: 0, wait: 0.8, on: true, said: false }); if (G.calm) finish = true;
  },
  draw(dt) {
    planned(); if (step === 6 && !free) free = fresh(LIST.slice()); if (G.calm) finish = true; const nums = free ? free.nums : LIST, to = halves(nums); Ice.size(P); const other = Land.lay(P, nums); half = half || to;
    /* the lines of the current: when the rivers change, the old ones go out before the new ones come */
    const key = `${P.w}|${P.h}|${nums}`; if (Stream.key !== key) { visible = Math.max(0, visible - dt / 0.16); if (!Stream.key || G.calm || visible <= 0 || !shown || shown.plan !== P) { Stream.lay(P, nums); visible = G.calm || !shown ? 1 : visible; } } else visible = Math.min(1, visible + dt / 0.4);
    if (jump) { jump.s += dt; if (jump.s > 0.85) jump = null; } const go = jump && jump.s < START ? 0 : dt, now = [onRiver, onRiver, onRiver, onRiver, onWrong, onTrace, onPlay][step](go); back = false; const s = joined(now); s.plan = P;
    /* the water stands still about a second after the floes */
    const want = now.busy && go ? now.speed : 0; flowing = G.calm || finish ? 0 : mix(flowing, want, 1 - Math.exp(-dt / (want ? 0.22 : 0.38))); if (!want && flowing < 0.012) flowing = 0; clock += dt * SPEED * flowing;
    const spot = spots(), far = focus ? Math.hypot(focus[0] - spot[0], focus[1] - spot[1]) + 100 * Math.abs(focus[2] - spot[2]) : 0; focus = !focus || finish || far < 0.7 ? spot : focus.map((x, i) => mix(x, spot[i], 1 - Math.exp(-dt / 0.55)));
    const at = under(G.pointer); let glows = false; for (let i = 0; i < 8; i++) { const w = i === at ? 1 : 0; if (Math.abs(over[i] - w) > 0.01) { over[i] = mix(over[i], w, 1 - Math.exp(-dt / 0.07)); glows = true; } else over[i] = w; } for (const f of s.floes) f.over = over[f.i];
    const moving = now.busy || !!jump || flowing > 0 || far >= 0.7 || visible < 1 || glows || Land.go !== null, more = Land.look(P, moving); if (other) was = half; Land.follow(P, dt); half = Land.go === null ? to : to.map((h, i) => mix(was[i], h, Land.e)); shown = s; finish = false;      // the arms of the gates always reach the banks
    if (!moving && still && Land.row) return true; still = !moving;      // when only the land gets better, the picture waits until the next pass over it is complete
    const m = (Kit.main = target("light", G.w, G.h)); Kit.w = m.w; Kit.h = m.h; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); ground(s, moving); Trace.draw(P, s.trace, s.lines); Ice.arms(P, s.gaps, half, LIGHT); Ice.draw(P, s.floes, LIGHT); Ice.beams(P, s.gaps, s.shine); Trace.points(P, s.trace, s.lines); Ice.lamp(P, half, s.lamp);
    Kit.show({ glow: 0.10, over: 1.0, rim: RIM, still: false, lift: 0.85 }); even(0.85, RIM); Ice.write(P, s.floes); return moving || more;
  },
});
