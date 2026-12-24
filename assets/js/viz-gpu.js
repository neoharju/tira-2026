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
  if (!supported || /[?&]gpu=off\b/.test(location.search)) return;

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
  const isDark = () => document.documentElement.classList.contains("dark");
  // The floor of the stages. `edge` is the surface of a figure (--fig in viz.css), and the floor fades into it.
  function theme() {
    const fig = document.querySelector(".viz"), rgb = (css) => color(css).slice(0, 3), edge = fig && getComputedStyle(fig).getPropertyValue("--fig").trim();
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
    console.warn("TiraGPU: the figures use SVG, because", why);
    for (const s of stages.values()) s.fallBack();
    stages.clear();
    if (worker) worker.terminate();
    worker = null;
  }
  function start() {
    if (worker) return;
    try { worker = new Worker(script.dataset.worker); } catch (e) { fail(e.message); return; }
    worker.onerror = (e) => fail(e.message || "the worker did not start");
    worker.onmessage = ({ data: m }) => {
      if (m.type === "ready") { ready = true; for (const s of stages.values()) s.schedule(); }
      else if (m.type === "drawn") { const s = stages.get(m.id); if (s) s.el.classList.add("is-gpu"); }  // the first picture is there: hide the SVG
      else if (m.type === "note") console.warn("TiraGPU:", m.message);
      else if (m.type === "error") fail(m.message);
      else if (m.type === "stats") { const r = waiting.get(m.token); waiting.delete(m.token); if (r) r(m); }
      else if (m.type === "restored") for (const s of stages.values()) s.schedule(true);
    };
    const f = script.dataset;
    worker.postMessage({ type: "init", theme: theme(), reduced: reduced.matches, fonts: [
      { family: "Geist", url: new URL(f.fontSans, location.href).href },
      { family: "Geist Mono", url: new URL(f.fontMono, location.href).href },
    ] });
  }
  const send = (m, transfer) => { if (worker) worker.postMessage(m, transfer || []); };

  /* ---------------------------------------------------- reading the drawing */
  const LIVE = /\bis-(cur|on|hit|hl|ok|bad|new|path|ans|found|act|asked|seen|sel|open|read|hot|less)\b/;
  const FLOW = /\bis-(on|path|cur|hl|flow|tree)\b/;
  const FLAT = /\b(bd-area|bd-flat|vz-hull|vz-rect)\b/;
  let styles = new Map();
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
      bg: color(c.backgroundColor), border: color(c.borderTopColor), bw: c.borderTopStyle === "none" ? 0 : parseFloat(c.borderTopWidth) || 0, radius: parseFloat(c.borderTopLeftRadius) || 0, ink: color(c.color), align: c.textAlign,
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

  class Reader {
    constructor(stage) { this.stage = stage; this.memory = new Map(); }
    begin() { this.items = []; this.groups = new Map(); }
    // The key of a shape: its own name, or its number in its group.
    push(group, it, el) {
      const main = it.fill && it.fill[3] > 0.01 ? it.fill : it.color || it.stroke;
      if (it.o < 0.995 && main) it.o = seen(main, it.o);
      for (const k of ["fill", "color", "stroke"]) if (it[k] && it[k][3] > 0 && it[k][3] < 0.95) it[k] = [it[k][0], it[k][1], it[k][2], seen(it[k], it[k][3])];
      if (it.g != null) it.kind = `${this.src}|${group}`;
      const named = el.closest ? el.closest("[data-key],[data-id]") : null;
      if (named && this.root.contains(named) && named !== this.root) {
        const base = `${this.src}#${named.dataset.key || named.dataset.id}|${group}`, n = (this.named.get(base) || 0) + 1;
        this.named.set(base, n);
        it.k = `${base}|${n}`;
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
      } else {
        const g = `${this.src}|${group}`;
        if (!this.groups.has(g)) this.groups.set(g, []);
        this.groups.get(g).push(it);
      }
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
      const out = { flat, z: flat ? 0 : live ? 0.42 : 0.2, g: flat ? 0 : vivid * (live ? 0.7 : 0.2) };
      if (!flat && st.fill[3] < 0.95) {
        const base = API.dark ? BASE.dark : BASE.light, a = st.fill[3];
        out.fill = mixed(st.fill, a, base).concat(a < 0.02 ? 0.82 : 0.96);
      }
      return out;
    }
    svg(svg, index) {
      const m = svg.getScreenCTM();
      if (!m || !svg.getBoundingClientRect().width) return;
      const box = this.stage.box, z = this.stage.zoom, k = (Math.hypot(m.a, m.b) || 1) * z;
      this.root = svg; this.src = `s${index}`; this.named = new Map(); this.k = k;
      this.walk(svg, { k, x: (m.e - box.left) * z, y: (m.f - box.top) * z, o: 1, turn: 0 }, svg.getAttribute("class") || "", null);
    }
    walk(el, tf, near, lift) {
      for (const c of el.children) {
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
        const it = { t: tag === "rect" ? "box" : "disc", x: X(g.x), y: Y(g.y), w: round(g.w * t.k), h: round(g.h * t.k), r: round(g.r * t.k), fill: st.fill, stroke, sw: round(st.sw * t.k), o };
        Object.assign(it, this.token(c, st, it, cls, near));
        this.push(`${it.t}:${first}`, it, c);
        return;
      }
      if (tag === "line") { this.line(first, st, t, o, [n("x1"), n("y1"), n("x2"), n("y2")], cls, near, c); return; }
      let parts = null;
      if (tag === "path") { const d = c.getAttribute("d"); if (!d) return; parts = flatten(d); }
      else if (tag === "polygon" || tag === "polyline") { const p = (c.getAttribute("points") || "").match(/-?\d*\.?\d+/g); if (!p) return; const pts = p.map(Number); if (tag === "polygon") pts.push(pts[0], pts[1]); parts = [{ pts, closed: tag === "polygon" }]; }
      if (!parts) return;
      if (/vz-shape/.test(cls) && parts.length === 1 && parts[0].closed && parts[0].pts.length === 8) {  // the triangle of a subtree
        const p = parts[0].pts, w = Math.abs(p[2] - p[4]), hh = Math.abs(p[3] - p[1]), it = { t: "tri", x: X(p[0]), y: Y((p[1] + p[3]) / 2), w: w * t.k, h: hh * t.k, r: 3, fill: st.fill, stroke, sw: st.sw * t.k, o };
        Object.assign(it, this.token(c, st, it, cls, near));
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
      this.push(`l:${first}`, { t: "link", x1: X(p[0]), y1: Y(p[1]), cx: X(cx), cy: Y(cy), x2: X(p[2]), y2: Y(p[3]), w: round(st.sw * t.k), color: st.stroke, dash: this.dash(st, t), head: c.dataset.head ? c.dataset.head * t.k : 0, ...this.glow(st, cls, near), o }, c);
    }
    // A grid of HTML cells: a box for each cell with a border or a background, and its text.
    cells(root, index) {
      const box = this.stage.box, z = this.stage.zoom;
      const place = (q) => ({ left: (q.left - box.left) * z, top: (q.top - box.top) * z, width: q.width * z, height: q.height * z });
      this.root = root; this.src = `d${index}`; this.named = new Map();
      for (const el of root.querySelectorAll("*")) {
        const st = look(el, el.parentNode);
        if (st.hidden) continue;
        const cls = el.getAttribute("class") || "", near = el.parentNode.getAttribute("class") || "", first = cls.split(" ").filter((q) => q && !q.startsWith("is-")).slice(0, 2).join(".") || el.tagName;
        const r = place(el.getBoundingClientRect());
        if (!r.width || !r.height) continue;
        const cx = round(r.left + r.width / 2), cy = round(r.top + r.height / 2);
        let up = 0;
        if (st.bg[3] > 0.01 || (st.bw > 0 && st.border[3] > 0.01)) {
          const s = { ...st, fill: st.bg, stroke: st.border };
          const it = { t: "box", x: cx, y: cy, w: round(r.width - st.bw), h: round(r.height - st.bw), r: st.radius, fill: st.bg, stroke: st.bw ? st.border : [0, 0, 0, 0], sw: st.bw, o: st.o };
          Object.assign(it, this.token(el, s, it, `vz-shape ${cls}`, near));
          up = it.z;
          this.push(`c:${first}`, it, el);
        }
        if (!el.children.length && el.textContent.trim()) {
          const range = document.createRange();
          range.selectNodeContents(el);
          const q = place(range.getBoundingClientRect()), s = st.upper ? el.textContent.trim().toUpperCase() : el.textContent.trim();
          if (q.width) this.push(`t:${first}`, { t: "text", s, x: round(q.left), y: round(q.top + q.height / 2), a: "start", b: "central", font: `${st.weight} ${Math.round(st.size * 4) / 4}px ${family(st.family)}`, ls: st.ls ? `${st.ls}px` : "", color: st.ink, o: st.o, turn: 0, up }, el);
        }
      }
    }
  }
  function tfPoint(t, x, y) { const q = t.m; return [t.x - t.pk * q.e + t.pk * (q.a * x + q.c * y + q.e), t.y - t.pk * q.f + t.pk * (q.b * x + q.d * y + q.f)]; }

  /* ---------------------------------------------------------------- stages */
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
      this.mo = new MutationObserver((list) => { if (list.some((m) => m.target !== this.canvas)) this.schedule(); });
      this.mo.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
      this.io = new IntersectionObserver((es) => { this.near = es[es.length - 1].isIntersecting; this.show(); }, { rootMargin: "120px 0px" });
      this.io.observe(el);
      el.addEventListener("pointermove", (e) => this.point(e, true), { passive: true });
      el.addEventListener("pointerleave", (e) => this.point(e, false), { passive: true });
      el.addEventListener("scroll", () => this.schedule(true), { passive: true, capture: true });
      stages.set(this.id, this);
      this.schedule(true);
    }
    // Reads the drawing now, and forgets the changes that it has just read.
    flush(instant) { this.mo.takeRecords(); this.queued = false; this.sync(instant); }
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
    schedule(instant = false) {
      this.instant = this.queued ? this.instant && instant : instant;
      if (this.queued) return;
      this.queued = true;
      requestAnimationFrame(() => { if (!this.queued) return; this.queued = false; if (API.on) this.sync(this.instant); });
    }
    sync(instant) {
      const el = this.el;
      if (!el.isConnected) { this.remove(); return; }
      this.box = el.getBoundingClientRect();
      if (!this.box.width) return;
      this.zoom = el.offsetWidth / this.box.width;
      this.box = { left: this.box.left + el.clientLeft / this.zoom, top: this.box.top + el.clientTop / this.zoom };
      const r = this.reader;
      r.begin();
      let i = 0;
      const sources = [...el.querySelectorAll("svg")].filter((q) => !q.classList.contains("icon") && !q.parentNode.closest("svg"));
      this.panels(sources);
      for (const src of sources) {
        if (src.tagName === "svg") r.svg(src, i++); else r.cells(src, i++);
      }
      send({ type: "items", id: this.id, items: r.end(), instant: !!instant });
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
          this.reader.items.push({ k: `panel${seen.size}`, t: "box", x: (r.left - this.box.left + r.width / 2) * z, y: (r.top - this.box.top + r.height / 2) * z, w: r.width * z - p.bw, h: r.height * z - p.bw, r: p.r, fill: [p.bg[0], p.bg[1], p.bg[2], p.bg[3] * 0.55], stroke: p.bg[3] > 0.01 ? [0, 0, 0, 0] : p.border, sw: p.bg[3] > 0.01 ? 0 : p.bw, z: 0, g: 0, flat: true, o: 1 });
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
    styles = new Map();
    send({ type: "theme", theme: t });
    for (const s of stages.values()) { s.wraps.clear(); s.schedule(); if (s.ontheme) s.ontheme(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  API.dark = isDark();
})();
