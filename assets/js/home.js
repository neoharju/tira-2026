/* The front page: the tabs and the captions of the moving picture. The picture itself is the work of home-worker.js,
   which draws in a worker. This file only tells it the size, the colours and what the reader does. */
(() => {
  "use strict";
  const script = document.currentScript;
  const tour = document.getElementById("tour");
  if (!tour || !script) return;
  const stage = tour.querySelector(".tour-stage"), say = tour.querySelector(".tour-say"), open = tour.querySelector(".tour-open"), hint = tour.querySelector(".tour-hint");
  const tabs = [...tour.querySelectorAll("[data-scene]")], pause = tour.querySelector("[data-tour-pause]");
  if (!tabs.length) return;
  const lang = document.documentElement.lang, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const num = (n) => n.toLocaleString(lang === "fi" ? "fi-FI" : "en-US");

  const TEXT = lang === "fi" ? {
    sort: (f) => `Lomitusjärjestäminen laittaa ${num(16384)} lukua järjestykseen. Joka kierroksella vierekkäiset järjestetyt osat yhdistetään pareittain, joten ${f.rounds} kierroksen jälkeen osia on vain yksi.`,
    sorted: (f) => `Luvut ovat järjestyksessä. Algoritmi vertasi kahta lukua keskenään ${num(f.compares)} kertaa.`,
    tree: (f) => `Tasapainoisessa hakupuussa on ${num(f.keys)} avainta ja ${f.levels} tasoa. Haku lähtee juuresta, ja se vertaa etsittävää avainta korkeintaan ${f.levels} avaimeen.`,
    pick: { sort: "Napsauta kuvaa, niin luvut sekoitetaan uudestaan.", tree: "Napsauta puuta, niin haku etsii avaimen siitä kohdasta." },
    pause: "Pysäytä animaatio", go: "Jatka animaatiota",
  } : {
    sort: (f) => `Merge sort puts ${num(16384)} numbers in order. Each round merges the sorted lists in pairs, so after ${f.rounds} rounds there’s only one list left.`,
    sorted: (f) => `The numbers are in order now. For this, the algorithm compared two numbers ${num(f.compares)} times.`,
    tree: (f) => `This balanced search tree has ${num(f.keys)} keys on ${f.levels} levels. A search begins at the root, and it compares the key with at most ${f.levels} others.`,
    map: () => `We look for the shortest route from the start to the goal. Dijkstra’s algorithm goes through the crossings in the order of their distance from the start.`,
    dijkstra: (f) => `Dijkstra’s algorithm has found the route. For this, it settled ${num(f.dijkstra)} of the ${num(f.crossings)} crossings.`,
    bound: () => `A* also knows the straight-line distance to the goal. So it first looks at the crossings that lie in the right direction.`,
    astar: (f) => `A* finds the same route, but it only settles ${num(f.astar)} crossings. Dijkstra’s algorithm needed ${num(f.dijkstra)}.`,
    pages: (f) => `A B+ tree keeps ${num(f.records)} records in pages with 64 entries. A lookup reads one page on each level, so three pages are enough.`,
    scan: () => `The records are in order in the leaves. So after the lookup, a scan reads one leaf after the other.`,
    queue: () => `Each point is a request to a server, and its height is the time until the answer. The server is busy 50 % of the time in the front row, and 95 % in the last.`,
    tail: (f) => `All requests need the same work. But in the front row, the slowest 1 % take at least ${f.low.toFixed(1)} times as long as their work, and in the last row at least ${Math.floor(f.high)} times.`,
    threads: () => `A GPU runs these ${num(16384)} threads in groups of 32, and each thread computes one pixel. Some pixels need many more steps than others.`,
    warps: (f) => `A group gets its colour when its slowest thread is finished. The other threads have to wait for it, and here they wait ${f.idle} % of the time.`,
    pick: { sort: "Click on the picture to shuffle the numbers again.", tree: "Click on the tree to search for a key there.", map: "Click on the map to choose another goal.", pages: "Click on a page to look up one of its records.", queue: "Click on the picture to send new requests.", threads: "" },
    pause: "Pause the animation", go: "Continue the animation",
  };

  /* ------------------------------------------------------------- colours */
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  function rgb(css) { probe.clearRect(0, 0, 1, 1); probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); }
  function theme() {
    const st = getComputedStyle(stage), get = (k) => st.getPropertyValue(k).trim(), all = {}, css = {};
    for (const k of ["back", "ink", "quiet", "dim", "grid", "pool", "bad", "ok", "accent"]) { css[k] = get(`--tour-${k}`); all[k] = rgb(css[k]).map((v) => lin(v / 255)); }
    css.ramp = [0, 1, 2, 3, 4].map((i) => rgb(get(`--tour-r${i}`)));
    all.ramp = css.ramp.map((c) => c.map((v) => lin(v / 255)));
    return { ...all, css, dark: document.documentElement.classList.contains("dark") };
  }

  /* ----------------------------------------------------------- the picture */
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  let send = null, near = false, stopped = false, chosen = false, now = "", hover = false;
  const size = () => ({ w: stage.clientWidth, h: stage.clientHeight, dpr: Math.min(2, devicePixelRatio || 1) });

  /* The figures further down wait for the picture at the top (viz-gpu.js), at most 1.5 seconds. Two workers that compile at the
     same time only make each other slow. */
  let first = null;
  window.TiraFirst = new Promise((done) => { first = done; setTimeout(done, 1500); });

  function heard(m) {
    if (m.type === "drawn") { stage.classList.add("is-on"); first(); }
    else if (m.type === "say" && m.scene === now) say.textContent = TEXT[m.key] ? TEXT[m.key](m.facts) : "";
    else if (m.type === "play") bar(m.seconds);
    else if (m.type === "end") { if (!chosen && !hover && tabs.length > 1) choose(tabs[(tabs.findIndex((t) => t.dataset.scene === now) + 1) % tabs.length], false); else if (send) send({ type: "play", scene: now, again: [] }); }
    else if (m.type === "stats") { const r = waiting.get(m.token); waiting.delete(m.token); if (r) r(m); }
    else if (m.type === "error") { console.warn("front page:", m.message); fallBack(); }
  }
  const waiting = new Map();
  window.TiraTour = { stats: () => new Promise((done) => { const token = Math.random(); waiting.set(token, done); if (send) send({ type: "stats", token }); else done(null); }), choose: (name) => choose(tabs.find((t) => t.dataset.scene === name), true) };

  // The bar in the tab of the present scene shows how much time is left. It is an animation of the compositor.
  function bar(seconds) {
    for (const t of tabs) { const b = t.querySelector(".tour-time"); b.style.animation = "none"; if (t.dataset.scene === now && !reduced.matches) { void b.offsetWidth; b.style.animation = `tour-time ${seconds}s linear forwards`; } }
  }
  function choose(tab, byReader) {
    if (!tab) return;
    if (byReader) chosen = true;
    now = tab.dataset.scene;
    for (const t of tabs) t.setAttribute("aria-pressed", String(t === tab));
    open.href = tab.dataset.href; open.firstElementChild.textContent = tab.dataset.open;
    if (hint) hint.textContent = send ? TEXT.pick[now] || "" : "";
    say.setAttribute("aria-live", byReader ? "polite" : "off");
    if (byReader && tab.parentNode.scrollWidth > tab.parentNode.clientWidth) tab.scrollIntoView({ block: "nearest", inline: "center", behavior: reduced.matches ? "auto" : "smooth" });
    if (send) send({ type: "play", scene: now }); else still();
  }
  const moving = () => { if (send) { send({ type: "visible", on: near && !document.hidden }); send({ type: "pause", on: stopped }); } tour.classList.toggle("is-paused", stopped || !near); tour.classList.toggle("is-still", reduced.matches || !send); };

  /* ---------------------------------------- no worker, or no WebGL 2 at all */
  let plain = null;
  const load = () => new Promise((done, fail) => { if (window.TiraHome) { done(window.TiraHome); return; } const s = document.createElement("script"); s.src = script.dataset.worker; s.onload = () => done(window.TiraHome); s.onerror = fail; document.head.appendChild(s); });
  function fallBack() {
    first();
    send = null;
    stage.textContent = "";
    plain = document.createElement("canvas");
    plain.setAttribute("aria-hidden", "true");
    stage.append(plain);
    if (hint) hint.textContent = "";
    moving();
    if (now) still(); else choose(tabs[0], false);
  }
  const LAST = { sort: "sorted", tree: "tree", map: "astar", pages: "pages", queue: "tail", threads: "warps" };
  function still() {
    if (!plain) return;
    load().then(({ flat }) => { const { w, h, dpr } = size(), scene = flat(plain, now, theme(), w, h, dpr); say.textContent = TEXT[LAST[now]](scene.facts); stage.classList.add("is-on"); }).catch(() => {});
  }
  function start() {
    stage.append(canvas);
    const first = { type: "init", font: new URL(script.dataset.font, location.href).href };
    const ready = () => {
      send({ type: "size", ...size() }); send({ type: "theme", theme: theme() }); send({ type: "still", on: reduced.matches });
      choose(tabs[0], false);
      moving();
    };
    if (canvas.transferControlToOffscreen && window.Worker) {
      const worker = new Worker(script.dataset.worker), off = canvas.transferControlToOffscreen();
      worker.onmessage = ({ data }) => heard(data);
      worker.onerror = (e) => { worker.terminate(); console.warn("front page:", e.message); fallBack(); };
      send = (m, t) => worker.postMessage(m, t || []);
      send({ ...first, canvas: off }, [off]);
      ready();
    } else load().then(({ engine }) => { const handle = engine(canvas, heard); send = (m) => handle(m); document.fonts.load("650 13px Geist").finally(() => send({ type: "font" })); ready(); }).catch((e) => { console.warn("front page:", e.message); fallBack(); });
  }

  /* --------------------------------------------------------------- wiring */
  // Cache stage bounds in page coordinates so pointermove avoids layout reads and stays valid after scrolling.
  let stageBox = null;
  const measureBox = () => {
    const r = stage.getBoundingClientRect();
    stageBox = { left: r.left + scrollX, top: r.top + scrollY, width: r.width || 1, height: r.height || 1 };
  };
  tabs.forEach((t) => t.addEventListener("click", () => choose(t, true)));
  if (pause) pause.addEventListener("click", () => { stopped = !stopped; pause.setAttribute("aria-pressed", String(stopped)); pause.setAttribute("aria-label", stopped ? TEXT.go : TEXT.pause); pause.title = stopped ? TEXT.go : TEXT.pause; moving(); });
  stage.addEventListener("pointermove", (e) => {
    if (!send || e.pointerType === "touch") return;
    hover = true;
    if (!stageBox) measureBox();
    send({ type: "pointer", x: (2 * (e.pageX - stageBox.left)) / stageBox.width - 1, y: (2 * (e.pageY - stageBox.top)) / stageBox.height - 1 });
  }, { passive: true });
  stage.addEventListener("pointerleave", () => { hover = false; if (send) send({ type: "pointer", x: 0, y: 0 }); }, { passive: true });
  stage.addEventListener("click", (e) => {
    if (!send || !TEXT.pick[now]) return;
    if (!stageBox) measureBox();
    send({ type: "click", x: (e.pageX - stageBox.left) / stageBox.width, y: (e.pageY - stageBox.top) / stageBox.height });
  });
  new ResizeObserver(() => { measureBox(); if (send) send({ type: "size", ...size() }); else still(); }).observe(stage);
  window.addEventListener("resize", measureBox, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureBox);
  new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; moving(); }, { rootMargin: "60px 0px" }).observe(stage);
  document.addEventListener("visibilitychange", moving);
  reduced.addEventListener("change", () => { if (send) { send({ type: "still", on: reduced.matches }); moving(); choose(tabs.find((t) => t.dataset.scene === now), false); } });
  let dark = document.documentElement.classList.contains("dark");
  new MutationObserver(() => { const d = document.documentElement.classList.contains("dark"); if (d === dark) return; dark = d; if (send) send({ type: "theme", theme: theme() }); else still(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  try { start(); } catch (e) { console.warn("front page:", e); fallBack(); }
})();
