/* The tool set of the figures from week 35 on.

   Board    a drawing as a list of shapes. Each step of a figure gives the whole
            list, each shape has a key, and the shapes fly from their old places
            to the new ones. With the GPU renderer the worker moves them. Without
            it, the board does it.
   Points   a cloud of many thousand points in a part of a board
   Lines    thousands of straight lines that stay where they are: the streets of a map
   Dials    complex numbers as the hands of clocks, which turn from one value to the next
   Program  the same program in C++ and in Python, with one switch for the whole site. It can have several versions,
            light the lines that run now, and cross out a line that isn't possible.
   inPython   true if the code of the page is in Python now: inPython() ? "_first" : "first_". inPython(fn) also calls fn
            when the reader changes the language, so that the names in a drawing can change too.
   t        a text in the language of the page: t("in English", "suomeksi")
   comma, fixed, plural   numbers in the format of the page: comma(16384), fixed(2.84, 1), plural(3, "step")
   num, minus, nb   a small number with a real minus sign, a subtraction such as 5 − (−3), and a formula that stays on
            one line: num(-3), minus(5, -3), nb("7 · 14 = 98")
   tools    buttons, switches and sliders below a figure. `hidden` hides a tool in a view that doesn't need it:
            button.hidden = true, slider.el.hidden = true
   film     a film whose steps are in a list: film(fig, steps, 900, draw) calls draw(step, instant) for each of them
   swap     gives such a film other steps after a change by the reader: swap(player, steps) shows the last one, and
            swap(player, steps, 3) shows step 3. The shapes that both films have move to their new places.
   replay   the same, but the new film plays from its beginning: replay(player, steps)
   story    a film that goes on when the reader presses a button
   pointer  the arrow with the name of a variable, below a cell of a list: L.push(...pointer("i", x, y, "is-cur"))
   crown    a small crown with its middle at (x, y), which marks the best one or stands for a queen on a chessboard:
            L.push(...crown("best", x, y, size, "is-c3"))
   graph    round nodes and the lines between them, with or without arrow heads and weights (see "graphs" below)
   Pool     soft colour around a part of a graph, which runs along the edges like a liquid

   A shape of a board:
     { k, t: "cell" | "dot" | "tri" | "text" | "line" | "path" | "area",
       x, y, w, h, r       the middle and the size. An area starts at its left top corner. A "tri" is a triangle with its
                           tip at the top, which stands for a whole subtree.
       x2, y2, q: [x, y]   the end of a line, and the control point of a curve
       w: 12               the width of a line, if it isn't the one of its class. It grows and shrinks smoothly.
       head: 9             an arrow head of this length at the end of a line or a path
       d                   the data of a path
       c: "is-cur"         classes for the colours (viz.css, section "board")
       v: 0 … 1            a colour from the scale of values
       s, f, a, sub        a text, its size, its anchor, and a small text below a cell
       o                   the opacity
       delay, time, ease   seconds to wait, and seconds for a move with an exact duration
       from                a number in the text counts up from here (with `time`). The number has the format of the page:
                         16,384.5 in English, and 16 384,5 in Finnish (comma() and fixed() write it like this)
       start: [x, y]       a new shape begins here and moves to its place; a line grows from here
       start: [x, y, w, h] the same for a cell or an area that begins with another size (a column that grows)
       hop                 the shape rises this far on its way, as if a hand moves it
       g, z                the light that the shape gives, and its height above the floor
       grip: [x, y]        where the keyboard takes a large area with is-grab, for example at the top of a column. Without
                           it, this is the middle
       say                 the name for a screen reader, if the text of the shape is not enough (only for is-pick, is-grab) } */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { h, s, reduced } = V;
  const GPU = () => (window.TiraGPU && window.TiraGPU.on ? window.TiraGPU : null);
  const EASE = { lin: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) * (1 - t), io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2) };
  const PLACE = ["x", "y", "w", "h", "x2", "y2", "qx", "qy"];
  const r2 = (v) => Math.round(v * 100) / 100;

  // The clouds and the lines of all boards. For paper, each of them needs a drawing without the renderer.
  const allLayers = new Set();
  V.onPaper(() => allLayers.forEach((q) => { if (q.board.wrap.isConnected) q.sample(true); else allLayers.delete(q); }), true);

  // A colour for a value from 0 to 1: blue, turquoise, green, lime, yellow.
  const ramp = (v) => { const u = Math.min(3.9999, Math.max(0, v) * 4), i = Math.floor(u); return `color-mix(in srgb, var(--vz-r${i + 1}) ${r2((u - i) * 100)}%, var(--vz-r${i}))`; };

  const T = V.lang === "en" ? {
    board: "Drawing. The arrow keys choose a part, and Enter uses it.", part: "part", of: "of",
    held: "You hold it. The arrow keys move it, and Enter puts it down.", down: "Put down.", codeLang: "Language of the code",
  } : {
    board: "Kuva. Nuolinäppäimet valitsevat osan, ja Enter käyttää sitä.", part: "osa", of: "/",
    held: "Osa on kädessäsi. Nuolinäppäimet siirtävät sitä, ja Enter laskee sen.", down: "Laskettu.", codeLang: "Koodin kieli",
  };
  let boards = 0;

  /* The first number in a text, in the format of the page. `a` and `b` are the text before and after it, `to` is its
     value, and d the number of its decimals. The worker of the renderer reads and writes only the English format, so on
     a Finnish page the board counts by itself if the number has a comma or a space (`plain` is false). */
  const FI = V.lang === "fi", LOCALE = FI ? "fi-FI" : "en-US";      // 1,000,000.5 in English and 1 000 000,5 in Finnish
  const NUMBER = FI ? /[-\u2212]?\d+(?:[\u00a0\u202f]\d{3}(?!\d))*(?:,\d+)?/ : /-?\d[\d,]*(?:\.\d+)?/;
  function numberIn(text) {
    const m = NUMBER.exec(text);
    if (!m) return null;
    const group = FI ? /[\u00a0\u202f]/.test(m[0]) : m[0].includes(","), plain = FI ? m[0].replace(/[\u00a0\u202f]/g, "").replace("\u2212", "-").replace(",", ".") : m[0].replace(/,/g, "");
    return { a: text.slice(0, m.index), b: text.slice(m.index + m[0].length), to: +plain, d: (plain.split(".")[1] || "").length, group, plain: !FI || plain === m[0] };
  }
  const fixed = (x, d = 0, group = true) => x.toLocaleString(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: group });
  const say = (q, x) => q.a + fixed(x, q.d, q.group) + q.b;

  /* How much has a shape changed? This is for a narrow screen, where the board moves to the changes. Shapes that are
     highlighted now count more than the ones that were highlighted before. */
  const HOT = /\bis-(?:cur|on|ok|bad)\b/;
  const middle = (d) => (d.t === "area" ? d.x + d.w / 2 : d.t === "line" ? (d.x + d.x2) / 2 : d.t === "text" && d.a && d.a !== "middle" ? d.x + (d.a === "end" ? -1 : 1) * 0.28 * (d.f || 12) * String(d.s == null ? "" : d.s).length : d.x);
  function change(a, d) {
    if (d.x == null || d.c === "is-tick") return 0;
    const n = !a ? 1 : (a.c !== d.c || a.tone !== d.tone || a.v !== d.v) + (a.s !== d.s) + (a.x !== d.x || a.y !== d.y || a.w !== d.w || a.x2 !== d.x2);
    return n * (HOT.test(d.c || "") ? 3 : 1) * Math.min(1, d.o == null ? 1 : d.o);
  }

  // Is there nothing to write for a shape, because it says the same as before? A shape with a timing always moves again.
  const timed = (d) => d.delay || d.time || d.start || d.hop || d.from != null;
  function unchanged(a, d) {
    if (!a || timed(a) || timed(d)) return false;
    let n = 0;
    for (const k in d) { const p = a[k], q = d[k]; n++; if (p !== q && !(Array.isArray(p) && Array.isArray(q) && p.length === q.length && p.every((v, i) => v === q[i]))) return false; }
    for (const k in a) n--;
    return n === 0;
  }
  const copied = (d) => { const c = { ...d }; for (const k in c) if (Array.isArray(c[k])) c[k] = [...c[k]]; return c; };      // a figure may change its own list and draw it again

  /* --------------------------------------------------------------- board */
  class Board {
    constructor(ui, w, height, { min = 0, grow = 1.35, cls = "" } = {}) {
      this.stage = ui.stage;
      this.w = w; this.h = height;
      this.svg = s("svg", { viewBox: `0 0 ${w} ${height}`, class: `bd ${cls}`, "aria-hidden": "true", focusable: "false" });
      this.svg.style.maxWidth = `${Math.round(w * grow)}px`;
      this.id = `bd${++boards}`;
      this.defs = s("defs", {}, this.svg);       // the arrow heads for paper and for a browser without the renderer
      s("path", { d: "M0 0L10 4.2L0 8.4z", fill: "context-stroke" }, s("marker", { id: `${this.id}-head`, viewBox: "0 0 10 8.4", refX: 9, refY: 4.2, markerWidth: 9, markerHeight: 7.6, markerUnits: "userSpaceOnUse", orient: "auto" }, this.defs));
      if (min) this.svg.style.minWidth = `${min}px`;
      this.min = min;
      this.wrap = h("div", { class: "bd-wrap" }, this.svg);
      ui.stage.appendChild(this.wrap);
      this.items = new Map();
      this.seq = 0;
      this.raf = 0;
      this.timer = 0;        // for the numbers that the worker can't count
      this.shapes = [];
      this.layers = [];      // the clouds and the meshes of lines
      this.time = 0;         // the clock of the layers
    }
    // Clouds and lines belong to the board: it tells them about a new size, a new theme, and a renderer that is gone.
    layer(q) {
      this.layers.push(q);
      const gpu = GPU(), stage = gpu ? gpu.stage(this.stage) : null;
      if (stage && !stage.onresize) {
        stage.onresize = () => this.layers.forEach((l) => l.frame());
        stage.ontheme = () => this.layers.forEach((l) => l.repaint());
        stage.onlook = () => this.layers.forEach((l) => l.relook && l.relook());
        stage.onfallback = () => this.layers.forEach((l) => { l.stage = null; l.sample(); });
        this.wrap.addEventListener("scroll", stage.onresize, { passive: true });      // a narrow screen can move the board sideways
      }
      allLayers.add(q);
      return stage;
    }
    // Moves the clock to a moment. Lines and points with moments change when the clock passes by.
    clock(to, seconds = 0) {
      this.time = to;
      const stage = this.layers.length && this.layers[0].stage;
      if (stage) stage.tell({ type: "clock", to, time: seconds }); else for (const l of this.layers) if (l.timed) l.sample();
    }
    // A drawing for paper, and for a browser without the renderer. It has the size of the board.
    paper(paths, under, ground) {
      const box = h("div", { class: `bd-paper${under ? " is-under" : ""}` }, s("svg", { viewBox: this.svg.getAttribute("viewBox"), class: "bd-sample", style: this.svg.style.cssText }));
      box.firstChild.appendChild(paths);
      if (ground) this.wrap.prepend(box); else if (under) this.svg.before(box); else this.wrap.appendChild(box);
    }
    // Colours of the style sheet as numbers for the renderer.
    resolve(list) {
      const probe = h("i", {});
      this.stage.appendChild(probe);
      const out = list.map((c) => { probe.style.color = c; return window.TiraGPU.paint(getComputedStyle(probe).color); });
      probe.remove();
      return out;
    }
    size(w, height) { this.w = w; this.h = height; this.svg.setAttribute("viewBox", `0 0 ${w} ${height}`); }
    make(t, k) {
      const el = t === "cell" || t === "dot" || t === "tri" ? s("g", { "data-key": k }) : s(t === "text" ? "text" : t === "area" ? "rect" : "path", { "data-key": k });
      const o = { t, el, at: null, text: null, cls: null };
      if (t === "cell" || t === "dot") o.shape = s(t === "cell" ? "rect" : "circle", { class: "bd-r" }, el);
      if (t === "tri") o.shape = s("path", { class: "bd-r vz-shape", d: "" }, el);      // the renderer knows triangles by this class
      return o;
    }
    dress(o, d) {
      const kind = `bd-${o.t}`, cls = `${kind} ${d.c || ""}${d.v == null ? "" : d.v > 0.66 ? " is-v is-pale" : " is-v"}`.trim();
      if (o.cls !== cls) { o.el.setAttribute("class", cls); o.cls = cls; }
      const shape = o.shape || o.el, style = (d.v != null ? `--tone:${ramp(d.v)}` : d.tone ? `--tone:${d.tone}` : "") + (o.t === "line" && d.w != null ? `;stroke-width:${r2(d.w)}px` : "");
      if ((o.style || "") !== style) { if (style) shape.setAttribute("style", style); else shape.removeAttribute("style"); o.style = style; }
      const op = d.o == null ? 1 : d.o;
      if ((o.op == null ? 1 : o.op) !== op) { if (op === 1) o.el.removeAttribute("opacity"); else o.el.setAttribute("opacity", op); o.op = op; }
      if (o.t === "cell" || o.t === "dot" || o.t === "tri") {
        o.label = this.label(o, o.label, d.s, "bd-t", d.f, 0);
        o.under = this.label(o, o.under, d.sub, "bd-sub", 0, 1);
        if (o.t === "cell") shape.setAttribute("rx", d.r == null ? 6 : d.r); else if (o.t === "dot") shape.setAttribute("r", d.r || 8);
        o.subAt = d.subAt || "below";
        o.r = d.r;
      } else if (o.t === "text") {
        this.write(o.el, d.s);
        const key = `${d.f || ""}|${d.a || ""}`;
        if (o.font !== key) { o.el.setAttribute("style", `${d.f ? `font-size:${d.f}px;` : ""}text-anchor:${d.a || "middle"}`); o.font = key; }
      } else if (o.t === "area") o.el.setAttribute("rx", d.r == null ? 6 : d.r);
      else if (o.t === "path") o.el.setAttribute("d", d.d);
      if ((o.head || 0) !== (d.head || 0)) {
        o.head = d.head;
        if (d.head) { o.el.dataset.head = d.head; o.el.setAttribute("marker-end", `url(#${this.id}-head)`); } else { delete o.el.dataset.head; o.el.removeAttribute("marker-end"); }
      }
    }
    write(el, text) { const x = text == null ? "" : V.curl(String(text)); if (el.textContent !== x) el.textContent = x; }
    label(o, el, text, cls, size, below) {
      if (text == null || text === "") { if (el) el.remove(); return null; }
      if (!el) el = s("text", { class: cls }, o.el);
      this.write(el, text);
      if (size) el.style.fontSize = `${size}px`; else if (el.style.fontSize) el.style.fontSize = "";
      return el;
    }
    place(o, p) {
      o.at = p;
      if (o.t === "cell") {
        o.el.setAttribute("transform", `translate(${r2(p.x)} ${r2(p.y)})`);
        const w = Math.max(0, p.w), hh = Math.max(0, p.h), q = o.shape;
        q.setAttribute("x", r2(-w / 2)); q.setAttribute("y", r2(-hh / 2)); q.setAttribute("width", r2(w)); q.setAttribute("height", r2(hh));
        if (o.under) o.under.setAttribute("y", r2(o.subAt === "above" ? -hh / 2 - 9 : hh / 2 + 9));
      } else if (o.t === "dot") {
        o.el.setAttribute("transform", `translate(${r2(p.x)} ${r2(p.y)})`);
        if (o.under) o.under.setAttribute("y", r2((o.r || 8) + 9) * (o.subAt === "above" ? -1 : 1));
      } else if (o.t === "tri") {
        const a = r2(p.w / 2), b = r2(p.h / 2);
        o.el.setAttribute("transform", `translate(${r2(p.x)} ${r2(p.y)})`);
        o.shape.setAttribute("d", `M0 ${-b}L${a} ${b}L${-a} ${b}Z`);
        if (o.label) o.label.setAttribute("y", r2(p.h * 0.17));      // the middle of a triangle is below the middle of its box
        if (o.under) o.under.setAttribute("y", r2(b + 9));
      } else if (o.t === "text") { o.el.setAttribute("x", r2(p.x)); o.el.setAttribute("y", r2(p.y)); }
      else if (o.t === "area") { o.el.setAttribute("x", r2(p.x)); o.el.setAttribute("y", r2(p.y)); o.el.setAttribute("width", r2(Math.max(0, p.w))); o.el.setAttribute("height", r2(Math.max(0, p.h))); }
      else if (o.t === "line") o.el.setAttribute("d", p.qx == null ? `M${r2(p.x)} ${r2(p.y)}L${r2(p.x2)} ${r2(p.y2)}` : `M${r2(p.x)} ${r2(p.y)}Q${r2(p.qx)} ${r2(p.qy)} ${r2(p.x2)} ${r2(p.y2)}`);
    }
    timing(o, d, seq, from) {
      const q = o.el.dataset;
      q.seq = seq;
      const [a, b, w, hh] = d.start || [], dw = w == null ? 0 : w - (d.w || 0), dh = hh == null ? 0 : hh - (d.h || 0), mid = d.t === "area" ? 0.5 : 0;   // the renderer counts from the middle
      const fly = d.start && [a - (d.x || 0) + dw * mid, b - (d.y || 0) + dh * mid, dw, dh].map(r2).join(" ");
      for (const [k, v] of [["delay", d.delay], ["time", d.time], ["ease", d.ease], ["from", from], ["fly", fly], ["hop", d.hop], ["g", d.g], ["z", d.z]]) { if (v == null || v === 0 && k === "delay") { if (q[k] != null) delete q[k]; } else q[k] = v; }
    }
    // Draws the list. `instant`: without a move.
    draw(list, instant = false) {
      this.shapes = list;
      const gpu = GPU(), stage = gpu && gpu.find(this.stage), still = instant || reduced.matches || !!stage;
      const seq = ++this.seq, seen = new Set(), now = performance.now();
      const news = V.step && this.min > 340 && !this.follows ? [] : null;
      let at = 0, moves = false;
      // First the shapes that are gone: if they stayed in their places, every shape after them would have to move in the drawing.
      const keys = [];
      for (const d of list) if (d) keys.push(String(d.k == null ? `${d.t}${keys.length}` : d.k));
      const stay = new Set(keys);
      for (const [k, o] of this.items) if (!stay.has(k)) { o.el.remove(); this.items.delete(k); }
      for (const d of list) {
        if (!d) continue;
        const k = keys[at];
        if (seen.has(k)) console.warn("Board: two shapes have the key", k);
        seen.add(k);
        let o = this.items.get(k);
        if (o && o.t !== d.t) { o.el.remove(); o = null; }
        const fresh = !o;
        if (fresh) { o = this.make(d.t, k); this.items.set(k, o); }
        if (this.svg.children[at + 1] !== o.el) this.svg.insertBefore(o.el, this.svg.children[at + 1] || null);   // + 1: the first child is <defs>
        at++;
        if (news) { const much = change(o.d, d); if (much) news.push([middle(d), much]); }
        const same = !fresh && still && !o.move && unchanged(o.d, d);
        if (same) continue;
        o.d = copied(d);
        const goal = { x: d.x || 0, y: d.y || 0, w: d.w || 0, h: d.h || 0, x2: d.x2, y2: d.y2, qx: d.q ? d.q[0] : null, qy: d.q ? d.q[1] : null };
        const num = stage && FI && d.from != null && numberIn(String(d.s)), own = num && !num.plain;
        this.timing(o, d, seq, own ? null : d.from);
        o.count = null;
        if (still || (fresh && !d.delay && d.from == null && !d.start)) {
          this.dress(o, d); this.place(o, goal); o.move = null; o.el.style.visibility = "";
          if (own && !instant && !reduced.matches) this.count(o, d, num, now);
          continue;
        }
        if (fresh) { const [a, b, w = goal.w, hh = goal.h] = d.start || []; this.dress(o, d); this.place(o, !d.start ? goal : d.t === "line" ? { ...goal, x: a, y: b, x2: a, y2: b, qx: d.q && a, qy: d.q && b } : { ...goal, x: a, y: b, w, h: hh }); if (d.delay) o.el.style.visibility = "hidden"; }
        o.move = { d, to: goal, start: now + (d.delay || 0) * 1000, dur: (d.time || 0.48) * 1000, ease: EASE[d.time ? d.ease || "lin" : "io"], from: null };
        moves = true;
      }
      if (news && news.length) this.seek(news);
      if (stage) stage.flush(instant);
      else if (moves && !this.raf) this.raf = requestAnimationFrame((t) => this.step(t));
      if (this.chosen != null) this.mark();
    }
    /* A number on a Finnish page: only its text changes here, at most 25 times each second. The renderer sees the new
       text and draws it, and all moves are still the work of the worker. */
    count(o, d, num, now) {
      const dur = 1000 * (d.time || 0.48), steps = Math.abs(num.to - d.from) * 10 ** num.d;
      o.count = { num, from: d.from, text: String(d.s), start: now + 1000 * (d.delay || 0), dur, ease: EASE[d.ease || "lin"], pace: Math.max(40, Math.min(250, dur / Math.max(1, steps))) };
      this.write(o.label || o.el, say(num, d.from));
      if (!this.timer) this.timer = setTimeout(() => this.tick(), 40);
    }
    tick() {
      const now = performance.now();
      let next = 0;
      for (const o of this.items.values()) {
        const c = o.count;
        if (!c) continue;
        const u = Math.max(0, Math.min(1, (now - c.start) / c.dur));
        this.write(o.label || o.el, u < 1 ? say(c.num, c.from + (c.num.to - c.from) * c.ease(u)) : c.text);
        if (u < 1) next = Math.min(next || 250, c.pace); else o.count = null;
      }
      this.timer = next ? setTimeout(() => this.tick(), next) : 0;
    }
    step(now) {   // only without the GPU renderer
      this.raf = 0;
      let busy = false;
      for (const o of this.items.values()) {
        const m = o.move;
        if (!m) continue;
        busy = true;
        if (now < m.start) continue;
        if (!m.from) { this.dress(o, m.d); o.el.style.visibility = ""; m.from = { ...o.at }; m.num = m.d.from != null && numberIn(String(m.d.s)); }
        const u = Math.min(1, (now - m.start) / m.dur), k = m.ease(u), p = {};
        for (const q of PLACE) p[q] = m.to[q] == null || m.from[q] == null ? m.to[q] : m.from[q] + (m.to[q] - m.from[q]) * k;
        if (m.d.hop && u < 1 && Math.abs(m.to.x - m.from.x) + Math.abs(m.to.y - m.from.y) > 4) p.y -= m.d.hop * 4 * k * (1 - k);
        this.place(o, p);
        if (m.num) this.write(o.label || o.el, u < 1 ? say(m.num, m.d.from + (m.num.to - m.d.from) * k) : m.d.s);
        if (u >= 1) o.move = null;
      }
      if (busy) this.raf = requestAnimationFrame((t) => this.step(t));
    }
    // A box in the units of the board as a box in the CSS pixels of the stage.
    px([x, y, w, hh]) {
      const m = this.svg.getScreenCTM(), r = this.stage.getBoundingClientRect(), z = r.width ? this.stage.offsetWidth / r.width : 1;
      return m ? [(m.a * x + m.e - r.left) * z - this.stage.clientLeft, (m.d * y + m.f - r.top) * z - this.stage.clientTop, m.a * w * z, m.d * hh * z] : [0, 0, 1, 1];
    }
    /* Calls fn(key, x, y, "start" | "move" | "end") when the reader drags a shape with the class is-grab.
       A finger that starts on such a shape moves it; anywhere else it scrolls the page. */
    drag(fn) {
      let key = null;
      this.onDrag = fn;
      this.keys();
      this.svg.addEventListener("pointerdown", (e) => {
        const q = e.target.closest("[data-key]");
        if (!q || !q.classList.contains("is-grab") || e.button) return;
        key = q.dataset.key;
        this.svg.setPointerCapture(e.pointerId);
        this.svg.classList.add("is-held");
        e.preventDefault();
        fn(key, ...this.at(e), "start");
      });
      this.svg.addEventListener("pointermove", (e) => { if (key != null) fn(key, ...this.at(e), "move"); });
      for (const end of ["pointerup", "pointercancel"]) this.svg.addEventListener(end, (e) => { if (key == null) return; const k = key; key = null; this.svg.classList.remove("is-held"); fn(k, ...this.at(e), "end"); });
    }
    // Calls fn(key, event) when the reader clicks a shape with the class is-pick.
    pick(fn) {
      this.onPick = fn;
      this.keys();
      this.svg.addEventListener("click", (e) => { const q = e.target.closest("[data-key]"); if (q && q.classList.contains("is-pick")) fn(q.dataset.key, e); });
    }

    /* Calls fn(key) when the mouse comes to a shape with is-pick, or when the arrow keys choose it. If the mouse rests, and
       the shape comes to it because the page scrolls or the figure changes, this is fn(key, false). */
    hover(fn) {
      let x = null, y = null;
      this.onHover = fn;
      this.keys();
      addEventListener("pointermove", (e) => { x = e.clientX; y = e.clientY; }, { passive: true });
      this.svg.addEventListener("pointerover", (e) => { const q = e.pointerType === "mouse" && e.target.closest("[data-key]"); if (q && q.classList.contains("is-pick")) fn(q.dataset.key, x != null && (e.clientX !== x || e.clientY !== y)); });
    }

    /* The keyboard. Tab comes to the drawing, an arrow key goes to the next shape in its direction, and Enter does
       what a click does. Enter also takes a shape with is-grab: then the arrow keys move it, and Enter puts it down.
       A screen reader says the text of the shape, or `say`, when it is chosen, and also each time when it changes while
       the shape moves. Each board with pick() or drag() has this. */
    keys() {
      if (this.ring) return;
      const w = this.wrap;
      this.chosen = null;                  // the key of the shape with the ring
      this.held = null;                    // the place of a shape that the reader holds
      w.tabIndex = 0;
      w.setAttribute("role", "application");
      w.setAttribute("aria-label", T.board);
      this.ring = h("div", { class: "bd-ring", hidden: true });
      this.voice = h("div", { class: "bd-voice", "aria-live": "polite" });
      w.append(this.ring, this.voice);
      w.addEventListener("keydown", (e) => this.key(e));
      w.addEventListener("blur", () => { this.put(); this.chosen = null; this.ring.hidden = true; });
      // After a click, the arrow keys still belong to the player of the figure.
      w.addEventListener("pointerdown", () => setTimeout(() => { if (document.activeElement === w) w.closest("figure").focus({ preventScroll: true }); }));
    }
    usable() { return this.shapes.filter((d) => d && d.k != null && d.o !== 0 && /\bis-(pick|grab)\b/.test(d.c || "")); }
    bounds(d) {
      if (d.t === "area") return [d.x, d.y, d.w, d.h];
      if (d.t === "cell" || d.t === "tri") return [d.x - d.w / 2, d.y - d.h / 2, d.w, d.h];
      if (d.t === "line") return [Math.min(d.x, d.x2), Math.min(d.y, d.y2), Math.abs(d.x2 - d.x), Math.abs(d.y2 - d.y)];
      const r = d.r || (d.t === "text" ? 14 : 8);
      return [(d.x || 0) - r, (d.y || 0) - r, 2 * r, 2 * r];
    }
    middle(d) { const [x, y, w, hh] = this.bounds(d); return [x + w / 2, y + hh / 2]; }
    spoken(d) { return d.say || [d.s, d.sub].filter((t) => t != null && t !== "").join(", ") || T.part; }
    choose(d, list) {
      this.chosen = String(d.k);
      this.last = this.middle(d);
      this.voice.textContent = `${this.spoken(d)} (${list.indexOf(d) + 1} ${T.of} ${list.length})`;
      this.mark(true);
      if (this.onHover) this.onHover(this.chosen);
    }
    // Puts the ring around the chosen shape. A board that is wider than the screen scrolls to it.
    mark(show = false) {
      const d = this.chosen != null && this.shapes.find((q) => q && String(q.k) === this.chosen), m = this.svg.getScreenCTM(), w = this.wrap;
      this.ring.hidden = !d || !m;
      if (this.ring.hidden) return;
      const [x, y, dw, dh] = this.bounds(d), r = w.getBoundingClientRect(), z = r.width ? w.offsetWidth / r.width : 1, pad = 5;
      const left = (m.a * x + m.e - r.left) * z + w.scrollLeft - pad, wide = m.a * dw * z + 2 * pad;
      Object.assign(this.ring.style, { left: `${left}px`, top: `${(m.d * y + m.f - r.top) * z - pad}px`, width: `${wide}px`, height: `${m.d * dh * z + 2 * pad}px` });
      if (!show) return;
      if (left < w.scrollLeft) w.scrollLeft = left - 12;
      else if (left + wide > w.scrollLeft + w.clientWidth) w.scrollLeft = left + wide - w.clientWidth + 12;
    }
    put() {
      if (!this.held) return;
      const [x, y] = this.held;
      this.held = null;
      this.svg.classList.remove("is-held");
      this.onDrag(this.chosen, x, y, "end");
      this.voice.textContent = T.down;
    }
    key(e) {
      const list = this.usable(), way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], use = e.key === "Enter" || e.key === " ";
      if (!list.length || e.ctrlKey || e.metaKey || e.altKey || (!way && !use && !(e.key === "Escape" && this.held))) return;   // the other keys belong to the player
      e.preventDefault();
      e.stopPropagation();
      this.wrap.closest("figure").dispatchEvent(new Event("viz-touch"));   // a figure that plays by itself stops
      if (this.held) {
        if (!way) { this.put(); return; }
        const far = e.shiftKey ? 40 : 8, [x, y] = this.held;
        this.held = [Math.max(0, Math.min(this.w, x + way[0] * far)), Math.max(0, Math.min(this.h, y + way[1] * far))];
        this.onDrag(this.chosen, ...this.held, "move");
        const d = this.shapes.find((q) => q && String(q.k) === this.chosen);
        if (d) this.voice.textContent = this.spoken(d);
        return;
      }
      const now = list.find((d) => String(d.k) === this.chosen), near = (rate) => { let best = null, least = Infinity; for (const d of list) { const c = rate(...this.middle(d), d); if (c < least) { least = c; best = d; } } return best; };
      if (!now) { this.choose(this.last ? near((x, y) => Math.hypot(x - this.last[0], y - this.last[1])) : list[0], list); return; }
      if (way) {
        const [x, y] = this.middle(now);
        const next = near((a, b, d) => { const along = (a - x) * way[0] + (b - y) * way[1], off = Math.abs((a - x) * way[1]) + Math.abs((b - y) * way[0]); return d === now || along < 1 ? Infinity : along + 2.2 * off; });
        if (next) this.choose(next, list);
      } else if (this.onDrag && /\bis-grab\b/.test(now.c)) {
        this.held = now.grip ? [...now.grip] : this.middle(now);      // the place of the value in a large area
        this.svg.classList.add("is-held");
        this.voice.textContent = T.held;
        this.onDrag(this.chosen, ...this.held, "start");
      } else if (this.onPick) {
        const el = this.items.get(this.chosen).el, r = el.getBoundingClientRect();
        this.onPick(this.chosen, { target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, key: e.key, shiftKey: e.shiftKey });
      }
    }
    /* On a narrow screen, the board is wider than its window. This scrolls it to the place x, where something happens.
       A reader who has moved the board in the last seconds keeps the place. */
    follow(x, instant = false) { this.follows = true; this.move(x, instant); }
    move(x, instant) {
      const w = this.wrap;
      if (this.moved == null) { this.moved = -1e5; for (const e of ["touchmove", "wheel"]) w.addEventListener(e, () => { this.moved = performance.now(); }, { passive: true }); }
      requestAnimationFrame(() => {
        if (w.scrollWidth > w.clientWidth + 1 && performance.now() - this.moved > 5000) w.scrollTo({ left: (x / this.w) * w.scrollWidth - w.clientWidth / 2, behavior: instant || reduced.matches ? "auto" : "smooth" });
      });
    }
    /* The same for a figure that never says where something happens. `news` has the place of each shape that has changed
       in this step of a film, and how much. We look for the window with the most changes. If the window of now shows two
       thirds of them, the board stays where it is. */
    seek(news) {
      requestAnimationFrame(() => {
        const w = this.wrap, unit = this.w / w.scrollWidth, wide = w.clientWidth * unit;
        if (this.follows || w.scrollWidth <= w.clientWidth + 1) return;
        const edge = 0.06 * wide, last = this.w - wide, all = news.map(([x, much]) => [Math.max(edge, Math.min(this.w - edge, x)), much]).sort((p, q) => p[0] - q[0]);
        const sum = (from) => all.reduce((t, [x, much]) => t + (x >= from + edge - 0.5 && x <= from + wide - edge + 0.5 ? much : 0), 0);
        let best = [0, 0];
        for (let i = 0, j = 0, t = 0; j < all.length; j++) {
          t += all[j][1];
          while (all[j][0] - all[i][0] > wide - 2 * edge) t -= all[i++][1];
          if (t > best[0] + 1e-9) best = [t, (all[i][0] + all[j][0]) / 2];
        }
        const from = Math.max(0, Math.min(last, best[1] - wide / 2));
        if (sum(w.scrollLeft * unit) < 0.67 * sum(from)) this.move(best[1]);
      });
    }
    // The place of a pointer event in the units of the board.
    at(e) { const m = this.svg.getScreenCTM(); return m ? [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d] : [0, 0]; }
  }

  /* -------------------------------------------------------------- points */
  /* A cloud in the box [x, y, w, h] of a board. Each point has a place from 0 to 1 in
     the box (y goes down), the number of a colour, a size and a delay. With `under`,
     the shapes of the board are above the points, and with `ground` also the lines. */
  class Points {
    constructor(board, box, { palette, size = 2.4, arc = 0.25, under = false, ground = false }) {
      Object.assign(this, { board, box, palette, size, arc, under, ground, n: 0 });
      this.stage = board.layer(this);
      this.id = board.layers.length;
      this.paths = s("g", { class: "bd-sample" });
    }
    frame() { if (this.stage && this.n) this.stage.tell({ type: "cloud-frame", layer: this.id, frame: this.board.px(this.box), scale: this.scale() }); }
    scale() { return this.board.px([0, 0, 1, 1])[2]; }
    repaint() { this.colors(this.palette); }
    colors(palette) { this.palette = palette; if (this.stage) this.stage.tell({ type: "cloud-colors", layer: this.id, palette: this.board.resolve(palette) }); else this.sample(); }
    /* x, y, c: arrays with one number for each point. size, delay: arrays, or nothing.
       With `at`, a point does not move: it gets this colour and size when the clock of the board comes to its moment.
       Before that it has the colour and the size of `was` (arrays), or it is not there.
       With `grow`, a point changes its colour and its size on the way, and not at once. All calls for this cloud need it then. */
    set({ x, y, c, size, delay, at, was }, { time = 1.3, instant = false, lit = 0, grow = false } = {}) {
      const n = x.length;
      this.now = { x, y, c, size, at, was };
      this.timed = !!at;
      if (!this.stage) { this.n = n; this.sample(); return; }
      const to = new Float32Array(2 * n), data = new Float32Array(4 * n);
      for (let i = 0; i < n; i++) {
        to[2 * i] = x[i]; to[2 * i + 1] = y[i];
        data[4 * i] = c[i]; data[4 * i + 1] = (size ? size[i] : 1) * this.size; data[4 * i + 2] = at ? at[i] : delay ? delay[i] : 0; data[4 * i + 3] = ((i * 2654435761) >>> 0) / 4294967296;
      }
      const old = at ? new Float32Array(2 * n) : null;
      if (at && was) for (let i = 0; i < n; i++) { old[2 * i] = was.c[i]; old[2 * i + 1] = (was.size ? was.size[i] : 1) * this.size; }
      if (n !== this.n) { this.n = n; this.keep(grow, data); this.stage.cloud({ layer: this.id, to, data, was: old, under: this.under, ground: this.ground, frame: this.board.px(this.box), palette: this.board.resolve(this.palette), scale: this.scale(), arc: this.arc }); return; }
      const from = grow && !instant && !at && this.look && this.look.length === 2 * n ? this.look : null;
      this.keep(grow, data);
      this.stage.move({ layer: this.id, to, data, was: from || old, grows: !!from, duration: time, instant, lit });
    }
    keep(grow, data) { this.look = grow ? Float32Array.from({ length: data.length / 2 }, (_, i) => data[4 * (i >> 1) + (i & 1)]) : null; }
    clear() { if (this.stage) this.stage.tell({ type: "cloud-clear", layer: this.id }); this.n = 0; this.now = null; this.paths.textContent = ""; }
    /* For paper, and without the GPU renderer: the points as paths in a drawing of the same size, one path for each
       colour and size. A large cloud shows only about 8,000 of its points, spread evenly. They are larger, so together
       they cover the same area. */
    sample(force) {
      if (!this.now || (this.stage && !force)) return;
      const { x, y, c, size, at, was } = this.now, n = x.length, share = n > 12000 ? 8000 / n : 1, grow = 1.2 * Math.min(2.2, 1 / Math.sqrt(share)), d = new Map(), [bx, by, bw, bh] = this.box;
      for (let i = 0; i < n; i++) {
        if (share < 1 && ((i * 2654435761) >>> 0) / 4294967296 >= share) continue;
        const here = !at || this.board.time >= at[i] ? { c, size } : was;
        if (!here) continue;
        const big = here.size ? Math.round(8 * here.size[i]) : 8;
        if (big <= 0) continue;
        const id = 4096 * here.c[i] + Math.min(4095, big);
        if (!d.has(id)) d.set(id, []);
        d.get(id).push(`M${(bx + x[i] * bw).toFixed(1)} ${(by + y[i] * bh).toFixed(1)}h.01`);
      }
      this.paths.textContent = "";
      for (const [id, list] of [...d].sort((p, q) => p[0] - q[0])) s("path", { d: list.join(""), style: `stroke:${this.palette[Math.floor(id / 4096)]};stroke-width:${r2(this.size * ((id % 4096) / 8) * grow)}` }, this.paths);
      if (!this.paths.isConnected) this.board.paper(this.paths, this.under || this.ground, this.ground);
    }
  }

  /* --------------------------------------------------------------- lines */
  /* Straight lines in the units of the board, below its shapes. `kinds` has a colour and a width for each kind of
     line, for example [["var(--vz-line)", 1], …]. A line can have two moments, `from` and `to`: then it grows from its
     first end to its second end while the clock of the board (board.clock) goes from one to the other.
     On paper and without the renderer, all lines of one kind are one path. With `order`, they keep the order of the
     list there, too: a line that gets a new colour later is above the old one. */
  class Lines {
    constructor(board, kinds, { fade = 0.03, light = 1, order = false, flat = false } = {}) {       // flat: the ends aren't round, for blocks on a time line
      if (kinds.length > 32) throw new RangeError("Lines: at most 32 kinds of lines");  // the size of the arrays in gpu-worker.js
      Object.assign(this, { board, kinds, fade, light, order, flat, now: null, timed: false });
      this.stage = board.layer(this);
      this.id = board.layers.length;
      this.paths = s("g", { class: "bd-sample", style: flat ? "stroke-linecap:butt" : "" });
    }
    look() { const c = this.board.resolve(this.kinds.map((q) => q[0])); return this.kinds.map((q, i) => [c[i], q[1]]); }
    box() { const [x, y, w] = this.board.px([0, 0, 1, 1]); return [x, y, w, w]; }
    frame() { if (this.stage && this.now) this.stage.tell({ type: "mesh-frame", layer: this.id, frame: this.box() }); }
    repaint() { if (this.stage && this.now) this.stage.tell({ type: "mesh-colors", layer: this.id, kinds: this.look() }); else this.sample(); }
    // ends: x, y, x2, y2 of each line. kind: its number in `kinds`. from, to: its two moments (0 … 1), or nothing.
    set({ ends, kind, from, to }) {
      const n = ends.length / 4;
      this.now = { ends, kind, from, to };
      this.timed = !!from;
      if (!this.stage) { this.sample(); return; }
      const look = new Float32Array(3 * n), copy = new Float32Array(ends);
      for (let i = 0; i < n; i++) { look[3 * i] = kind ? kind[i] : 0; look[3 * i + 1] = from ? from[i] : -1; look[3 * i + 2] = to ? to[i] : -1; }
      this.stage.mesh({ layer: this.id, ends: copy, look, kinds: this.look(), timed: this.timed, fade: this.fade, light: this.light, flat: this.flat, frame: this.box() });
    }
    sample(force) {
      if (!this.now || (this.stage && !force)) return;
      const { ends, kind, from, to } = this.now, d = this.order ? [] : this.kinds.map((q, k) => [k, []]), clock = this.board.time;
      const list = (k) => { if (this.order && (!d.length || d[d.length - 1][0] !== k)) d.push([k, []]); return d[this.order ? d.length - 1 : k][1]; };
      for (let i = 0; 4 * i < ends.length; i++) {
        const u = !from ? 1 : to[i] > from[i] ? Math.min(1, (clock - from[i]) / (to[i] - from[i])) : clock >= from[i] ? 1 : 0;
        if (u <= 0) continue;
        const x = ends[4 * i], y = ends[4 * i + 1];
        list(kind ? kind[i] : 0).push(`M${x.toFixed(1)} ${y.toFixed(1)}L${(x + (ends[4 * i + 2] - x) * u).toFixed(1)} ${(y + (ends[4 * i + 3] - y) * u).toFixed(1)}`);
      }
      this.paths.textContent = "";
      d.forEach(([k, q]) => { if (q.length) s("path", { d: q.join(""), style: `stroke:${this.kinds[k][0]};stroke-width:${this.kinds[k][1]}` }, this.paths); });
      if (!this.paths.isConnected) this.board.paper(this.paths, true);
    }
  }

  /* --------------------------------------------------------------- dials */
  /* Complex numbers as the hands of clocks. A positive real number points to the right, and a growing angle turns against the clock.
     The circle has the length 1. set() gets a list of { k, x, y, r, re, im } with the key, the middle, the radius of the circle and the
     number, and with these, if they're needed:
       o            the opacity, from 0 to 1
       turn         the angle of this step in radians. Without it, the hand takes the shorter way.
       delay, time  in seconds
       hop, g       how far the dial rises on its way, and the light that it gives
     With `plain`, there are cells without hands, for hundreds of numbers: the hue is the angle, and the brightness is the length.
     hue(angle) is the colour of an angle as a text for a style. */
  const HUES = ["var(--vz-c5)", "var(--vz-c1)", "var(--vz-c6)", "color-mix(in srgb, var(--vz-c6) 45%, var(--vz-c0))", "var(--vz-c0)", "var(--vz-c3)", "var(--vz-c2)", "color-mix(in srgb, var(--vz-c2) 50%, var(--vz-c5))"];
  class Dials {
    constructor(board, { plain = false, under = false, face = "color-mix(in srgb, var(--vz-c7) 9%, var(--fig))", rim = "color-mix(in srgb, var(--vz-c7) 58%, var(--fig))" } = {}) {
      Object.assign(this, { board, plain, under, face, rim, now: null, first: true });
      this.stage = board.layer(this);
      this.id = board.layers.length;
      this.paths = s("g", { class: "bd-sample" });
    }
    static hue(angle) { const t = (((angle / (2 * Math.PI)) % 1) + 1) % 1 * 8, i = Math.floor(t) % 8, u = Math.round(100 * (t - Math.floor(t))); return u ? `color-mix(in srgb, ${HUES[(i + 1) % 8]} ${u}%, ${HUES[i]})` : HUES[i]; }
    box() { const [x, y, w] = this.board.px([0, 0, 1, 1]); return [x, y, w, w]; }
    look() { return this.board.resolve([...HUES, this.face, this.rim]); }
    frame() { if (this.stage && this.now) this.stage.tell({ type: "dials-frame", layer: this.id, frame: this.box() }); }
    repaint() { if (this.stage && this.now) this.stage.tell({ type: "dials-colors", layer: this.id, palette: this.look() }); else this.sample(); }
    set(list, { time = 0.8, instant = false } = {}) {
      const old = this.now || new Map(), now = new Map(), to = new Float32Array(10 * list.length), prev = new Int16Array(list.length), half = Math.PI;
      list.forEach((d, i) => {
        const k = d.k ?? i, was = old.get(k), len = Math.hypot(d.re, d.im);
        let angle = len > 1e-3 ? Math.atan2(d.im, d.re) : was ? was.angle : 0;
        if (was && was.len > 1e-3 && len > 1e-3) {
          const way = (((angle - was.angle + half) % (2 * half)) + 2 * half) % (2 * half) - half;       // between -1/2 and 1/2 of a turn
          angle = was.angle + (d.turn != null ? d.turn + (((way - d.turn + half) % (2 * half)) + 2 * half) % (2 * half) - half : way < -half + 1e-4 ? half : way);
        }
        now.set(k, { i, len, angle, d });
        prev[i] = was ? was.i : -1;
        to.set([d.x, d.y, d.r, d.o ?? 1, len, angle, d.delay || 0, d.time ?? time, d.hop || 0, d.g || 0], 10 * i);
      });
      this.now = now;
      if (!this.stage) { this.sample(); return; }
      this.stage.tell({ type: "dials", layer: this.id, to, prev, instant: instant || reduced.matches, frame: this.box(), ...(this.first ? { palette: this.look(), under: this.under, plain: this.plain } : {}) });
      this.first = false;
    }
    // For paper, and for a browser without the renderer.
    sample(force) {
      if (!this.now || (this.stage && !force)) return;
      this.paths.textContent = "";
      const add = (tag, at, style) => s(tag, { ...at, style }, this.paths);
      for (const { len, angle, d } of this.now.values()) {
        const o = d.o ?? 1, c = Dials.hue(angle), x = r2(d.x), y = r2(d.y);
        if (o <= 0.002) continue;
        if (this.plain) { const q = r2(0.9 * d.r); add("rect", { x: r2(x - q), y: r2(y - q), width: 2 * q, height: 2 * q, rx: r2(0.3 * d.r) }, `stroke:none;fill:color-mix(in srgb, ${c} ${Math.round(100 * Math.min(1, (len > 0.004 ? 0.1 : 0) + 0.9 * len ** 0.72))}%, ${this.face});opacity:${o}`); continue; }
        const g = s("g", { style: `opacity:${o}` }, this.paths), part = (tag, at, style) => s(tag, { ...at, style }, g), w = Math.min(3.4, Math.max(1.5, 0.12 * d.r)), tx = r2(x + d.r * len * Math.cos(angle)), ty = r2(y - d.r * len * Math.sin(angle));
        part("circle", { cx: x, cy: y, r: r2(d.r - 0.5) }, `fill:${this.face};stroke:${this.rim};stroke-width:1`);
        if (len > 0.004) {
          part("circle", { cx: x, cy: y, r: r2(d.r * len) }, `fill:${c};fill-opacity:.24;stroke:none`);
          part("path", { d: `M${x} ${y}L${tx} ${ty}` }, `stroke:${c};stroke-width:${r2(w)};fill:none`);
          part("circle", { cx: tx, cy: ty, r: r2(0.85 * w) }, `fill:${c};stroke:none`);
        } else part("circle", { cx: x, cy: y, r: r2(0.6 * w) }, `fill:${this.rim};stroke:none`);
      }
      if (!this.paths.isConnected) this.board.paper(this.paths, this.under);
    }
  }

  /* --------------------------------------------------------------- tools */
  function tools(ui) {
    const box = h("div", { class: "viz-tools" });
    ui.main.after(box);
    const T = {
      box,
      button(text, fn, cls = "") {
        const b = h("button", { type: "button", class: `viz-btn is-text ${cls}`, text: V.curl(text) });
        b.addEventListener("click", () => fn(b));
        box.appendChild(b);
        return b;
      },
      toggle(name, options, value, fn) {
        const group = h("span", { class: "ix-ctl is-wrap" });
        if (name) group.appendChild(h("span", { class: "viz-label", text: V.curl(name) }));
        const list = options.map(([key, text]) => {
          const b = h("button", { type: "button", class: "viz-btn is-text", text: V.curl(text), "aria-pressed": String(key === value) });
          b.addEventListener("click", () => { set(key); fn(key); });
          group.appendChild(b);
          return [key, b];
        });
        const set = (key) => list.forEach(([k, b]) => b.setAttribute("aria-pressed", String(k === key)));
        box.appendChild(group);
        return { set, el: group };
      },
      slider(name, { min, max, step = 1, value, format = String }, fn) {
        const out = h("span", { class: "viz-label st-val pf-val" });
        const input = h("input", { type: "range", class: "viz-range st-slider", min, max, step, value, "aria-label": name });
        const show = () => { const a = +input.min, b = +input.max; input.style.setProperty("--p", `${b > a ? ((input.value - a) / (b - a)) * 100 : 0}%`); out.textContent = format(+input.value); input.setAttribute("aria-valuetext", out.textContent); };
        input.addEventListener("input", () => { show(); fn(+input.value); });
        input.addEventListener("keydown", (e) => e.stopPropagation());   // the arrow keys move the slider, not a player
        new MutationObserver(show).observe(input, { attributes: true, attributeFilter: ["min", "max"] });   // a figure can change the ends
        const el = h("span", { class: "ix-ctl" }, h("span", { class: "viz-label", text: V.curl(name) }), input, out);
        box.append(el);
        show();
        return { input, set: (v) => { input.value = v; show(); }, el };
      },
      // A line of text that the reader can change. `clean` can repair what was typed.
      text(name, { value, max = 64, width = 12, clean = (v) => v }, fn) {
        const input = h("input", { type: "text", class: "viz-input", value, maxlength: max, spellcheck: "false", autocomplete: "off", autocapitalize: "off", "aria-label": name, style: `width:${width}rem` });
        input.addEventListener("input", () => { const v = clean(input.value); if (v !== input.value) input.value = v; fn(v); });
        input.addEventListener("keydown", (e) => e.stopPropagation());   // the arrow keys move in the text, not in a player
        const el = h("span", { class: "ix-ctl is-text" }, h("span", { class: "viz-label", text: V.curl(name) }), input);
        box.append(el);
        return { input, set: (v) => { input.value = v; }, el };
      },
      space() { box.appendChild(h("span", { class: "viz-sep" })); },
    };
    return T;
  }

  function rng(seed) {   // mulberry32: the same numbers on every visit
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rand) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /* ------------------------------------------- lists of shapes for a board */
  /* A row of cells, for example an array, a register or a page: x, y is its left top corner.
     c, sub and more may be functions of (value, i). A value `undefined` leaves a hole. */
  function row(k, values, { x, y, w = 34, h = 34, gap = 4, r = 7, c = "", key, sub, more } = {}) {
    const of = (f, v, i) => (typeof f === "function" ? f(v, i) : f);
    return values.map((v, i) => (v === undefined ? null : { k: key ? key(v, i) : `${k}${i}`, t: "cell", x: x + i * (w + gap) + w / 2, y: y + h / 2, w, h, r, s: v, c: of(c, v, i), sub: of(sub, v, i), ...of(more, v, i) })).filter(Boolean);
  }
  /* The axes of a chart. X and Y turn a value into a place, and `shapes` are the lines and the numbers.
     The name of the y axis is above it: nobody has to turn the head. */
  function chart({ k = "ax", x, y, w, h: tall, xs, ys, logx = false, logy = false, xt = [], yt = [], xf = String, yf = String, xname = "", yname = "" }) {
    const u = (v, [a, b], log) => (log ? Math.log(v / a) / Math.log(b / a) : (v - a) / (b - a));
    const X = (v) => x + w * u(v, xs, logx), Y = (v) => y + tall - tall * u(v, ys, logy);
    const shapes = [
      ...yt.flatMap((v) => [{ k: `${k}-g${v}`, t: "line", x, y: Y(v), x2: x + w, y2: Y(v), c: "is-hair is-grid" }, { k: `${k}-y${v}`, t: "text", x: x - 8, y: Y(v), s: yf(v), a: "end", c: "is-tick" }]),
      { k: `${k}-base`, t: "line", x, y: y + tall, x2: x + w, y2: y + tall, c: "is-axis" },
      ...xt.map((v) => ({ k: `${k}-x${v}`, t: "text", x: X(v), y: y + tall + 14, s: xf(v), c: "is-tick" })),
      yname && { k: `${k}-yn`, t: "text", x: x - 8, y: y - 15, s: yname, a: "start", f: 11.5 },
      xname && { k: `${k}-xn`, t: "text", x: x + w, y: y + tall + 31, s: xname, a: "end", f: 11.5 },
    ].filter(Boolean);
    return { X, Y, shapes };
  }
  // A curve of short lines through the points [x, y]. When its points change, the whole curve bends to its new form.
  const curve = (k, pts, c = "", more = {}) => pts.slice(1).map((p, i) => ({ k: `${k}-${i}`, t: "line", x: pts[i][0], y: pts[i][1], x2: p[0], y2: p[1], c, ...more }));
  // A flat bracket over (or under) the places x1 … x2, with a text in its middle.
  function bracket(k, x1, x2, y, text, { up = true, c = "", f = 11.5 } = {}) {
    const d = up ? 6 : -6;
    return [{ k: `${k}-m`, t: "line", x: x1, y, x2, y2: y, c }, { k: `${k}-a`, t: "line", x: x1, y, x2: x1, y2: y + d, c }, { k: `${k}-b`, t: "line", x: x2, y, x2, y2: y + d, c }, text && { k: `${k}-t`, t: "text", x: (x1 + x2) / 2, y: y - 2 * d, s: text, c, f }].filter(Boolean);
  }

  /* A film that the reader can continue. `add` cuts off the steps after the present one, puts new steps there and plays
     them, so the line of the player is also the way back. A step can have its own length in milliseconds (`ms`). */
  function story(fig, frames, draw, interval = 1500, say = undefined) {
    let soft = false;
    const player = new V.Player(fig, { frames, interval, say, apply(f, i, instant) { this.interval = f.ms || interval; draw(f, instant && !soft && !this.soft); } });
    player.add = (more) => {
      player.touched = true;
      const old = player.frames.slice(0, player.i + 1).slice(-60);
      player.i = old.length - 1;
      soft = true; player.setFrames([...old, ...more], true); soft = false;
      player.go(old.length);
      if (more.length > 1) player.play();
    };
    return player;
  }

  // A film whose steps come from a list. The first one is drawn at once, and the others move.
  function film(fig, frames, interval, draw, say) {      // say(frame, i): the caption of a step, if it isn't in `cap` or `say`
    let player = null;
    player = new V.Player(fig, { frames, interval, say, apply(f, i, instant) { draw(f, instant && !(player && player.soft)); } });
    return player;
  }
  // Shows a new film at step i. It counts as a change by the reader, so the figure doesn't begin to play by itself.
  function swap(player, frames, i = frames.length - 1) {
    player.touched = true;
    player.soft = true;
    player.i = Math.min(i, frames.length - 1);
    player.setFrames(frames, true);
    player.soft = false;
  }
  // Shows a new film from its beginning. Without motion, its last step is there at once.
  function replay(player, frames) {
    player.touched = true;
    player.setFrames(frames);
    if (reduced.matches) player.go(frames.length - 1, true); else player.play();
  }
  // The point of the arrow is at (x, y), and the name stands below it.
  const pointer = (name, x, y, c, more = {}) => [{ k: `${name}-a`, t: "line", x, y: y + 20, x2: x, y2: y, head: 8, c, ...more }, { k: `${name}-n`, t: "text", x, y: y + 31, s: name, f: 14, c: `is-code ${c}`, ...more }];

  // Six lines, a band and three stones. All of them move in the same way, so the crown can fly.
  function crown(k, x, y, size, c, more = {}) {
    const P = [[-0.46, 0.26], [-0.52, -0.24], [-0.24, 0.06], [0, -0.4], [0.24, 0.06], [0.52, -0.24], [0.46, 0.26]].map(([a, b]) => [x + a * size, y + b * size]);
    return [...P.slice(1).map((p, i) => ({ k: `${k}l${i}`, t: "line", x: P[i][0], y: P[i][1], x2: p[0], y2: p[1], c: `is-bold ${c}`, g: 0.2, ...more })),
      { k: `${k}b`, t: "cell", x, y: y + 0.31 * size, w: 0.94 * size, h: 0.17 * size, r: 2, c: `${c} is-f`, g: 0.2, z: 0.3, ...more },
      ...[1, 3, 5].map((i) => ({ k: `${k}s${i}`, t: "dot", x: P[i][0], y: P[i][1] - 1, r: 0.085 * size, c: `${c} is-f`, g: 0.2, z: 0.3, ...more }))];
  }

  /* ------------------------------------------------------------ graphs */
  /* A graph for a board. `at` has the place [x, y] of each node, and an edge is [a, b], or [a, b, weight], or
     [a, b, weight, bend], where the middle of the line moves to the right by `bend`. If a directed graph has an edge
     in both directions, both are bent by themselves. The order of the edges is the order of the neighbours.
     With `curved`, all lines are curves, also the straight ones, so that they can bend when the nodes move into a row.
     With `box: [w, h]`, the nodes are cells of this size, for names that are too long for a circle.
       G.next[v]               the neighbours of v
       G.find(a, b)            the number of the edge from a to b, or -1
       G.line(a, b)            the line between two nodes without the parts inside the circles, and its middle (`mid`)
       G.on(a, b, u)           the point [x, y] on this line, where u is 0 at its beginning and 1 at its end
     These give lists of shapes, in the order in which they lie above each other:
       G.edges(look, turn)     the thin lines of all edges. While `turn` goes from 0 to 1, each edge turns round about its
                               middle, and at 1 it has the opposite direction.
       G.drift(look)           a few small points on each edge that move slowly in its direction. They aren't there on
                               paper and without motion.
       G.way(k, nodes, more)   bright lines along a path [0, 3, 4], or along the pairs [[0, 3], [0, 2]]. A new one grows from
                               its first node to its second one. With is-cur or is-flow, light runs along it.
       G.weights(look)         the weight of each edge. It's at the middle, and if there's also an edge in the other direction,
                               it's closer to the first node. look can give another place on the line: { u: 0.3 }
       G.nodes(look)           the nodes
     look(v), look(e, a, b) and more(i, a, b) say what is different about one of them, as classes or with everything that a
     shape can have: "is-done", or { c: "is-cur is-f", g: 0.3 }. With `false`, this one is left out. If the nodes get other
     places, make a new graph with the same edges and draw it: the keys are the same, so the nodes and the lines move there. */
  function graph({ at, edges, r = 20, box = null, f = 16, name = String, directed = false, curved = false, key = "" }) {
    const next = at.map(() => []), index = new Map(), of = (q) => (typeof q === "string" ? { c: q } : q || {}), some = (q, make) => (q === false ? null : make(of(q)));
    edges.forEach(([a, b], e) => { next[a].push(b); index.set(`${a},${b}`, e); if (!directed) { next[b].push(a); index.set(`${b},${a}`, e); } });
    const find = (a, b) => index.get(`${a},${b}`) ?? -1;
    function line(a, b, short = 0) {
      const [x1, y1] = at[a], [x2, y2] = at[b], d = Math.hypot(x2 - x1, y2 - y1) || 1, e = find(a, b);
      const own = e < 0 ? 0 : edges[e][3] ?? (directed && find(b, a) >= 0 ? Math.min(13, 0.12 * d) : 0), bend = e >= 0 && edges[e][0] !== a ? -own : own, nx = ((y1 - y2) / d) * bend, ny = ((x2 - x1) / d) * bend, qx = (x1 + x2) / 2 + 2 * nx, qy = (y1 + y2) / 2 + 2 * ny;
      const cut = (x, y, more) => { const l = Math.hypot(qx - x, qy - y) || 1, ux = (qx - x) / l, uy = (qy - y) / l, far = more + (box ? Math.min(box[0] / 2 / Math.abs(ux), box[1] / 2 / Math.abs(uy)) : r); return [x + ux * far, y + uy * far]; };
      const p = cut(x1, y1, 1), q = cut(x2, y2, (directed ? 5 : 1) + short);
      return { x: p[0], y: p[1], x2: q[0], y2: q[1], ...(bend || curved ? { q: [qx, qy] } : {}), mid: [(x1 + x2) / 2 + nx, (y1 + y2) / 2 + ny] };
    }
    function on(a, b, u) {
      const l = line(a, b), [qx, qy] = l.q || [(l.x + l.x2) / 2, (l.y + l.y2) / 2], m = 1 - u;
      return [m * m * l.x + 2 * m * u * qx + u * u * l.x2, m * m * l.y + 2 * m * u * qy + u * u * l.y2];
    }
    // The same line after a part of half a turn around the point between the two nodes. On the way it's shorter, so it doesn't hit other shapes.
    function turned(a, b, turn) {
      const l = line(a, b), x = (at[a][0] + at[b][0]) / 2, y = (at[a][1] + at[b][1]) / 2, z = 1 - 0.35 * Math.sin(Math.PI * turn), c = z * Math.cos(Math.PI * turn), s = z * Math.sin(Math.PI * turn), go = (p, q) => [x + (p - x) * c - (q - y) * s, y + (p - x) * s + (q - y) * c];
      const [p, q] = [go(l.x, l.y), go(l.x2, l.y2)];
      return { x: p[0], y: p[1], x2: q[0], y2: q[1], ...(l.q ? { q: go(...l.q) } : {}) };
    }
    const shape = (k, a, b, more) => { const { mid, ...l } = line(a, b); return { k: key + k, t: "line", ...l, head: directed ? Math.min(10, 0.45 * Math.hypot(l.x2 - l.x, l.y2 - l.y)) : 0, g: 0, ...more }; };
    return {
      at, next, find, line, on,
      edges: (look = () => "", turn = 0) => edges.map(([a, b], e) => some(look(e, a, b), (q) => shape(`e${e}`, a, b, turn ? { ...turned(a, b, turn), ...q } : q))),
      drift: (look = () => "") => edges.map(([a, b], e) => some(look(e, a, b), (q) => { const { mid, ...l } = line(a, b, 10); return { k: `${key}d${e}`, t: "line", ...l, ...q, c: `is-drift is-flow ${q.c || ""}` }; })),
      way: (k, nodes, more = "") => (Array.isArray(nodes[0]) ? nodes : nodes.slice(1).map((b, i) => [nodes[i], b])).map(([a, b], i) => {
        const l = line(a, b);
        return shape(`${k}${a}-${b}`, a, b, { c: "is-cur is-bold", g: 0.2, start: [l.x, l.y], time: 0.4, ease: "io", ...of(typeof more === "function" ? more(i, a, b) : more) });
      }),
      weights: (look = () => "") => edges.map(([a, b, w], e) => some(w == null ? false : look(e, a, b), ({ u = directed && find(b, a) >= 0 ? 0.38 : 0.5, ...q }) => { const [x, y] = on(a, b, u); return { k: `${key}w${e}`, t: "cell", x, y, w: Math.max(27, 12 + 7.3 * String(w).length), h: 21, r: 6, s: String(w), f: 13, g: 0, z: 0.2, ...q }; })),
      nodes: (look = () => "") => at.map(([x, y], v) => some(look(v), (q) => ({ k: `${key}n${v}`, ...(box ? { t: "cell", w: box[0], h: box[1], r: Math.min(9, box[1] / 2) } : { t: "dot", r }), x, y, s: name(v), f, g: 0, z: 0.4, ...q }))),
    };
  }
  /* Soft colour around a part of a graph, below the shapes of the board. set() gets its lines [x, y, x2, y2, colour, from, to],
     where the colour is its number in `colours`. Each line runs from its first end to its second end while the clock of the
     board goes from `from` to `to`, and lines of the same colour melt together. A line without a length is a drop around one node. */
  class Pool {
    constructor(board, colours, { width = 60, rim = 1.6, tint = 15, edge = 46 } = {}) {
      // A weak orange is brown on the dark ground and beige on the light one. So viz.css has --vz-c0-weak for what is inside, and the rim says the colour.
      const mix = (c, share) => `color-mix(in srgb, ${c} ${share}, var(--fig))`, weak = (c) => c.replace(/var\((--vz-c[03])\)/g, "var($1-weak, var($1))");
      this.n = colours.length;
      this.lines = new Lines(board, [...colours.map((c) => [mix(c, `var(--vz-rim, ${edge}%)`), width]), ...colours.map((c) => [mix(weak(c), `${tint}%`), width - 2 * rim])], { light: 0 });
    }
    set(list) {
      const both = (f) => [...list.map((q) => f(q, 0)), ...list.map((q) => f(q, this.n))];      // first all rims, then what is inside
      this.lines.set({ ends: both((q) => q.slice(0, 4)).flat(), kind: both((q, more) => q[4] + more), from: both((q) => q[5] ?? 0), to: both((q) => q[6] ?? q[5] ?? 0) });
    }
  }

  /* The code next to a figure of Parts I and II, in C++ and in Python. A mark at the end of a line gives the line a name
     (`x += 1  §add`, or two names: `§add,loop`), and set("add", "loop") lights the lines with these names in both
     languages. set("add", { off: "add" }) also crosses out this line, for code that isn't possible.
     The reader chooses the language in the head of the figure, and the whole site follows (site.js).
     A Finnish page has only Python, because the Finnish chapters have it too.
     A figure can have several versions of its code, with the same names in both languages:
       new Program(ui, { cpp: { copy: "…", reference: "…" }, python: { copy: "…", reference: "…" } })
     It shows the first one until show("reference"). The panel is as high as the longest version, so nothing jumps. */
  class Program {
    constructor(ui, { cpp, python }) {
      const both = V.lang === "en" && cpp && python;
      this.el = h("div", { class: `viz-panel is-code${both ? " viz-program" : ""}` });
      this.parts = [];
      this.names = [];
      for (const [lang, code] of [["cpp", V.lang === "en" || !python ? cpp : null], ["python", V.lang === "fi" || !cpp || both ? python : null]]) {
        for (const [version, text] of Object.entries(typeof code === "string" ? { "": code } : code || {})) {
          const at = new Map(), lines = text.replace(/^\n|\n\s*$/g, "").split("\n").map((line, i) => {
            const m = /^(.*?)\s*§([\w,-]+)\s*$/.exec(line);
            if (!m) return line;
            for (const n of m[2].split(",")) at.set(n, [...(at.get(n) || []), i + 1]);
            return m[1];
          });
          const panel = new V.CodePanel(this.el, lines.join("\n"), lang === "cpp" ? "c++" : "python");
          panel.el.classList.add(`is-${lang}`);
          if (panel.el.classList.contains("is-wide")) this.el.classList.add("is-wide");
          this.parts.push({ panel, at, version });
        }
      }
      if (new Set(this.parts.map((q) => q.version)).size > 1) { this.el.classList.add("has-versions"); this.show(this.parts[0].version); }
      ui.side.appendChild(this.el);
      if (!both) return;
      const now = document.documentElement.dataset.code || "cpp";
      const buttons = h("span", { class: "code-switch", role: "group", "aria-label": T.codeLang },
        ...[["cpp", "C++"], ["python", "Python"]].map(([lang, name]) => h("button", { type: "button", "data-code-lang": lang, "aria-pressed": String(lang === now), text: name })));
      ui.head.insertBefore(buttons, ui.head.querySelector(".viz-full"));
      document.addEventListener("tira:code", () => this.set(...this.names));   // a hidden panel cannot scroll to its line
    }
    show(version) { for (const q of this.parts) q.panel.el.classList.toggle("is-away", q.version !== version); }
    set(...names) {
      this.names = names;
      const on = names.flat().filter((n) => typeof n === "string"), off = names.flat().flatMap((n) => (n && n.off) || []);
      for (const { panel, at } of this.parts) {
        const lines = (list) => list.flatMap((n) => at.get(n) || []), out = lines(off);
        panel.set(lines(on));
        panel.lines.forEach((el, i) => cross(el, out.includes(i + 1)));
      }
    }
  }
  // Crosses out a line of code, or takes the stroke away. It begins after the indentation.
  function cross(el, on) {
    if (on && !el.querySelector(".ln-x")) el.innerHTML = el.innerHTML.replace(/^(\s*)(.*)$/s, '$1<span class="ln-x">$2</span>');
    el.classList.toggle("is-off", on);
  }
  const t = (en, fi) => (V.lang === "en" ? en : fi);
  // Does the reader see the code in Python? With `fn`, it also runs after each change of the language.
  const inPython = (fn) => { if (fn) document.addEventListener("tira:code", fn); return FI || document.documentElement.dataset.code === "python"; };

  // A line of numbers below a drawing.
  function facts(parent) {
    const box = h("div", { class: "en-stats bd-facts" });
    parent.appendChild(box);
    return (pairs) => { box.textContent = ""; for (const [k, v, cls] of pairs) box.appendChild(h("span", {}, V.curl(k), h("b", { class: cls || "", text: V.curl(String(v)) }))); };
  }

  // A function that runs once, when the figure is on the screen.
  function onView(fig, fn, threshold = 0.45) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold });
    io.observe(fig);
  }

  const plural = (n, one, many = `${one}s`) => `${typeof n === "number" ? n.toLocaleString(LOCALE) : n} ${n === 1 ? one : many}`;
  const comma = (n) => Math.round(n).toLocaleString(LOCALE);
  const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));
  const nb = (text) => text.replace(/ /g, "\u00a0");
  const num = (x) => String(x).replace("-", "\u2212");
  const minus = (a, b) => nb(`${num(a)} \u2212 ${b < 0 ? `(${num(b)})` : b}`);

  /* --------------------------------------------------- off-main-thread WebGL 2 worker stages */
  const OFFSCREEN_OK = "OffscreenCanvas" in window && "transferControlToOffscreen" in HTMLCanvasElement.prototype
    && "Worker" in window && "ResizeObserver" in window && "IntersectionObserver" in window
    && !/[?&]gpu=off\b/.test(location.search);
  const linRgb = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  let eyeProbe = null;
  function cssLinear(css) {
    if (!eyeProbe) { const c = h("canvas", { width: 1, height: 1 }); eyeProbe = c.getContext("2d", { willReadFrequently: true }); }
    eyeProbe.fillStyle = "#888888";
    eyeProbe.fillStyle = (css || "").trim() || "#888888";
    eyeProbe.fillRect(0, 0, 1, 1);
    const d = eyeProbe.getImageData(0, 0, 1, 1).data;
    return [linRgb(d[0] / 255), linRgb(d[1] / 255), linRgb(d[2] / 255)];
  }
  function preTone(rgb, dark) {
    return rgb.map((y) => {
      if (dark) {
        const a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y, c = -0.14 * y;
        const disc = Math.max(0, b * b - 4 * a * c);
        return Math.max(0, (-b + Math.sqrt(disc)) / (2 * a)) / 1.06;
      }
      return y > 0.85 ? (y * 0.813) / Math.max(0.05, 1 - 0.22 * y) : y;
    });
  }
  const WORKER_REGISTRY = (window.TiraWorkers = window.TiraWorkers || new Map());
  let statsTok = 0;

  /* Mounts a standalone WebGL 2 OffscreenCanvas worker onto `host`.
     - Automatically syncs size, DPR, dark/light theme linear palette, visibility, and reduced motion.
     - Exposes `tell`, `active`, `setActive`, `own`, `hit`, `canvas`, `stats`, and graceful error fallback. */
  function workerStage(fig, host, url, { id, plain = true, hitClass = "own-hit", label = "", onMessage, onFail, onReady } = {}) {
    if (!OFFSCREEN_OK) return null;
    if (plain) fig.dataset.plain = "1";
    const own = h("div", { class: "bd-own is-worker-stage" });
    const canvas = h("canvas", { "aria-hidden": "true" });
    const hit = h("div", { class: hitClass });
    Object.assign(hit.style, { left: 0, top: 0, width: "100%", height: "100%" });
    Object.assign(canvas.style, { opacity: 0, transition: "opacity .35s ease-out" });
    own.append(canvas, hit);
    host.append(own);

    let worker = null, alive = true, near = false, visible = false, early = false, active = true, lastW = 0, lastH = 0, lastDpr = 0;
    const pictured = () => canvas.style.opacity === "1";
    const queue = [];
    const pendingStats = new Map();
    const regKey = id || `${fig.dataset.viz || "fig"}-${Math.random().toString(36).slice(2, 6)}`;

    const palette = () => {
      const dark = document.documentElement.classList.contains("dark");
      const st = getComputedStyle(fig);
      const of = (v, fb) => cssLinear(st.getPropertyValue(v) || fb);
      const edgeRaw = of("--fig", dark ? "#0a0f1a" : "#f0f4f9");
      return {
        type: "tint", dark,
        edge: preTone(edgeRaw, dark),
        cur: of("--vz-cur", dark ? "#60a5fa" : "#2563eb"),
        ok: of("--vz-ok", dark ? "#4ade80" : "#15803d"),
        bad: of("--vz-bad", dark ? "#f87171" : "#dc2626"),
        gold: of("--vz-c3", dark ? "#f2b632" : "#eda100"),
        c0: of("--vz-c0", dark ? "#f2814f" : "#eb6834"),
        outline: of("--vz-outline", "#ffd23f"),
        ramp: range(5, (i) => of(`--vz-r${i}`, "#2a78d6")),
        hues: [0, 1, 2, 3, 5, 6].map((i) => of(`--vz-c${i}`, "#2a78d6")),
      };
    };
    const send = (m, transfer) => {
      if (!alive) return;
      if (worker) { worker.postMessage(m, transfer || []); return; }
      queue.push([m, transfer || []]);
    };
    const syncSize = () => {
      if (!worker || !alive || !active) return;
      const rect = own.getBoundingClientRect();
      const rw = Math.round(rect.width), rh = Math.round(rect.height), dpr = Math.min(2, window.devicePixelRatio || 1), full = document.fullscreenElement === fig;
      if (rw < 2 || rh < 2) return;
      if (rw === lastW && rh === lastH && dpr === lastDpr) return;
      lastW = rw; lastH = rh; lastDpr = dpr;
      worker.postMessage({ type: "size", w: rw, h: rh, dpr, full, phone: fig.clientWidth < 560 });
    };
    /* It draws while we see it. Before that, it only draws its first picture, when it's near or when ahead.js asks for it. */
    const syncVis = () => {
      if (worker && alive) worker.postMessage({ type: "visible", on: active && !document.hidden && (visible || ((near || early) && !pictured())) });
    };

    const fail = (why) => {
      if (!alive) return;
      alive = false;
      queue.length = 0;
      console.warn(`TiraWorker [${regKey}]: falling back to 2D/SVG:`, why);
      if (worker) { try { worker.terminate(); } catch { /* ignore */ } worker = null; }
      own.remove();
      host.classList.remove("has-worker-gpu");
      if (plain) delete fig.dataset.plain;
      WORKER_REGISTRY.delete(regKey);
      if (onFail) onFail(why);
    };

    /* Start the worker only when the stage nears the viewport, replaying queued state messages. */
    const boot = () => {
      if (worker || !alive) return;
      try {
        if (window.TiraAhead) window.TiraAhead.bring(url);
        worker = new Worker(url);
        const off = canvas.transferControlToOffscreen();
        worker.onerror = (e) => { e.preventDefault(); fail(e.message || "worker error"); };
        worker.onmessage = ({ data: m }) => {
          if (m.type === "error") { fail(m.message || "WebGL worker error"); return; }
          if (m.type === "stats") {
            const res = pendingStats.get(m.token);
            if (res) { pendingStats.delete(m.token); res(m); }
            return;
          }
          if (m.type === "drawn") {
            canvas.style.opacity = 1;
            if (active) host.classList.add("has-worker-gpu");
            syncVis();
            if (onReady) onReady();
          }
          if (onMessage) onMessage(m);
        };
        worker.postMessage({ type: "init", canvas: off }, [off]);
        worker.postMessage({ type: "calm", on: reduced.matches });
        worker.postMessage(palette());
        syncSize();
        syncVis();
        for (const [m, transfer] of queue.splice(0)) worker.postMessage(m, transfer);
      } catch (err) {
        fail((err && err.message) || err);
      }
    };

    if (window.TiraAhead) {
      window.TiraAhead.stage({ el: own, url: String(url), start: () => { early = true; if (active) boot(); }, state: () => (!alive || !active || pictured() ? 2 : worker ? 1 : 0) });
    }
    const ro = new ResizeObserver(() => syncSize());
    ro.observe(own);
    const watch = (margin, seen) => new IntersectionObserver((es) => { seen(es[es.length - 1].isIntersecting); syncVis(); }, { rootMargin: margin }).observe(own);
    watch("240px 0px", (on) => { near = on; if (near && active) boot(); });
    watch("40px 0px", (on) => { visible = on; });
    document.addEventListener("visibilitychange", syncVis);
    reduced.addEventListener("change", () => { if (worker && alive) worker.postMessage({ type: "calm", on: reduced.matches }); });
    let lastDark = document.documentElement.classList.contains("dark");
    new MutationObserver(() => {
      const dark = document.documentElement.classList.contains("dark");
      if (dark === lastDark) return;
      lastDark = dark;
      if (worker && alive) worker.postMessage(palette());
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const api = {
      own, canvas, hit,
      get alive() { return alive; },
      tell: (m, transfer) => send(m, transfer),
      resize: () => { lastW = lastH = 0; syncSize(); },
      setActive(on) {
        active = !!on;
        own.hidden = !active;
        host.classList.toggle("has-worker-gpu", alive && active && pictured());
        if (active) {
          if (near && !worker) boot();
          else { lastW = lastH = 0; syncSize(); }
        }
        syncVis();
      },
      stats(reset = false) {
        if (!alive || !worker) return Promise.resolve(null);
        return new Promise((resolve) => {
          const token = ++statsTok;
          pendingStats.set(token, resolve);
          worker.postMessage({ type: "stats", token, reset });
          setTimeout(() => { if (pendingStats.has(token)) { pendingStats.delete(token); resolve(null); } }, 1500);
        });
      },
    };
    if (label) {
      hit.tabIndex = 0;
      hit.setAttribute("role", "application");
      hit.setAttribute("aria-label", label);
    }
    WORKER_REGISTRY.set(regKey, api);
    return api;
  }

  V.kit = { Board, Points, Lines, Dials, Program, inPython, t, tools, rng, shuffle, ramp, facts, row, chart, curve, bracket, pointer, crown, graph, Pool, onView, film, swap, replay, story, plural, comma, fixed, num, minus, nb, range, workerStage };
})();
