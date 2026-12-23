/* Figures of heaps. The search trees are in viz-balance.js. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Scene, Player, frame } = V;

  /* ============================================================== Heaps */
  const HEAP0 = [1, 3, 5, 4, 5, 8, 9, 7, 8, 5];
  function heapScene(ui, n) {
    const W = 470;
    const sc = new Scene(ui.stage, { w: W, h: 345, r: 17 });
    const slot = (i) => {
      const lvl = Math.floor(Math.log2(i + 1));
      const first = 2 ** lvl - 1;
      return [W * ((i - first) + 0.5) / 2 ** lvl, 32 + lvl * 64];
    };
    const cell = (i, n2) => { const cw = 38; const x0 = (W - n2 * cw) / 2 + cw / 2; return [x0 + i * cw, 300]; };
    return { sc, slot, cell, W, n };
  }
  // elements: [{id, v}] in array order
  function heapState(H, els, o = {}) {
    const nodes = [];
    const marks = [];
    const n = els.length;
    for (let i = 1; i < n; i++) {
      const [x1, y1] = H.slot(Math.floor((i - 1) / 2));
      const [x2, y2] = H.slot(i);
      marks.push({ id: `l${i}`, type: "line", x1, y1, x2, y2, cls: (o.lineCls && o.lineCls[i]) || "", under: true });
    }
    const slotsN = Math.max(n, o.cells || n);
    for (let i = 0; i < slotsN; i++) {
      const [cx] = H.cell(i, slotsN);
      marks.push({ id: `ix${i}`, type: "text", x: cx, y: 327, text: String(i), cls: "faint mono" });
      marks.push({ id: `bx${i}`, type: "rect", x: cx - 17, y: 283, w: 34, h: 34, rx: 7, cls: "soft" });
    }
    els.forEach((e, i) => {
      const [x, y] = H.slot(i);
      const cls = (o.cls && o.cls[i]) || "";
      nodes.push({ id: e.id, x, y, label: e.v, cls, pop: o.pop === i ? e.id : undefined });
      const [cx, cy] = H.cell(i, slotsN);
      nodes.push({ id: `c${e.id}`, x: cx, y: cy, label: e.v, shape: "rect", w: 34, h: 34, rx: 7, cls: `${cls} is-mono` });
    });
    marks.push({ id: "arr", type: "text", x: 12, y: 270, text: "lista", cls: "faint", anchor: "start" });
    return { nodes, edges: [], marks: marks.concat(o.marks || []) };
  }
  register("heap", (fig, { mode }) => {
    const m = mode || "structure";
    const ui = frame(fig, { title: m === "structure" ? "Minimikeko puuna ja listana" : m === "push" ? "Alkion lisääminen kekoon" : "Pienimmän alkion poistaminen" });
    const H = heapScene(ui, HEAP0.length);
    let els = HEAP0.map((v, i) => ({ id: `e${i}`, v }));
    if (m === "structure") {
      const show = (k) => {
        const cls = {};
        const lineCls = {};
        if (k != null) {
          cls[k] = "cur";
          const l = 2 * k + 1;
          const r = 2 * k + 2;
          const p = Math.floor((k - 1) / 2);
          if (l < els.length) { cls[l] = "act"; lineCls[l] = "cur"; }
          if (r < els.length) { cls[r] = "act"; lineCls[r] = "cur"; }
          if (k > 0) { cls[p] = "done"; lineCls[k] = "done"; }
          const parts = [];
          parts.push(`Alkio ${els[k].v} on kohdassa ${k}.`);
          if (l < els.length) parts.push(`Sen vasen lapsi on kohdassa 2·${k}+1 = ${l}${r < els.length ? ` ja oikea lapsi kohdassa 2·${k}+2 = ${r}` : ""}.`);
          else parts.push("Sillä ei ole lapsia.");
          if (k > 0) parts.push(`Vanhempi on kohdassa ⌊(${k}−1)/2⌋ = ${p}.`);
          ui.setCaption(parts.join(" ") + " Klikkaa muita solmuja tai listan kohtia.");
        } else ui.setCaption("Keko listana [1, 3, 5, 4, 5, 8, 9, 7, 8, 5]: taso kerrallaan ylhäältä alas. Klikkaa solmua tai listan kohtaa.");
        const st = heapState(H, els, { cls, lineCls });
        st.nodes.forEach((nd) => { nd.click = true; });
        H.sc.set(st);
      };
      H.sc.onNodeClick = (id) => { const i = els.findIndex((e) => e.id === id || `c${e.id}` === id); show(i); };
      show(1);
      return;
    }
    const frames = [];
    const snap = (cap, o = {}) => frames.push({ st: heapState(H, els.slice(), o), cap });
    if (m === "push") {
      snap("Lisätään kekoon alkio 2.", { cells: 11 });
      els.push({ id: "new", v: 2 });
      let i = els.length - 1;
      snap("Uusi alkio lisätään keon pohjalle eli listan loppuun kohtaan 10.", { cls: { [i]: "cur" }, pop: i });
      while (i > 0) {
        const p = Math.floor((i - 1) / 2);
        if (els[p].v <= els[i].v) { snap(`Vanhempi ${els[p].v} ≤ ${els[i].v}, joten alkio on oikealla paikalla.`, { cls: { [i]: "okf", [p]: "done" }, lineCls: { [i]: "done" } }); break; }
        snap(`Vanhempi ${els[p].v} (kohta ${p}) on suurempi kuin ${els[i].v}, joten alkiot vaihdetaan.`, { cls: { [i]: "cur", [p]: "act" }, lineCls: { [i]: "cur" } });
        [els[p], els[i]] = [els[i], els[p]];
        snap(`Alkio ${els[p].v} nousi kohtaan ${p}.`, { cls: { [p]: "cur" } });
        i = p;
      }
      snap(`Valmis: keko listana on [${els.map((e) => e.v).join(", ")}].`);
    } else {
      snap("Poistetaan keon pienin alkio, joka on juuressa.", { cls: { 0: "cur" } });
      const last = els.pop();
      const removed = els[0];
      els[0] = last;
      snap(`Pienin alkio ${removed.v} poistetaan ja sen tilalle siirretään keon viimeinen alkio ${last.v}.`, { cls: { 0: "cur" }, cells: 10 });
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let c = l;
        if (l >= els.length) break;
        if (r < els.length && els[r].v < els[l].v) c = r;
        if (els[c].v >= els[i].v) { snap(`Lapset ${l < els.length ? els[l].v : ""}${r < els.length ? ` ja ${els[r].v}` : ""} eivät ole pienempiä kuin ${els[i].v}, joten alkio on oikealla paikalla.`, { cls: { [i]: "okf" } }); i = -1; break; }
        snap(`Pienempi lapsi ${els[c].v} (kohta ${c}) on pienempi kuin ${els[i].v}, joten alkiot vaihdetaan.`, { cls: { [i]: "cur", [c]: "act" }, lineCls: { [c]: "cur" } });
        [els[i], els[c]] = [els[c], els[i]];
        snap(`Alkio ${els[c].v} laskeutui kohtaan ${c}.`, { cls: { [c]: "cur" } });
        i = c;
      }
      if (i >= 0) snap(`Alkiolla ${els[i].v} ei ole lapsia, joten se on oikealla paikalla.`, { cls: { [i]: "okf" } });
      snap(`Valmis: keko listana on [${els.map((e) => e.v).join(", ")}].`);
    }
    new Player(fig, { frames, interval: 1500, apply: (f, i, instant) => { H.sc.set(f.st, instant); ui.setCaption(f.cap); } });
  });

})();
