/* The map of the chapters on the front page: a row for each part, a cell for each chapter, and a line from a chapter to
   each later one that uses it. The data are in the page (_includes/course-map.html). The chapters that a chapter needs,
   directly or through others, are a search in this graph. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V || !V.kit) return;
  const { register, frame, h } = V, { Board, tools } = V.kit;

  register("course-map", (fig) => {
    const PARTS = JSON.parse(document.getElementById("course-map-data").textContent), WEEKS = PARTS.flatMap((p) => p.weeks), ALL = new Map(WEEKS.map((w) => [w.n, w]));
    const TONES = PARTS.length > 3 ? ["is-c2", "is-c3", "is-c5", "is-c1", "is-c0", "is-c6"] : ["is-c5", "is-c1", "is-c0"], TOOLS = 17;      // almost all chapters use week 17
    const slim = fig.clientWidth < 600, rows = PARTS.length;
    // A wide map has the names of the chapters, and the names of the parts at the left. A narrow map only has the numbers,
    // and the names of the parts are in a list above it, because the lines need the space between the rows.
    const L = slim ? { W: 400, left: 0, step: 50.4, w: 43, tall: 36, row: rows > 3 ? 72 : 92, top: 44 } : { W: 880, left: 134, step: 93.6, w: 85, tall: 46, row: rows > 3 ? 74 : 104, top: 46 };
    const H = L.top + L.tall + (rows - 1) * L.row + (slim ? 6 : 12);
    const ui = frame(fig, { title: "Which chapters does a chapter need?" });
    const board = new Board(ui, L.W, H, { grow: 1.12 }), T = tools(ui);
    if (slim) ui.stage.before(h("div", { class: "bd-legend" }, ...PARTS.map((p, r) => h("span", { class: TONES[r % TONES.length] }, h("i"), `${p.name}: ${p.about}`))));
    const at = new Map();
    PARTS.forEach((p, r) => p.weeks.forEach((w, i) => at.set(w.n, { x: L.left + L.w / 2 + 1 + i * L.step, y: L.top + L.tall / 2 + r * L.row, r, tone: TONES[r % TONES.length] })));

    const needs = (n) => Object.keys(ALL.get(n).needs || {}).map(Number).filter((k) => ALL.has(k));
    const LINKS = WEEKS.flatMap((w) => needs(w.n).map((k) => [k, w.n]));
    const users = (n) => (n === TOOLS ? WEEKS.filter((w) => w.n > TOOLS).map((w) => w.n) : LINKS.filter(([a]) => a === n).map(([, b]) => b));

    // A line leaves a cell at its lower edge and comes to the next row from above. Two cells of one row have an arc over the row.
    function line(a, b, more) {
      const p = at.get(a), q = at.get(b), up = L.tall / 2;
      if (p.r === q.r) {
        const far = Math.abs(q.x - p.x) / L.step, x1 = p.x + L.w * 0.18, x2 = q.x - L.w * 0.18;
        return { t: "line", x: x1, y: p.y - up, x2, y2: q.y - up, q: [(x1 + x2) / 2, p.y - up - Math.min(L.row - L.tall - 4, 10 + 13 * far) * 1.6], ...more };
      }
      return { t: "line", x: p.x, y: p.y + up, x2: q.x, y2: q.y - up, q: [q.x + (p.x - q.x) * 0.25, p.y + up + (q.y - p.y - L.tall) * 0.25], ...more };
    }

    let chosen = null;
    function draw(instant) {
      const list = [], direct = new Set(chosen ? needs(chosen) : []), later = new Set(chosen ? users(chosen) : []), through = [];
      // What the needed chapters need: a search backwards, from line to line.
      const seen = new Set(direct);
      for (const queue = [...direct]; queue.length;) { const n = queue.shift(); for (const k of needs(n)) { through.push([k, n]); if (!seen.has(k)) { seen.add(k); queue.push(k); } } }
      const far = new Set([...seen].filter((k) => !direct.has(k)));
      for (const [a, b] of LINKS) list.push(line(a, b, { k: `l${a}-${b}`, c: `${at.get(a).tone} is-hair`, o: chosen ? 0.12 : 0.75 }));
      if (chosen) {
        for (const [a, b] of through) list.push(line(a, b, { k: `t${a}-${b}`, c: at.get(a).tone, o: 0.7, g: 0.3 }));
        later.forEach((b) => list.push(line(chosen, b, { k: `u${chosen}-${b}`, c: `${at.get(chosen).tone} is-dash`, o: 0.75, g: 0.3 })));
        direct.forEach((a) => list.push(line(a, chosen, { k: `n${a}-${chosen}`, c: `${at.get(a).tone} is-bold`, start: [at.get(a).x, at.get(a).y], time: 0.5, ease: "out" })));
      }
      if (!slim) PARTS.forEach((p, r) => {
        const y = L.top + L.tall / 2 + r * L.row;
        list.push({ k: `p${r}`, t: "text", x: 0, y: y - 9, s: p.name, a: "start" });
        const words = p.about.split(" "), cut = p.about.length > 17 ? words.length - 1 : words.length;
        list.push({ k: `q${r}`, t: "text", x: 0, y: y + 9, s: words.slice(0, cut).join(" "), a: "start", c: "is-strong", f: 13 });
        if (cut < words.length) list.push({ k: `r${r}`, t: "text", x: 0, y: y + 25, s: words.slice(cut).join(" "), a: "start", c: "is-strong", f: 13 });
      });
      for (const w of WEEKS) {
        const p = at.get(w.n), now = w.n === chosen, near = now || direct.has(w.n), dim = chosen && !near && !far.has(w.n) && !later.has(w.n), ink = ` is-on-fill${/c0|c2|c3/.test(p.tone) ? " is-darker" : ""}`;
        list.push({ k: `w${w.n}`, t: "cell", x: p.x, y: p.y, w: L.w, h: L.tall, r: 9, c: `is-pick ${p.tone}${now ? " is-f" : near ? " is-thick" : ""}`, o: dim ? 0.4 : 1, z: now ? 3 : 0, s: slim ? w.n : "", say: `week ${w.n}, ${w.title}` });
        if (slim) continue;
        list.push({ k: `a${w.n}`, t: "text", x: p.x, y: p.y - 10, s: w.n, c: `is-num${now ? ink : ""}`, o: dim ? 0.45 : 1, z: now ? 3 : 0 });
        list.push({ k: `b${w.n}`, t: "text", x: p.x, y: p.y + 10, s: w.short, c: now ? ink.trim() : "", f: 11.5, o: dim ? 0.45 : 1, z: now ? 3 : 0 });
      }
      board.draw(list, instant);
    }

    const safeUrl = (u) => {
      if (typeof u !== "string" || !/^\/(?!\/)[A-Za-z0-9/._-]*$/.test(u)) return "#";
      return new URL(u, location.origin).pathname;
    };
    const and = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
    const link = h("a", { class: "viz-btn is-text", href: safeUrl(WEEKS[0].url), text: "" });
    T.box.append(link);
    const back = T.button("Show all lines", () => choose(null));
    function choose(n) {
      chosen = n;
      const w = n && ALL.get(n), list = n ? needs(n) : [], later = n ? users(n) : [];
      link.style.display = back.style.display = w ? "" : "none";
      if (!w) ui.setCaption("Each line goes from a chapter to a later one that uses it. Choose a chapter, and the map shows what it needs.");
      else {
        link.setAttribute("href", safeUrl(w.url)); link.textContent = `Open week ${n}`;
        const uses = list.map((k) => `${w.needs[k]} of week ${k}`);
        const all = uses.length > 1 && uses.some((u) => / and /.test(u)) ? `${uses.slice(0, -1).join(", ")}, and ${uses[uses.length - 1]}` : and(uses);
        const first = n === TOOLS ? `**Week ${n}** introduces the tools, and it shows how a CPU works.${all ? ` It uses ${all}.` : ""}` : all ? `**Week ${n}** uses ${all}.` : `**Week ${n}** ${n > TOOLS ? "only needs the tools and the model of the CPU from week 17" : "doesn't need an earlier chapter"}.`;
        ui.setCaption(`${first}${n === TOOLS ? " Almost all later chapters use this." : later.length ? ` ${later.length > 1 ? "Weeks" : "Week"} ${and(later)} ${later.length > 1 ? "use" : "uses"} it later.` : ""}`);
      }
      draw(false);
    }
    board.pick((k) => { const n = +k.slice(1); if (k[0] === "w") choose(n === chosen ? null : n); });
    choose(null);
  });
})();
