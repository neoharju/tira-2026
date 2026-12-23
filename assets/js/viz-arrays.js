/* The table of chapter 10 (dynamic programming). Its cells are scene nodes with a
   stable identity. */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Scene, Player, frame } = V;

  const cellNode = (id, x, y, v, cls = "", w = 44, hh = 44) => ({ id, x, y, label: v, shape: "rect", w, h: hh, rx: 9, cls: `${cls} is-mono` });

  /* ============================================ chapter 10: coin DP table */
  register("coins-dp", (fig) => {
    let tab = "125";
    const ui = frame(fig, { title: "Dynaamisen ohjelmoinnin taulukko",
      tabs: [["125", "Pienin määrä [1, 2, 5]"], ["145", "Pienin määrä [1, 4, 5]"], ["count", "Tapojen määrä [1, 2, 5]"]], tab, onTab: (t) => { tab = t; build(); } });
    const X = 13;
    const W = 520;
    const sc = new Scene(ui.stage, { w: W, h: 190 });
    const CX = (s) => 26 + s * 36;
    let player = null;
    function build() {
      const coins = tab === "145" ? [1, 4, 5] : [1, 2, 5];
      const count = tab === "count";
      const res = {};
      const frames = [];
      const snap = (cap, s = null, from = []) => {
        const nodes = [];
        const edges = [];
        const marks = [];
        for (let k = 0; k <= X; k++) {
          marks.push({ id: `ix${k}`, type: "text", x: CX(k), y: 128, text: String(k), cls: "faint mono" });
          const has = k in res;
          nodes.push(cellNode(`c${k}`, CX(k), 104, has ? res[k] : "", k === s ? "cur" : from.includes(k) ? "act" : has ? "done" : "ghost", 32, 32));
        }
        from.forEach((k) => edges.push({ id: `e${k}`, a: `c${k}`, b: `c${s}`, dir: true, bend: -0.55, cls: "act", label: `+${s - k}` }));
        marks.push({ id: "lbl", type: "text", x: CX(0) - 16, y: 156, text: count ? "tapoja muodostaa summa" : "pienin kolikoiden määrä", cls: "faint", anchor: "start" });
        frames.push({ st: { nodes, edges, marks }, cap });
      };
      res[0] = count ? 1 : 0;
      snap(count ? "Summan 0 voi muodostaa yhdellä tavalla: valitsemalla ei yhtään kolikkoa." : "Summan 0 muodostamiseen tarvitaan 0 kolikkoa.", 0);
      for (let s = 1; s <= X; s++) {
        const from = coins.filter((c) => s - c >= 0).map((c) => s - c);
        if (count) {
          res[s] = from.reduce((t, k) => t + res[k], 0);
          snap(`Summa ${s}: viimeinen kolikko on ${list(from.map((k) => s - k))}, joten tapoja on ${from.map((k) => res[k]).join(" + ")} = ${res[s]}.`, s, from);
        } else {
          res[s] = Math.min(...from.map((k) => res[k] + 1));
          snap(`Summa ${s}: vaihtoehdot ovat ${from.map((k) => `${res[k]} + 1`).join(", ")}. Pienin on ${res[s]}.`, s, from);
        }
      }
      snap(count ? `Summan 13 voi muodostaa ${res[X]} eri tavalla.` : `Summan 13 muodostamiseen tarvitaan vähintään ${res[X]} kolikkoa.`);
      if (!player) player = new Player(fig, { frames, interval: 1100, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); } });
      else player.setFrames(frames);
    }
    const list = (xs) => xs.join(", ").replace(/, ([^,]*)$/, " tai $1");
    build();
  });
})();
