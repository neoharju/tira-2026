/* The scenes: pictures in WebGL 2 that begin a topic, such as a river for a flow graph. A chapter has one line for each of them,
   and _includes/scene.html explains it. A folder in assets/scenes/ has the texts of the steps (meta.js) and the worker that draws
   the scene. This file puts it into the frame of a figure (viz-core.js) and sends messages to the worker.

   A scene is loaded shortly before it comes into the window, and it draws only while we see it. The other figures come first: while one
   of them is in the window without its picture, no scene is loaded, and the scenes come one after the other. When a scene is far away, it
   gives the memory of the graphics chip back, and when we return, it goes on at the same step. If the reader has hidden the scenes
   (site.js), they aren't on the page, and then nothing is loaded. */
(() => {
  "use strict";

  const K = window.TiraViz, root = document.documentElement, fi = K.lang === "fi";
  const metas = new Map((window.TiraScenes || []).map((m) => [m.id, m]));
  const base = new URL("../scenes/", document.currentScript.src).href, font = (name) => new URL(`../fonts/geist-${name}-wght-normal.woff2`, document.currentScript.src).href;
  const FONTS = [{ family: "Geist", url: font("latin") }, { family: "Geist Mono", url: font("mono-latin") }];
  const T = fi ? { hide: "Piilota", hideAll: "Piilota kaikki 3D-kuvat" } : { hide: "Hide", hideAll: "Hide all 3D scenes" };
  const able = "OffscreenCanvas" in window && "Worker" in window && "IntersectionObserver" in window && "ResizeObserver" in window && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  /* A scene is composed for a width between these two. On a narrower or wider page, the whole picture gets smaller or larger. */
  const LEAST = 860, MOST = 1280, PIXELS = 2560;      // PIXELS: the most that a row of the canvas has
  const LOW = 0.45, TALL = 0.56;                      // in full screen: the smallest and the largest height for a width of 1
  const SEEN = 0.04, HERE = 0.55;                     // the share of the picture in the window: from where it draws, and from where it begins to play
  const PATIENCE = 5000;                              // the longest time in ms that a scene waits for the figures and for the other scenes

  const stages = [];
  const inWindow = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight; };
  /* A canvas of the other figures is invisible until it has its picture (viz-gpu.js and workerStage in viz-kit.js). */
  const unfinished = () => [...document.querySelectorAll(".viz-stage:not(.is-gpu) > .viz-gpu, .is-worker-stage > canvas")].some((c) => c.style.opacity !== "1" && inWindow(c));

  class Stage {
    constructor(fig, meta) {
      const own = (fi && meta.fi) || meta, steps = meta.steps.map((s, i) => ({ say: own === meta ? s.say : own.steps[i], hold: s.hold || 4.5 }));      // in fi, the steps are only texts
      Object.assign(this, { fig, meta, version: /^[0-9a-f]{4,64}$/.test(fig.dataset.v || "") ? fig.dataset.v : "0", part: 0, near: false, first: true });
      fig.setAttribute("aria-label", own.alt || own.title);
      const ui = (this.ui = K.frame(fig, { title: own.title })), hide = K.h("button", { type: "button", class: "viz-btn is-bare is-text scene-hide", title: T.hideAll, "aria-label": T.hideAll, text: T.hide });
      hide.dataset.sceneToggle = "";      // site.js has the switch for all scenes
      ui.head.insertBefore(hide, ui.head.querySelector(".viz-full"));
      this.texts = steps.map((s) => s.say);
      this.player = new K.Player(fig, { frames: steps, interval: 1000, apply: (step, i, instant) => { ui.setCaption(step.say); this.send({ type: "step", index: i, instant }); } });
      this.player.speeds = [0.5, 1, 2];      // the motions have the speed of the player too
      this.player.btnSpeed.addEventListener("click", () => this.pace());

      const see = (margin, f, threshold = 0) => new IntersectionObserver((es) => f(es[es.length - 1]), { rootMargin: margin, threshold }).observe(ui.stage);
      see("90% 0px", (e) => { this.near = e.isIntersecting; this.asked = performance.now(); this.wait(120); });      // not while we only scroll past it
      see("300% 0px", (e) => { if (!e.isIntersecting) this.free(); });
      see("0px", (e) => { this.part = e.isIntersecting ? e.intersectionRatio : 0; this.show(); }, [0, SEEN, 0.2, 0.4, HERE, 0.8, 1]);
      new ResizeObserver(() => this.fit()).observe(ui.stage);
      new ResizeObserver(() => requestAnimationFrame(() => this.fit())).observe(ui.caption);      // in full screen, a longer text takes its place from the picture
      window.addEventListener("resize", () => this.fit());
      fig.addEventListener("fullscreenchange", () => requestAnimationFrame(() => this.fit()));
      document.addEventListener("visibilitychange", () => this.show());
      K.reduced.addEventListener("change", () => { this.send({ type: "calm", on: K.reduced.matches }); if (K.reduced.matches) this.player.pause(); });
      this.fit();
      this.url = `${base}${this.meta.id}/worker.js?v=${this.version}`;
      /* ahead.js may load it earlier, but not beyond the place from where its memory is given back. */
      const close = () => ui.stage.getBoundingClientRect().top < 3.6 * window.innerHeight;
      if (window.TiraAhead) window.TiraAhead.stage({ el: ui.stage, url: this.url, parts: fig.dataset.parts, start: () => { this.asked = performance.now(); this.load(); }, state: () => (this.gone || this.ready || !close() ? 2 : this.worker ? 1 : 0) });
    }

    send(m, move) { if (this.worker) this.worker.postMessage(m, move || []); }
    pace() { const p = this.player; this.send({ type: "speed", k: p.speeds[p.speedIdx] }); }

    /* ---- size. The stage has its height from the beginning, so the text below it never moves. */
    place() {
      const { fig, ui } = this, W = ui.stage.clientWidth || LEAST, full = document.fullscreenElement === fig;
      const beside = full && ui.caption.getBoundingClientRect().left > ui.stage.getBoundingClientRect().left + W / 2;      // the words are next to the picture on a low screen
      const room = window.innerHeight - (full ? [ui.head, this.player.bar, ...(beside ? [] : [ui.caption])].reduce((s, e) => s + e.offsetHeight, 12) : 270);
      const wide = full ? Math.min(W, Math.max(room, 160) / LOW) : W, w = Math.round(clamp(wide, LEAST, MOST)), k = wide / w;
      const tall = this.meta.tall ? this.meta.tall(w) : Math.min(w * 0.52, 640), h = Math.round(full ? clamp(room / k, w * LOW, w * TALL) : Math.min(tall, Math.max(room, 400) / k));
      return { w, h, k, W, dpr: Math.min(k * Math.min(2, window.devicePixelRatio || 1), PIXELS / w) };
    }
    fit() {
      if (!this.ui.stage.clientWidth) return;      // it's hidden
      const { w, h, k, W, dpr } = this.place(), old = this.size;
      if (W !== this.wide) { this.wide = W; this.words(); }
      if (old && old.w === w && old.h === h && old.k === k && old.dpr === dpr && old.W === W) return;
      this.size = { w, h, k, dpr, W };
      this.ui.stage.style.height = `${h * k}px`; this.ui.main.style.setProperty("--pic", `${w * k}px`);
      if (this.canvas) this.canvas.style.cssText = `width:${w * k}px;height:${h * k}px;left:${(W - w * k) / 2}px`;
      this.send({ type: "size", w, h, dpr });
    }
    /* The caption has room for its longest text. */
    words() {
      const c = this.ui.caption, probe = c.cloneNode(false);
      probe.removeAttribute("aria-live"); probe.style.cssText = "position:absolute;visibility:hidden;inset-inline:0;min-height:0"; this.ui.main.append(probe);
      let most = 0; for (const text of this.texts) { this.write(probe, text); most = Math.max(most, probe.offsetHeight); }
      probe.remove(); this.ui.main.style.setProperty("--say", `${most}px`);
    }
    write(el, text) { el.innerHTML = K.rich(text); }

    /* ---- the worker */
    wait(ms) { clearTimeout(this.soon); if (this.near && !this.worker && !this.gone) this.soon = setTimeout(() => (this.turn() ? this.load() : this.wait(80)), ms); }
    /* Is it our turn? Of two scenes that wait, the one that we see goes first. */
    turn() {
      const first = (s) => s !== this && !s.gone && (s.worker ? !s.ready : s.near && s.part > this.part);
      return performance.now() - this.asked > PATIENCE || (!unfinished() && !stages.some(first));
    }
    load() {
      if (this.worker || this.gone || root.dataset.scenes === "off") return;
      const c = (this.canvas = K.h("canvas", { "aria-hidden": "true" })), calm = K.reduced.matches, begins = this.first && !!this.meta.opens && !calm && !this.player.touched;
      this.ui.stage.append(c); this.size = null; this.waits = begins; this.fit();
      if (window.TiraAhead) window.TiraAhead.bring(this.url, this.fig.dataset.parts);
      /* A worker lives on for a moment after end(). What it still says then doesn't concern this scene any more. */
      const worker = (this.worker = new Worker(this.url));
      worker.addEventListener("error", (e) => { e.preventDefault(); if (this.worker === worker) this.fail(e.message); });
      worker.addEventListener("message", ({ data: m }) => { if (this.worker === worker) this.hear(m); });
      const off = c.transferControlToOffscreen(), { w, h, dpr } = this.size;
      this.on = undefined; this.since = 0; this.ready = false;
      this.send({ type: "init", canvas: off, w, h, dpr, theme: "dark", lang: K.lang, calm, step: this.player.i, steps: this.texts.length, begin: begins, fonts: FONTS }, [off]);
      this.pace(); this.pointers(c); this.show();
    }
    hear(m) {
      switch (m.type) {
        case "ready":
          this.ready = true; this.since = performance.now(); this.canvas.classList.add("is-here"); setTimeout(() => this.show(), 1500); this.show();
          if (this.still) { const old = this.still; this.still = null; setTimeout(() => old.remove(), 900); }
          break;
        case "say": if (performance.now() - this.clicked < 700) this.player.pause(); this.ui.setCaption(m.text); break;      // the worker answers a click
        case "go": this.player.pause(); this.player.go(m.index); break;
        case "error": this.fail(m.message); break;
        default:      // the others are for tests
      }
    }
    /* Without WebGL 2, the page simply has no scenes: the figures of the chapter explain the topic without them. */
    fail(message) { console.warn(`TiraScenes: ${this.meta.id}: ${message}`); this.gone = true; this.player.pause(); this.end(); this.fig.classList.add("is-gone"); tidy(); }
    end() {
      const w = this.worker; if (!w) return;
      this.worker = null; w.postMessage({ type: "free" }); setTimeout(() => w.terminate(), 400); this.canvas.remove(); this.canvas = null; this.ready = false;
    }
    /* The last picture stays in its place until the scene is loaded again. */
    free() {
      clearTimeout(this.soon); if (!this.worker) return; if (this.player.playing) { this.player.pause(); this.again = true; }
      if (this.ready) {
        try { const s = K.h("canvas", { class: "is-still", "aria-hidden": "true" }), k = Math.min(1, 1600 / this.canvas.width); s.width = this.canvas.width * k; s.height = this.canvas.height * k; s.getContext("2d").drawImage(this.canvas, 0, 0, s.width, s.height); if (this.still) this.still.remove(); this.still = s; this.ui.stage.prepend(s); } catch (e) { /* then the place is dark until the scene is back */ }
      }
      this.end();
    }

    /* ---- time. A scene that has just been loaded draws for a moment, so that it has a picture. One with an opening (opens in its meta.js) stops
       after its first picture and waits there until we come. */
    show() {
      const p = this.player, here = this.part >= HERE && !document.hidden;
      if (here && this.ready) this.waits = false;
      if (this.worker) {
        const young = !this.since || (!this.waits && performance.now() - this.since < 1450), on = !document.hidden && (young || (this.part >= SEEN && !this.waits));
        if (on !== this.on) this.send({ type: "visible", on: (this.on = on) });
      }
      if (p.playing && (this.part < SEEN || document.hidden)) { p.pause(); this.again = true; }
      if (!here || !this.ready || K.reduced.matches) return;
      if (this.first) { this.first = false; if (!p.touched) p.play(); } else if (this.again && p.i < p.frames.length - 1) p.play();
      this.again = false;
    }

    /* ---- the pointer, in the pixels of the scene */
    pointers(c) {
      const p = { x: 0, y: 0, on: false, down: false }; let from = null, moved = 0;
      const tell = (e, more, click = false) => { const r = c.getBoundingClientRect(), k = this.size.k; p.x = (e.clientX - r.left) / k; p.y = (e.clientY - r.top) / k; Object.assign(p, more); this.send({ type: "pointer", p: { ...p, click } }); };
      const up = (e, click) => { from = null; if (click) { this.clicked = performance.now(); this.player.touched = true; } tell(e, { down: false }, click); if (e.pointerType === "touch") tell(e, { on: false }); };      // a finger is still there when it clicks, and gone after that
      c.addEventListener("pointermove", (e) => { if (from) moved = Math.max(moved, Math.hypot(e.clientX - from[0], e.clientY - from[1])); tell(e, { on: true }); });
      c.addEventListener("pointerdown", (e) => { if (e.button) return; from = [e.clientX, e.clientY]; moved = 0; try { c.setPointerCapture(e.pointerId); } catch (x) { /* a click from a script */ } tell(e, { on: true, down: true }); });
      c.addEventListener("pointerup", (e) => { if (from) up(e, moved < 7); });
      c.addEventListener("pointercancel", (e) => up(e, false));
      c.addEventListener("pointerleave", (e) => { if (!from) tell(e, { on: false }); });
      /* A scene can have a handle that is dragged up and down (grab in its meta.js). The page doesn't scroll during such a drag. */
      if (this.meta.grab) {
        const at = (e) => { const r = c.getBoundingClientRect(), { w, h, k } = this.size; return this.meta.grab((e.clientX - r.left) / k, (e.clientY - r.top) / k, w, h); };
        c.addEventListener("touchstart", (e) => { if (e.touches.length === 1 && at(e.touches[0])) e.preventDefault(); }, { passive: false });
        c.addEventListener("pointermove", (e) => { if (!from) c.style.cursor = at(e) ? "ns-resize" : ""; });
      }
    }
  }

  /* On a page without any scene, their switch has no use. */
  function tidy() { if (!document.querySelector(".is-scene:not(.is-gone)")) document.querySelectorAll(".scene-switch").forEach((b) => b.remove()); }

  function start() {
    for (const fig of document.querySelectorAll("figure[data-scene-id]")) {
      const meta = metas.get(fig.dataset.sceneId);
      if (able && meta) stages.push((fig.tiraScene = new Stage(fig, meta))); else fig.classList.add("is-gone");
    }
    tidy();
  }
  const begin = () => (document.prerendering ? document.addEventListener("prerenderingchange", start, { once: true }) : start());
  if (document.readyState === "complete") begin();
  else document.addEventListener("DOMContentLoaded", begin, { once: true });
})();
