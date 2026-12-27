/* Site behaviour: theme, zen mode, navigation, table of contents, code blocks,
   math and search. No dependencies. */
(() => {
  "use strict";

  const root = document.documentElement;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) {
      try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch (e) { /* private mode */ }
    },
  };
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("tira-prefs") : null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Interface strings in the page language (<html lang>), as in _data/ui.yml.
  const T = root.lang === "en" ? {
    readDone: "Finished", timeLeft: (n) => `about ${n} min left`, anchor: "Link to this section",
    terminal: "terminal", output: "output", copy: "Copy", copied: "Copied", copyFailed: "Failed",
    copyAria: "Copy the code to the clipboard", codeSwitch: "Language of the code", loading: "Loading the index…", noResults: "No results for",
    chapter: "Chapter", page: "Page", results: (n) => (n === 1 ? "1 result" : `${n} results`),
    showFigure: "Show the figure", hideFigure: "Hide the figure",
    scenesHidden: "The 3D scenes are hidden.", scenesShow: "Show them again",
    menuOpen: "Open menu", menuClose: "Close menu",
  } : {
    readDone: "Luettu", timeLeft: (n) => `noin ${n} min jäljellä`, anchor: "Linkki tähän kohtaan",
    terminal: "terminaali", output: "tuloste", copy: "Kopioi", copied: "Kopioitu", copyFailed: "Ei onnistunut",
    copyAria: "Kopioi koodi leikepöydälle", codeSwitch: "Koodin kieli", loading: "Ladataan hakemistoa…", noResults: "Ei tuloksia haulle",
    chapter: "Luku", page: "Sivu", results: (n) => (n === 1 ? "1 tulos" : `${n} tulosta`),
    showFigure: "Näytä kuva", hideFigure: "Piilota kuva",
    scenesHidden: "3D-kuvat on piilotettu.", scenesShow: "Näytä ne taas",
    menuOpen: "Avaa valikko", menuClose: "Sulje valikko",
  };
  const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

  /* ---------------------------------------------------------------- Theme */
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function applyTheme() {
    const saved = store.get("tira-theme");
    const dark = saved === "dark" || (saved !== "light" && darkQuery.matches);
    if (dark !== root.classList.contains("dark")) {
      root.classList.toggle("dark", dark);
      document.dispatchEvent(new CustomEvent("tira:theme", { detail: { dark } }));
    }
  }

  function toggleTheme() {
    store.set("tira-theme", root.classList.contains("dark") ? "light" : "dark");
    applyTheme();
    if (channel) channel.postMessage("theme");
  }

  darkQuery.addEventListener("change", applyTheme);

  // On paper, the page always has the light theme.
  window.addEventListener("beforeprint", () => root.classList.remove("dark"), true);
  window.addEventListener("afterprint", applyTheme);

  /* ------------------------------------------------------------- Zen mode */
  let zenUiTimer = 0;

  function setZen(on, broadcast = true) {
    // Zen mode folds the figures away, so keep the text that is at the top of
    // the window in its place.
    const anchor = on !== root.classList.contains("zen") ? readingAnchor() : null;
    root.classList.toggle("zen", on);
    if (anchor) window.scrollBy({ top: anchor.node.getBoundingClientRect().top - anchor.top, behavior: "instant" });
    store.set("tira-zen", on ? "1" : null);
    $$("[data-zen-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(on)));
    if (on) {
      closeNav();
      flashZenUi();
    }
    onScroll();
    if (broadcast && channel) channel.postMessage("zen");
  }

  function flashZenUi() {
    root.classList.add("zen-ui");
    clearTimeout(zenUiTimer);
    zenUiTimer = setTimeout(() => root.classList.remove("zen-ui"), 2200);
  }

  /* ------------------------------------------------------------ Text size */
  // "normal", "large" or "xlarge": a data-font-size attribute on <html> that
  // sets the root font size (boot.js restores it before the first paint).
  const SIZES = ["normal", "large", "xlarge"];
  const currentSize = () => (SIZES.includes(root.getAttribute("data-font-size")) ? root.getAttribute("data-font-size") : "normal");

  // The block of text at the top of the window, so that it stays in place when
  // the text above it grows or shrinks.
  function readingAnchor() {
    const prose = $(".main .prose");
    if (!prose || window.scrollY < 40) return null;
    const box = prose.getBoundingClientRect();
    const bar = root.classList.contains("zen") ? 0 : $("#topbar").getBoundingClientRect().bottom;
    // A point in the gap between two blocks hits the prose itself: look lower.
    for (const dy of [12, 28, 48, 72, 104, 144, 200]) {
      let node = document.elementFromPoint(box.left + box.width / 2, bar + dy);
      if (!node || node === prose || !prose.contains(node)) continue;
      while (node.parentElement !== prose) node = node.parentElement;
      // Zen mode folds the figures away: keep the text after a figure in place.
      while (node && node.matches("figure.viz, .viz-fold")) node = node.nextElementSibling;
      if (node) return { node, top: node.getBoundingClientRect().top };
    }
    return null;
  }

  function setSize(size, broadcast = true) {
    if (!SIZES.includes(size)) return;
    const anchor = size !== currentSize() ? readingAnchor() : null;
    if (size === "normal") root.removeAttribute("data-font-size");
    else root.setAttribute("data-font-size", size);
    if (broadcast) store.set("tira-font-size", size === "normal" ? null : size);
    if (anchor) window.scrollBy({ top: anchor.node.getBoundingClientRect().top - anchor.top, behavior: "instant" });
    $$("[data-size]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.size === size)));
    if (broadcast && channel) channel.postMessage("size");
  }

  function initSizeMenu() {
    const menu = $("[data-size-menu]");
    if (!menu) return;
    const toggle = $("[data-size-toggle]", menu);
    const list = $(".size-list", menu);
    const items = $$("[data-size]", list);
    const open = () => {
      list.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      // preventScroll: the menu is in the fixed top bar, but a focus inside the
      // scroll padding would still make the browser scroll the page.
      (items.find((b) => b.getAttribute("aria-checked") === "true") || items[0]).focus({ preventScroll: true });
    };
    const close = (focusToggle) => {
      if (list.hidden) return;
      list.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      if (focusToggle) toggle.focus({ preventScroll: true });
    };
    toggle.addEventListener("click", () => (list.hidden ? open() : close(false)));
    items.forEach((b) => b.addEventListener("click", () => { setSize(b.dataset.size); close(true); }));
    menu.addEventListener("keydown", (e) => {
      const i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "ArrowDown" && i >= 0) { e.preventDefault(); items[(i + 1) % items.length].focus({ preventScroll: true }); }
      else if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); items[(i + items.length - 1) % items.length].focus({ preventScroll: true }); }
      else if (e.key === "Tab") close(false);
    });
    document.addEventListener("click", (e) => { if (!menu.contains(e.target)) close(false); });
    setSize(currentSize(), false);
  }

  /* ----------------------------------------------------------- 3D scenes */
  // The scenes begin a topic (viz-scenes.js), and a reader who only reviews a chapter can hide all of them with one
  // switch: a data-scenes attribute on <html>, which boot.js restores before the first paint.
  const scenesShown = () => root.getAttribute("data-scenes") !== "off";

  // A short line takes the place of a scene that was hidden with its own button, and it can bring the scenes back.
  function sceneNote(fig) {
    const line = document.createElement("p"), back = document.createElement("button");
    line.className = "scene-note";
    line.textContent = `${T.scenesHidden} `;
    back.type = "button";
    back.dataset.sceneToggle = "";
    back.textContent = T.scenesShow;
    line.append(back);
    fig.after(line);
    return line;
  }

  function setScenes(on, button = null, broadcast = true) {
    if (on === scenesShown()) return;
    const fig = button && button.closest("figure"), note = button && button.closest(".scene-note");
    // What stays in its place in the window: the switch at the top of a chapter, the place of the scene whose button it
    // was, or otherwise the text that we're reading.
    let anchor;
    if (fig) {
      const bar = root.classList.contains("zen") ? 0 : $("#topbar").getBoundingClientRect().bottom;
      anchor = { node: sceneNote(fig), top: Math.max(fig.getBoundingClientRect().top, bar + 24) };
    } else if (note) anchor = { node: note.previousElementSibling, top: note.getBoundingClientRect().top };
    else anchor = button ? { node: button, top: button.getBoundingClientRect().top } : readingAnchor();
    if (on) root.removeAttribute("data-scenes"); else root.setAttribute("data-scenes", "off");
    if (on) $$(".scene-note").forEach((n) => n.remove());
    if (anchor) window.scrollBy({ top: anchor.node.getBoundingClientRect().top - anchor.top, behavior: "instant" });
    if (fig) $("button", anchor.node).focus({ preventScroll: true });
    if (note) anchor.node.focus({ preventScroll: true });
    if (broadcast) store.set("tira-scenes", on ? null : "off");
    showSceneSwitch();
    if (broadcast && channel) channel.postMessage("scenes");
  }

  const showSceneSwitch = () => $$('[role="switch"][data-scene-toggle]').forEach((b) => b.setAttribute("aria-checked", String(scenesShown())));

  function initScenes() {
    showSceneSwitch();
    document.addEventListener("click", (e) => {
      const button = e.target.closest("[data-scene-toggle]");
      if (button) setScenes(!scenesShown(), button);
    });
  }

  if (channel) {
    channel.onmessage = (event) => {
      if (event.data === "scenes") setScenes(store.get("tira-scenes") !== "off", null, false);
      if (event.data === "theme") applyTheme();
      if (event.data === "zen") setZen(store.get("tira-zen") === "1", false);
      if (event.data === "size") setSize(store.get("tira-font-size") || "normal", false);
      if (event.data === "code") { root.dataset.code = store.get("tira-code") === "python" ? "python" : "cpp"; showCodeLang(); }
    };
  }

  /* ------------------------------------------------------------- Sidebar */
  // On a wide screen, the sidebar is a scroll area. Show the current chapter
  // in it, and do not move the page.
  function revealCurrentChapter() {
    const inner = $(".sidebar-inner");
    const current = $(".sidebar .nav-chapter.is-current");
    if (!inner || !current || inner.scrollHeight <= inner.clientHeight) return;
    const top = current.getBoundingClientRect().top - inner.getBoundingClientRect().top + inner.scrollTop;
    if (top < inner.scrollTop || top > inner.scrollTop + inner.clientHeight - current.offsetHeight)
      inner.scrollTop = Math.max(0, top - inner.clientHeight / 3);
  }

  /* -------------------------------------------------------- Mobile drawer */
  function openNav() {
    root.classList.add("nav-open");
    const scrim = $("[data-nav-close]");
    if (scrim) scrim.hidden = false;
    $$("[data-nav-toggle]").forEach((b) => {
      b.setAttribute("aria-expanded", "true");
      b.setAttribute("aria-label", T.menuClose);
    });
    const current = $(".sidebar .is-current") || $(".sidebar a");
    if (current) {
      current.scrollIntoView({ block: "center" });
      current.focus({ preventScroll: true });
    }
  }

  function closeNav(restoreFocus = false) {
    if (!root.classList.contains("nav-open")) return;
    root.classList.remove("nav-open");
    $$("[data-nav-toggle]").forEach((b) => {
      b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-label", T.menuOpen);
    });
    const scrim = $("[data-nav-close]");
    if (scrim) setTimeout(() => { if (!root.classList.contains("nav-open")) scrim.hidden = true; }, 300);
    if (restoreFocus) {
      const toggle = $("[data-nav-toggle]");
      if (toggle) toggle.focus();
    }
  }

  /* ------------------------------------------- Scroll: progress & topbar */
  let lastY = window.scrollY;
  let ticking = false;
  let proseWords = 0;
  let progressBar = null;
  let zenTime = null;

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      // Batch all DOM layout reads before writing classes or inline styles to avoid forced reflows.
      const y = window.scrollY;
      const vh = window.innerHeight;
      const docH = document.documentElement.scrollHeight;
      const zen = root.classList.contains("zen");
      const max = docH - vh;
      const p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      const spy = readSpy(y, vh, docH, zen);

      if (progressBar) progressBar.style.transform = `scaleX(${p})`;
      root.classList.toggle("scrolled", y > 80);
      if (Math.abs(y - lastY) > 6) {
        root.classList.toggle("scrolled-down", y > lastY && y > 240);
        if (y < lastY && zen) flashZenUi();
        lastY = y;
      }
      if (zenTime && proseWords) {
        const left = Math.ceil((proseWords * (1 - p)) / 180);
        zenTime.textContent = p > 0.995 ? T.readDone : T.timeLeft(Math.max(1, left));
      }
      if (spy) applySpy(spy);
    });
  }

  /* ------------------------------------------------------------- TOC & spy */
  let spyHeadings = [];
  let tocLinks = new Map();
  let navLinks = new Map();
  let indicator = null;
  let activeId = null;

  function buildToc() {
    const headings = $$(".main .prose h2[id], .main .prose h3[id]")
      .filter((h) => !h.closest(".note") && h.offsetParent !== null);
    spyHeadings = headings;
    $$(".nav-sections a[data-anchor]").forEach((a) => navLinks.set(a.dataset.anchor, a));

    const toc = $("#toc");
    if (!toc || headings.filter((h) => h.tagName === "H2").length < 2) return;
    const frag = document.createDocumentFragment();
    indicator = document.createElement("span");
    indicator.className = "toc-indicator";
    frag.appendChild(indicator);
    for (const h of headings) {
      const a = document.createElement("a");
      a.href = `#${h.id}`;
      a.className = h.tagName === "H3" ? "lvl-3" : "lvl-2";
      a.textContent = headingText(h);
      frag.appendChild(a);
      tocLinks.set(h.id, a);
    }
    toc.appendChild(frag);
    toc.parentElement.hidden = false;
  }

  function headingText(h) {
    const clone = h.cloneNode(true);
    $$(".heading-anchor, .h1-num", clone).forEach((x) => x.remove());
    return clone.textContent.trim();
  }

  function readSpy(y, vh, docH, zen) {
    if (!spyHeadings.length) return null;
    const line = (zen ? 40 : 80) + vh * 0.18;
    let current = null;
    for (const h of spyHeadings) {
      if (h.getBoundingClientRect().top <= line) current = h; else break;
    }
    if (vh + y >= docH - 4) current = spyHeadings[spyHeadings.length - 1];
    const id = current ? current.id : null;
    if (id === activeId) return null;
    const link = id && tocLinks.get(id);
    let metric = null;
    if (indicator && link) {
      const box = link.closest(".toc-inner");
      metric = {
        top: link.offsetTop,
        height: link.offsetHeight,
        box,
        scrollTop: box ? box.scrollTop : 0,
        clientHeight: box ? box.clientHeight : 0,
      };
    }
    return { id, current, metric };
  }

  function applySpy({ id, current, metric }) {
    activeId = id;
    tocLinks.forEach((a, key) => a.classList.toggle("is-active", key === id));
    if (indicator) {
      if (metric) {
        indicator.style.opacity = "1";
        indicator.style.height = `${metric.height}px`;
        indicator.style.transform = `translateY(${metric.top}px)`;
        if (metric.box && (metric.top < metric.scrollTop || metric.top > metric.scrollTop + metric.clientHeight - 60)) {
          metric.box.scrollTo({ top: metric.top - metric.clientHeight / 3, behavior: "smooth" });
        }
      } else {
        indicator.style.opacity = "0";
      }
    }

    // Sidebar sections only list h2 headings: highlight the enclosing h2.
    let h2 = current;
    if (h2 && h2.tagName === "H3") {
      const i = spyHeadings.indexOf(h2);
      for (let j = i; j >= 0; j--) if (spyHeadings[j].tagName === "H2") { h2 = spyHeadings[j]; break; }
    }
    navLinks.forEach((a, key) => a.classList.toggle("is-active", !!h2 && key === h2.id));
  }

  /* ------------------------------------------------------- Prose helpers */
  function enhanceHeadings() {
    for (const h of $$(".main .prose h2[id], .main .prose h3[id]")) {
      const a = document.createElement("a");
      a.className = "heading-anchor";
      a.href = `#${h.id}`;
      a.setAttribute("aria-label", T.anchor);
      a.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-hash"/></svg>';
      h.appendChild(a);
    }
    for (const h1 of $$(".main .prose h1")) {
      const first = h1.firstChild;
      if (first && first.nodeType === 3) {
        const m = /^(\d+)\.\s+/.exec(first.nodeValue);
        if (m) {
          const span = document.createElement("span");
          span.className = "h1-num";
          span.textContent = `${m[1]}.`;
          first.nodeValue = first.nodeValue.slice(m[0].length);
          h1.insertBefore(span, first);
        }
      }
    }
  }

  const LANG_LABELS = {
    python: "python", py: "python", console: T.terminal, plaintext: T.output, text: T.output,
    cpp: "c++", "c++": "c++", js: "javascript", javascript: "javascript", java: "java",
  };

  /* ------------------------------------------- C++ or Python (Parts I and II)
     A button with data-code-lang chooses the language for the whole site. The button stays where it is on the
     screen, although all the blocks above it change their heights. */
  function showCodeLang() {
    const lang = root.dataset.code;
    $$("[data-code-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.codeLang === lang)));
    document.dispatchEvent(new CustomEvent("tira:code", { detail: { lang } }));
  }

  function setCodeLang(lang, near) {
    if (root.dataset.code === lang) return;
    const top = near && near.getBoundingClientRect().top;
    root.dataset.code = lang;
    store.set("tira-code", lang === "python" ? lang : null);
    showCodeLang();
    if (near) window.scrollBy({ top: near.getBoundingClientRect().top - top, behavior: "instant" });
    if (channel) channel.postMessage("code");
  }

  function initCodeLang() {
    showCodeLang();
    document.addEventListener("click", (e) => {
      const button = e.target.closest("[data-code-lang]");
      if (button) setCodeLang(button.dataset.codeLang, button);
    });
  }

  function codeSwitch() {
    const group = document.createElement("span");
    group.className = "code-switch";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", T.codeSwitch);
    for (const [lang, name] of [["cpp", "C++"], ["python", "Python"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.codeLang = lang;
      b.textContent = name;
      b.setAttribute("aria-pressed", String(root.dataset.code === lang));
      group.appendChild(b);
    }
    return group;
  }

  function enhanceCode() {
    const blocks = $$(".main .prose div.highlighter-rouge, .main .prose figure.highlight")
      .filter((b) => !b.closest(".code-block"));
    for (const block of blocks) {
      if (block.closest(".code-block")) continue;   // the Python half of a pair
      const other = block.matches(".is-two .language-cpp") && block.nextElementSibling;
      const python = other && other.matches(".language-python") ? other : null;
      let lang = "";
      const cls = Array.from(block.classList).find((c) => c.startsWith("language-"));
      if (cls) lang = cls.slice(9);
      else {
        const code = $("code[data-lang]", block);
        if (code) lang = code.dataset.lang;
      }
      lang = lang.split("?")[0];
      const terminal = lang === "console" || lang === "plaintext" || lang === "text";

      const wrap = document.createElement("div");
      wrap.className = `code-block${terminal ? " is-terminal" : ""}${python ? " is-pair" : ""}`;
      for (const only of ["in-cpp", "in-py"]) if (block.classList.contains(only)) wrap.classList.add(only);
      const head = document.createElement("div");
      head.className = "code-head";

      const titleEl = block.previousElementSibling;
      if (terminal) head.insertAdjacentHTML("beforeend", '<span class="term-dots" aria-hidden="true"><i></i><i></i><i></i></span>');
      if (titleEl && titleEl.matches("p.code-title")) {
        const t = document.createElement("span");
        t.className = "code-title";
        t.textContent = titleEl.textContent.trim();
        head.appendChild(t);
        titleEl.remove();
      }
      if (python) head.appendChild(codeSwitch());
      else if (lang) {
        const l = document.createElement("span");
        l.className = "code-lang";
        l.textContent = LANG_LABELS[lang] || lang;
        head.appendChild(l);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-copy"/></svg><span>${T.copy}</span>`;
      btn.setAttribute("aria-label", T.copyAria);
      btn.addEventListener("click", () => copyCode(python && root.dataset.code === "python" ? python : block, btn));
      head.appendChild(btn);

      block.parentNode.insertBefore(wrap, block);
      wrap.appendChild(head);
      wrap.appendChild(block);
      if (python) wrap.appendChild(python);
    }
  }

  async function copyCode(block, btn) {
    const codeCell = $(".rouge-table .code pre", block) || $("pre", block);
    const text = codeCell ? codeCell.innerText.replace(/\n$/, "") : "";
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      ta.remove();
    }
    const label = $("span", btn);
    btn.classList.toggle("is-copied", ok);
    btn.querySelector("use").setAttribute("href", ok ? "#i-check" : "#i-copy");
    label.textContent = ok ? T.copied : T.copyFailed;
    setTimeout(() => {
      btn.classList.remove("is-copied");
      btn.querySelector("use").setAttribute("href", "#i-copy");
      label.textContent = T.copy;
    }, 1800);
  }

  function wrapTables() {
    for (const table of $$(".main .prose table")) {
      if (table.classList.contains("rouge-table") || table.closest(".table-wrap, .rouge-table, .viz")) continue;
      const wrap = document.createElement("div");
      wrap.className = "table-wrap";
      for (const only of ["in-cpp", "in-py"]) if (table.classList.contains(only)) { wrap.classList.add(only); table.classList.remove(only); }
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    }
  }

  /* ---------------------------------------------------------------- Tasks */
  // A graded task ("Task 3: Range scan (1 point)") is a note title and a note.
  // The title becomes a button with an arrow that opens and closes the note,
  // and the tasks start closed. Other notes stay open: a "Tehtävä" of Parts
  // I–II states the problem that the text then solves, and an "Exercise" is a
  // question that the text builds on. hidden="until-found" lets the find of
  // the browser open a task that has the words; other browsers treat it as hidden.
  const TASK = /^Task\s+\d+\s*:/;
  const POINTS = /\s*\((\d+(?:\.\d+)?\s+points?)\)\s*$/;

  function setTask(title, open) {
    title.classList.toggle("is-closed", !open);
    $(".task-toggle", title).setAttribute("aria-expanded", String(open));
    if (open) title.nextElementSibling.removeAttribute("hidden");
    else title.nextElementSibling.setAttribute("hidden", "until-found");
  }

  function initTasks() {
    $$(".main .prose p.note-title").forEach((title, i) => {
      const note = title.nextElementSibling;
      if (!note || !note.matches("div.note") || !TASK.test(title.textContent.trim())) return;
      if (!note.id) note.id = `task-body-${i + 1}`;
      const name = document.createElement("span");
      name.className = "task-name";
      name.append(...title.childNodes);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "task-toggle";
      btn.setAttribute("aria-controls", note.id);
      btn.append(name);
      // "(1 point)" at the end of the title becomes a pill, as in intro-to-ai.
      const last = name.lastChild;
      const m = last && last.nodeType === 3 ? POINTS.exec(last.nodeValue) : null;
      if (m) {
        last.nodeValue = last.nodeValue.slice(0, m.index);
        const pill = document.createElement("span");
        pill.className = "task-points";
        pill.textContent = m[1];
        btn.append(pill);
      }
      btn.insertAdjacentHTML("beforeend", '<svg class="icon task-arrow" aria-hidden="true"><use href="#i-chevron"/></svg>');
      title.append(btn);
      title.classList.add("is-task");
      note.classList.add("task-body");
      // The whole title opens and closes the task; the button is for the keyboard.
      title.addEventListener("click", () => setTask(title, title.classList.contains("is-closed")));
      note.addEventListener("beforematch", () => setTask(title, true));
      setTask(title, false);
    });
    // A link to a place in a closed task opens the task.
    const openTarget = () => {
      let id = "";
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ""; }
      const target = id && document.getElementById(id);
      const note = target && target.closest(".note.task-body");
      if (!note || !note.previousElementSibling.classList.contains("is-closed")) return;
      setTask(note.previousElementSibling, true);
      requestAnimationFrame(() => target.scrollIntoView());
    };
    openTarget();
    window.addEventListener("hashchange", openTarget);
    // Printed pages show every task.
    let printed = [];
    window.addEventListener("beforeprint", () => {
      printed = $$(".main .prose p.note-title.is-task.is-closed");
      printed.forEach((t) => setTask(t, true));
    });
    window.addEventListener("afterprint", () => { printed.forEach((t) => setTask(t, false)); printed = []; });
  }

  /* ------------------------------------------------ Figures in zen mode */
  // Zen mode folds the interactive figures away: a thin line with an arrow
  // takes the place of each one (CSS), and the arrow opens it. Outside zen
  // mode the line is not shown and every figure is open.
  function initFigureFolds() {
    $$(".main .prose figure.viz").forEach((fig, i) => {
      if (!fig.id) fig.id = `viz-figure-${i + 1}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "viz-fold";
      btn.setAttribute("aria-controls", fig.id);
      btn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-chevron"/></svg>';
      const set = (open) => {
        fig.classList.toggle("is-open", open);
        btn.setAttribute("aria-expanded", String(open));
        btn.setAttribute("aria-label", open ? T.hideFigure : T.showFigure);
        btn.title = open ? T.hideFigure : T.showFigure;
      };
      btn.addEventListener("click", () => set(!fig.classList.contains("is-open")));
      set(false);
      fig.before(btn);
    });
  }

  function renderMath() {
    if (typeof window.renderMathInElement !== "function") return;
    const main = $("#main");
    if (!main) return;
    window.renderMathInElement(main, {
      delimiters: [
        { left: "\\[", right: "\\]", display: true },
        { left: "\\(", right: "\\)", display: false },
      ],
      throwOnError: false,
      ignoredClasses: ["viz"],
    });
  }

  // Two places where a line shouldn't end: between a number and its unit
  // ("1.2 ms"), which get a no-break space, and between a short formula and the
  // comma after it, which is moved into the element of the formula.
  const UNIT = /(\d) (?=(?:%|[µmn]?s|[KMGT]B(?:\/s)?|[kMG]Hz|bits?|bytes?)(?![\p{L}\p{N}]))/gu;

  function joinWords() {
    for (const prose of $$(".main .prose")) {
      const walk = document.createTreeWalker(prose, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return node.matches("pre, code, .katex, .viz, script, style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      });
      while (walk.nextNode()) {
        const node = walk.currentNode, before = node.previousSibling;
        let text = node.data.replace(UNIT, "$1\u00a0");
        // A provisional number has a mark in a comment behind it, and then its unit is in a text node of its own.
        if (before?.nodeType === Node.COMMENT_NODE && /\d$/.test(before.previousSibling?.data ?? "")) text = `0${text}`.replace(UNIT, "$1\u00a0").slice(1);
        const formula = before instanceof Element && $(":scope > .katex", before);
        const tail = formula && $$(".katex-base", formula).length < 3 && /^(?:-|[^\s-]+)/.exec(text);
        if (tail) {
          before.className = "is-joined";
          before.append(tail[0]);
          text = text.slice(tail[0].length);
        }
        if (text !== node.data) node.data = text;
      }
    }
  }

  /* -------------------------------------------------------------- Search */
  const search = {
    dialog: null,
    input: null,
    list: null,
    count: null,
    docs: null,
    loading: null,
    results: [],
    selected: -1,
  };

  const norm = (s) => {
    let out = "";
    for (const ch of s) {
      const d = ch.normalize("NFD")[0] || ch;
      out += d.toLowerCase()[0] || d;
    }
    return out;
  };
  const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function loadIndex() {
    if (search.loading) return search.loading;
    const url = search.dialog.dataset.index;
    search.loading = fetch(url, { credentials: "same-origin" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((docs) => {
        // The index has the pages of both languages. The search looks at the pages in the language of this one.
        search.docs = docs.filter((d) => !d.l || d.l === root.lang).map((d) => {
          const text = (d.c || "").replace(/\s+/g, " ").trim();
          const sections = Array.isArray(d.s) ? d.s.map((s) => (typeof s === "string" ? s : s.title || "")) : [];
          return { ...d, text, ntext: norm(text), ntitle: norm(d.t || ""), sections, nsections: sections.map(norm) };
        });
      })
      .catch(() => { search.docs = []; });
    return search.loading;
  }

  function openSearch() {
    if (!search.dialog) return;
    closeNav();
    if (!search.dialog.open) search.dialog.showModal();
    search.input.focus();
    search.input.select();
    loadIndex().then(runSearch);
  }

  function closeSearch() {
    if (search.dialog && search.dialog.open) search.dialog.close();
  }

  function slugify(s) {
    return s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-");
  }

  function runSearch() {
    const q = search.input.value.trim();
    const terms = norm(q).split(/\s+/).filter((t) => t.length > 1 || /\d/.test(t));
    search.results = [];
    search.selected = -1;
    if (!terms.length || !search.docs) {
      search.list.innerHTML = q && !search.docs ? `<li class="search-empty">${T.loading}</li>` : "";
      search.count.textContent = "";
      return;
    }
    for (const d of search.docs) {
      let score = 0;
      let firstHit = -1;
      let sectionHit = null;
      let ok = true;
      for (const t of terms) {
        const inTitle = d.ntitle.includes(t);
        const si = d.nsections.findIndex((s) => s.includes(t));
        const ci = d.ntext.indexOf(t);
        if (!inTitle && si < 0 && ci < 0) { ok = false; break; }
        if (inTitle) score += d.ntitle.startsWith(t) ? 40 : 25;
        if (si >= 0) { score += 14; if (!sectionHit) sectionHit = d.sections[si]; }
        if (ci >= 0) {
          let n = 0;
          for (let i = ci; i >= 0 && n < 12; i = d.ntext.indexOf(t, i + t.length)) n++;
          score += 2 + Math.min(n, 12);
          if (firstHit < 0 || ci < firstHit) firstHit = ci;
        }
      }
      if (!ok) continue;
      if (d.k) score += 3;
      search.results.push({ d, score, firstHit, sectionHit });
    }
    search.results.sort((a, b) => b.score - a.score);
    search.results = search.results.slice(0, 14);

    if (!search.results.length) {
      search.list.innerHTML = `<li class="search-empty">${T.noResults} <strong>${escapeHtml(q)}</strong></li>`;
      search.count.textContent = "";
      return;
    }
    const highlight = (text) => {
      const ntext = norm(text);
      const marks = [];
      for (const t of terms) {
        for (let i = ntext.indexOf(t); i >= 0; i = ntext.indexOf(t, i + t.length)) marks.push([i, i + t.length]);
      }
      marks.sort((a, b) => a[0] - b[0]);
      let out = "";
      let pos = 0;
      for (const [s, e] of marks) {
        if (s < pos) continue;
        out += escapeHtml(text.slice(pos, s)) + "<mark>" + escapeHtml(text.slice(s, e)) + "</mark>";
        pos = e;
      }
      return out + escapeHtml(text.slice(pos));
    };

    search.list.innerHTML = search.results.map((r, i) => {
      const { d } = r;
      let snippet = "";
      let href = d.u;
      if (r.firstHit >= 0) {
        const start = Math.max(0, r.firstHit - 60);
        const end = Math.min(d.text.length, r.firstHit + 110);
        snippet = (start > 0 ? "…" : "") + d.text.slice(start, end) + (end < d.text.length ? "…" : "");
        const exact = d.text.slice(r.firstHit, r.firstHit + terms[0].length);
        if (exact.trim()) href += `#:~:text=${encodeURIComponent(exact)}`;
      }
      if (r.sectionHit) href = `${d.u}#${slugify(r.sectionHit)}`;
      const kind = d.k ? T.chapter : T.page;
      const sub = r.sectionHit ? ` <span class="sr-kind">› ${escapeHtml(r.sectionHit)}</span>` : "";
      return `<li class="search-result" role="option" id="sr-${i}" aria-selected="false">
        <a href="${escapeHtml(href)}"><span class="sr-title">${highlight(d.t)}<span class="sr-kind">${kind}</span>${sub}</span>
        ${snippet ? `<span class="sr-snippet">${highlight(snippet)}</span>` : ""}</a></li>`;
    }).join("");
    search.count.textContent = T.results(search.results.length);
    select(0);
  }

  function select(i) {
    const items = $$(".search-result", search.list);
    if (!items.length) return;
    search.selected = (i + items.length) % items.length;
    items.forEach((li, j) => li.setAttribute("aria-selected", String(j === search.selected)));
    const cur = items[search.selected];
    search.input.setAttribute("aria-activedescendant", cur.id);
    cur.scrollIntoView({ block: "nearest" });
  }

  function initSearch() {
    search.dialog = $("#search");
    if (!search.dialog || typeof search.dialog.showModal !== "function") {
      $$("[data-open-search]").forEach((b) => { b.hidden = true; });
      return;
    }
    search.input = $("#search-input");
    search.list = $("#search-results");
    search.count = $("#search-count");
    let timer = 0;
    search.input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(runSearch, 60);
    });
    search.input.addEventListener("keydown", (e) => {
      // Escape closes the dialog at once (a search input would otherwise only clear its text).
      if (e.key === "Escape") { e.preventDefault(); closeSearch(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); select(search.selected + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); select(search.selected - 1); }
      else if (e.key === "Enter") {
        const cur = $$(".search-result a", search.list)[search.selected];
        if (cur) { e.preventDefault(); closeSearch(); window.location.href = cur.href; }
      }
    });
    search.list.addEventListener("mousemove", (e) => {
      const li = e.target.closest(".search-result");
      if (li) {
        const i = $$(".search-result", search.list).indexOf(li);
        if (i !== search.selected) select(i);
      }
    });
    search.list.addEventListener("click", (e) => { if (e.target.closest("a")) closeSearch(); });
    search.dialog.addEventListener("click", (e) => { if (e.target === search.dialog) closeSearch(); });
    $$("[data-close-search]").forEach((b) => b.addEventListener("click", closeSearch));
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    $$("[data-kbd-mod]").forEach((k) => { k.textContent = mac ? "⌘ K" : "Ctrl K"; });
  }

  /* ------------------------------------------------------------- Wiring */
  /* ---------- A field that filters a list (the glossary) ---------- */
  function initFilter() {
    const plain = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");     // "jarjestaminen" finds "järjestäminen", too
    document.querySelectorAll("input[data-filter]").forEach((input) => {
      const list = document.querySelector(input.dataset.filter), out = input.parentNode.querySelector("[aria-live]");
      if (!list) return;
      const none = list.nextElementSibling, items = [...list.children].map((el) => [el, plain(el.textContent), plain(el.querySelector("dt").textContent)]);
      const all = out.textContent;
      input.addEventListener("input", () => {
        const words = plain(input.value).split(/\s+/).filter(Boolean);
        // If a word of the list itself fits, the explanations aren't searched: "tree" then gives the trees, and not every text with a tree in it.
        const inName = items.some(([, , name]) => words.every((w) => name.includes(w)));
        let n = 0;
        for (const [el, text, name] of items) { const on = words.every((w) => (inName ? name : text).includes(w)); el.hidden = !on; if (on) n++; }
        out.textContent = words.length ? input.dataset.count.replace("%n", n) : all;
        if (none && none.matches(".glossary-none")) none.hidden = n > 0;
      });
      input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { input.value = ""; input.dispatchEvent(new Event("input")); e.stopPropagation(); } });
    });
  }

  function init() {
    $$("[data-theme-toggle]").forEach((b) => b.addEventListener("click", toggleTheme));
    $$("[data-zen-toggle]").forEach((b) => {
      b.setAttribute("aria-pressed", String(root.classList.contains("zen")));
      b.addEventListener("click", () => setZen(!root.classList.contains("zen")));
    });
    $$("[data-nav-toggle]").forEach((b) => b.addEventListener("click", () => {
      if (root.classList.contains("nav-open")) closeNav(true); else openNav();
    }));
    $$("[data-nav-close]").forEach((b) => b.addEventListener("click", () => closeNav(true)));
    $$(".sidebar a").forEach((a) => a.addEventListener("click", () => closeNav()));
    $$("[data-open-search]").forEach((b) => b.addEventListener("click", openSearch));
    initSizeMenu();
    revealCurrentChapter();

    renderMath();
    joinWords();
    enhanceHeadings();
    enhanceCode();
    initCodeLang();
    wrapTables();
    initTasks();
    initFigureFolds();
    initScenes();
    buildToc();
    initFilter();
    initSearch();
    progressBar = $("#read-progress-bar");
    zenTime = $("#zen-time");

    const prose = $$(".main .prose");
    proseWords = prose.reduce((n, p) => n + (p.textContent.match(/\S+/g) || []).length, 0);

    document.addEventListener("keydown", (e) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        if (search.dialog && search.dialog.open) closeSearch(); else openSearch();
        return;
      }
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(document.activeElement)) return;
      if (e.key === "/") { e.preventDefault(); openSearch(); }
      else if (e.key === "z" || e.key === "Z") setZen(!root.classList.contains("zen"));
      else if (e.key === "Escape") {
        if (root.classList.contains("nav-open")) closeNav(true);
        else if (root.classList.contains("zen") && !(search.dialog && search.dialog.open)) setZen(false);
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (root.classList.contains("zen") && e.clientY < 70) flashZenUi();
    }, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", () => { activeId = undefined; onScroll(); });
    window.addEventListener("load", () => { activeId = undefined; onScroll(); });
    onScroll();
  }

  // Deferred scripts (KaTeX) run after this one but before DOMContentLoaded.
  if (document.readyState === "complete") init();
  else document.addEventListener("DOMContentLoaded", init, { once: true });
})();
