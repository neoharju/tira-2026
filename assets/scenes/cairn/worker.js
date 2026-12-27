/* A stack as a cairn. Two cairns and a row of stones on the beach: every stone is in exactly one of these three lists. */
"use strict";
const VERSION = self.location.search;
importScripts("../base.js" + VERSION, "../kit.js" + VERSION, "./look.js" + VERSION);
const LAST = 4, LEFT = [-1.75, 0.25], RIGHT = [1.75, 0.25], FLY = 0.85, FI = () => G.lang === "fi"; let lists = null, moves = [], fly = null, spots = null, shake = 0, wobble = 0, at = -1, wait = 0, time = 0, rest = 0, over = -1, warm = Array(STONES).fill(0);
const YAW = [0.3, 1.4, 2.5, 0.75, 1.95, 5.8];
/* Where the stone k would lie at the place n of a list */
function spot(name, n, list) { if (name === "beach") return [-3.72 + 1.49 * n, -1.55 + 0.10 * Math.sin(n * 2.1), FORM[list[n]][2] * 0.93]; let z = 0; for (let i = 0; i < n; i++) z += 2 * FORM[list[i]][2] * 0.955; const p = name === "a" ? LEFT : RIGHT, k = list[n]; return [p[0] + 0.05 * Math.sin(k * 2.3 + n), p[1] + 0.04 * Math.cos(k * 1.7 + n), z + FORM[k][2] * 0.955]; }
const home = (k) => { for (const name of ["beach", "a", "b"]) { const n = lists[name].indexOf(k); if (n >= 0) return spot(name, n, lists[name]); } };
/* The beach keeps a gap where a stone was, so that the others stay where they are */
function take(from) { if (from === "beach") { const n = lists.beach.findIndex((k) => k >= 0), k = lists.beach[n]; lists.beach[n] = -1; return k; } return lists[from].pop(); }
function put(to, k) { if (to === "beach") lists.beach[k] = k; else lists[to].push(k); }
const START = [{ beach: [0, 1, 2, 3, 4, 5], a: [], b: [] }, { beach: [0, 1, 2, 3, 4, 5], a: [], b: [] }, { beach: [-1, -1, -1, -1, -1, -1], a: [0, 1, 2, 3, 4, 5], b: [] }, { beach: [-1, -1, -1, -1, 4, 5], a: [0, 1, 2, 3], b: [] }, { beach: [-1, -1, -1, -1, 4, 5], a: [], b: [3, 2, 1, 0] }], PLAN = [[], Array(6).fill(["beach", "a"]), Array(2).fill(["a", "beach"]), Array(4).fill(["a", "b"]), []];
function begin(i, now) { at = i; over = -1; fly = null; lists = { beach: [...START[i].beach], a: [...START[i].a], b: [...START[i].b] }; moves = PLAN[i].map((m) => [...m]); wait = 0.6; if (now) { for (const [f, t] of moves) put(t, take(f)); moves = []; } }
const camera = () => { const a = G.W / G.H, far = 11, half = Math.max(5.25, 2.62 * a); return lens({ eye: [0, -far * 0.985, 2.95], at: [0, 0, 1.18], wide: half / far, high: half / far / a, near: 1, far: 90, w: Math.round(G.w * G.q), h: Math.round(G.h * G.q) }); };
const turn = (yaw, tilt) => { const c = Math.cos(yaw), s = Math.sin(yaw), C = Math.cos(tilt), S = Math.sin(tilt); return [c, -s * C, s * S, s, c * C, -c * S, 0, S, C]; };
Scene({
  longest: 0.05,
  build() { Kit.start(); dice(); if (at < 0) begin(G.step, true); },
  step(i, instant) { begin(i, instant || G.calm); rest = 0; },
  pointer(p) {
    if (G.step !== LAST) return; const c = camera(); let best = -1, d = 1; if (p.on || p.click) spots.forEach((s, k) => { const q = c.project(s), r = c.project([s[0] + FORM[k][0], s[1], s[2]])[0] - q[0], e = Math.hypot((q[0] - p.x) / r, (q[1] - p.y) / (r * 0.42)); if (e < d) { d = e; best = k; } }); if (best !== over) { over = best; rest = 0; } if (!p.click || best < 0 || fly || moves.length) return; rest = 0;
    const from = ["beach", "a", "b"].find((n) => lists[n].includes(best)), top = from === "beach" || lists[from][lists[from].length - 1] === best; if (!top) { const n = lists[from].length - 1 - lists[from].indexOf(best); shake = 1; wobble = from === "a" ? 0 : 1; postMessage({ type: "say", text: FI() ? `Tämän kiven päällä on vielä ${n === 1 ? "yksi kivi" : `${n} kiveä`}. Pinosta voi ottaa vain päällimmäisen.` : `There ${n === 1 ? "is one stone" : `are ${n} stones`} on top of this one. We can only take the top stone of a stack.` }); return; }
    const to = from === "a" ? "b" : "a"; if (from === "beach") { const k = best; lists.beach[k] = -1; fly = { k, from: spots[k], to: "a", t: 0 }; } else moves.push([from, to]); postMessage({ type: "say", text: FI() ? (from === "beach" ? "`push`: kivi menee vasemman pinon päällimmäiseksi." : "`pop` ja `push`: kivi siirtyy toisen pinon päällimmäiseksi.") : from === "beach" ? "`push`: the stone goes on top of the left stack." : "`pop` and `push`: the stone moves to the top of the other stack." });
    if (G.calm) { if (fly) { put(fly.to, fly.k); fly = null; } for (const [f, t] of moves) put(t, take(f)); moves = []; }
  },
  draw(dt) {
    let busy = false; if (wait > 0) { wait -= dt; busy = true; } else if (fly) { fly.t += dt / FLY; busy = true; if (fly.t >= 1) { put(fly.to, fly.k); fly = null; wait = 0.22; } } else if (moves.length) { const [f, t] = moves.shift(), k = lists[f][f === "beach" ? lists.beach.findIndex((x) => x >= 0) : lists[f].length - 1], from = home(k); take(f); fly = { k, from, to: t, t: 0 }; busy = true; }
    if (shake > 0) { shake = Math.max(0, shake - dt / 0.9); busy = true; } rest = busy ? 0 : rest + dt; const live = G.calm ? 0 : 1 - smooth(6, 9, rest); time += dt * live; if (live > 0) busy = true;
    const tilt = Array(STONES).fill(0); spots = Array.from({ length: STONES }, (_, k) => { if (fly && fly.k === k) { const end = [...lists[fly.to]]; if (fly.to === "beach") end[k] = k; else end.push(k); const to = spot(fly.to, fly.to === "beach" ? k : end.length - 1, end), u = smooth(0, 1, clamp(fly.t, 0, 1)), high = Math.max(fly.from[2], to[2]) + 0.75, z = u < 0.5 ? mix(fly.from[2], high, 1 - (1 - u * 2) ** 2) : mix(to[2], high, 1 - (u * 2 - 1) ** 2); tilt[k] = 0.16 * Math.sin(u * Math.PI); return [mix(fly.from[0], to[0], u), mix(fly.from[1], to[1], u), z]; } const s = home(k); if (shake > 0 && lists[wobble ? "b" : "a"].includes(k)) { const w = Math.sin((1 - shake) * 26) * shake * shake * 0.05; s[0] += w * s[2]; tilt[k] = w * 0.8; } return s; });
    const tops = [lists.a[lists.a.length - 1], lists.b[lists.b.length - 1]]; warm = warm.map((w, k) => { const to = (tops.includes(k) && !(fly && fly.k === k)) || (fly && fly.k === k) ? 1 : k === over ? 0.6 : 0, v = w + (to - w) * (1 - Math.exp(-dt / 0.12)); if (G.calm) return to; if (Math.abs(v - to) > 0.01) busy = true; return v; });
    const W = Math.round(G.w * G.q), H = Math.round(G.h * G.q), c = camera(), main = target("light", W, H), tones = [[0.05, 0.36, 1.0], [0.02, 0.80, 0.88], G.c.c6, [1.0, 0.76, 0.12], G.c.c4, [0.75, 0.92, 1.0]];
    into(main); use(program("beach", RAY_VS, BEACH_FS), { ...c.set, uDice: dice(), uPage: G.c.page, uTime: time, uPix: (2 * V.len(c.set.uRight)) / W, uTone: tones.flat(), uForm: FORM.flat(), uAt: spots.flat(), uTurn: YAW.flatMap((y, k) => turn(y, tilt[k])), uGlow: warm }); full(); Kit.w = W; Kit.h = H; Kit.main = main; Kit.show({ glow: 0.10, rim: 60, still: false });
    /* the outline of the stone in the air, because it can pass in front of numbers */
    let cover = null; if (fly) { const k = fly.k; cover = target("cover", W, H, { format: "RGBA8" }); into(cover); use(program("cover", RAY_VS, COVER_FS), { ...c.set, uPix: (2 * V.len(c.set.uRight)) / W, uForm: FORM[k], uAt: spots[k], uTurn: turn(YAW[k], tilt[k]) }); full(); } const away = (p) => V.len(V.sub(p, c.eye));
    const s = clamp(G.W / 52, 12, 21), say = spots.map((p, k) => { const at = [p[0], p[1] - FORM[k][1] * 0.9, p[2]], q = c.project(at); return { s: String(k + 1), x: q[0], y: q[1], size: s, weight: 750, color: G.c.ink, halo: 0.9, alpha: 1, under: !!fly && k !== fly.k && away(spots[fly.k]) < away(at) }; }); Type.put(say, cover); return busy;
  },
});
