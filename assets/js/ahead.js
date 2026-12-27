/* What the reader needs next is prepared while the browser has nothing else to do: the figures further down on the page, the files of
   their workers, the next two large pictures, and at the end the next chapter. Nothing of this happens while the page is scrolled or
   just after a click or a key, and nobody waits for it: whatever isn't ready is loaded as soon as it comes near, as without this file.

   TiraAhead.bring(url, parts)   asks for all files of a worker at once. The browser itself asks for them one after the other, because
                            each importScripts waits for its answer. The worker then finds them in the cache. `parts` is the list from
                            _data/assets.yml. Without it, the names are taken from the first file as soon as it's there.
   TiraAhead.stage({ el, url, parts, start, state })   a large picture that can start before we see it. state() is 0 before its start,
                            1 while it loads, and 2 when it has its first picture.
   TiraAhead.figure         viz-core.js puts a function here that builds the next figure below the window. It returns false when none is left. */
(() => {
  "use strict";
  const asked = new Set(), stages = [];
  const get = (url, priority = "low") => {
    if (asked.has(url)) return Promise.resolve("");
    asked.add(url);
    return fetch(url, { priority }).then((r) => (r.ok ? r.text() : "")).catch(() => "");      // the text is read to its end, or it isn't kept
  };
  /* A name without a version has the version of the worker itself, as in the scenes. */
  async function bring(url, parts = "", priority = "auto") {
    const at = new URL(url, document.baseURI), rest = (list) => { for (const f of list) get(new URL(f.includes("?") ? f : f + at.search, at).href, priority); }, own = get(at.href, priority);
    if (parts) rest(parts.split(" "));
    else for (const [, list] of (await own).matchAll(/^\s*importScripts\(([^)]*)\)/gm)) rest([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  }
  const API = (window.TiraAhead = { bring, figure: null, stage: (s) => { stages.push(s); again(); } });

  /* ------------------------------------------------------------- the pauses */
  const line = navigator.connection, thrifty = () => !!line && (line.saveData || /2g/.test(line.effectiveType || ""));
  const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f) : (f) => setTimeout(f, 150);
  const STILL = 400, REST = 250, PATIENCE = 5000;      // ms: after scrolling, a click or a key, between two figures, and the longest time that we wait for a large picture
  const AHEAD = 2, NEAR_END = 0.6;                     // large pictures that wait below the window, and the share of the page from where the next chapter is loaded
  let moved = -1e9, awake = false, open = false, timer = 0;
  const shown = (s) => s.el.isConnected && s.el.getClientRects().length > 0;      // the scenes can be hidden, and then they cost nothing
  const below = (s) => shown(s) && s.el.getBoundingClientRect().top > window.innerHeight;

  /* A large picture compiles its shaders at the start, and the graphics chip does little else meanwhile. So nothing else begins then. */
  const busy = () => stages.some((s) => s.state() === 1 && performance.now() - (s.since = s.since || performance.now()) < PATIENCE);
  const JOBS = [
    () => (busy() ? "wait" : API.figure && API.figure() && "wait"),
    () => { const s = stages.find((q) => q.url && !asked.has(new URL(q.url, document.baseURI).href) && shown(q)); if (s) bring(s.url, s.parts, "low"); return !!s; },
    () => {
      const next = stages.filter(below).sort((a, b) => a.el.getBoundingClientRect().top - b.el.getBoundingClientRect().top).slice(0, AHEAD).find((s) => s.state() === 0);
      if (next) next.start();
      return !!next;
    },
    () => {
      const doc = document.documentElement;
      if (open || (window.scrollY + window.innerHeight) / doc.scrollHeight < NEAR_END) return false;
      open = true; chapter(); return true;
    },
  ];
  function step() {
    awake = false;
    if (document.hidden) return;                     // visibilitychange wakes us again
    if (performance.now() - moved < STILL) { later(STILL); return; }
    for (const job of JOBS) { const done = job(); if (done) { if (done === "wait") later(REST); else again(); return; } }
  }
  function again() { if (awake || !started) return; awake = true; idle(step); }
  function later(ms) { if (awake) return; awake = true; clearTimeout(timer); timer = setTimeout(() => idle(step), ms); }

  /* The page of the next chapter and its scripts, so that the click only needs the cache. */
  async function chapter() {
    const link = document.querySelector('a[rel="next"]');
    if (!link) return;
    const page = new DOMParser().parseFromString(await get(link.href), "text/html"), here = new Set([...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((e) => e.src || e.href));
    for (const e of page.querySelectorAll("script[src], link[rel=stylesheet]")) { const url = new URL(e.getAttribute("src") || e.getAttribute("href"), link.href).href; if (!here.has(url)) get(url); }
    const shared = page.querySelector("script[data-worker]"), scene = page.querySelector("figure[data-scene-id]"), own = document.querySelector("script[data-scenes]") || page.querySelector("script[data-scenes]");
    if (shared) bring(new URL(shared.dataset.worker, link.href).href, shared.dataset.parts, "low");
    if (scene && own && document.documentElement.dataset.scenes !== "off") bring(new URL(`${own.dataset.scenes}${scene.dataset.sceneId}/worker.js?v=${scene.dataset.v}`, link.href).href, scene.dataset.parts, "low");
  }

  let started = false;
  function start() {
    if (thrifty()) return;
    started = true;
    for (const e of ["scroll", "pointerdown", "keydown"]) window.addEventListener(e, () => { moved = performance.now(); later(STILL); }, { passive: true, capture: true });
    document.addEventListener("visibilitychange", again);
    again();
  }
  const loaded = () => (document.readyState === "complete" ? start() : window.addEventListener("load", start, { once: true }));
  if (document.prerendering) document.addEventListener("prerenderingchange", loaded, { once: true }); else loaded();
})();
