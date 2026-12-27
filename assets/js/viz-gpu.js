/* The bridge between the figures and their GPU renderer (gpu-worker.js).

   Each figure still draws itself with SVG (or with grids of HTML cells). That
   drawing stays in the page: it is the source of the picture, it receives the
   clicks, and it is what the reader sees if the browser has no WebGL 2 in a
   worker. When the renderer is there, this file makes the drawing invisible,
   reads its shapes, colours and texts after each change, and sends them to the
   worker. Each shape has a key, so the worker can move it from its old place to
   its new one. The key is the `data-key` or `data-id` of an element if it has
   one. If not, it is the number of the element among the elements of its kind.

   Nothing here runs in each frame. The frames are the work of the worker. */
(() => {
  "use strict";
  const V = window.TiraViz;
  const script = document.currentScript;
  const API = (window.TiraGPU = { on: false, stage: () => null, enhance: () => {}, stats: async () => null });
  if (!V || !script || !script.dataset.worker) return;
  const supported = "OffscreenCanvas" in window && "transferControlToOffscreen" in HTMLCanvasElement.prototype && "Worker" in window && "ResizeObserver" in window && "IntersectionObserver" in window;
  const root = document.documentElement;
  if (!supported || /[?&]gpu=off\b/.test(location.search)) { root.classList.add("no-gpu"); return; }

  /* --------------------------------------------------------------- colours */
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const colorCache = new Map();
  const probe = document.createElement("canvas").getContext("2d");
  // A CSS colour as linear red, green, blue and alpha.
  function color(css) {
    if (!css || css === "none") return [0, 0, 0, 0];
    let c = colorCache.get(css);
    if (c) return c;
    let m = /^rgba?\(([^)]+)\)$/.exec(css), v = null;
    if (m) { const n = m[1].split(/[\s,/]+/).map(parseFloat); v = [n[0] / 255, n[1] / 255, n[2] / 255, n.length > 3 ? n[3] : 1]; }
    else if ((m = /^color\(srgb ([^)]+)\)$/.exec(css))) { const n = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat); v = [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; }
    else {
      probe.fillStyle = "#000"; probe.fillStyle = css;
      const x = probe.fillStyle;
      if (x[0] === "#") v = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).concat(1);
      else { const n = x.match(/[\d.]+/g).map(Number); v = [n[0] / 255, n[1] / 255, n[2] / 255, n[3] == null ? 1 : n[3]]; }
    }
    c = [lin(v[0]), lin(v[1]), lin(v[2]), v[3]];
    colorCache.set(css, c);
    return c;
  }
  const chroma = (c) => { const g = c.slice(0, 3).map((x) => Math.pow(Math.max(x, 0), 1 / 2.2)); return Math.max(...g) - Math.min(...g); };
  const ramp = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  /* CSS mixes a transparent colour with its background in sRGB, and the worker mixes light.
     These two functions give the worker what the style sheet means: the opaque mix of two
     colours, and the alpha that looks the same on the floor. */
  const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const mixed = (c, a, base) => [0, 1, 2].map((i) => lin(enc(c[i]) * a + enc(base[i]) * (1 - a)));
  function seen(c, a) {
    if (a <= 0 || a >= 0.995) return a;
    const base = API.dark ? BASE.floorDark : BASE.floorLight, m = mixed(c, a, base);
    let up = 0, all = 0;
    for (let i = 0; i < 3; i++) { up += Math.abs(m[i] - base[i]); all += Math.abs(c[i] - base[i]); }
    return all > 1e-4 ? up / all : a;
  }
  // Lightness, chroma and hue (in degrees) of a linear colour: OKLCH.
  function lch(c) {
    const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), q = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q, b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
  }
  // A colour of this lightness, chroma and hue. If the screen can't show it, it gets less chroma.
  function shade(L, C, h) {
    const x0 = Math.cos((h * Math.PI) / 180), y0 = Math.sin((h * Math.PI) / 180);
    for (let k = C; ; k *= 0.94) {
      const x = x0 * k, y = y0 * k, r = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3, g = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3, u = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
      const out = [4.0767416621 * r - 3.3077115913 * g + 0.2309699292 * u, -1.2684380046 * r + 2.6097574011 * g - 0.3413193965 * u, -0.0041960863 * r - 0.7034186147 * g + 1.707614701 * u];
      if (k < 0.004 || out.every((v) => v > -0.002 && v < 1.002)) return [...out.map((v) => Math.min(1, Math.max(0, v))), 1];
    }
  }
  // The greys of the site.
  const SLATE = Object.fromEntries(Object.entries({ 50: "f8fafc", 100: "f1f5f9", 200: "e2e8f0", 300: "cbd5e1", 400: "94a3b8", 500: "64748b", 600: "475569", 700: "334155", 800: "1e293b", 900: "0f172a", 950: "020617" }).map(([n, c]) => [n, color(`#${c}`)]));
  const SLATE_LCH = Object.values(SLATE).map((c) => [lch(c)[0], c]);      // from light to dark
  /* The colours of the figures are those of viz.css, and this file has no colours of its own. A light tint or a letter has the hue of its
     colour and another lightness. A mix with white or with black would be another colour: blue becomes lavender, and orange becomes
     beige or brown. n goes from 100 (nearly white) to 800 (dark), as for the greys. */
  const STEP = { 100: [0.95, 0.05], 200: [0.90, 0.10], 300: [0.82, 0.17], 700: [0.51, 0.17], 800: [0.42, 0.14] };      // the lightness, and the most chroma
  function step(c, n) {
    const [, C, h] = lch(c);
    if (C < 0.045) return SLATE[n];
    const gold = h > 68 && h < 118 && n < 500, blue = h > 236 && h < 300 && n < 500, [L, most] = STEP[n];
    return shade(gold ? Math.max(L, 0.61 + 0.003 * h) : L, Math.min(gold ? 1.5 * C : C, most), blue ? 240 : h);      // a pale yellow must be full, or it looks like sand. A pale blue is a sky blue
  }
  // The colour itself, if it's bright enough. A dark orange gets the brightness of an orange.
  const full = (c) => { const [L, C, h] = lch(c); return L > 0.62 ? c : shade(0.70 + 0.10 * Math.max(0, (h - 60) / 40), Math.max(C, 0.16), h); };
  // The grey with the lightness L.
  function grey(L) {
    for (let i = 1; i < SLATE_LCH.length; i++) if (L >= SLATE_LCH[i][0] || i === SLATE_LCH.length - 1) { const u = Math.min(1, Math.max(0, (SLATE_LCH[i - 1][0] - L) / (SLATE_LCH[i - 1][0] - SLATE_LCH[i][0]))); return [0, 1, 2].map((k) => lin(enc(SLATE_LCH[i - 1][1][k]) * (1 - u) + enc(SLATE_LCH[i][1][k]) * u)); }
  }
  const warm = (c) => { const [, C, h] = lch(c); return C > 0.045 && h > 33 && h < 119; };      // from orange to yellow
  /* A dark orange looks brown, and so does an orange that the dark floor shines through. So a warm colour is bright here, or it isn't
     there: an orange that is only a little darker becomes bright, and for a faint one the grey of the same lightness takes its place.
     On a light page, a dark orange becomes the colour of the text, and a pale yellow, which looks beige, becomes a full one.
     `o` is the opacity of the shape. */
  function clean(c, o = 1) {
    if (!c || c[3] < 0.004 || !warm(c)) return c;
    const dark = API.dark, a = c[3] * o, [L, C, h] = lch(dark && a < 0.98 ? mixed(c, a, BASE.floorDark) : c);
    if (L > (dark ? 0.66 : 0.62)) {
      if (dark) return c;
      const [l, k, t] = a < 0.98 ? lch(mixed(c, a, BASE.floorLight)) : [L, C, h];
      return l > 0.78 && k < (a < 0.98 ? 0.2 : 0.14) && t > 74 && t < 114 ? (a < 0.98 ? [...step(c, 300).slice(0, 3), Math.min(Math.max(c[3], 0.62), 1.9 * c[3])] : shade(Math.max(l, 0.89), Math.min(0.175, 1.9 * k), h)) : c;
    }
    if (!dark) return [...SLATE[900].slice(0, 3), c[3]];
    if (C > 0.062 && a > 0.9) return full(c);
    return [...grey(lch(c)[0]), c[3]];
  }
  const isDark = () => document.documentElement.classList.contains("dark");
  // The floor of the stages. `edge` is the surface of a figure (--fig in viz.css), and the floor fades into it.
  function theme() {
    const fig = document.querySelector(".viz:not(.is-scene)"), rgb = (css) => color(css).slice(0, 3), edge = fig && getComputedStyle(fig).getPropertyValue("--fig").trim();
    return isDark()
      ? { dark: true, floorA: rgb("#19223a"), floorB: rgb("#0b101c"), dot: rgb("#2b3550"), edge: rgb(edge || "#0a0f1a") }
      : { dark: false, floorA: rgb("#fafcfe"), floorB: rgb("#e7edf5"), dot: rgb("#b9c5d6"), edge: rgb(edge || "#f0f4f9") };
  }

  /* ---------------------------------------------------------------- worker */
  let worker = null, ready = false;
  const stages = new Map();
  const reduced = V.reduced;
  const waiting = new Map();
  function fail(why) {
    if (!API.on) return;
    API.on = false;
    root.classList.add("no-gpu");
    console.warn("TiraGPU: the figures use SVG, because", why);
    for (const s of stages.values()) s.fallBack();
    stages.clear();
    if (worker) worker.terminate();
    worker = null;
  }
  function start() {
    if (worker) return;
    if (window.TiraAhead) window.TiraAhead.bring(script.dataset.worker, script.dataset.parts);
    try { worker = new Worker(script.dataset.worker); } catch (e) { fail(e.message); return; }
    worker.onerror = (e) => fail(e.message || "the worker did not start");
    worker.onmessage = ({ data: m }) => {
      if (m.type === "ready") { ready = true; for (const s of stages.values()) s.schedule(); }
      else if (m.type === "drawn") { const s = stages.get(m.id); if (s) s.el.classList.add("is-gpu"); }  // the first picture is there: hide the SVG
      else if (m.type === "note") console.warn("TiraGPU:", m.message);
      else if (m.type === "error") fail(m.message);
      else if (m.type === "stats") { const r = waiting.get(m.token); waiting.delete(m.token); if (r) r(m); }
      else if (m.type === "restored") for (const s of stages.values()) { s.sent = null; s.schedule(true); }
    };
    const f = script.dataset;
    const first = window.TiraFirst;      // on the front page, the picture at the top comes first (home.js)
    if (first) first.then(() => send({ type: "go" }));
    worker.postMessage({ type: "init", wait: !!first, theme: theme(), reduced: reduced.matches, fonts: [
      { family: "Geist", url: new URL(f.fontSans, location.href).href },
      { family: "Geist Mono", url: new URL(f.fontMono, location.href).href },
    ] });
  }
  const send = (m, transfer) => { if (worker) worker.postMessage(m, transfer || []); };

  /* ---------------------------------------------------- reading the drawing */
  const LIVE = /\bis-(cur|on|hit|hl|ok|bad|new|path|ans|found|act|asked|seen|sel|open|read|hot|less)\b/;
  const FLOW = /\bis-(on|path|cur|hl|flow|tree)\b/;
  const FLAT = /\b(bd-area|bd-flat|vz-hull|vz-rect)\b/;
  let styles = new Map(), edition = 0;                      // edition: another number means that all drawings have to be read again
  const forget = () => { API.node = null; styles = new Map(); edition++; };
  function look(el, parent) {
    const up = parent && parent.getAttribute ? parent.getAttribute("class") || "" : "", up2 = parent && parent.parentNode && parent.parentNode.getAttribute ? parent.parentNode.getAttribute("class") || "" : "";
    const key = `${el.tagName}|${el.getAttribute("class") || ""}|${up}|${up2}|${el.getAttribute("style") || ""}|${el.getAttribute("fill") || ""}|${el.getAttribute("stroke") || ""}|${el.getAttribute("stroke-width") || ""}|${el.getAttribute("opacity") || ""}|${el.getAttribute("text-anchor") || ""}|${el.getAttribute("font-size") || ""}|${el.getAttribute("dominant-baseline") || ""}`;
    let s = styles.get(key);
    if (s) return s;
    const c = getComputedStyle(el);
    const alpha = (v, o) => { const q = color(v); const k = parseFloat(o); return [q[0], q[1], q[2], q[3] * (Number.isFinite(k) ? k : 1)]; };
    s = {
      hidden: c.display === "none" || c.visibility === "hidden", o: parseFloat(c.opacity),
      fill: alpha(c.fill, c.fillOpacity), stroke: alpha(c.stroke, c.strokeOpacity), sw: c.stroke === "none" ? 0 : parseFloat(c.strokeWidth) || 0,
      dash: c.strokeDasharray && c.strokeDasharray !== "none" ? c.strokeDasharray.split(/[\s,]+/).map(parseFloat) : null,
      size: parseFloat(c.fontSize), weight: c.fontWeight, family: c.fontFamily, italic: c.fontStyle === "italic", anchor: c.textAnchor, base: c.dominantBaseline, ls: c.letterSpacing === "normal" ? 0 : parseFloat(c.letterSpacing) || 0, upper: c.textTransform === "uppercase",
      r: el.tagName === "circle" && Math.abs(parseFloat(c.r) - (parseFloat(el.getAttribute("r")) || 0)) > 0.01 ? parseFloat(c.r) : null,  // set in the style sheet
    };
    styles.set(key, s);
    return s;
  }
  const family = (f) => (/mono/i.test(f) ? '"Geist Mono", ui-monospace, Menlo, Consolas, monospace' : '"Geist", system-ui, "Segoe UI", Roboto, Arial, sans-serif');
  const round = (v) => Math.round(v * 100) / 100;
  const BASE = { dark: color("#161e30"), light: color("#ffffff"), floorDark: color("#0f1422"), floorLight: color("#f6f8fc") };

  // A path as polylines: [{ pts, closed }]. A path of one curve keeps its control point.
  // Points on an elliptical arc, with the formulas of the SVG standard: first find the centre and the two angles.
  function arc(x1, y1, rx, ry, turn, large, sweep, x2, y2) {
    const phi = (turn * Math.PI) / 180, c = Math.cos(phi), n = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, p = c * dx + n * dy, q = c * dy - n * dx;
    if (!rx || !ry || (!dx && !dy)) return [[x2, y2]];
    const grow = Math.max(1, Math.hypot(p / rx, q / ry));      // a radius that is too small for the two ends
    rx = Math.abs(rx) * grow; ry = Math.abs(ry) * grow;
    const d = (rx * q) ** 2 + (ry * p) ** 2, f = (!large === !sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 - d) / d);
    const u = (f * rx * q) / ry, v = (-f * ry * p) / rx, cx = c * u - n * v + (x1 + x2) / 2, cy = n * u + c * v + (y1 + y2) / 2;
    const a = Math.atan2((q - v) / ry, (p - u) / rx);
    let b = Math.atan2((-q - v) / ry, (-p - u) / rx) - a;
    if (sweep && b < 0) b += 2 * Math.PI; else if (!sweep && b > 0) b -= 2 * Math.PI;
    const steps = Math.max(2, Math.ceil(Math.abs(b) / 0.14));
    return Array.from({ length: steps }, (_, i) => { const w = a + (b * (i + 1)) / steps, X = rx * Math.cos(w), Y = ry * Math.sin(w); return [c * X - n * Y + cx, n * X + c * Y + cy]; });
  }
  function flatten(d) {
    const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [], out = [];
    let i = 0, x = 0, y = 0, sx = 0, sy = 0, cur = null, cmd = "", curve = null;
    const num = () => parseFloat(tok[i++]);
    const to = (nx, ny) => { if (!cur) out.push((cur = { pts: [x, y], closed: false })); cur.pts.push(nx, ny); x = nx; y = ny; };
    while (i < tok.length) {
      if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
      const rel = cmd === cmd.toLowerCase(), c = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (c === "M") { x = ox + num(); y = oy + num(); sx = x; sy = y; cur = null; cmd = rel ? "l" : "L"; }
      else if (c === "L") to(ox + num(), oy + num());
      else if (c === "H") to(ox + num(), y);
      else if (c === "V") to(x, oy + num());
      else if (c === "Z") { if (cur) { cur.closed = true; if (cur.pts[0] !== x || cur.pts[1] !== y) cur.pts.push(cur.pts[0], cur.pts[1]); } x = sx; y = sy; cur = null; }
      else if (c === "Q") { const x0 = x, y0 = y, a = ox + num(), b = oy + num(), ex = ox + num(), ey = oy + num(); if (!cur) curve = { a, b }; for (let k = 1; k <= 14; k++) { const t = k / 14, u = 1 - t; to(u * u * x0 + 2 * u * t * a + t * t * ex, u * u * y0 + 2 * u * t * b + t * t * ey); } }
      else if (c === "C") { const x0 = x, y0 = y, a = ox + num(), b = oy + num(), e = ox + num(), f = oy + num(), ex = ox + num(), ey = oy + num(); for (let k = 1; k <= 18; k++) { const t = k / 18, u = 1 - t; to(u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * e + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * f + t * t * t * ey); } }
      else if (c === "A") { const q = [num(), num(), num(), num(), num()], ex = ox + num(), ey = oy + num(); for (const [px, py] of arc(x, y, ...q, ex, ey)) to(px, py); }
      else i++;
    }
    if (curve && out.length === 1 && out[0].pts.length === 30) out[0].curve = curve;
    return out;
  }

  /* The shapes of each part of a drawing (a child of the <svg>) are kept. So after a step only the parts that have changed are read from the page again. */
  class Reader {
    constructor(stage) { this.stage = stage; this.memory = new Map(); this.known = new Map(); this.log = []; }
    begin() { this.items = []; this.groups = new Map(); }
    // The key of a shape: its own name, or its number in its group.
    push(group, it, el) {
      const main = it.fill && it.fill[3] > 0.01 ? it.fill : it.color || it.stroke;
      if (it.o < 0.995 && main) it.o = seen(main, it.o);
      for (const k of ["fill", "color", "stroke"]) if (it[k] && it[k][3] > 0 && it[k][3] < 0.95) it[k] = [it[k][0], it[k][1], it[k][2], seen(it[k], it[k][3])];
      if (it.g != null) it.kind = `${this.src}|${group}`;
      const named = el.closest ? el.closest("[data-key],[data-id]") : null;
      let base = "", g = "";
      if (named && this.root.contains(named) && named !== this.root) {
        base = `${this.src}#${named.dataset.key || named.dataset.id}|${group}`;
        it.id = named.dataset.key || named.dataset.id;
        const q = named.dataset;                            // the timing of a board (viz-kit.js)
        if (q.seq) {
          it.seq = +q.seq;
          if (q.delay) it.delay = +q.delay;
          if (q.time) { it.time = +q.time; it.ease = q.ease; }
          if (q.from && it.t === "text") it.from = +q.from;
          if (q.fly) [it.fx, it.fy, it.fw, it.fh] = q.fly.split(" ").map((v) => v * this.k);
          if (q.hop) it.hop = q.hop * this.k;
          if (q.g && it.g != null) it.g = +q.g;
          if (q.z && it.z != null && !it.flat) it.z = +q.z;
        }
      } else g = `${this.src}|${group}`;
      this.log.push({ it, base, g });
      this.name({ ...it }, base, g);
    }
    name(it, base, g) {
      if (base) { const n = (this.named.get(base) || 0) + 1; this.named.set(base, n); it.k = `${base}|${n}`; }
      else { if (!this.groups.has(g)) this.groups.set(g, []); this.groups.get(g).push(it); }
      this.items.push(it);
    }
    end() {
      const at = (it) => (it.t === "link" ? [it.x1, it.y1] : it.t === "poly" ? [it.pts[0], it.pts[1]] : [it.x, it.y]);
      const memory = new Map();
      // Many shapes of one kind share their light. More than 120 are the tiles of a surface: flat, and without light.
      const kinds = new Map();
      for (const it of this.items) if (it.kind) { if (!kinds.has(it.kind)) kinds.set(it.kind, []); kinds.get(it.kind).push(it); }
      for (const list of kinds.values()) {
        const lit = list.filter((it) => it.g > 0.02).length, k = Math.min(1, (7 / Math.max(lit, 1)) ** 0.85);
        for (const it of list) if (list.length > 120 && it.t === "box") { it.flat = true; it.z = it.g = 0; } else it.g *= k;
      }
      for (const [g, list] of this.groups) {
        const old = this.memory.get(g) || { next: 0, list: [] }, keep = { next: old.next, list: [] };
        if (old.list.length === list.length) list.forEach((it, i) => { it.k = old.list[i].k; });
        else {
          // Another number of shapes: the ones that did not move keep their names.
          const free = new Map(old.list.map((o) => [`${Math.round(o.x / 3)},${Math.round(o.y / 3)},${o.s || ""}`, o.k]));
          for (const it of list) { const [x, y] = at(it), q = `${Math.round(x / 3)},${Math.round(y / 3)},${it.s || ""}`; if (free.has(q)) { it.k = free.get(q); free.delete(q); } else it.k = `${g}:${keep.next++}`; }
        }
        for (const it of list) { const [x, y] = at(it); keep.list.push({ k: it.k, x, y, s: it.s }); }
        memory.set(g, keep);
      }
      this.memory = memory;
      return this.items;
    }
    token(el, st, geo, cls, near) {
      const area = geo.w * geo.h, stage = this.stage, small = Math.min(geo.w, geo.h);
      const flat = FLAT.test(cls) || small < 7 || area > stage.w * stage.h * 0.2 || (st.fill[3] < 0.06 && !/vz-shape/.test(cls));
      const live = LIVE.test(cls) || LIVE.test(near);
      const c = st.fill[3] > 0.5 && chroma(st.fill) > 0.2 ? st.fill : st.stroke;
      const vivid = ramp(0.18, 0.6, chroma(c)) * Math.min(1, c[3] * 1.2);
      // A token with a transparent tint becomes solid: the floor must not shine through its text.
      const out = { flat, z: flat ? 0 : live ? 0.42 : 0.2, g: flat ? 0 : vivid * (live ? 0.7 : 0.2), solid: /\bbd-solid\b/.test(cls) };
      if (!flat && st.fill[3] < 0.95) {
        const base = API.dark ? BASE.dark : BASE.light, a = st.fill[3];
        out.fill = mixed(st.fill, a, base).concat(a < 0.02 ? 0.82 : 0.96);
      }
      return out;
    }
    // changed: the parts that are different now, or null if all of it has to be read.
    svg(svg, index, changed) {
      const m = svg.getScreenCTM();
      if (!m || !svg.getBoundingClientRect().width) return;
      const { box, zoom: z, w, h } = this.stage, k = (Math.hypot(m.a, m.b) || 1) * z, x = (m.e - box.left) * z, y = (m.f - box.top) * z, cls = svg.getAttribute("class") || "";
      this.root = svg; this.src = `s${index}`; this.named = new Map(); this.k = k;
      const place = [edition, index, k.toFixed(4), x.toFixed(2), y.toFixed(2), w, h, cls].join("|"), old = this.known.get(svg), parts = new Map(), keep = changed && old && old.place === place;
      for (const c of [...svg.children]) {
        const known = keep && !changed.has(c) && old.parts.get(c);
        if (known) for (const q of known) this.name({ ...q.it }, q.base, q.g); else { this.log = []; this.walk(svg, { k, x, y, o: 1, turn: 0 }, cls, null, [c]); }
        parts.set(c, known || this.log);
      }
      this.known.set(svg, { place, parts });
    }
    walk(el, tf, near, lift, list = el.children) {
      for (const c of list) {
        const tag = c.tagName, cls = c.getAttribute("class") || "";
        if (tag === "title" || tag === "defs" || tag === "style" || tag === "desc" || cls.includes("vz-exit") || cls === "bd-sample") continue;
        const st = look(c, el);
        if (st.hidden) continue;
        let t = tf;
        const list = c.transform && c.transform.baseVal, count = list ? list.numberOfItems : 0;
        if (count) {
          // Not consolidate(): it writes the attribute, and in Firefox every reading would then be a change that asks for the next one.
          let q = list.getItem(0).matrix;
          for (let i = 1; i < count; i++) q = q.multiply(list.getItem(i).matrix);
          const turn = Math.atan2(q.b, q.a), s = Math.hypot(q.a, q.b);
          t = { k: tf.k * s, x: tf.x + tf.k * q.e, y: tf.y + tf.k * q.f, o: tf.o, turn: tf.turn + turn, m: turn ? q : null, pk: tf.k };
        }
        const o = t.o * (Number.isFinite(st.o) ? st.o : 1);
        if (tag === "g") { this.walk(c, { ...t, o }, `${near.slice(-80)} ${cls}`, cls); continue; }
        this.shape(c, tag, cls, near, st, t, o);
      }
    }
    shape(c, tag, cls, near, st, t, o) {
      const n = (a) => parseFloat(c.getAttribute(a)) || 0, X = (x) => round(t.x + t.k * x), Y = (y) => round(t.y + t.k * y);
      const first = cls.split(" ").filter((q) => q && !q.startsWith("is-")).slice(0, 2).join(".") || tag;
      const stroke = st.sw > 0 ? st.stroke : [st.fill[0], st.fill[1], st.fill[2], 0];
      if (tag === "text") {
        let s = c.textContent;
        if (!s.trim()) return;
        if (st.upper) s = s.toUpperCase();
        let x = n("x"), y = n("y"), px, py;
        if (t.m) { px = tfPoint(t, x, y); [px, py] = px; } else { px = t.x + t.k * x; py = t.y + t.k * y; }
        const size = Math.round(st.size * t.k * 4) / 4;
        this.push(`t:${first}`, { t: "text", s, x: round(px), y: round(py), a: st.anchor, b: /central|middle/.test(st.base) ? "central" : "alphabetic", font: `${st.italic ? "italic " : ""}${st.weight} ${size}px ${family(st.family)}`, ls: st.ls ? `${round(st.ls * t.k)}px` : "", color: st.fill, o, turn: t.turn || 0, up: /vz-node/.test(near) ? (LIVE.test(near) ? 0.42 : 0.2) : 0 }, c);
        return;
      }
      if (tag === "rect" || tag === "circle") {
        const g = tag === "rect" ? { x: n("x") + n("width") / 2, y: n("y") + n("height") / 2, w: n("width"), h: n("height"), r: n("rx") } : { x: n("cx"), y: n("cy"), w: 2 * (st.r || n("r")), h: 2 * (st.r || n("r")), r: st.r || n("r") };
        if (g.w <= 0 || g.h <= 0) return;
        if (st.dash && st.sw > 0) {  // a dashed frame: four dashed lines, and the area without a border
          const x0 = g.x - g.w / 2, y0 = g.y - g.h / 2, x1 = g.x + g.w / 2, y1 = g.y + g.h / 2;
          if (st.fill[3] > 0.01) this.push(`f:${first}`, { t: "box", x: X(g.x), y: Y(g.y), w: g.w * t.k, h: g.h * t.k, r: g.r * t.k, fill: st.fill, stroke: [0, 0, 0, 0], sw: 0, z: 0, g: 0, flat: true, o }, c);
          if (tag === "rect") { this.line(first, st, t, o, [x0, y0, x1, y0], cls, near, c); this.line(first, st, t, o, [x1, y0, x1, y1], cls, near, c); this.line(first, st, t, o, [x1, y1, x0, y1], cls, near, c); this.line(first, st, t, o, [x0, y1, x0, y0], cls, near, c); return; }
        }
        const it = { t: tag === "rect" ? "box" : "disc", x: X(g.x), y: Y(g.y), w: round(g.w * t.k), h: round(g.h * t.k), r: round(g.r * t.k), fill: st.fill, stroke, sw: round(st.sw * t.k), o, hue: st.sw > 0 ? null : st.stroke };      // hue: the colour of a border that isn't drawn
        Object.assign(it, this.token(c, st, it, cls, near), { u: t.k, grab: /\bis-grab\b/.test(`${cls} ${near}`), val: /\bis-v\b/.test(`${cls} ${near}`), slot: /\bis-slot\b/.test(`${cls} ${near}`) });
        this.push(`${it.t}:${first}`, it, c);
        return;
      }
      if (tag === "line") { this.line(first, st, t, o, [n("x1"), n("y1"), n("x2"), n("y2")], cls, near, c); return; }
      let parts = null;
      if (tag === "path") { const d = c.getAttribute("d"); if (!d) return; parts = flatten(d); }
      else if (tag === "polygon" || tag === "polyline") { const p = (c.getAttribute("points") || "").match(/-?\d*\.?\d+/g); if (!p) return; const pts = p.map(Number); if (tag === "polygon") pts.push(pts[0], pts[1]); parts = [{ pts, closed: tag === "polygon" }]; }
      if (!parts) return;
      if (/vz-shape/.test(cls) && parts.length === 1 && parts[0].closed && parts[0].pts.length === 8) {  // the triangle of a subtree
        const p = parts[0].pts, w = Math.abs(p[2] - p[4]), hh = Math.abs(p[3] - p[1]);
        if (st.dash && st.sw > 0 && st.fill[3] < 0.02) { for (let i = 0; i < 6; i += 2) this.line(first, st, t, o, p.slice(i, i + 4), cls, near, c); return; }      // only an outline: the place where the subtree was
        const it = { t: "tri", x: X(p[0]), y: Y((p[1] + p[3]) / 2), w: w * t.k, h: hh * t.k, r: 3, fill: st.fill, stroke, sw: st.sw * t.k, o };
        Object.assign(it, this.token(c, st, it, cls, near), { u: t.k });
        this.push(`tri:${first}`, it, c);
        return;
      }
      if (parts.length > 8 && st.sw > 0 && parts.every((q) => q.pts.length === 4)) {  // a road network, a cloud of dots: one item
        const segs = new Float32Array(4 * parts.length);
        parts.forEach((q, i) => segs.set([X(q.pts[0]), Y(q.pts[1]), X(q.pts[2]), Y(q.pts[3])], 4 * i));
        this.push(`m:${first}`, { t: "link", segs, x1: 0, y1: 0, cx: 0, cy: 0, x2: 0, y2: 0, w: round(st.sw * t.k), color: st.stroke, dash: null, ...this.glow(st, cls, near), flow: 0, o }, c);
        return;
      }
      if (parts.length > 8 && !(st.sw > 0 && st.stroke[3] > 0.01) && st.fill[3] > 0.01 && parts.every((q) => q.closed && q.pts.length === 10)) {  // the tiles of a bitmap: one item
        const mesh = new Float32Array(12 * parts.length);
        parts.forEach(({ pts: q }, i) => mesh.set([X(q[0]), Y(q[1]), X(q[2]), Y(q[3]), X(q[4]), Y(q[5]), X(q[0]), Y(q[1]), X(q[4]), Y(q[5]), X(q[6]), Y(q[7])], 12 * i));
        this.push(`m:${first}`, { t: "poly", mesh, pts: [mesh[0], mesh[1]], fill: st.fill, o }, c);
        return;
      }
      for (const part of parts) {
        const pts = part.pts;
        if (st.fill[3] > 0.01 && pts.length >= 6 && (part.closed || st.sw === 0 || st.fill[3] > 0.05)) this.push(`p:${first}`, { t: "poly", pts: pts.map((v, i) => (i % 2 ? Y(v) : X(v))), fill: st.fill, o }, c);
        if (st.sw > 0 && st.stroke[3] > 0.01) {
          if (part.curve) this.line(first, st, t, o, [pts[0], pts[1], pts[28], pts[29]], cls, near, c, part.curve);
          else if (pts.length === 4) this.line(first, st, t, o, pts, cls, near, c);
          else this.push(`l:${first}`, { t: "link", pts: pts.map((v, i) => (i % 2 ? Y(v) : X(v))), x1: 0, y1: 0, cx: 0, cy: 0, x2: 0, y2: 0, w: round(st.sw * t.k), color: st.stroke, dash: this.dash(st, t), head: c.dataset.head ? c.dataset.head * t.k : 0, ...this.glow(st, cls, near), o }, c);
        }
      }
    }
    dash(st, t) { return st.dash ? [st.dash[0] * t.k, (st.dash.length > 1 ? st.dash[1] : st.dash[0]) * t.k] : null; }
    glow(st, cls, near) {
      const v = ramp(0.18, 0.6, chroma(st.stroke)) * st.stroke[3], live = LIVE.test(cls) || LIVE.test(near), thick = st.sw >= 1.6;
      return { g: !thick ? 0 : v * (live ? 0.9 : 0.2), flow: thick && v > 0.4 && (FLOW.test(cls) || /vz-edge/.test(near) && FLOW.test(near)) ? 1 : 0 };
    }
    line(first, st, t, o, p, cls, near, c, curve) {
      if (!(st.sw > 0) || st.stroke[3] <= 0.01) return;
      const X = (x) => round(t.x + t.k * x), Y = (y) => round(t.y + t.k * y);
      const cx = curve ? curve.a : (p[0] + p[2]) / 2, cy = curve ? curve.b : (p[1] + p[3]) / 2;
      this.push(`l:${first}`, { t: "link", x1: X(p[0]), y1: Y(p[1]), cx: X(cx), cy: Y(cy), x2: X(p[2]), y2: Y(p[3]), w: round(st.sw * t.k), color: st.stroke, dash: this.dash(st, t), head: c.dataset.head ? c.dataset.head * t.k : 0, ...this.glow(st, cls, near), o, stream: /\bis-stream\b/.test(`${cls} ${near}`), sign: /\bis-arrow\b/.test(`${cls} ${near}`) }, c);
    }
  }
  function tfPoint(t, x, y) { const q = t.m; return [t.x - t.pk * q.e + t.pk * (q.a * x + q.c * y + q.e), t.y - t.pk * q.f + t.pk * (q.b * x + q.d * y + q.f)]; }

  /* ----------------------------------------------------------------- looks */
  /* The figures are made of glass. <figure data-look="plain">, or the same attribute on the page for all figures, gives the
     plain material of gpu-worker.js. The drawing is the same for both. For a look, dress() only says more about it. Each token
     gets its role, its tone and how much of the tone it has (0: nothing, about 0.24: a tint, 1: filled), and the numbers in the
     tokens get the size, the weight and the ink of the look. How it is drawn is in gpu-looks.js. */
  const ROLE = { cell: 0, chip: 1, node: 2, mark: 3, area: 4, bar: 5 };
  const TYPE = {      // the numbers in a cell: how much larger they are, and their weight. ink: the grey that they have without a state
    glass: { grow: 1.16, weight: 540, dark: { ink: 200 }, light: { ink: 800 } },
  };
  const plainNode = () => { const fig = document.querySelector(".viz:not(.is-scene)"); return color((fig && getComputedStyle(fig).getPropertyValue("--vz-node").trim()) || "#ffffff"); };
  const lookOf = (el) => { const q = el.closest("[data-look]"), name = q ? q.dataset.look : "glass"; return TYPE[name] ? name : ""; };
  const wide = new Map();
  function width(text, font) { const k = `${font}|${text}`; let w = wide.get(k); if (w == null) { probe.font = font; w = probe.measureText(text).width; if (wide.size > 4000) wide.clear(); wide.set(k, w); } return w; }
  // The letters in the hue of c. A dark orange would be brown, so there it's the colour of the text, and a very light one would be beige.
  const letters = (c, n) => (warm(c) ? (n > 500 ? SLATE[900] : n < 300 ? step(c, 300) : full(c)) : step(c, n));
  // The tone of a token, and how much of it is in the fill. The fill is a mix of the plain colour of a token and of its border.
  function toneOf(it, base) {
    const edge = it.sw > 0 ? it.stroke : it.hue && chroma(it.hue) > 0.2 ? it.hue : null, f = it.fill.slice(0, 3).map(enc), n = base.slice(0, 3).map(enc);
    const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (edge && edge[3] > 0.5) {
      const b = edge.slice(0, 3).map(enc), way = len(b, n) ** 2, k = way > 1e-4 ? [0, 1, 2].reduce((s, i) => s + (f[i] - n[i]) * (b[i] - n[i]), 0) / way : 0, a = Math.min(1, Math.max(0, k));
      const off = len(f, [0, 1, 2].map((i) => n[i] + a * (b[i] - n[i])));
      if (off < 0.09) return a < 0.06 ? (chroma(edge) > 0.2 ? [...edge.slice(0, 3), 0.22] : [...edge.slice(0, 3), 0]) : [...edge.slice(0, 3), a];
    }
    return len(f, n) < 0.05 ? [...it.fill.slice(0, 3), 0] : [...it.fill.slice(0, 3), it.fill[3]];
  }
  function dress(items, name) {
    if (!API.node) API.node = plainNode();
    const dark = API.dark, T = TYPE[name], P = T[dark ? "dark" : "light"], base = dark ? BASE.dark : BASE.light, plain = SLATE[P.ink];
    const tokens = items.filter((it) => it.t === "box" || it.t === "disc" || it.t === "tri"), texts = items.filter((it) => it.t === "text"), solid = [], areas = [];
    for (const it of tokens) { it.words = []; (it.flat || it.panel ? areas : solid).push(it); it.tone = toneOf(it, it.flat ? BASE[dark ? "floorDark" : "floorLight"] : base); if (it.tone[3] < 0.6 && chroma(it.tone) < 0.14) it.tone[3] = Math.min(it.tone[3], 0.1); }      // a grey isn't a state that gives light
    // Each text belongs to the uppermost token around it that has room for it, or else to the smallest one.
    if (texts.length * solid.length < 2e5) for (const w of texts) {
      if (w.turn) continue;
      const long = width(w.s, w.font), x = w.a === "start" ? w.x + long / 2 : w.a === "end" ? w.x - long / 2 : w.x;
      let best = null, room = false;
      for (const q of solid) if (Math.abs(x - q.x) <= q.w / 2 && Math.abs(w.y - q.y) <= q.h / 2) { const fits = q.w > 0.9 * long; if (fits || (!room && (!best || q.w * q.h < best.w * best.h))) { best = q; room = fits; } }
      if (best) best.words.push(w);
    }
    // A token that lies completely below another one can't be seen in the drawing, and a clear look must not show it.
    const inside = (r, q, by = 1) => Math.abs(r.x - q.x) + r.w / 2 < q.w / 2 + by && Math.abs(r.y - q.y) + r.h / 2 < q.h / 2 + by;
    if (solid.length < 900) for (let i = solid.length - 1; i >= 0; i--) {
      const r = solid[i];
      if (!r.words.length && solid.some((q, j) => j > i && q.t !== "tri" && q.fill[3] > 0.9 && (q.o == null || q.o > 0.9) && r.w * r.h < 0.55 * q.w * q.h && inside(r, q))) { r.hidden = true; solid.splice(i, 1); }
    }
    // A larger disc below a node marks the node. It's a ring here, because a full one would give its colour to the glass in front of it.
    if (solid.length < 900) for (let i = solid.length - 1; i >= 0; i--) {
      const q = solid[i];
      if (q.t !== "disc" || q.words.length || !solid.some((r, j) => j > i && r.t === "disc" && r.words.length && r.w < q.w && r.w > 0.6 * q.w && Math.hypot(r.x - q.x, r.y - q.y) < 2)) continue;
      Object.assign(q, { frame: true, fill: [...q.tone.slice(0, 3), 0], stroke: [...q.tone.slice(0, 3), 1], sw: 2.4, z: 0, g: 0 });
      solid.splice(i, 1); areas.push(q);
    }
    // An empty place is a trough, and so is a cell that lies below another one.
    for (let i = solid.length - 1; i >= 0; i--) {
      const q = solid[i];
      if (q.t !== "box" || q.words.length || !(q.slot || (solid.length < 900 && solid.some((r, j) => j > i && r.t === "box" && Math.abs(r.x - q.x) < 3 && Math.abs(r.y - q.y) < 3 && Math.abs(r.w - q.w) < 7 && Math.abs(r.h - q.h) < 7)))) continue;
      Object.assign(q, { place: true, z: 0, g: 0 }); solid.splice(i, 1); areas.push(q);
    }
    // The cells that lie next to a cell in its row (or in its column): they are one body with it. An empty one is often some pixels lower, and here it gets the same size. (0.203: many columns have a gap of exactly 0.2, and rounded places must not decide about those.)
    const close = (gap, q, k) => gap > -2.5 && gap < k * Math.min(q.w, q.h), row = (q, r) => Math.abs(r.y - q.y) < 1.5 && Math.abs(r.h - q.h) <= 4.5 && close(Math.abs(r.x - q.x) - (r.w + q.w) / 2, q, 0.36), column = (q, r) => Math.abs(r.x - q.x) < 1.5 && Math.abs(r.w - q.w) <= 4.5 && close(Math.abs(r.y - q.y) - (r.h + q.h) / 2, q, 0.203);
    const beside = (q) => { let any = false; for (const r of solid) if (r !== q && r.t === "box" && r.kind === q.kind) { if (row(q, r)) { any = true; if (r.h > q.h) q.h = r.h; } else if (column(q, r)) { any = true; if (r.w > q.w) q.w = r.w; } } return any; };
    // A box with other boxes in it is a frame: it lies flat below them, and its tone is in its border.
    if (solid.length < 900) for (let i = solid.length - 1; i >= 0; i--) {
      const q = solid[i], size = q.w * q.h;
      if (q.t !== "box" || size < 1600 || !solid.some((r, j) => j > i && r.w * r.h < 0.55 * size && inside(r, q, 2))) continue;
      const lit = q.tone[3] > 0.12, tone = lit ? q.tone : plain;
      for (const w of q.words) { w.color = lit ? letters(q.tone, dark ? 200 : 700) : w.color; w.up = 0; }
      Object.assign(q, { frame: true, fill: [...tone.slice(0, 3), (dark ? 0.10 : 0.09) + 0.14 * q.tone[3]], stroke: [...tone.slice(0, 3), lit ? 0.85 : 0.22], sw: 1.2, z: 0, g: 0 });
      solid.splice(i, 1); areas.push(q);
    }
    // Boxes of the same width that stand on one line and have several heights are the bars of a chart, also the lowest one.
    const bars = new Set(), stand = solid.filter((q) => q.t === "box").sort((a, b) => (a.kind || "").localeCompare(b.kind || "") || a.y + a.h / 2 - b.y - b.h / 2);
    for (let a = 0; a < stand.length; ) {
      let b = a + 1; const foot = stand[a].y + stand[a].h / 2;
      while (b < stand.length && stand[b].kind === stand[a].kind && stand[b].y + stand[b].h / 2 - foot < 1.5) b++;
      const line = stand.slice(a, b), wide_ = line.map((q) => q.w).sort((p, q) => p - q)[line.length >> 1], same = line.filter((q) => Math.abs(q.w - wide_) < 1.6), high = same.map((q) => q.h);
      if (same.length > 2 && Math.max(...high) - Math.min(...high) > 3) for (const q of same) bars.add(q);
      a = b;
    }
    const bar = (q) => bars.has(q);
    for (const it of items) if (it.sign) { it.w = Math.min(it.w, 1.3); it.color = [...it.color.slice(0, 3), it.color[3] * 0.6]; }      // the small arrows in a pipe
    for (const it of items) if (it.t === "link" && it.head > 0) it.head = it.head > 14 ? 13 : Math.min(it.head, 5.5 + 2.7 * it.w);      // slim heads, and larger ones on a pipe
    for (const q of areas) if (!q.panel && !q.frame && !q.place && chroma(q.fill) > 0.12 && q.fill[3] > 0.2) q.fill = [...q.fill.slice(0, 3), q.fill[3] * (q.val || (warm(q.fill) && (q.solid || q.w * q.h < 1400 || (!dark && q.fill[3] > 0.9))) ? 1 : q.solid ? (dark ? 0.8 : 0.88) : q.w * q.h < 1400 ? (dark ? 0.74 : 0.8) : !dark ? 0.62 : lch(q.fill)[2] < 33 ? 0.66 : 0.42)];      // a coloured band lies behind the cells and must not be louder than they are. A small one is a cell of a large table
    // A see-through orange or yellow is brown on the dark floor and beige on the light one. So such a flat shape is only a bright edge, and a very small one is filled.
    for (const q of areas) if (!q.panel && !q.frame && !q.place) {
      if (!dark && q.fill[3] > 0.9 && q.o != null && q.o >= 0.25 && q.o < 0.85 && warm(q.fill)) { q.o = 0.85; continue; }      // a dimmed one stays full on a light page
      const o = q.o == null ? 1 : q.o, tone = warm(q.fill) && q.fill[3] > 0.02 ? q.fill : q.sw > 0 && warm(q.stroke) ? q.stroke : null;
      if (!tone || o < 0.25 || (q.fill[3] * o > 0.9 && lch(q.fill)[0] > 0.66)) continue;
      const lit = full(tone), small = Math.min(q.w, q.h) < 5;
      Object.assign(q, { o: 1, clear: !small, sw: small ? 0 : 1.2, stroke: [...lit.slice(0, 3), small ? 0 : 0.92], fill: small ? [...lit.slice(0, 3), 1] : dark ? [...SLATE[500].slice(0, 3), 0.14] : [1, 1, 1, 0.06] });
    }
    // On the light page the blue of the floor shines through a weak red or orange, and that's a grey or a beige. So such an area has a lighter colour, and more of it.
    if (!dark) for (const q of items) {
      if (q.t === "link" && q.o != null && q.o > 0.25 && q.o < 0.98 && q.color[3] > 0.9) { const [, C, h] = lch(q.color); if (C > 0.045 && (h < 119 || h > 350)) { q.color = [...mixed(q.color, q.o, BASE.floorLight), 1]; q.o = 1; } }      // an orange edge that lies on a green one would be brown
      if (q.t === "link" && q.g > 0) { const [, C, h] = lch(q.color); if (C > 0.045 && (h < 119 || h > 350)) q.g = 0; continue; }      // and so is the glow of such a line on a blue area
      if (!q.fill || q.fill[3] < 0.02 || q.fill[3] > (q.t === "poly" ? 0.4 : 0.2) || !(q.t === "poly" || (areas.includes(q) && !q.panel && !q.frame && !q.place && q.w * q.h > 1400))) continue;
      const [, C, h] = lch(q.fill);
      if (C > 0.045 && (h < 62 || h > 350)) q.fill = q.t === "poly" ? [...shade(0.87, 0.12, h).slice(0, 3), 0.64] : [...shade(0.89, 0.08, h).slice(0, 3), 3.4 * q.fill[3]];
    }
    for (const q of areas) { q.role = ROLE.area; q.plain = q.place || !q.panel && !q.frame && q.t === "box" && q.sw > 0 && Math.max(...[0, 1, 2].map((i) => Math.abs(enc(q.fill[i]) - enc(API.node[i])))) < 0.03 && chroma(q.stroke) < 0.2 && q.w < 2.4 * q.h && q.h < 2.4 * q.w; q.join = q.t === "box" && !q.panel && !q.frame && q.w < 2.4 * q.h && q.h < 2.4 * q.w; }
    // The same for a dimmed token: on the dark floor it's a clear pane with a bright edge, and on the light one it's less dimmed than the others.
    for (const q of solid) if (q.o != null && q.o >= 0.25 && q.o < 0.9 && q.tone[3] > 0.12 && warm(q.tone)) { if (!dark) q.o = Math.min(1, q.o + 0.35); else if (q.tone[3] > 0.6) { q.o = 1; if (Math.min(q.w, q.h) > 6) q.tone[3] = 0.24; } }
    for (const q of solid) {
      const u = q.u || 1, low = Math.min(q.w, q.h) / u, said = q.words.length > 0, near = q.t === "box" && solid.length < 700 && beside(q);
      q.role = bar(q) ? ROLE.bar : q.t === "tri" ? ROLE.node : q.t === "disc" ? (said ? (low < 27 ? ROLE.chip : ROLE.node) : low < 19 ? ROLE.mark : ROLE.node)
        : said ? (q.h / u < 30 && !near ? ROLE.chip : ROLE.cell) : low < 9 ? ROLE.mark : ROLE.bar;
      if (q.role === ROLE.bar && near && !bar(q)) q.role = ROLE.cell;                    // an empty cell of a row
      if (q.role === ROLE.cell) q.join = true;
      if (near) q.z = Math.min(q.z, 0.18);                                              // a cell in a row lies on the floor, also if it's the current one
      if (q.role === ROLE.chip) q.over = !areas.some((a) => Math.abs(q.x - a.x) < a.w / 2 && Math.abs(q.y - a.y) < a.h / 2 && a.fill[3] > 0.02);      // it hides the lines below it
      const amt = q.tone[3], lit = amt > 0.12, bare = q.role === ROLE.chip;
      q.ink = amt >= 0.6 && chroma(q.tone) < 0.14 && Math.max(q.tone[0], q.tone[1], q.tone[2]) < 0.1;      // filled with a dark colour, for example a wall: it gives no light
      for (const w of q.words) {
        const m = /^((?:italic )?)(\d+) ([\d.]+)px (.*)$/.exec(w.font);
        if (!m || /vz-sub|bd-sub/.test(w.k)) continue;
        const heavy = lit && (amt > 0.6 || q.role === ROLE.chip) ? 90 : 0, weight = Math.min(760, T.weight + heavy), family = m[4], from = +m[3];
        let to = from * (q.role === ROLE.chip ? 1.06 : T.grow), font = `${m[1]}${weight} ${to}px ${family}`;
        const room = (q.t === "disc" ? 0.78 : 0.80) * q.w, need = width(w.s, font);
        if (need > room && q.role !== ROLE.chip) to *= room / need;
        to = q.role === ROLE.bar ? from : Math.max(Math.min(to, 0.72 * q.h), Math.min(from, to * 1.2));
        w.font = `${m[1]}${weight} ${Math.round(to * 4) / 4}px ${family}`;
        if (!lit) { if (chroma(w.color) < 0.2) w.color = q.role === ROLE.chip ? w.color : plain; }
        else if (amt < 0.6 || bare) w.color = letters(q.tone, bare ? (dark ? 300 : 700) : dark ? 100 : 800);
        else if (q.val) w.color = dark ? SLATE[lch(q.tone)[0] > 0.72 ? 950 : 50] : letters(q.tone, 800);
        w.up = 0;
      }
      if (q.role === ROLE.chip) {      // it's as large as its text, so it hides no more than it has to
        const long = Math.max(...q.words.map((w) => 2 * Math.abs(w.x - q.x) + width(w.s, w.font))), high = Math.max(...q.words.map((w) => +/([\d.]+)px/.exec(w.font)[1]));
        q.w = Math.min(q.w, long + 7); q.h = Math.min(q.h, high * 1.22); q.t = "box"; q.r = 3;
      }
    }
    // On the page a label is dark, but not where it lies on a dark token.
    if (!dark) for (const q of solid) if (q.role === ROLE.chip) {
      let below = null; for (const r of solid) if (r !== q && r.role !== ROLE.chip && Math.abs(q.x - r.x) < r.w / 2 && Math.abs(q.y - r.y) < r.h / 2) below = r;
      if (below && below.ink) for (const w of q.words) w.color = letters(q.tone[3] > 0.12 ? q.tone : below.tone, 200);
    }
    // A label on the edge of a node goes beside it.
    const nodes = solid.filter((q) => q.role === ROLE.node && q.t === "disc");
    if (nodes.length < 400) for (const q of solid) if (q.role === ROLE.chip) for (const r of nodes) {
      const dx = q.x - r.x, dy = q.y - r.y, d = Math.hypot(dx, dy) || 1, far = r.w / 2 + 0.5 * Math.hypot(q.w * dx, q.h * dy) / d + 1.5;
      if (d >= far || d < 0.55 * r.w / 2) continue;
      const x = (dx / d) * (far - d), y = (dy / d) * (far - d);
      q.x += x; q.y += y; for (const w of q.words) { w.x += x; w.y += y; }
      break;
    }
    // On a light ground, a state is a light tint of its colour, except in a token that is filled with it.
    if (!dark) for (const q of solid) if (q.tone[3] > 0.12 && (q.tone[3] < 0.6 || q.val) && q.role !== ROLE.mark && q.role !== ROLE.chip) q.tone = [...step(q.tone, 300).slice(0, 3), q.tone[3]];
    // A dimmed cell has nearly the colour of the floor, so a number in the ink for the full colour can't be read there. It gets the opposite ink. A warm cell is grey while it's dimmed on the dark floor, and then the number has its colour. On the light page, a weak number on gold would be brown.
    const weak = texts.filter((w) => (w.o == null || w.o > 0.04) && (w.o < 0.88 || (dark && lch(w.color)[0] < 0.5)));
    if (weak.length) {
      const rows = new Map(), row = (y) => Math.floor(y / 40);
      for (const q of tokens) if (!q.panel && !q.frame && q.w < 160 && q.h < 160) for (let i = row(q.y - q.h / 2); i <= row(q.y + q.h / 2); i++) { if (!rows.has(i)) rows.set(i, []); rows.get(i).push(q); }
      if (rows.size) for (const w of weak) {
        const x = w.a === "start" ? w.x + 4 : w.a === "end" ? w.x - 4 : w.x, q = (rows.get(row(w.y)) || []).findLast((r) => Math.abs(x - r.x) < r.w / 2 && Math.abs(w.y - r.y) < r.h / 2);
        if (!q) continue;
        const hot = warm(q.tone) && q.tone[3] > 0.1, l = lch(w.color)[0];
        if (!(dark && q.clear) && (q.o == null || q.o > (hot ? 0.97 : 0.7))) continue;
        if (dark ? l < 0.5 : l > 0.86) w.color = dark ? SLATE[200] : letters(q.tone, 800);
        if (hot && dark) w.color = step(q.tone, 300);
        w.o = Math.max(w.o == null ? 1 : w.o, hot ? 0.88 : Math.min(0.5, 3.4 * w.o));
      }
    }
    for (const it of items) { delete it.words; const o = it.o == null ? 1 : it.o; for (const k of ["fill", "stroke", "color"]) if (it[k]) it[k] = clean(it[k], o); if (it.tone) it.tone = [...clean([...it.tone.slice(0, 3), 1], o).slice(0, 3), it.tone[3]]; }      // the last number of a tone is an amount
    return items.filter((it) => !it.hidden && !it.stream);      // the short white lines in the water of a pipe are left out
  }

  /* ---------------------------------------------------------------- stages */
  /* Do two shapes say the same? Their values are numbers, texts and lists of numbers. seq is the number of the step, and it only matters for a shape with a timing.
     After scrolling, the browser gives the same place with a difference of 0.01 pixels, so that much counts as the same too. */
  const close = (a, b) => a === b || (typeof a === "number" && Math.abs(a - b) < 0.015 && Math.abs(a) > 1);
  function alike(p, q) {
    const timed = p.delay || p.time || p.hop || p.fx != null || p.from != null;
    let n = 0;
    for (const k in p) {
      const a = p[k], b = q[k]; n++;
      if (close(a, b) || (k === "seq" && !timed)) continue;
      if (!a || !b || typeof a !== "object" || typeof b !== "object" || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!close(a[i], b[i])) return false;
    }
    for (const k in q) n--;
    return n === 0;
  }
  const drawings = (el) => [...el.querySelectorAll("svg")].filter((q) => !q.classList.contains("icon") && !q.parentNode.closest("svg"));
  let uid = 0;
  class Stage {
    constructor(el) {
      this.el = el;
      this.id = ++uid;
      this.w = this.h = 0;
      this.zoom = 1;
      this.wraps = new Map();
      this.reader = new Reader(this);
      this.canvas = document.createElement("canvas");
      this.canvas.className = "viz-gpu";
      this.canvas.setAttribute("aria-hidden", "true");
      el.prepend(this.canvas);
      const off = this.canvas.transferControlToOffscreen();
      this.box = el.getBoundingClientRect();
      this.w = el.clientWidth; this.h = el.clientHeight;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      send({ type: "add", id: this.id, canvas: off, w: this.w, h: this.h, dpr: this.dpr }, [off]);
      if (el.classList.contains("is-plain")) send({ type: "grid", id: this.id, value: 0.45 });
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(el);
      this.sent = null;                                       // the shapes that the worker has, by their keys
      this.changed = new Set(); this.all = true;              // the parts of the drawings that have changed since the last reading, or all of them
      this.mo = new MutationObserver((list) => { let n = 0; for (const m of list) n = Math.max(n, this.touches(m)); if (n) this.schedule(false, n < 2); });
      this.mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
      this.look = "";
      this.io = new IntersectionObserver((es) => { this.near = es[es.length - 1].isIntersecting; this.show(); }, { rootMargin: "120px 0px" });
      this.io.observe(el);
      el.addEventListener("pointermove", (e) => this.point(e, true), { passive: true });
      el.addEventListener("pointerleave", (e) => this.point(e, false), { passive: true });
      el.addEventListener("scroll", () => this.schedule(true), { passive: true, capture: true });
      stages.set(this.id, this);
      this.schedule(true);
    }
    // Reads the drawing now, and forgets the changes that it has just read.
    flush(instant) { this.queued = false; this.sync(instant); }
    show() { send({ type: "visible", id: this.id, on: !!this.near && !document.hidden }); }
    measure() {
      const w = this.el.clientWidth, h = this.el.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w === this.w && h === this.h && dpr === this.dpr) return;
      const wide = w !== this.w || dpr !== this.dpr;  // if only the height changes, nothing moves, and the animations go on
      this.w = w; this.h = h; this.dpr = dpr;
      send({ type: "resize", id: this.id, w, h, dpr });
      if (this.onresize) this.onresize();
      this.schedule(wide);
    }
    point(e, on) {
      this.last = { x: e.clientX, y: e.clientY, on };
      if (this.pending) return;
      this.pending = requestAnimationFrame(() => {
        this.pending = 0;
        const r = this.el.getBoundingClientRect();
        const z = r.width ? this.el.offsetWidth / r.width : 1;  // not 1 if the page has a CSS zoom
        send({ type: "pointer", id: this.id, x: (this.last.x - r.left) * z, y: (this.last.y - r.top) * z, on: this.last.on });
      });
    }
    /* What a change means for the drawing. 2: it's in the drawing, or it's around it. 1: it's next to it, for example a line of numbers, and can only push it to
       another place. 0: it's our own canvas */
    touches(m) {
      if (m.target === this.canvas) return 0;
      const el = m.target.nodeType === 1 ? m.target : m.target.parentNode, known = this.reader.known, has = (q) => q.nodeType === 1 && (q.tagName === "svg" || !!q.querySelector("svg"));
      for (let c = el; c && c !== this.el; c = c.parentNode) if (known.has(c.parentNode)) { this.changed.add(c); return 2; }
      if (known.has(el) && m.type === "childList") { for (const q of m.addedNodes) this.changed.add(q); return 2; }
      if (el && !el.closest("svg") && !(m.type === "attributes" ? has(el) : [...m.addedNodes, ...m.removedNodes].some(has))) return 1;
      this.all = true;
      return 2;
    }
    places() {
      const a = this.el.getBoundingClientRect(), out = [a.width, a.height];
      for (const q of [...drawings(this.el), ...this.wraps.keys()]) { const r = q.getBoundingClientRect(); out.push(r.left - a.left, r.top - a.top, r.width, r.height); }
      return out;
    }
    // light: it's enough to look if the drawing is still in its place.
    schedule(instant = false, light = false) {
      this.instant = this.queued ? this.instant && instant : instant;
      this.light = this.queued ? this.light && light : light;
      if (this.queued) return;
      this.queued = true;
      requestAnimationFrame(() => {
        if (!this.queued) return;
        this.queued = false;
        if (!API.on || (this.light && this.place && this.places().every((v, i, all) => all.length === this.place.length && Math.abs(v - this.place[i]) < 0.02))) return;
        this.sync(this.instant);
      });
    }
    sync(instant) {
      const el = this.el;
      if (!el.isConnected) { this.remove(); return; }
      for (const m of this.mo.takeRecords()) this.touches(m);
      this.box = el.getBoundingClientRect();
      if (!this.box.width) return;
      this.zoom = el.offsetWidth / this.box.width;
      this.box = { left: this.box.left + el.clientLeft / this.zoom, top: this.box.top + el.clientTop / this.zoom };
      const r = this.reader;
      r.begin();
      let i = 0;
      const sources = drawings(el);
      this.panels(sources);
      for (const src of sources) r.svg(src, i++, this.all ? null : this.changed);
      for (const src of r.known.keys()) if (!sources.includes(src)) r.known.delete(src);
      this.changed = new Set(); this.all = false;
      const items = r.end(), name = lookOf(el);
      if (name !== this.look) { this.look = name; instant = true; }
      // A shape that says the same as before is sent as its key, and if all of them do, there's nothing to draw.
      const all = name ? dress(items, name) : items, old = this.sent || new Map(), order = [...old.keys()], now = new Map();
      let news = instant || all.length !== order.length;
      const list = all.map((it, n) => { const q = old.get(it.k), same = q && alike(it, q); now.set(it.k, same ? q : it); if (!same || order[n] !== it.k) news = true; return same ? it.k : it; });
      this.sent = now;
      this.place = this.places();
      if (news) send({ type: "items", id: this.id, items: list, look: name, instant: !!instant });
    }
    /* A panel with a background between the stage and a drawing would cover the
       canvas. So its background becomes a shape of the worker, and the panel itself
       becomes transparent (the class gpu-under). */
    panels(sources) {
      const seen = new Set();
      for (const src of sources) {
        for (let q = src.parentNode; q && q !== this.el; q = q.parentNode) {
          if (seen.has(q)) break;
          seen.add(q);
          let p = this.wraps.get(q);
          if (!p) {
            q.classList.remove("gpu-under");
            const c = getComputedStyle(q);
            p = { bg: color(c.backgroundColor), border: color(c.borderTopColor), bw: c.borderTopStyle === "none" ? 0 : parseFloat(c.borderTopWidth) || 0, r: parseFloat(c.borderTopLeftRadius) || 0, cls: q.className };
            this.wraps.set(q, p);
            if (p.bg[3] > 0.01) q.classList.add("gpu-under");
          }
          if (p.bg[3] <= 0.01 && !(p.bw > 0 && p.border[3] > 0.01)) continue;
          const r = q.getBoundingClientRect(), z = this.zoom;
          if (!r.width) continue;
          this.reader.items.push({ k: `panel${seen.size}`, t: "box", x: (r.left - this.box.left + r.width / 2) * z, y: (r.top - this.box.top + r.height / 2) * z, w: r.width * z - p.bw, h: r.height * z - p.bw, r: p.r, fill: [p.bg[0], p.bg[1], p.bg[2], p.bg[3] * 0.55], stroke: p.bg[3] > 0.01 ? [0, 0, 0, 0] : p.border, sw: p.bg[3] > 0.01 ? 0 : p.bw, z: 0, g: 0, flat: true, panel: true, o: 1 });
        }
      }
    }
    cloud(spec) { const t = [spec.to.buffer, spec.data.buffer]; send({ type: "cloud", id: this.id, ...spec }, t); }
    move(spec) { const t = [spec.to.buffer]; if (spec.data) t.push(spec.data.buffer); send({ type: "cloud-move", id: this.id, ...spec }, t); }
    mesh(spec) { send({ type: "mesh", id: this.id, ...spec }, [spec.ends.buffer, spec.look.buffer]); }
    tell(m) { send({ id: this.id, ...m }); }
    fallBack() { this.stop(); this.canvas.remove(); this.el.classList.remove("is-gpu"); if (this.onfallback) this.onfallback(); }
    stop() { this.ro.disconnect(); this.mo.disconnect(); this.io.disconnect(); }
    remove() { this.stop(); send({ type: "remove", id: this.id }); stages.delete(this.id); }
  }

  API.on = true;
  API.color = color;
  API.paint = (css) => clean(color(css));                  // for the palettes of the layers with many points or lines
  API.stage = (el) => { if (!API.on) return null; for (const s of stages.values()) if (s.el === el) return s; start(); return API.on ? new Stage(el) : null; };
  API.find = (el) => { for (const s of stages.values()) if (s.el === el) return s; return null; };
  API.enhance = (fig) => { if (API.on && !fig.dataset.plain) fig.querySelectorAll(".viz-stage").forEach((el) => API.stage(el)); };
  // For the performance checks: the times of the last frames, as the worker saw them.
  API.stats = (reset = false) => new Promise((done) => { if (!worker) { done(null); return; } const token = Math.random(); waiting.set(token, done); send({ type: "stats", token, reset }); });
  API.ready = () => ready;
  document.addEventListener("visibilitychange", () => { for (const s of stages.values()) s.show(); });
  reduced.addEventListener("change", () => send({ type: "reduced", on: reduced.matches }));
  new MutationObserver(() => {
    const t = theme();
    if (t.dark === API.dark) return;
    API.dark = t.dark;
    forget();
    send({ type: "theme", theme: t });
    for (const s of stages.values()) { s.wraps.clear(); s.schedule(); if (s.ontheme) s.ontheme(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  API.dark = isDark();
  API.looks = Object.keys(TYPE);
  // The name of a look for a figure or for the whole page. "" is the usual one again.
  API.setLook = (name, root = document.documentElement) => { if (name) root.dataset.look = name; else delete root.dataset.look; forget(); for (const s of stages.values()) if (root.contains(s.el)) { s.wraps.clear(); if (s.onlook) s.onlook(); s.schedule(true); } };
  API.lookOf = lookOf;
  const asked = new URLSearchParams(location.search).get("look");      // for a test of a whole page: ?look=plain
  if (asked === "plain" || (asked && Object.hasOwn(TYPE, asked))) document.documentElement.dataset.look = asked;
})();
