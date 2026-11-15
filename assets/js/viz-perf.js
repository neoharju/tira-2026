/* Figures for Part V, chapter 33: the noise of a measurement, coordinated
   omission, dependency chains on the ports of a core, branch predictors, the
   8 × 8 transpose in AVX2 registers, cache blocks, top-down slots and the
   roofline.
   The charts show the measurements that the chapter gives (GCC 16.2, 4 cores
   of an Intel Xeon of the Granite Rapids generation). The small models run in
   the browser, and their titles say that they are models.
   Part V pages load this file (the `viz` list in _config.yml). */
(() => {
  "use strict";
  const V = window.TiraViz;
  if (!V) return;
  const { register, Scene, Player, CodePanel, VarsPanel, frame, h, s } = V;

  /* -------------------------------------------------------------- helpers */
  function toolbar(ui) {
    const tools = h("div", { class: "viz-tools" });
    ui.main.after(tools);
    return tools;
  }
  function toggle(tools, name, options, value, onChange) {
    const group = h("span", { class: "ix-ctl is-wrap" });
    tools.appendChild(group);
    if (name) group.appendChild(h("span", { class: "viz-label", text: name }));
    const buttons = options.map(([key, text]) => {
      const b = h("button", { type: "button", class: "viz-btn is-text", text, "aria-pressed": String(key === value) });
      b.addEventListener("click", () => {
        buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        onChange(key);
      });
      group.appendChild(b);
      return b;
    });
    return buttons;
  }
  function slider(tools, name, { min, max, step, value, format }, onInput) {
    const out = h("span", { class: "viz-label st-val pf-val" });
    const input = h("input", { type: "range", class: "viz-range st-slider", min, max, step, value, "aria-label": name });
    const show = () => {
      const lo = +input.min, hi = +input.max;
      input.style.setProperty("--p", `${hi > lo ? ((input.value - lo) / (hi - lo)) * 100 : 0}%`);
      out.textContent = format(+input.value);
    };
    input.addEventListener("input", () => { show(); onInput(+input.value); });
    input.addEventListener("keydown", (e) => e.stopPropagation());  // the arrow keys move the slider, not a player
    tools.append(h("span", { class: "ix-ctl" }, h("span", { class: "viz-label", text: name }), input, out));
    show();
    return input;
  }
  function rng(seed) {  // mulberry32: the same numbers on every visit
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const fx = (v) => (+v).toFixed(1);
  const seg = (g, x1, y1, x2, y2, cls) => s("line", { x1: fx(x1), y1: fx(y1), x2: fx(x2), y2: fx(y2), class: cls }, g);
  const label = (g, x, y, text, cls = "st-lbl", anchor = "middle") => {
    const t = s("text", { x: fx(x), y: fx(y), class: cls, "text-anchor": anchor }, g);
    t.textContent = text;
    return t;
  };
  const rect = (g, x, y, w, hh, cls, rx = 4) => s("rect", { x: fx(x), y: fx(y), width: fx(Math.max(0, w)), height: fx(Math.max(0, hh)), rx, class: cls }, g);
  // A drawing that keeps a readable size: on a narrow screen it scrolls sideways.
  const chart = (parent, W, H, minWidth = 540) => {
    const wrap = h("div", { class: "st-scroll" });
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "st-svg pf-chart", role: "img", "aria-hidden": "true" });
    svg.style.minWidth = `${minWidth}px`;
    wrap.appendChild(svg);
    parent.appendChild(wrap);
    return svg;
  };
  const stats = (pairs) => h("div", { class: "en-stats" }, ...pairs.map(([k, v, cls]) => h("span", {}, k, h("b", { class: cls || "", text: String(v) }))));
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  // Scene helpers
  const cell = (id, x, y, text, cls = "", w = 30, hh = 30) => ({ id, x, y, label: text, shape: "rect", w, h: hh, rx: 5, cls: `${cls} is-mono` });
  const text = (id, x, y, t, cls = "", anchor) => ({ id, type: "text", x, y, text: t, cls, anchor });
  const box = (id, x, y, w, hh, cls = "soft", over = false) => ({ id, type: "rect", x, y, w, h: hh, cls, over });
  // A Scene that keeps a readable size: on a narrow screen it scrolls sideways.
  const wideScene = (stage, size, minWidth = 520) => {
    const wrap = h("div", { class: "st-scroll" });
    stage.appendChild(wrap);
    const sc = new Scene(wrap, size);
    sc.svg.style.minWidth = `${minWidth}px`;
    return sc;
  };
  // A figure with tabs whose content is built again when the tab changes.
  function tabbed(fig, opts, build) {
    let player = null;
    const ui = frame(fig, { ...opts, onTab: (k) => show(k) });
    function show(k) {
      if (player) player.destroy();
      ui.stage.textContent = "";
      ui.side.textContent = "";
      player = build(ui, k);
    }
    show(opts.tab);
    return ui;
  }

  /* ============================================ the noise of a measurement */
  register("bench-noise", (fig) => {
    // The time of one call in nanoseconds, 2000 samples for each machine, in
    // the sequence of the measurement: 3 digits in base 36 for each sample.
    const RAW = {
      quiet: "38m3cf38j3cc3g73ce39u38j3f538m3cn39u3ct39w3fy3c538m3ch38j3by38l38l3c13gd3cm39v3d338j39u3f639w3ce3g93c238l39w3c338m3c438m3c138j3ed3ht39u3ff38j3ds38m39s3cr3i13fg38m3dn38m38m3c438m3d73nz3dc39u3cd39v38j3bv38m3c73g83c438m38m3cl38m3dk39x3c838m3eq3ca38m3c138j3c238j38j3c73fm3cm38m3e838k38j3c238m3bz3dg3c638m38m3cd38m3c538m3c738n3hx3dr38m3dt38m3cc38l38m3bt3d73c838m3cc38l38l3bv38m3c03fn3cj38m38m3bw39v3cb38m3bv38k3h63ew38m3c738m3d738m38m3c13fy3ca38m4er3aw3do38v38m3dk3dq3cb38j3px38k38j3dd38k3by3fy3c238m38m3c838m3by38m3c23e238n3c638m3c338m3c738j38j3cb3h53c938m3c838j38j3bw38m3ci3fo3c838m38m3ca38s3cf38l3c738m3ic3cg38j3d438m3c738j39w3de3g13dr38j3dj38j38j3lj38k3go3fk3cj39x3f339x39s3du38m3c73dw3bx38m38m3c538m3da39x3bz38m3fg3cg39w3ca39u3bu38k38j3c73d73c33au3bx38u38l3c438m3bx3f13f238k38j3c738m3ch38j3cf38m3eh3cb38m3cf38m3bw38m38m3c33da3c138m3c938k38j3c138m3d73gb3d73b738m3c839x3c138m3c238k3e03cb38m3yt39x3d338m39w3c73dr3c338m3by38m38m3ce38m3bt3e93bu38m38m3c838m3bt38m3c43dg38k3c938m3c738m3c038j38j3c63d93cb3aw3c038s38m3cn38m3ck3d53bu38m38m3cb38m3bu38m3cr38m3ls3cf39x3cb39w3d438m38m3c63ds3c638m3c038o3b63d139v3bv3fq3cl3eq38m3c238m3c438m3cd3du38m3c738m3c338m3c838m38m3c23dt3c838j3bt38m38m3c738m3qp3ew3ch38m38m3df38m3c738m3ck3dk38m3c338m3c638m3bz38m38m3du3hw3cb39w3c039x38m3d83a43c23ep3c838j3d438m39x3d638m3c13dd3bt38m38m3c638m3bu38m3ev38k3d03da38m46k38j3d938m38m3g73dg3dd38m3ok39v3c239x38m3c13df3c038m3by38m38m3bz38m3c13dm3ca38j38j3c538m3bz38m38m3bt3d03bv38m3bu38k38j3c038m3bt3db3ep3to3dt38m38m3de38m3bu3fi3eh38m38m3db38m3bx38m3bu38j3db3bx38m3cm38m3cm38k38j3c53d23cd3at3bz38j39u3bt38m3c03cx3c038j38j3c338m3bx38m3by38k3cv3c238m3bz38m3bz38m38m3bt3ct3c638m3bx3fc38k3du3b63db3fl3c839u38j3bs3bl3db39x3bv39u3de3by38m3c138m3l739w38m3f73f63cg39w3c738m3aq3dx39x3c43d83ca38m39x3bs3b53cb38m3da3gc38j3cb38m3c33c23e038m38m3db3d63c538m3by39s39i3do38m3da3dq3c439x3du38m39m3c139x3c93ei3bt38m38m3bu39h3c938m38m3bw3e53c038m3c338m38m3bz38m3by3dw3dn38k39u3by38m3d838m3c73ea3gj38m38m3da38k3d438t38m3de3gm3di38m3cm38o3c738k38j3c93ej3cg38m3cb38m38m3c638m3bz3h13c438k39u3ce38m3cw38m3ez38l3et3ce39x3c138m3c038m38m3bz3dk3bz38m3c038m38m3bt38m3c33ei3c138m38m3bx38m3c238j38j3bq3d83c638m3bv38m38m3bs38m3c93db3c03bg39a3dc38m3ee38m3bx3dt39q3de38m3c339x3bp38m38m3c93hh3cg39x3eq38m38m3c239w3cd3f43ca3a13c838m39x3bw38m3c93ee3bz38m38m3c038m3cc38m39x3by3dt3dh38m3c738m38m3c138m3bq3dl3c038l38m3c038m3bz38m3bz3d538m3c438m3c338m3bz38m38m3bt3df3c738m3c538m38m3bx38m3bw3d33c238m38m3c438m3c238m3ft3dg39v3dc39x3bu38m3c338m38m3c53fb3c338m3bw38m38m3d538m3da3e63ds38m38m3bu38m3c138m3bt38m3ex3cd38m3c438m3dw39x38m3d33dj3c238m3bs38m39q3bw39x3c73er3c238m38l3bw38m3c038j3bs38k3dt3cd38m3cp38m3c138j38j3qh3e93dc38m3d838k39n3dd38m3d53dp3cr38m4ez3a738u3d738m3bu3er3by39w3r439x38m3ch39u3da3hx3c439u38j3bw38m3br38j3ek38m3fd3bw3b33e438j3el38m39w3br3dv3by38m3c138m3hd3c538m3df3er3d938k38j3d738m3d838m3c53d638k3c138m3ca38m3bt38m38l3ca3dh3bx38m3bu38k38j3bu38m3bv3dk3c138j39i3bs38m3db38m3dw3dm38m3bp38m3cc38m3c538m38m3c43f63c239w3dd38m39w3c33cf3bw3fc3bw38m38m3br38m3bx38m3bt38j3d73fe3eo3c038m3ci38m38m3bu3dc3fp38m3c339x38m3c938m3bt3is3fy3an38m3fl38m3bv38l3ee3e13br38k38j3ea38m3cd38m38l3ci3ds3c638m3bt38m38m3bt38m3bw3df3bz38j38j3bu38m3bu38l3bs3d438m3cb38m3bz38m3dr38m38l3bq3d43c938m3bw38m38m3ce38m3bl3ga3by38k39o3dz38j3d139x3c33dg38m3bv38m3bt38m3ci38r39n3dd3f83bz39w3c838m38m3c438m3c73dg3bt38m38m3bw38m3c438m3ca38l3dp3bw38m3cj38j3ca38m38k3c03dk3bz38j3ca38m38m3bz38m3bw3fa3c239x38m3dc3a23by39u3c13b03d93bu38m3bv38m3c038k38j3em3ef3c039u3bu38m38l3c538m3bx3d73du38m39w3c139x3bs38m3cp38m3nt3c739w3bv38j3by38m38m3by3et3is38l3d438m38m3c638m3bq3d43d438k38j3c839y3d638m3by3eg38m3bs38m3c839r3c538m38m3c03de3ks39w3cn39x38l3c538m3bx3dr3c138m38m3c038m3bw39r3dh3eb39x3bv38m3by38m3cg38m38m3bx3h03c038m3c038m38m3br38m3bu3ed3bx38m38m3ca38m3bn38m3c13ds38o3cf38m3cd38m3bu38m38m3c03ec3c638m3bl39d38m3cb3as3dg3du3bw39u38j3by38m3df39x3c538m3fk3dk39x3c038m3db3lb39u3fp3dm3cb38m3da38m38m3cj38m3c43dy3bw38m38m3c138m3ek38m3d43df38m3bv38m3bm38m3cz38m38m3bt3gn3do3xh3bt39x3c439x38m3cg3de3c938m3o439w38m3cx39u3c83de3c838m38m3c138m3c538m3cd3fb39v3by38m3c138m3e038x39w3bx3ew3c838m3c438m38m3dl38m3d53dh3dl38k3a63f539b3dl38j3cn3fo3dx39u3z93ed3983cc39x3es3ta3ce3bv38m3bx38m3bx38m3co38m3im3d739x3bw38m3bv38m38m3by3gl3d838m3cy38k38j3c338m3bx3d93d138m38m3c438m3c638j3cf3a73hi3dc38j3e138l3c639m38m3dn3kh3f43993fq39x38m3dq38m3bx3eg3dl38m38m3c038m3e938m3ci3f038m38m39x3dk39x3c138m39x3bx3d93c138m3c238m38m3d138m3c03h33d838m3df38m38m3bx38m3by3fv3dh38m38m3d838j3c038k38j3c23dk3c138m3c338m38m3bz38m3bz3dq3cc38m38m3bz38m3c338m3c23db38k3bx38j3bv38m3by38k38j3bt3e33c538m3bq38m38o3c738m3bv3e53c838m38m3bw38m3dy38m3dk3e239x3eu38m3dg38m3cc39d38m3d23du3de38m3cw39x38m3c438m3c53gf3ca38m38m3c638m3bw38m3c23ew38m3cj38m3c738m3c338m38m3bu3dy3by38m3cc38k38j3cb38m3bw3db3cd38m38l3cd38m3c138j3c638m3dh3cm38m3c338m3c938k38j3bz3d83c838m3fy39x38l3ej3bs3hj3ib3f438j38j3eh38j3bx38m3eq3f438j3cd3ck3cg3kp43c3ck3dc3gy3ce38m39w3c238m3ds38m3c038k3ik3ce38m4db38o3f038o3eh38l3ea3dd38m3od38m3ed39e38m3dq3dj3df38m3c038m38l3c438m3bz3da3cd38m38m3by38m3cn38n3ca3e338m3c938m3bx38m3cn38m38m3c23ey3bz38m3d739639x3c638m3c73en3c738m39x3c038m3c038m3c838m3dw3c138m3bu38m3bw38m38o3by3l13dq38m3dk38n39x3dl38m3da3hh3c038m38p3k03do3c438m3bz3f6ess3be3dh38onva3e839w3cr3g73le38j3bt3cn38m3da38m3c63db38k3c038l3c63ls3d938l38j3dc3i83dh38m3dk38m38n3c038m3cg3dp3c638o38m3c838m3c838k3c43j63by39u38j3cl39w3c338m38l3by3dp3cb38o3c838n38o3by38m3c63it3c538n3dl38o38m3c338m3js3dw3dj38m38m3cw38n3c938j3c038j3dr3c138m3ci38o3c438m38l3c83dv3bx38l3bv38m38n3c138m3c03f43c338m38l3bo38m3cm38m38l3fi3f13cj39w3bz38n3cq3bf3b83cl3dk3ci38j3c038j38j3c638m3bx3ej3f039u3d43dx38m3eb38m3fo38m3lx3ch3b03d738j3c739w38m3c03gj3cl3ch3hh3ay3ok39x38m3cc3h23ch38j3dm38j3ge3c03nf3tc4a54jh4gl46v4a244q4e44dk4i349h4gs4jn3sp4fg4k64ev4484f04kq47j4ge4az4ho3vd44b48q4k94en4rc4944af47l3nc3fi39u3e33k63cp38j3be3d839x3c138j3dd38m3dk3dd39n3rx3i13ft38j39u3ck3go3e438m3g938m3hb39u38j3dm3dt3c238m3c138m38l3cc3aw3cb3cx3c339x38j3bu3l63bq39u3c338l3g53c638l3cf38m3c638j38j3c23d63by38m3bz38m38m3c738m3bx3dd3k838l38m3da38l",
      busy: "3cv38j38j3ce39w3ca38j38j3c7y933c738n3da38j38j3ca38m3c2y9f3ce38k38k3db38n3bx38l3bty9r38k3c738l3c139w3c438m3a63c1yav3c738m3df38m38m3c138m3diyax3cp38m38l3dk38j3c238m3bzya038m3c639w3c738m3cm38m38l3c8yb63c838m3c338l39u3c138j3c6y9d3h739u3c139u38j3bt38m3bxy8t3cn38m39w3c738m3c738j38j3c2y8w3ci38m3dh38m38l3cb38l3bvya43cd39x38m3e938m3ci38j3cly8x3c938m39w3cj38j3c138m38l3c8y8r3g538m3da38m38m3dv38m3c7yan3cb39w3d139w38m3g138j3cjy993ch38m39w3c038m3cf38m3bz38my973d238m3eb38m3cj39x38m3c5y8p3cf39x3cj39w38l3bx38m3cmydc3c138l39x3c338m3c638l3cg38jy9r3ct38m3d338m3bv3fr38j3dfy933es3bw3ec3dg3a63ez3bh3d7yb33by38m39w3ct38m3bv38j3byyaz38m3c838m3dd38m3c838k38j3bxy953by39w3cp39w39y3c939u3ezy9b3de38l3dj3bc3b83e038m3cgy8q3c238l38m3da38m3c638m3cr38lya13c739x3c939w3cr38m38k3c7y9p3cd38m3d338m38m3c038m3c0y9q3c538m38m3e238m3bx38k3cb38my8z3ci39x3by38l3c438m38m3c5y9a3c438m3fz38m38l3dq38l3dpyax3ce39v38j3di38m3ca39w3e039xyah3cm39x3br38m3c838m38m3c2y993c838m3ib38m38m3ca38m3cbyb63c439x38m3c839x3fc38m3c3y9138l3c139w3cj38m3ca38m38l3cey8f3c638m3da38m39n3ce38j3c4y963c539x38m3df38m3c438m3cc38my9e3ck39w3cb38m3c538j38j3c2ya13c838m3dn38j38j3cg38m3cby9r3cv39x38l3dk38m3bw38j3ce38mycf3et39x3d038m3br38l38m3cay9d3c738m3d538m38m3bu38m3c0yau3c939x38m3d93n83wf3v03ypyjw3c138j3ce38j3cw3hh3dw3ruy7v3ff38m3dw38m38m3c438m3d5y8j3c639w38m3dx38m3c038m3bwy8738k3ce39x3bv38m3c138m38m3c1y983ch38m3d838k3bw3cm3e63feyb93d539u38j3e938m3c038m3bvy9p3c138m39w3bx38j3cf38m38m3bzy8x3dm38m3db38m38m3bw38m3buye23bn39w3ca39w38m3bv38m3c2y8738j3bz39x3c338m3c138k38j3c1y8e3cg38m3dd38j38j3c438m3bry8f3cb39x38l3gi38m3cj39x3bzy8a38j3c439x3bs38m3c538m38l3c0yd03ca38m3d938m38m3c438m3bwy963ca39x38m3cm3dq3c139w3c5y9a3dg38m39x3c638m3by38m38m3c3y9a3cn38m3dk38m38m3br38k3c0y8z3c339w38l3cc39x3bv38m3bxy9838m3cd39x3by38m3c438j38j3c7y9u3c438m3c539w3nl39u38j3cbyao3ci39u3bw38m38m3bx38m3bwy9e3c438m38m3d638m3c038m3bs38myc53df38m3c839w3ch38m38m3c6y8x3ci39w3c138m38l3cg38l3c0y913dn38m38m3do38m3ca38m3c738jy8f3du38m3cz39x3cb38m38l3c1y8g3c239u3bu38m38m3bt38m3bzy8h3cl38m38l3cb38m3dc38m38m3cby933dg38m3c639v38j3cb38m3bvy8h3bz38j39u3c738m3bz38m3c4y8f38m3c038m3dc38j3c038m38m3c6y8d3cm39u3ca39x38m3by38m3bty8l3c138m39x3bx38m3c738m3c0y8738m3fr38j3dc38j3by38j38j3c2y853cx39x3ce39v38j3bx38m3bwy843c938m39w3c238m3bu38m3buy8938k3dv38m3db38m3ea38k38j3c3y8k3ck39x3cd39v38j3c138m3c3y9x3d33en39u3bz38m3dd38m3c2y9r38k3cd38m3dd38m3c438k3cz3c5y883ci39y3c338m38m3ce38n3c0ya53c038m39w3c338m3c938m3e9y9z38k3c838m3eh38m3bw38m38m3c1y973bu38l3bv38m39x3c538m3bty963c538m39w3c138m3bt38m3juybt38m3do38l3dm38l3c538l38m3cny9x3c639w3c739w38m3c338m3bty9u3c238m39x3c638m3bs38m3byy9d38m3c238l3da38m3cb38m38l3bty963c539w3ca39x38m3bv38l3bzy923cv38m38m3c839x3d83f43edy9k3c938m38m3bw38m3d138m38l3d9yaf3c838m3cf38k3dc38m38m3c2y8t3c938k3dc38m38m3c638m3cbybh3cd39w38l3d738m3c738m38m3cry9b3cc39w3bx38m38m3c838m3c9yaf3cb38m3dl3d539u3cb38m3dsy8d3c338m38l3da38m3c438j3cc3dly9d3cj39w3cc39x3cf38m38m3cpy8l3c038m3dd38l38j3bw38m3cay8t3c838k38j3d938j3c138m3c438my8n3bw39x3c639x3ec38m38m3c3y8l3c538m3d438m38m3c838m3bvy843c038m38l3di3dd3dc38j3c039xy8c3c439w3bw38m3bu38k38j3bqy863c738m3dg38m38m3c538m3cey843ce38m38m3dv38m3br38l38m3c5y843c939w3by38l38m3c638m3c3y8m3cb38m39x3bz39e3da38j3dhy7y38j3c238m3di38m3c238k38j3bty9u3c739w3by39w38l3ch38m3c0y8h3cd38l39w3bs38j3by38m3c6y8938m3c538m3d838j3bs38k38j3cby8i3cb39w3c339v38j3c938m3bsy8g3cl38m39w3bw38m3bx38m3cby8338m3cq38j3db38j3c339n38l3bwy893c739w3d639x38m3c938m3c1y9k3fb38j39u3bt38m3bx38m3bzy9n38m3cf38m3d338m3bx38m38m3bxy9h3df38m3cg39x38m3c838m3cfy8p3ce38l39v3bt38m3cd38m3c138ky8z3cq38m3db38m3bx38m38l3c0yb63ho38j3c139w38l3c738m3c5y973c938k39u3cf38m3fx39x3c1yaq38k3bz38m3di38m3c238k38k3c3y973dd38m3cd39x38m3c738m3byy9m3cc39v38j3c139x3bs38m3bvy9i38m3cc38m3d738j3br38m38m3cfy963cc38m3ch39x38m3ix38j3bsya43bz39u38j3ce39x3c338m3ciy8j38m3c438m3dd38m3bz38k38j3c7yam3ca38m3c639x38m3c038m3c1y943c539x38m3ce39x3bz38m3bqy8j38m3ci39w3bs38m3bp38m38l3cay8d3ci38m3c039v38j3bw38l3c0y993cb39x38l3c539w3bw38j3bo38jy8o3ce38m3d338m3cp38m38m3c7yby3dj38j3c239w38j3bz38m3byy943cl39w38m3bw38m3ck38m3bw38kyas3c438m3eh38m3da38k38j3d6y8c3co39w3c139x38m3c738j3c4ya33c038m39x3cb38m3c638m3c038my873c338m3hr38m3c238m38m3bxy8e3c239x3bv39x38l3c538m3bzy983cf38m39w3bx38l3bx38m3c438kysn3tw3jx3to3kh3rl3q23j2y8d3c839u3co38j3aj3cj38j3e6y8r3c038m38o3ne39x3cc38j3ddya138m3cp38m3c338j3dg38k39g3i0ycr3c639w3bu39x38m3c238m3clycc3dx38m3dr3ac3ak3cb38m3cuydq3c038m38l3co38l3ei38x3d539wy8w3eq39w3cb39w3br38m39d3cly893cc38j3by38j39u3by38m3ldy9f3dt38m38m3dk38j3c438m3bzyab38l3c93b63c138m3br38m39z3c9y8l3cw38m3cb38m39w3c539o3egy8n3bz3cl38m3ds38r3dl38m3g3ydf3c238m39w3cl38m3bz38m38m3c9y9d3bz38m3d938m38m3bx38m3c3yan3c339x3ay3en38m3cc38m3dqy9k3c638l3gg3xz3kf3xn3ln3vez9x4le4kb3zy45q3re48dz093sq3uv3xm3t142f3y53w7z8d4dr4al4i14cj47w4ayzg34ed43v4923w743j43sz1k4gp3st42g46z4hk4bd42cz563z54094l845e3uu43pyww41e3ud48h3xp4ab48q4chz4x46w4ed3vp45e3yw485zbc46g3uk4523yw42i3u043bz8b41q3n74524br3vh3ymz8x45l3yd4cf3zi4ix3zn443z9j48r49x3px4ao3xq42yz1j44w46m3xf3vw40x3vf3vnzi140n4j13vy41q46y49izjr4li4fv4gf4eu4fg48wz7o46k3wx4hn4553xe3y23z6z893nf42k4164an4ab44izh14mk4mu4kg4l04gn4edz6f47b40b4be49e4dr43ezc54nd38z3fg38s3d33ad39h3duyc03dx3b13cz3af39o3cw3ap3d0ydi3c538o3de38p38r3bw38p3ceyaa3br38m38p3cz38n3bq38q38l3c0y8o3bs39x3c738m38m3c238m3bsy8v3c038j39u3bp38m3c338m3buy8g38m3dm38m3d038m3c638m38m3bry8d3i039x3c338k38j3bu38m3bsy9y3di38m38n3bx38j3gq38l3cwy9k3c639x38m3cv3a03ca38j38j3cvyc23bv39x3bu38l3bs38m38l3buyag3bs38m3bm39x38m3bs38j3bsy9p3cj39v38j3br39u3bp38m38l3bsy8l3bw38m3dh38m38m3cf39w3bxy893by38m38m3d638m3bx38m3bsy8038n3d738m3c239x3c938m38m3c1y9e3ca39w3bp38m38m3bu38m3cey7m3bv38m39w3bq38m3c138m3bxy8438m3by38m3d038m3c338m38l3bny7x3by39x3bw38j38j3bp38l3bpy7l3dt39a38m3bq38m3d338j3bo38my8v3c038m3cz38j3bu38m38m3bny913bx39x3by38m39w3bm38j3bny7q3bn38j39u3bv38m3bv38m3br38my7p3bu3f84im3qu3k538m3cuy9c38m3bw39x3c539x3bv38m38m3c0y813bw38m3cy38m38m3bp38o3bvy8i3cd38m38m3d338m3bu38m3bqyav38n3br39x3bv39x3bj38k38j3bpy9h3bz38l3cw38j38j3bw38m3btye73d838l38l3e839k3cu39h3cpycv38m3bx39w3bs39w3c738k38j3bny9z3c238m3ed38n38m3bw38m3c1y9d3c038m38l3de38m3gk38m",
    };
    const sets = {};
    for (const [key, str] of Object.entries(RAW)) {
      const v = [];
      for (let i = 0; i < str.length; i += 3) v.push(parseInt(str.slice(i, i + 3), 36) / 1000);
      const sorted = v.slice().sort((a, b) => a - b);
      const n = v.length;
      sets[key] = {
        v, n, min: sorted[0], max: sorted[n - 1],
        med: (sorted[n / 2 - 1] + sorted[n / 2]) / 2,
        mean: v.reduce((a, b) => a + b, 0) / n,
        p99: sorted[Math.ceil(0.99 * n) - 1],
        slow: v.filter((x) => x > 20).length,
      };
    }
    const ui = frame(fig, { title: "2000 samples of the same function (a sample is a batch of 100 calls)", kicker: "Measured" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 276, L = 52, R = 16, TOP = 46, BOT = 42;
    const PW = W - L - R, PH = H - TOP - BOT, BASE = H - BOT;
    const svg = chart(ui.stage, W, H);
    const numbers = h("div", {});
    ui.stage.appendChild(numbers);
    const tools = toolbar(ui);
    let machine = "quiet", view = "hist";
    toggle(tools, "Core", [["quiet", "Quiet"], ["busy", "With a busy neighbour"]], machine, (k) => { machine = k; draw(); });
    toggle(tools, "View", [["hist", "Histogram"], ["seq", "In sequence"]], view, (k) => { view = k; draw(); });
    const us = (x) => `${x < 10 ? x.toFixed(2) : x.toFixed(1)} µs`;
    const logPos = (t, lo, hi) => Math.log(t / lo) / Math.log(hi / lo);  // 0 ... 1 on a logarithmic axis
    function draw() {
      const d = sets[machine];
      svg.textContent = "";
      if (view === "hist") {
        const T0 = 4, T1 = 50, BINS = 72;
        const tx = (t) => L + logPos(t, T0, T1) * PW;
        const count = new Array(BINS).fill(0);
        for (const t of d.v) count[Math.max(0, Math.min(BINS - 1, Math.floor(logPos(t, T0, T1) * BINS)))]++;
        const cy = (c) => BASE - ((Math.log10(c) + 0.35) / 3.65) * PH;  // logarithmic: one sample is still visible
        for (const c of [1, 10, 100, 1000]) {
          seg(svg, L, cy(c), W - R, cy(c), "st-grid");
          label(svg, L - 7, cy(c), String(c), "st-tick", "end");
        }
        count.forEach((c, i) => { if (c) rect(svg, L + (i / BINS) * PW + 0.6, cy(c), PW / BINS - 1.2, BASE - cy(c), "pf-bar", 1.5); });
        seg(svg, L, BASE, W - R, BASE, "vz-axis");
        for (const t of [4, 5, 6, 8, 10, 15, 20, 30, 40, 50]) {
          seg(svg, tx(t), BASE, tx(t), BASE + 4, "vz-axis");
          label(svg, tx(t), BASE + 13, String(t), "st-tick");
        }
        label(svg, L + PW / 2, H - 7, "time of one call (µs, logarithmic)", "st-axis");
        label(svg, 13, TOP + PH / 2, "samples (logarithmic)", "st-axis").setAttribute("transform", `rotate(-90 13 ${fx(TOP + PH / 2)})`);
        [["min", d.min, "minimum", 9], ["med", d.med, "median", 21], ["mean", d.mean, "mean", 33]].forEach(([cls, t, name, y]) => {
          seg(svg, tx(t), y + 6, tx(t), BASE, `pf-mark is-${cls}`);
          label(svg, tx(t) + 4, y, `${name} ${us(t)}`, `pf-marklbl is-${cls}`, "start");
        });
      } else {
        const T0 = 3, T1 = 60;
        const ty = (t) => BASE - logPos(t, T0, T1) * PH;
        const sx = (i) => L + ((i + 0.5) / d.n) * PW;
        for (const t of [3, 5, 10, 20, 50]) {
          seg(svg, L, ty(t), W - R, ty(t), "st-grid");
          label(svg, L - 7, ty(t), String(t), "st-tick", "end");
        }
        let fast = "", slow = "";
        d.v.forEach((t, i) => {
          const p = `M${fx(sx(i))} ${fx(ty(t))}h.01`;
          if (t > 2 * d.med) slow += p; else fast += p;
        });
        s("path", { d: fast, class: "pf-dots" }, svg);
        if (slow) s("path", { d: slow, class: "pf-dots is-slow" }, svg);
        seg(svg, L, BASE, W - R, BASE, "vz-axis");
        for (const i of [0, 500, 1000, 1500, 2000]) label(svg, L + (i / d.n) * PW, BASE + 13, String(i), "st-tick");
        label(svg, L + PW / 2, H - 7, "number of the sample", "st-axis");
        label(svg, 13, TOP + PH / 2, "time of one call (µs)", "st-axis").setAttribute("transform", `rotate(-90 13 ${fx(TOP + PH / 2)})`);
        const near = Math.abs(ty(d.mean) - ty(d.med)) < 14;
        seg(svg, L, ty(d.med), W - R, ty(d.med), "pf-mark is-med");
        seg(svg, L, ty(d.mean), W - R, ty(d.mean), "pf-mark is-mean");
        if (near) label(svg, W - R - 4, ty(d.mean) - 10, `median ${us(d.med)}, mean ${us(d.mean)}`, "pf-marklbl is-med", "end");
        else {
          label(svg, W - R - 4, ty(d.med) - 9, `median ${us(d.med)}`, "pf-marklbl is-med", "end");
          label(svg, W - R - 4, ty(d.mean) - 9, `mean ${us(d.mean)}`, "pf-marklbl is-mean", "end");
        }
      }
      numbers.textContent = "";
      numbers.append(stats([["minimum", us(d.min)], ["median", us(d.med)], ["mean", us(d.mean), machine === "busy" ? "is-bad" : ""], ["99th percentile", us(d.p99)], ["maximum", us(d.max)]]));
      const share = ((100 * d.slow) / d.n).toFixed(0);
      ui.setCaption(machine === "quiet"
        ? (view === "hist"
          ? "On a quiet core, the samples have a sharp left edge: nothing is faster than the minimum. Nearly all samples are 4.2 to 4.5 µs, and a few are slower. The mean and the median agree."
          : `The same samples in the sequence of the measurement. Almost all of them are in one band. ${plural(d.slow, "sample")} took more than 20 µs for each call: something stopped the program for about 3 ms.`)
        : (view === "hist"
          ? `A second program now runs on the same core. The minimum and the median **did not move**. But ${d.slow} samples (${share} %) took about 45 µs for each call: in the middle of these batches, the other program had the core for about 4 ms. They pull the **mean** to ${us(d.mean)}, a time that no sample has.`
          : `In the sequence of the measurement, the slow samples (red) come at regular intervals: about each ninth batch contains a time slice of the other program. The batches between them are as fast as before.`));
    }
    draw();
  });

  /* ============================================== coordinated omission */
  register("open-loop", (fig) => {
    const S = 0.5, T0 = 20, SPAN = 400, SEC = 1000;  // milliseconds: the service time, the start of the pause, the part in the drawing, the run
    let pause = 50, rate = 1000;
    const ui = frame(fig, { title: "One pause of a server, measured in two ways (a model)", kicker: "Try it" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 262, L = 100, R = 14, PW = W - L - R, BAR = 60;
    const svg = chart(ui.stage, W, H);
    const table = h("div", {});
    ui.stage.appendChild(table);
    const tools = toolbar(ui);
    slider(tools, "Pause", { min: 0, max: 100, step: 10, value: pause, format: (v) => `${v} ms` }, (v) => { pause = v; draw(); });
    slider(tools, "Planned requests in a second", { min: 200, max: 1500, step: 100, value: rate, format: String }, (v) => { rate = v; draw(); });
    // The server answers a request in S ms, one request at a time, and it does nothing in [T0, T0 + pause).
    const finish = (start) => {
      if (start >= T0 && start < T0 + pause) return T0 + pause + S;
      if (start < T0 && start + S > T0) return start + S + pause;
      return start + S;
    };
    function simulate() {
      const closed = [], open = [];
      for (let t = 0; t < SEC;) {  // the next request starts when the answer is there
        const f = finish(t);
        closed.push({ t, lat: f - t });
        t = f;
      }
      let free = 0;
      for (let i = 0; (i * 1000) / rate < SEC; i++) {  // request i is planned for i * interval
        const plan = (i * 1000) / rate;
        free = finish(Math.max(plan, free));
        open.push({ t: plan, lat: free - plan });
      }
      return { closed, open };
    }
    const pct = (sorted, p) => sorted[Math.max(1, Math.ceil((p / 100) * sorted.length)) - 1];
    const ms = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)} ms`;
    function draw() {
      const { closed, open } = simulate();
      svg.textContent = "";
      const tx = (t) => L + (t / SPAN) * PW;
      const top = Math.max(10, pause + S);  // the highest bar, in ms
      label(svg, L - 10, 20, "the server", "st-lbl", "end");
      rect(svg, tx(0), 12, PW, 16, "pf-srv", 3);
      if (pause) {
        rect(svg, tx(T0), 12, tx(T0 + pause) - tx(T0), 16, "pf-srv is-pause", 0);
        if (pause >= 30) label(svg, tx(T0 + pause / 2), 20, "pause", "pf-srvlbl");
      }
      const row = (base, name, from, sent, list, cls) => {
        label(svg, L - 10, base - 40, name, "st-lbl", "end");
        label(svg, L - 10, base - 26, "latency from", "en-sub", "end");
        label(svg, L - 10, base - 15, from, "en-sub", "end");
        label(svg, L - 10, base + 7, sent, "en-sub", "end");
        seg(svg, L, base - BAR, W - R, base - BAR, "st-grid");
        label(svg, W - R, base - BAR - 7, ms(top), "st-tick", "end");
        seg(svg, L, base, W - R, base, "vz-axis");
        let bars = "", sends = "";
        for (const q of list) {
          if (q.t >= SPAN) break;
          const x = fx(tx(q.t));
          bars += `M${x} ${fx(base)}V${fx(base - Math.max(1.5, (q.lat / top) * BAR))}`;
          sends += `M${x} ${fx(base + 4)}v6`;
        }
        s("path", { d: bars, class: `pf-lat ${cls}` }, svg);
        s("path", { d: sends, class: "pf-send" }, svg);
      };
      row(118, "closed loop", "the send", "sent", closed, "is-closed");
      row(214, "open loop", "the planned time", "planned", open, "is-open");
      for (let t = 0; t <= SPAN; t += 100) label(svg, tx(t), 238, String(t), "st-tick");
      label(svg, L + PW / 2, 256, "time (ms)", "st-axis");
      const cl = closed.map((q) => q.lat).sort((a, b) => a - b);
      const ol = open.map((q) => q.lat).sort((a, b) => a - b);
      const line = (name, v) => {
        const p99 = pct(v, 99);
        return h("tr", {}, h("th", { text: name }), h("td", { text: String(v.length) }), h("td", { text: ms(pct(v, 50)) }),
          h("td", { class: p99 > 2 * S ? "is-bad" : "", text: ms(p99) }), h("td", { text: ms(v[v.length - 1]) }));
      };
      table.textContent = "";
      table.append(h("table", { class: "pf-table" },
        h("thead", {}, h("tr", {}, ...["One second of load", "requests", "p50", "p99", "maximum"].map((t) => h("th", { text: t })))),
        h("tbody", {}, line("closed loop", cl), line("open loop", ol))));
      const late = ol.filter((x) => x > 2 * S).length;
      const lateClosed = cl.filter((x) => x > 2 * S).length;
      ui.setCaption(pause === 0
        ? "No pause: each request takes 0.5 ms, and the two measurements agree. Move the first slider."
        : `The closed loop sends a request when the answer of the last one is there. During the pause it sent nothing, so only **${lateClosed} of its ${cl.length} requests** saw the pause: its p99 is ${ms(pct(cl, 99))}. The open loop planned ${rate} requests for the second. **${late} of them** (${((100 * late) / ol.length).toFixed(0)} %) waited in the queue, each one from its planned time: its p99 is **${ms(pct(ol, 99))}**.`);
    }
    draw();
  });

  /* ======================================= dependency chains and ports */
  register("chain-ports", (fig) => {
    const PORTS = 2, CYCLES = 24, PORT_NAME = ["port 1", "port 5"];
    let chains = 1, latency = 2;
    const ui = frame(fig, { title: "Chains of additions on the two adders of a core (a model)", kicker: "Try it" });
    ui.stage.classList.add("is-plain");
    const W = 640, X0 = 124, CW = (W - X0 - 10) / CYCLES;
    const svg = chart(ui.stage, W, 100);
    const numbers = h("div", {});
    ui.stage.appendChild(numbers);
    const tools = toolbar(ui);
    slider(tools, "Accumulators", { min: 1, max: 8, step: 1, value: chains, format: String }, (v) => { chains = v; draw(); });
    slider(tools, "Latency of an addition", { min: 1, max: 4, step: 1, value: latency, format: (v) => plural(v, "cycle") }, (v) => { latency = v; draw(); });
    function draw() {
      // In each cycle, the chains whose last result is ready start an addition
      // on a free adder: the chain that waited longest goes first.
      const ready = new Array(chains).fill(0);
      const ops = [];
      for (let c = 0; c < 240; c++) {
        const can = [];
        for (let k = 0; k < chains; k++) if (ready[k] <= c) can.push(k);
        can.sort((a, b) => ready[a] - ready[b] || a - b);
        can.slice(0, PORTS).forEach((k, p) => {
          ops.push({ k, c, p });
          ready[k] = c + latency;
        });
      }
      const rate = ops.filter((o) => o.c >= 120).length / 120;  // additions that start in a cycle
      const Y1 = 26, Y2 = Y1 + PORTS * 25 + 16, H = Y2 + chains * 22 + 6;
      svg.textContent = "";
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      label(svg, X0 - 10, 11, "clock cycle", "st-tick", "end");
      for (let c = 0; c < CYCLES; c += 2) label(svg, X0 + (c + 0.5) * CW, 11, String(c), "st-tick");
      for (let p = 0; p < PORTS; p++) {
        label(svg, X0 - 10, Y1 + p * 25 + 10, `adder on ${PORT_NAME[p]}`, "st-lbl", "end");
        for (let c = 0; c < CYCLES; c++) rect(svg, X0 + c * CW + 1, Y1 + p * 25, CW - 2, 20, "pf-slot", 3);
      }
      for (let k = 0; k < chains; k++) {
        label(svg, X0 - 10, Y2 + k * 22 + 9, `accumulator ${k + 1}`, "st-lbl", "end");
        seg(svg, X0, Y2 + k * 22 + 9, X0 + CYCLES * CW, Y2 + k * 22 + 9, "pf-wait");
      }
      for (const o of ops) {
        if (o.c >= CYCLES) break;
        rect(svg, X0 + o.c * CW + 1, Y1 + o.p * 25, CW - 2, 20, `pf-op k${o.k}`, 3);
        label(svg, X0 + (o.c + 0.5) * CW, Y1 + o.p * 25 + 10, String(o.k + 1), "pf-oplbl");
        rect(svg, X0 + o.c * CW + 1, Y2 + o.k * 22, Math.min(latency, CYCLES - o.c) * CW - 2, 18, `pf-op k${o.k}`, 3);
      }
      const need = latency * PORTS;
      const used = Math.round((rate / PORTS) * 100);
      numbers.textContent = "";
      numbers.append(stats([["additions that start in a cycle", rate.toFixed(2).replace(/\.?0+$/, ""), chains >= need ? "is-ok" : ""], ["adders in use", `${used} %`], ["latency × adders", `${latency} × ${PORTS} = ${need}`]]));
      ui.setCaption(chains < need
        ? `The two top rows show where an addition **starts** on an adder. The rows below show each chain: an addition takes ${plural(latency, "cycle")}, and the next one of the same chain must wait for it. With ${plural(chains, "accumulator")}, the adders are idle **${100 - used} %** of the time. The formula asks for ${latency} × ${PORTS} = ${need} chains.`
        : chains === need
          ? `**${plural(need, "accumulator")} ${need === 1 ? "fills" : "fill"} the two adders**: an addition starts on each adder in each cycle. This is the number of the formula: latency × starts in a cycle = ${latency} × ${PORTS}.`
          : `More than ${need} accumulators give nothing. The adders are full, and now the chains wait for a free adder (the gaps in the rows below). The limit is the number of adders, not the chain.`);
    }
    draw();
  });

  /* ================================================ a branch predictor */
  register("branch-predictor", (fig) => {
    const N = 36;
    const DATA = {
      random: () => { const r = rng(54); return Array.from({ length: N }, () => r() < 0.5); },
      sorted: () => Array.from({ length: N }, (_, i) => i < N / 2),
      pattern: () => Array.from({ length: N }, (_, i) => i % 3 !== 2),
    };
    const NAME = ["not taken", "not taken", "taken", "taken"];
    let kind = "random", pred = "counter", player = null;
    const ui = frame(fig, {
      title: "A branch predictor guesses 36 branches (a model)", kicker: "Animation",
      tabs: [["random", "Random data"], ["sorted", "Sorted data"], ["pattern", "A pattern"]], tab: kind,
      onTab: (k) => { kind = k; build(); },
    });
    const tools = toolbar(ui);
    toggle(tools, "Predictor", [["counter", "One counter"], ["history", "Counters with history"]], pred, (k) => { pred = k; build(); });
    function build() {
      if (player) player.destroy();
      ui.stage.textContent = "";
      ui.side.textContent = "";
      const taken = DATA[kind]();
      const hist = pred === "history";
      const sc = wideScene(ui.stage, { w: 600, h: hist ? 252 : 204 });
      const vars = new VarsPanel(ui.side, "Counters");
      const X = (i) => 62 + i * 14.6;
      const TN = (t) => (t ? "T" : "N");
      const guesses = [];
      let wrong = 0;
      let counter = 1;                       // one counter: 0 ... 3
      const table = new Array(16).fill(1);  // with history: a counter for each history of 4 results
      let history = 0;                      // the last 4 results as bits, the newest one in bit 0
      const frames = [];
      const snap = (cap, i, used = null) => {
        const nodes = [], marks = [];
        marks.push(text("lr", 50, 34, "result", "mono", "end"), text("lg", 50, 62, "guess", "mono", "end"));
        marks.push(text("key", 300, 12, "T = the branch is taken, N = not taken", "faint"));
        for (let k = 0; k < N; k++) {
          nodes.push(cell(`r${k}`, X(k), 34, TN(taken[k]), `${k === i ? "act" : k < i ? "" : "ghost"} is-small`, 13, 22));
          if (k < guesses.length) nodes.push(cell(`g${k}`, X(k), 62, TN(guesses[k]), `${guesses[k] === taken[k] ? "ok" : "bad"} is-small`, 13, 22));
        }
        if (!hist) {
          marks.push(text("lc", 300, 100, "the counter of this branch, and its guess", "faint"));
          for (let v = 0; v < 4; v++) {
            nodes.push({ id: `c${v}`, x: 96 + v * 136, y: 136, shape: "rect", w: 124, h: 40, rx: 8, label: String(v), sub: NAME[v], cls: `is-mono ${v === counter ? "cur" : ""}` });
          }
          marks.push(text("lh", 300, 190, "taken: + 1, not taken: − 1", "faint"));
        } else {
          marks.push(text("lhh", 234, 106, "the last 4 results:", "mono", "end"));
          const shown = used == null ? history : used;
          for (let b = 0; b < 4; b++) nodes.push(cell(`h${b}`, 252 + b * 26, 106, TN((shown >> (3 - b)) & 1), "c3", 22, 24));
          marks.push(text("lt", 300, 142, "a counter (0 to 3) for each history of 4 results", "faint"));
          for (let e = 0; e < 16; e++) {
            const bits = [3, 2, 1, 0].map((b) => TN((e >> b) & 1)).join("");
            nodes.push({ id: `t${e}`, x: 44 + e * 34.2, y: 178, shape: "rect", w: 30, h: 28, rx: 6, label: String(table[e]), sub: bits, subCls: "pf-tiny", cls: `is-mono ${e === used ? "cur" : table[e] !== 1 ? "done" : ""}` });
          }
          marks.push(text("lh", 300, 236, "the guess is “taken” if the counter is 2 or 3", "faint"));
        }
        frames.push({ st: { nodes, edges: [], marks }, cap, vars: [
          { k: "branches", v: String(guesses.length) },
          { k: "wrong guesses", v: String(wrong), cls: wrong ? "hl" : null },
          { k: "wrong", v: guesses.length ? `${Math.round((100 * wrong) / guesses.length)} %` : "–" },
        ] });
      };
      snap(hist
        ? "This predictor remembers the last 4 results of the branch, and it has a counter for each of the 16 possible histories. So it can learn what comes after a pattern."
        : "The oldest predictor: one counter for the branch. A taken branch adds 1 (up to 3), a branch that is not taken subtracts 1 (down to 0). The guess is “taken” if the counter is 2 or 3.", -1);
      for (let i = 0; i < N; i++) {
        const used = hist ? history : null;
        const before = hist ? table[history] : counter;
        const guess = before >= 2;
        const t = taken[i];
        const after = Math.max(0, Math.min(3, before + (t ? 1 : -1)));
        if (hist) {
          table[history] = after;
          history = ((history << 1) | (t ? 1 : 0)) & 15;
        } else counter = after;
        guesses.push(guess);
        if (guess !== t) wrong++;
        const what = `guess “${guess ? "taken" : "not taken"}”, result “${t ? "taken" : "not taken"}”`;
        snap(`Branch ${i + 1}: the counter${hist ? " of this history" : ""} was ${before}: ${what}. ${guess === t ? "Correct." : "**Wrong**: about 25 cycles are lost."} The counter ${after === before ? "stays at" : "goes to"} ${after}.`, i, used);
      }
      const share = Math.round((100 * wrong) / N);
      const end = {
        random: `${wrong} of ${N} guesses were wrong (${share} %). The results are random, so there is nothing to learn: no predictor does better than about half. This is the branch of a partition on random data.`,
        sorted: hist
          ? `${wrong} wrong guesses of ${N}. Each history must be learned when the predictor sees it for the first time: at the start, and when the branch changes its direction. After that the guesses are correct.`
          : `Only ${wrong} wrong guesses of ${N}: one at the start, and two when the branch changed its direction. Sorted data is easy for each predictor.`,
        pattern: hist
          ? `${wrong} wrong guesses, all of them at the start. After that, each history of 4 results always comes before the same result, and its counter knows it. Real predictors use the history of hundreds of branches.`
          : `${wrong} of ${N} guesses were wrong (${share} %). The pattern is taken, taken, not taken. The counter stays at “taken”, so each third guess is wrong. One counter cannot see a pattern.`,
      }[kind];
      snap(end, N);
      player = new Player(fig, { frames, interval: 900, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); vars.set(f.vars); } });
      player.playWhenVisible();
    }
    build();
  });

  /* ===================================== the transpose of 8 × 8 floats */
  register("transpose8", (fig) => {
    const COL = ["c0", "c1", "c2", "c3", "c4", "c5", "pf-k6", "pf-k7"];  // the colour of the row that a value comes from
    const CODE = `// r0 ... r7: the 8 rows of the block
// step 1: values of two rows in turns
t0 = _mm256_unpacklo_ps(r0, r1);  // and (r2, r3), (r4, r5), (r6, r7)
t1 = _mm256_unpackhi_ps(r0, r1);
// step 2: two values of one register, then two of another
u0 = _mm256_shuffle_ps(t0, t2, 0x44);  // and (t1, t3), (t4, t6), (t5, t7)
u1 = _mm256_shuffle_ps(t0, t2, 0xEE);
// step 3: a half of one register, then a half of another
out0 = _mm256_permute2f128_ps(u0, u4, 0x20);  // and (u1, u5), (u2, u6), (u3, u7)
out4 = _mm256_permute2f128_ps(u0, u4, 0x31);`;
    // The shuffles on arrays of 8 values, as the instructions do them.
    const unpacklo = (a, b) => [a[0], b[0], a[1], b[1], a[4], b[4], a[5], b[5]];
    const unpackhi = (a, b) => [a[2], b[2], a[3], b[3], a[6], b[6], a[7], b[7]];
    const shuffle = (a, b, imm) => {
      const out = [];
      for (const half of [0, 4]) for (let k = 0; k < 4; k++) out.push((k < 2 ? a : b)[half + ((imm >> (2 * k)) & 3)]);
      return out;
    };
    const permute = (a, b, imm) => {
      const pick = (code) => (code & 2 ? b : a).slice((code & 1) * 4, (code & 1) * 4 + 4);
      return [...pick(imm & 3), ...pick((imm >> 4) & 3)];
    };
    const ui = frame(fig, { title: "The transpose of 8 × 8 floats in three steps of shuffles", kicker: "Animation", split: true });
    const sc = new Scene(ui.stage, { w: 520, h: 316 });
    sc.duration = 900;
    const code = new CodePanel(ui.side, CODE, "c++");
    const X = (l) => 130 + l * 46 + (l >= 4 ? 18 : 0);
    const Y = (k) => 62 + k * 30;
    let reg = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => [r, c]));
    const frames = [];
    const snap = (cap, line, name) => {
      const nodes = [];
      const marks = [
        box("lo", X(0) - 26, 42, 190, 8 * 30 + 10, "soft"), box("hi", X(4) - 26, 42, 190, 8 * 30 + 10, "soft"),
        text("lol", (X(0) + X(3)) / 2, 28, "low half: 128 bits", "faint"), text("hil", (X(4) + X(7)) / 2, 28, "high half: 128 bits", "faint"),
        text("key", (X(0) + X(7)) / 2, 10, "a cell: the row and the column of its value", "faint"),
      ];
      reg.forEach((lanes, k) => {
        marks.push(text(`n${k}`, 94, Y(k), name(k), "mono", "end"));
        lanes.forEach(([r, c], l) => nodes.push({ id: `v${r}${c}`, x: X(l), y: Y(k), label: `${r}${c}`, shape: "rect", w: 40, h: 24, rx: 6, cls: `${COL[r]} is-mono` }));
      });
      frames.push({ st: { nodes, edges: [], marks }, cap, line });
    };
    snap("Eight registers hold the 8 rows of the block. A cell `25` is the value of row 2 and column 5, and it has the colour of its row. The goal: register 5 holds column 5.", [1], (k) => `r${k}`);
    reg = [0, 2, 4, 6].flatMap((k) => [unpacklo(reg[k], reg[k + 1]), unpackhi(reg[k], reg[k + 1])]);
    snap("**Step 1.** `unpacklo` and `unpackhi` take values from two rows in turns: rows 0 and 1, 2 and 3, 4 and 5, 6 and 7. Now two values that are neighbours in a column are neighbours in a register. No value changed its half.", [3, 4], (k) => `t${k}`);
    reg = [[0, 2], [1, 3], [4, 6], [5, 7]].flatMap(([a, b]) => [shuffle(reg[a], reg[b], 0x44), shuffle(reg[a], reg[b], 0xEE)]);
    snap("**Step 2.** `shuffle_ps` takes two values from one register and two from another. Now each group of 4 values is a part of one column: rows 0 to 3, or rows 4 to 7. The values are still in their halves.", [6, 7], (k) => `u${k}`);
    reg = [0x20, 0x31].flatMap((imm) => [0, 1, 2, 3].map((k) => permute(reg[k], reg[k + 4], imm)));
    snap("**Step 3.** `permute2f128` joins a half of one register and a half of another. It is the only step that moves values across the middle.", [9, 10], (k) => `out ${k}`);
    snap("Done: register 5 holds column 5, from row 0 to row 7. The stripes of colour were horizontal, and now they are vertical. The function used 24 shuffles, and 16 of them can run only on port 5.", [], (k) => `out ${k}`);
    const p = new Player(fig, { frames, interval: 3200, apply: (f, i, instant) => { sc.set(f.st, instant); ui.setCaption(f.cap); code.set(f.line); } });
    p.playWhenVisible();
  });

  /* ======================================= a transpose in cache blocks */
  register("transpose-blocks", (fig) => {
    const N = 12, LINE = 4, CACHE = 6, B = 4, LPR = N / LINE;  // LPR: the lines in a row of the output
    tabbed(fig, {
      title: "The writes of a transpose through a cache of 6 lines (a model)",
      kicker: "Animation",
      tabs: [["rows", "Row by row"], ["blocks", "Blocks of 4 × 4"]],
      tab: "rows",
    }, (ui, mode) => {
      const sc = wideScene(ui.stage, { w: 600, h: 262 }, 480);
      const vars = new VarsPanel(ui.side, "Counters");
      const P = 17;
      const XI = (c) => 36 + c * P;
      const XO = (c) => 336 + c * P + Math.floor(c / LINE) * 6;
      const Y = (r) => 48 + r * P;
      const order = [];
      if (mode === "rows") {
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) order.push([r, c]);
      } else {
        for (let rb = 0; rb < N; rb += B) for (let cb = 0; cb < N; cb += B) {
          for (let r = rb; r < rb + B; r++) for (let c = cb; c < cb + B; c++) order.push([r, c]);
        }
      }
      const read = new Set(), written = new Set();
      let cache = [];  // the lines of the output in the cache, the one that was used last at the end
      let hits = 0, misses = 0;
      const frames = [];
      const snap = (cap, cur = null, hit = null) => {
        const nodes = [];
        const marks = [
          text("ti", (XI(0) + XI(N - 1)) / 2, 20, "input: the reads", "mono"),
          text("to", (XO(0) + XO(N - 1)) / 2, 20, "output: the writes", "mono"),
          text("fr", 300, 252, "a blue frame: a cache line (4 values) that is in the cache", "cur"),
        ];
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const k = r * N + c;
            const reading = cur && cur[0] === r && cur[1] === c;
            nodes.push(cell(`i${k}`, XI(c), Y(r), "", reading ? "cur" : read.has(k) ? "done" : "floor", P - 3, P - 3));
            const writing = cur && cur[0] === c && cur[1] === r;  // in[c][r] goes to out[r][c]
            nodes.push(cell(`o${k}`, XO(c), Y(r), "", writing ? (hit ? "okf" : "bad") : written.has(k) ? "ok" : "floor", P - 3, P - 3));
          }
        }
        for (const ln of cache) {
          const r = Math.floor(ln / LPR), q = ln % LPR;
          marks.push(box(`ln${ln}`, XO(q * LINE) - P / 2, Y(r) - P / 2, LINE * P, P, "pf-frame", true));
        }
        frames.push({ st: { nodes, edges: [], marks }, cap, vars: [
          { k: "writes", v: String(hits + misses) },
          { k: "hits", v: String(hits), cls: hit === true ? "ok" : null },
          { k: "misses", v: String(misses), cls: hit === false ? "hl" : null },
        ] });
      };
      snap(mode === "rows"
        ? "The loop reads the input row by row. Each value goes to a different **row** of the output, so each write is in a different cache line. This cache has room for 6 lines of the output."
        : "The same matrix in blocks of 4 × 4. The loop completes one block before it starts the next one. A block of the output is 4 cache lines, and they fit in the cache.");
      for (const [r, c] of order) {
        const ln = c * LPR + Math.floor(r / LINE);  // out[c][r]
        const hit = cache.includes(ln);
        let full = false;
        if (hit) {
          hits++;
          cache = cache.filter((x) => x !== ln).concat(ln);
        } else {
          misses++;
          cache = cache.concat(ln);
          full = cache.length > CACHE;
          if (full) cache.shift();
        }
        read.add(r * N + c);
        written.add(c * N + r);
        snap(hit
          ? `Read \`in[${r}][${c}]\`, write \`out[${c}][${r}]\`: the line is in the cache. A **hit**.`
          : `Read \`in[${r}][${c}]\`, write \`out[${c}][${r}]\`: the line is not in the cache. A **miss**${full ? ", and the line that was used least recently goes out" : ""}.`, [r, c], hit);
      }
      snap(mode === "rows"
        ? `Done: ${misses} misses for ${N * N} writes. A row of the input touches 12 lines, and the cache holds 6. When the loop comes back to a line, the line is no longer there: each line was loaded ${LINE} times.`
        : `Done: ${misses} misses for ${N * N} writes: one for each line, and then 3 hits. The loop did the same work in another sequence.`);
      const p = new Player(fig, { frames, interval: 200, apply: (f) => { sc.set(f.st, true); ui.setCaption(f.cap); vars.set(f.vars); } });
      p.playWhenVisible();
      return p;
    });
  });

  /* ============================================ top-down: the slots */
  register("topdown-slots", (fig) => {
    const CYCLES = 24, WIDTH = 4;
    const CLASS = { R: "retiring", S: "bad speculation", F: "front-end bound", B: "back-end bound" };
    // One string for each cycle, one letter for each slot. The pattern repeats.
    const PROGRAMS = {
      chain: {
        pattern: ["RRBB"],
        text: "A sum with one accumulator. The front end delivers 4 micro-ops in each cycle, but the chain lets only 2 of them complete. The window fills, and half of the slots are **back-end bound** (core). The cure: more chains (task 3).",
      },
      branch: {
        pattern: ["RRRR", "RRRS", "SSSS", "SSSS", "SSSS", "SSSS", "SSSS", "SSSS"],
        text: "A partition of random data. After each wrong guess, the core throws away the micro-ops of the wrong path and starts again: **bad speculation**. The cure: code without the branch (task 4).",
      },
      memory: {
        pattern: ["RRRR", "RRBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB", "BBBB"],
        text: "A loop that jumps through a large array. A load waits for the memory, and all micro-ops after it wait in the window: **back-end bound** (memory). The cure: layouts, blocks and prefetches (tasks 5 and 6, week 25).",
      },
      code: {
        pattern: ["RRRF", "RRFF", "RRRF", "FFFF", "RRFF", "FFFF"],
        text: "A large program. Its instructions do not fit in the instruction cache, and the front end delivers too few micro-ops: **front-end bound**. The cure: the compiler with a profile, and BOLT (below).",
      },
      good: {
        pattern: ["RRRR", "RRRR", "RRRB", "RRRR", "RRRR", "RRRF", "RRRR", "RRRR"],
        text: "A loop that the core likes: almost all slots retire. Only fewer instructions make it faster: a better algorithm, or SIMD.",
      },
    };
    const ui = frame(fig, {
      title: "Where the slots of a core go (a model: 4 slots in each cycle)", kicker: "Model",
      tabs: [["chain", "A chain"], ["branch", "A random branch"], ["memory", "Waits for memory"], ["code", "Too much code"], ["good", "A good loop"]],
      tab: "chain", onTab: (k) => show(k),
    });
    ui.stage.classList.add("is-plain");
    const W = 640, X0 = 70, CW = (W - X0 - 10) / CYCLES, CH = 22, Y0 = 24, H = Y0 + WIDTH * CH + 34;
    const svg = chart(ui.stage, W, H);
    const legend = h("div", { class: "pf-legend" });
    ui.stage.appendChild(legend);
    function show(key) {
      const prog = PROGRAMS[key];
      svg.textContent = "";
      const count = { R: 0, S: 0, F: 0, B: 0 };
      label(svg, X0 - 10, 11, "cycle", "st-tick", "end");
      for (let c = 0; c < CYCLES; c += 4) label(svg, X0 + (c + 0.5) * CW, 11, String(c), "st-tick");
      for (let k = 0; k < WIDTH; k++) label(svg, X0 - 10, Y0 + k * CH + CH / 2, `slot ${k + 1}`, "st-tick", "end");
      for (let c = 0; c < CYCLES; c++) {
        const col = prog.pattern[c % prog.pattern.length];
        for (let k = 0; k < WIDTH; k++) {
          const t = col[k];
          count[t]++;
          rect(svg, X0 + c * CW, Y0 + k * CH, CW, CH, `pf-td is-${t}`, 3);
          label(svg, X0 + (c + 0.5) * CW, Y0 + k * CH + CH / 2, t, `pf-tdlbl is-${t}`);
        }
      }
      // one bar with the shares of the four classes
      const total = CYCLES * WIDTH, by = Y0 + WIDTH * CH + 12;
      let x = X0;
      for (const t of ["R", "S", "F", "B"]) {
        const w = (count[t] / total) * CYCLES * CW;
        if (w > 0) rect(svg, x, by, w, 14, `pf-td is-${t}`, 3);
        x += w;
      }
      label(svg, X0 - 10, by + 7, "shares", "st-tick", "end");
      legend.textContent = "";
      for (const t of ["R", "S", "F", "B"]) legend.append(h("span", { class: `pf-key is-${t}` }, `${t}: ${CLASS[t]}`, h("b", { text: `${Math.round((100 * count[t]) / total)} %` })));
      ui.setCaption(prog.text);
    }
    show("chain");
  });

  /* ======================================================= the roofline */
  register("roofline", (fig) => {
    const DEG = [1, 2, 4, 8, 16, 32, 64];
    // Measured on 256 MB of values: the peak in GFLOP/s, the memory in GB/s, and the GFLOP/s of the polynomial for each degree.
    const M = {
      1: { peak: 123, mem: 14, pts: [2.2, 4.4, 8.4, 17.5, 34.9, 72.8, 98.6] },
      2: { peak: 246, mem: 28, pts: [4.3, 8.7, 16.6, 34.9, 68.9, 140.1, 197.0] },
      4: { peak: 491, mem: 53.9, pts: [8.4, 17.2, 32.7, 70.2, 136.6, 276.6, 392.7] },
    };
    let threads = 4, di = 4;
    const ui = frame(fig, { title: "The roofline of our 4 cores, and a polynomial under it", kicker: "Measured" });
    ui.stage.classList.add("is-plain");
    const W = 640, H = 330, L = 56, R = 18, TOP = 18, BOT = 46;
    const PW = W - L - R, PH = H - TOP - BOT, BASE = H - BOT;
    const X0 = 0.1, X1 = 100, Y0 = 1, Y1 = 1000;
    const px = (i) => L + (Math.log(i / X0) / Math.log(X1 / X0)) * PW;
    const py = (g) => BASE - (Math.log(g / Y0) / Math.log(Y1 / Y0)) * PH;
    const svg = chart(ui.stage, W, H);
    const tools = toolbar(ui);
    toggle(tools, "Threads", [[1, "1"], [2, "2"], [4, "4"]], threads, (k) => { threads = k; draw(); });
    slider(tools, "Degree of the polynomial", { min: 0, max: DEG.length - 1, step: 1, value: di, format: (v) => String(DEG[v]) }, (v) => { di = v; draw(); });
    const intensity = (d) => (2 * d) / 12;  // 2 operations for each step of Horner's rule, 12 bytes for each value
    const roofPath = (m) => `M${fx(px(X0))} ${fx(py(X0 * m.mem))}L${fx(px(m.peak / m.mem))} ${fx(py(m.peak))}L${fx(px(X1))} ${fx(py(m.peak))}`;
    function draw() {
      const m = M[threads];
      svg.textContent = "";
      for (const g of [1, 10, 100, 1000]) {
        seg(svg, L, py(g), W - R, py(g), "st-grid");
        label(svg, L - 7, py(g), String(g), "st-tick", "end");
      }
      for (const i of [0.1, 0.3, 1, 3, 10, 30, 100]) {
        seg(svg, px(i), TOP, px(i), BASE, "st-grid");
        label(svg, px(i), BASE + 13, String(i), "st-tick");
      }
      seg(svg, L, BASE, W - R, BASE, "vz-axis");
      label(svg, L + PW / 2, H - 8, "operations for each byte (arithmetic intensity)", "st-axis");
      label(svg, 14, TOP + PH / 2, "GFLOP/s", "st-axis").setAttribute("transform", `rotate(-90 14 ${fx(TOP + PH / 2)})`);
      for (const t of [1, 2, 4]) if (t !== threads) s("path", { d: roofPath(M[t]), class: "pf-roof is-faded" }, svg);
      s("path", { d: roofPath(m), class: "pf-roof" }, svg);
      const ridge = m.peak / m.mem;
      const tag = (x, y, t) => {  // a label on a background, its right end at x
        rect(svg, x - t.length * 6.1 - 8, y - 9, t.length * 6.1 + 12, 18, "pf-lblbg", 4);
        label(svg, x - 2, y, t, "pf-rooflbl", "end");
      };
      tag(px(X1) - 4, py(m.peak) - 14, `the peak: ${m.peak} GFLOP/s`);
      tag(px(0.5) - 8, py(0.5 * m.mem) - 16, `the memory: ${Math.round(m.mem)} GB/s`);
      label(svg, (L + px(ridge)) / 2, BASE - 10, "the memory is the limit", "st-tick");
      label(svg, (px(ridge) + px(X1)) / 2, BASE - 10, "the computation is the limit", "st-tick");
      seg(svg, px(ridge), py(m.peak), px(ridge), BASE, "pf-ridge");
      const d = DEG[di], I = intensity(d), g = m.pts[di];
      const roof = Math.min(m.peak, I * m.mem);
      seg(svg, px(I), py(g), px(I), py(roof), "pf-gap");
      DEG.forEach((dd, k) => s("circle", { cx: fx(px(intensity(dd))), cy: fx(py(m.pts[k])), r: k === di ? 6 : 4, class: `pf-pt${k === di ? " is-on" : ""}` }, svg));
      label(svg, px(I) + 10, py(g) + 9, `degree ${d}`, "st-lbl", "start");
      const byMemory = I * m.mem < m.peak;
      ui.setCaption(`Degree ${d} on ${plural(threads, "thread")}: ${I.toFixed(2)} operations for each byte. The roof at this place is ${roof.toFixed(roof < 100 ? 1 : 0)} GFLOP/s, and the limit is **${byMemory ? "the memory" : "the computation"}**. The loop reaches ${g} GFLOP/s: **${Math.round((100 * g) / roof)} %** of the roof. ${byMemory ? "Faster instructions do not help this loop. Only fewer bytes help." : "Here SIMD, chains and threads help, and the loop has all the data that it needs."}`);
    }
    draw();
  });
})();
