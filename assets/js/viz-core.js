/* Interactive figure engine.
   - Player: steps through precomputed frames (play, pause, step, scrub, speed).
   - CodePanel: Python or C++ code with the current line highlighted.
   Visualizations register themselves with TiraViz.register(name, setup) in the
   other viz-*.js files; figures are mounted lazily when they near the viewport. */
(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Interface strings in the page language (<html lang>).
  const lang = document.documentElement.lang === "en" ? "en" : "fi";
  const T = lang === "en" ? {
    code: "code",
    again: "Play again", prev: "Previous step", prevTitle: "Previous (←)",
    play: "Play", playTitle: "Play / pause (space)", pause: "Pause", next: "Next step", nextTitle: "Next (→)",
    step: "Step", speed: "Speed", speedTitle: "Playback speed", view: "View", full: "Full screen", fullEnd: "Leave full screen",
    failed: "The figure could not be shown.",
  } : {
    code: "koodi",
    again: "Toista uudelleen", prev: "Edellinen vaihe", prevTitle: "Edellinen (←)",
    play: "Toista", playTitle: "Toista / tauko (välilyönti)", pause: "Tauko", next: "Seuraava vaihe", nextTitle: "Seuraava (→)",
    step: "Vaihe", speed: "Nopeus", speedTitle: "Toistonopeus", view: "Näkymä", full: "Koko näyttö", fullEnd: "Poistu koko näytöstä",
    failed: "Kuvaa ei voitu näyttää.",
  };
  const registry = Object.create(null);

  /* ------------------------------------------------------------- helpers */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  function s(tag, attrs, parent) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
    if (parent) parent.appendChild(el);
    return el;
  }

  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Captions: **bold** and `code`, everything else escaped.
  // An apostrophe in a word gets its typographic form, as in the text of the chapters. Code between two backticks stays as it is.
  const WORD = /(\p{L}\**)'(?=(?:t|s|re|ve|ll|d|m)(?!\p{L}))|(\p{L}s)'(?=[\s,.])/gu;
  const curl = (t) => (typeof t === "string" && t.includes("'") ? t.split("`").map((q, i) => (i % 2 ? q : q.replace(WORD, "$1$2\u2019"))).join("`") : t);
  const rich = (t) => esc(curl(t)).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");      // also with a single star inside, as in A*

  /* -------------------------------------------------------------- Panels */
  const PY_KW = /\b(def|return|for|in|if|elif|else|while|not|and|or|is|None|True|False|class|import|from|break|continue|lambda|pass|global|with|as)\b/;

  function highlightPython(line) {
    let out = "";
    let rest = line;
    const rules = [
      [/^#.*/, "t-c"],
      [/^("[^"]*"|'[^']*')/, "t-s"],
      [/^\b\d+(\.\d+)?\b/, "t-n"],
      [new RegExp("^" + PY_KW.source), "t-k"],
      [/^\b(len|range|print|min|max|sum|sorted|abs|enumerate|any|set|list|dict|float|str|int|self|heapq|reversed)\b/, "t-b"],
      [/^[A-Za-z_]\w*(?=\()/, "t-f"],
    ];
    while (rest.length) {
      let matched = false;
      for (const [re, cls] of rules) {
        const m = re.exec(rest);
        if (m && m.index === 0 && m[0].length) {
          out += `<span class="${cls}">${esc(m[0])}</span>`;
          rest = rest.slice(m[0].length);
          matched = true;
          break;
        }
      }
      if (!matched) {
        const m = /^[A-Za-z_]\w*|^./.exec(rest);
        out += esc(m[0]);
        rest = rest.slice(m[0].length);
      }
    }
    return out;
  }

  // C++ for the figures of Parts III–V: keywords, types, intrinsics (_mm…) and
  // the OpenMP pragma lines.
  const CPP_KW = /^(for|if|else|while|return|auto|const|constexpr|static|struct|class|using|namespace|template|typename|void|bool|int|unsigned|long|char|float|double|break|continue|true|false|nullptr|sizeof)\b/;
  function highlightCpp(line) {
    let out = "";
    let rest = line;
    const rules = [
      [/^\/\/.*/, "t-c"],
      [/^#\s*\w+.*/, "t-k"],
      [/^("[^"]*"|'[^']*')/, "t-s"],
      [/^\b(0x[0-9A-Fa-f]+|\d+)\b/, "t-n"],
      [CPP_KW, "t-k"],
      [/^\b(std|size_t|u?int(8|16|32|64)_t|__m256i|__m512i|__mmask8|Node|Dist)\b/, "t-b"],
      [/^_mm\w*/, "t-f"],
      [/^[A-Za-z_]\w*(?=\()/, "t-f"],
    ];
    while (rest.length) {
      let matched = false;
      for (const [re, cls] of rules) {
        const m = re.exec(rest);
        if (m && m.index === 0 && m[0].length) {
          out += `<span class="${cls}">${esc(m[0])}</span>`;
          rest = rest.slice(m[0].length);
          matched = true;
          break;
        }
      }
      if (!matched) {
        const m = /^[A-Za-z_]\w*|^./.exec(rest);
        out += esc(m[0]);
        rest = rest.slice(m[0].length);
      }
    }
    return out;
  }

  class CodePanel {
    constructor(parent, code, title = "python") {
      const highlight = title === "c++" ? highlightCpp : highlightPython;
      this.el = h("div", { class: "viz-panel is-code", role: "group", "aria-label": `${title} ${T.code}` });
      this.pre = h("pre", { class: "viz-code" });
      this.mark = h("span", { class: "viz-mark", "aria-hidden": "true" });   // the light that glides from line to line
      const body = h("span", { class: "viz-lines" }, this.mark);
      this.lines = code.replace(/\n$/, "").split("\n").map((ln) => {
        const el = h("span", { class: "ln", html: highlight(ln) || " " });
        body.appendChild(el);
        return el;
      });
      this.pre.appendChild(body);
      this.el.appendChild(this.pre);
      // Long code lines get the full width of the figure instead of a column.
      if (Math.max(...code.split("\n").map((ln) => ln.length)) > 44) this.el.classList.add("is-wide");
      parent.appendChild(this.el);
    }
    set(lines) {
      const list = [...new Set([].concat(lines || []))].filter((i) => i >= 1 && i <= this.lines.length).sort((a, b) => a - b), want = new Set(list);
      let end = 0;
      while (end + 1 < list.length && list[end + 1] === list[end] + 1) end++;   // the first lines that follow each other
      this.lines.forEach((el, i) => el.classList.toggle("is-hl", want.has(i + 1)));
      this.lines.forEach((el, i) => el.classList.toggle("is-more", want.has(i + 1) && i + 1 > list[end]));
      this.mark.classList.toggle("is-on", list.length > 0);
      if (!list.length) return;
      this.mark.style.setProperty("--at", list[0] - 1);
      this.mark.style.setProperty("--len", end + 1);
      const first = this.lines[list[0] - 1];
      if (this.pre.scrollHeight > this.pre.clientHeight + 4) {
        const top = first.offsetTop - this.pre.clientHeight / 2;
        if (first.offsetTop < this.pre.scrollTop || first.offsetTop > this.pre.scrollTop + this.pre.clientHeight - 20) this.pre.scrollTop = top;
      }
    }
  }

  /* -------------------------------------------------------------- Player */
  // Before printing, we make the figures that the reader hasn't scrolled to yet. Then each of them shows its last step,
  // unless the reader has chosen another one. After that come the functions of onPaper(): first those of the figures,
  // which can still change something, and then the ones that draw the result for paper.
  const players = new Set(), papers = [[], []];
  let figures = [];
  const onPaper = (fn, last = false) => papers[last ? 1 : 0].push(fn);
  window.addEventListener("beforeprint", () => { figures.forEach(mount); players.forEach((p) => p.toPaper()); for (const list of papers) for (const fn of list) fn(); });
  window.addEventListener("afterprint", () => players.forEach((p) => p.fromPaper()));

  class Player {
    constructor(fig, { frames, apply, interval = 1150, autoplay = false, loop = false, say = (f) => (f ? f.cap || f.say : null) }) {
      this.fig = fig;
      this.apply = apply;
      this.interval = interval;
      this.say = say;      // the caption of a step, also of one that isn't drawn yet
      this.loop = loop;
      this.speeds = [0.5, 1, 2, 4];
      this.speedIdx = 1;
      this.i = 0;
      this.timer = 0;
      this.playing = false;
      this.bar = h("div", { class: "viz-bar" });
      this.btnPrev = h("button", { type: "button", class: "viz-btn is-bare", "aria-label": T.prev, title: T.prevTitle, html: icon("prev") });
      this.btnPlay = h("button", { type: "button", class: "viz-btn is-play", "aria-label": T.play, title: T.playTitle, html: icon("play") });
      this.btnNext = h("button", { type: "button", class: "viz-btn is-bare", "aria-label": T.next, title: T.nextTitle, html: icon("next") });
      this.range = h("input", { type: "range", class: "viz-range", min: 0, max: 0, step: 1, value: 0, "aria-label": T.step });
      this.track = h("span", { class: "viz-track" }, h("i", { class: "viz-dots" }), h("i", { class: "viz-done" }), h("i", { class: "viz-knob" }), this.range);
      this.count = h("span", { class: "viz-count" });
      this.btnSpeed = h("button", { type: "button", class: "viz-btn is-bare is-text", "aria-label": T.speed, title: T.speedTitle, text: "1×" });
      this.bar.append(this.btnPlay, this.btnPrev, this.btnNext, this.track, this.count, this.btnSpeed);
      fig.appendChild(this.bar);

      this.touched = false;
      this.bar.addEventListener("pointerdown", () => { this.touched = true; });
      this.btnPrev.addEventListener("click", () => { this.pause(); this.go(this.i - 1); });
      this.btnNext.addEventListener("click", () => { this.pause(); this.go(this.i + 1); });
      this.btnPlay.addEventListener("click", () => this.toggle());
      this.btnSpeed.addEventListener("click", () => {
        this.speedIdx = (this.speedIdx + 1) % this.speeds.length;
        this.btnSpeed.textContent = `${this.speeds[this.speedIdx]}×`.replace("0.5", "½");
        if (this.playing) this.schedule();
      });
      this.range.addEventListener("input", () => { this.pause(); this.go(+this.range.value); });
      this.onKey = (e) => {
        if (e.target.closest("input:not([type=range]), textarea, select")) return;
        if (["ArrowRight", "ArrowLeft", " ", "Home", "End"].includes(e.key)) this.touched = true;
        if (e.key === "ArrowRight") { e.preventDefault(); this.pause(); this.go(this.i + 1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); this.pause(); this.go(this.i - 1); }
        else if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); this.toggle(); }
        else if (e.key === "Home") { e.preventDefault(); this.pause(); this.go(0); }
        else if (e.key === "End") { e.preventDefault(); this.pause(); this.go(this.frames.length - 1); }
      };
      fig.addEventListener("keydown", this.onKey);
      this.onTouch = () => { this.touched = true; this.pause(); };   // the reader uses the drawing with the keyboard
      fig.addEventListener("viz-touch", this.onTouch);
      players.add(this);
      this.autoplay = autoplay;
      this.setFrames(frames);
    }

    setFrames(frames, keep = false) {
      this.pause();
      this.frames = frames;
      this.range.max = Math.max(0, frames.length - 1);
      this.bar.hidden = frames.length < 2;
      this.track.style.setProperty("--n", Math.max(2, frames.length));
      this.track.classList.toggle("is-dotted", frames.length > 2 && frames.length <= 36);
      this.go(keep ? Math.min(this.i, frames.length - 1) : 0, true);
      this.fig.tiraSays = [...new Set(frames.map((f, i) => this.text(i)))].filter(Boolean);
      if (this.fig.tiraRoom) this.fig.tiraRoom();
    }

    // The caption of step i, if it's known before the step is drawn.
    text(i) {
      let s = this.frames[i] == null ? null : this.say(this.frames[i], i);
      if (typeof s === "function" && !s.length) s = s();
      return typeof s === "string" ? s : null;
    }

    go(i, instant = false) {
      const n = this.frames.length;
      if (!n) return;
      i = Math.max(0, Math.min(n - 1, i));
      const changed = i !== this.i;
      this.i = i;
      const kit = window.TiraViz, outer = kit.step;
      kit.step = changed && !instant;      // the boards of this figure follow the changes of this step on a narrow screen
      try { this.apply(this.frames[i], i, instant || !changed); } finally { kit.step = outer; }
      this.range.value = i;
      this.track.style.setProperty("--p", n > 1 ? i / (n - 1) : 0);
      this.count.textContent = `${i + 1} / ${n}`;
      this.btnPrev.disabled = i === 0;
      this.btnNext.disabled = i === n - 1;
      this.face();
    }

    // The large button: pause, play, or play again from the start.
    face() {
      const end = this.frames.length > 1 && this.i >= this.frames.length - 1, now = this.playing ? "pause" : end ? "reset" : "play";
      if (this.shown === now) return;
      this.shown = now;
      this.btnPlay.innerHTML = icon(now);
      this.btnPlay.setAttribute("aria-label", now === "pause" ? T.pause : now === "reset" ? T.again : T.play);
    }

    /* How long a step stays, in milliseconds. `hold`: longer than the others. A caption stays until it can be read (0.9 seconds and 36 ms for each letter).
       The steps that share it count together, and the last one of them waits for the rest of the time. */
    time(i) {
      const F = this.frames, long = (k) => (F[k].ms || this.interval) * (F[k].hold || 1), now = this.text(i);
      if (!now || this.text(i + 1) === now) return long(i);
      let sum = 0;
      for (let k = i; k >= 0 && this.text(k) === now; k--) sum += long(k);
      return long(i) + Math.max(0, 900 + 36 * now.length - sum);
    }

    schedule() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (!this.playing || this.destroyed) return;
        if (this.i >= this.frames.length - 1) {
          if (this.loop) this.go(0); else { this.pause(); return; }
        } else this.go(this.i + 1);
        this.schedule();
      }, this.time(this.i) / this.speeds[this.speedIdx]);
    }

    play() {
      if (this.destroyed || this.frames.length < 2) return;
      if (this.i >= this.frames.length - 1) this.go(0);
      this.playing = true;
      this.face();
      this.schedule();
    }

    pause() {
      this.playing = false;
      clearTimeout(this.timer);
      if (this.frames) this.face();
    }

    toggle() {
      if (this.playing) this.pause(); else this.play();
    }

    // Starts playback once when the figure scrolls into view, unless the reader
    // has already used the controls or prefers reduced motion.
    playWhenVisible(delay = 600, threshold = 0.55) {
      if (reduced.matches || !("IntersectionObserver" in window)) return;
      const io = new IntersectionObserver((es) => {
        if (!es[0].isIntersecting) return;
        io.disconnect();
        setTimeout(() => { if (!this.touched && !this.playing) this.play(); }, delay);
      }, { threshold });
      io.observe(this.fig);
    }

    toPaper() {
      if (this.touched || this.frames.length < 2) return;
      this.kept = [this.i, this.playing];
      this.pause();
      const best = this.frames.findIndex((f) => f && f.paper);      // a frame may say that it's the one for paper
      this.go(best < 0 ? this.frames.length - 1 : best, true);
    }

    fromPaper() {
      if (!this.kept) return;
      const [i, playing] = this.kept;
      this.kept = null;
      this.go(i, true);
      if (playing) this.play();
    }

    // After destroy() the player never plays again, even if playWhenVisible()
    // was waiting for the figure to scroll into view.
    destroy() {
      this.destroyed = true;
      this.pause();
      this.fig.removeEventListener("keydown", this.onKey);
      this.fig.removeEventListener("viz-touch", this.onTouch);
      players.delete(this);
      this.bar.remove();
    }
  }

  /* ---------------------------------------------------- Figure scaffolding */
  // Creates the standard figure layout and returns handles to its parts.
  function frame(fig, { title, split = false, tabs = null, tab = null, onTab = null }) {
    fig.classList.add("is-ready");
    fig.tabIndex = 0;
    const head = h("div", { class: "viz-head" },
      h("span", { class: "viz-title", text: curl(title || "") }));
    let tabButtons = [];
    if (tabs && tabs.length > 1) {
      const box = h("div", { class: "viz-tabs", role: "tablist", "aria-label": T.view });
      const activeKey = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
      const selectTab = (index, focus) => {
        const idx = (index + tabButtons.length) % tabButtons.length;
        tabButtons.forEach((x, i) => {
          const on = i === idx;
          x.setAttribute("aria-selected", String(on));
          x.tabIndex = on ? 0 : -1;
        });
        if (focus) tabButtons[idx].focus();
        if (onTab) onTab(tabs[idx][0]);
      };
      tabButtons = tabs.map(([key, label], i) => {
        const on = key === activeKey;
        const b = h("button", { type: "button", class: "viz-tab", role: "tab", "aria-selected": String(on), tabindex: on ? "0" : "-1", text: label });
        b.addEventListener("click", () => selectTab(i, false));
        box.appendChild(b);
        return b;
      });
      box.addEventListener("keydown", (e) => {
        const i = tabButtons.indexOf(document.activeElement);
        if (i < 0) return;
        if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); selectTab(i + 1, true); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); selectTab(i - 1, true); }
        else if (e.key === "Home") { e.preventDefault(); e.stopPropagation(); selectTab(0, true); }
        else if (e.key === "End") { e.preventDefault(); e.stopPropagation(); selectTab(tabButtons.length - 1, true); }
      });
      head.appendChild(box);
    }
    if (fig.requestFullscreen) {        // for a lecture hall: the figure alone on the screen
      const full = h("button", { type: "button", class: "viz-btn is-bare viz-full", "aria-label": T.full, title: T.full, html: icon("expand") });
      const pictures = () => Array.from(stage.querySelectorAll("svg:not(.icon), .floors-view, .pic-frame, .seam-gpu-host")), high = (e) => e.getBoundingClientRect().height, picture = () => Math.max(0, ...pictures().map(high));
      /* How high the picture is on the page. Another tab can have a drawing of another shape, so this is calculated from the width that the stage has there. A picture that isn't a board counts with the height from before the full screen. */
      let wide = 0, tall = 0;
      const board = (e) => { const v = e.viewBox.baseVal, w = Math.min(wide, parseFloat(e.style.maxWidth) || Infinity); return (Math.max(w, parseFloat(getComputedStyle(e).minWidth) || 0) * v.height) / v.width; };
      const page = () => Math.max(0, ...pictures().map((e) => (!high(e) ? 0 : e.matches(".bd") ? board(e) : tall)));
      full.addEventListener("click", () => {
        if (document.fullscreenElement === fig) { document.exitFullscreen(); return; }
        const c = getComputedStyle(stage); wide = stage.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); tall = picture();
        fig.requestFullscreen().catch(() => {});
      });
      // While a page loads, Firefox says that full screen isn't allowed. So the question comes after that.
      const late = () => setTimeout(() => { if (!document.fullscreenEnabled) full.remove(); });
      if (document.readyState === "complete") late(); else window.addEventListener("pageshow", late, { once: true });
      /* viz.css gives the picture most of the screen (--room). If the words, the code and the buttons need more than the rest, the picture gives it to them. But it only gets smaller
         if the whole figure then fits, and not much smaller than on the page. A figure with long code on a small screen keeps its large picture, and one scrolls to the code.
         Everything is measured without the scrollbar, and a figure that fits doesn't get one. A scrollbar makes the figure narrower, which changes the height of the picture and of the caption.
         Some figures would fit only with it, or only without it, and would change their size without end. */
      const fit = () => {
        const on = document.fullscreenElement === fig, more = () => fig.scrollHeight - fig.clientHeight;
        fig.style.removeProperty("--room"); fig.style.scrollbarWidth = on ? "none" : "";
        if (!on) return;
        let over = more(); const room = Math.floor(picture() - over);
        if (over > 0 && room > 0 && room >= 0.9 * page()) {
          fig.style.setProperty("--room", `${room}px`); over = more();
          if (over > 0) fig.style.removeProperty("--room");      // something else is too high
        }
        if (over > 0) fig.style.scrollbarWidth = "";
      };
      const sizes = new ResizeObserver(() => requestAnimationFrame(fit));      // not during the callback, as for the caption below
      fig.addEventListener("fullscreenchange", () => {
        const on = document.fullscreenElement === fig; full.innerHTML = icon(on ? "shrink" : "expand"); full.title = on ? T.fullEnd : T.full; full.setAttribute("aria-label", full.title);
        sizes.disconnect(); fit();
        if (on) for (const e of [fig, stage, caption, side, ...fig.children]) if (e !== main) sizes.observe(e);
      });
      head.appendChild(full);
    }
    const main = h("div", { class: `viz-main${split ? " is-split" : ""}` });
    const stage = h("div", { class: "viz-stage" });
    const side = h("div", { class: "viz-side" });
    const caption = h("div", { class: "viz-caption", "aria-live": "polite" });
    let said = null;
    main.append(stage, caption, side);
    fig.append(head, main);
    /* The caption keeps the height of its longest text, so that nothing below it jumps from step to step. The player knows most of the texts before they are shown
       (setFrames): all of them are laid out once in one invisible copy. A longer text that comes later makes more room when it's there. */
    if ("ResizeObserver" in window) {
      let width = 0, tall = 0;
      const room = (most) => { if (most > tall) { tall = most; caption.style.minHeight = `${tall}px`; } };
      const longest = () => {
        const texts = fig.tiraSays;
        if (!texts || texts.length < 2 || !width) return 0;
        const probe = caption.cloneNode(false);
        probe.removeAttribute("aria-live"); probe.setAttribute("aria-hidden", "true");
        probe.style.cssText = `position:absolute;visibility:hidden;display:grid;min-height:0;width:${caption.offsetWidth}px`;
        probe.innerHTML = texts.map((text) => `<div style="grid-area:1/1">${rich(text)}</div>`).join("");
        caption.after(probe);
        const most = Math.ceil(probe.getBoundingClientRect().height);
        probe.remove();
        return most;
      };
      fig.tiraRoom = () => room(longest());
      new ResizeObserver((es) => {
        const w = es[es.length - 1].contentRect.width;
        requestAnimationFrame(() => {      // not during the callback: a new height there would call it again in the same frame, and Firefox reports this
          if (Math.abs(w - width) > 1) { width = w; tall = 0; caption.style.minHeight = ""; room(longest()); }
          room(caption.offsetHeight);
        });
      }).observe(caption);
    }
    return {
      head, main, stage, side, caption,
      setCaption: (text) => { if (text === said) return; said = text; caption.innerHTML = rich(text || ""); },      // the same text again isn't read out again
    };
  }

  /* ------------------------------------------------------------- Mounting */
  function mount(fig) {
    if (fig.dataset.mounted) return;
    fig.dataset.mounted = "1";
    const name = fig.dataset.viz;
    const setup = registry[name];
    if (!setup) {
      console.warn(`TiraViz: unknown visualization "${name}"`);
      return;
    }
    const params = Object.create(null);
    if (fig.dataset.params) {
      for (const part of fig.dataset.params.split(/[;&]/)) {
        const [k, v] = part.split("=");
        if (k) params[k.trim()] = v == null ? true : v.trim();
      }
    }
    try {
      setup(fig, { mode: fig.dataset.mode || "", params });
      if (window.TiraGPU) window.TiraGPU.enhance(fig);
    } catch (err) {
      console.error(`TiraViz: visualization "${name}" failed`, err);
      fig.classList.add("is-ready");
      fig.appendChild(h("p", { class: "viz-caption", text: T.failed }));
    }
  }

  function start() {
    const figs = figures = Array.from(document.querySelectorAll("figure[data-viz]"));
    if (!figs.length) return;
    if (!("IntersectionObserver" in window)) { figs.forEach(mount); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          io.unobserve(e.target);
          mount(e.target);
        }
      }
    }, { rootMargin: "600px 0px" });
    figs.forEach((f) => io.observe(f));
    // In the pauses, ahead.js asks for the next figure below. A figure in a closed part of the page waits until it's opened.
    const ahead = window.TiraAhead;
    if (ahead) ahead.figure = () => {
      const next = figs.find((f) => !f.dataset.mounted && f.getClientRects().length > 0 && f.getBoundingClientRect().bottom > 0);
      if (!next) return false;
      io.unobserve(next); mount(next);
      return true;
    };
    // Deep links into a page should not jump when figures above get mounted.
    if (location.hash) {
      let id = "";
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ""; }
      const target = id && document.getElementById(id);
      if (target) figs.forEach((f) => { if (f.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) mount(f); });
      if (target) requestAnimationFrame(() => target.scrollIntoView());
    }
  }

  window.TiraViz = { register: (name, fn) => { registry[name] = fn; }, lang, h, s, esc, rich, curl, icon, Player, CodePanel, frame, reduced, registry, mount, onPaper };

  /* A page that the browser builds in the background (the speculation rule in _includes/head.html) begins with its figures when it's shown. */
  const begin = () => (document.prerendering ? document.addEventListener("prerenderingchange", start, { once: true }) : start());
  if (document.readyState === "complete") begin();
  else document.addEventListener("DOMContentLoaded", begin, { once: true });
})();
