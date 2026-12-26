/* What the paper does in each step. The state is where we are between open and folded: level (which fold) and p (how far, 0 to 1). Everything else follows from it.
   Each step only says where the paper should be (how many folds, for which number), and run() brings it there from any other state, so jumps and
   steps back work in the middle of a motion. */
"use strict";
const GOAL = 11;                                                          // the index of 37
const BACK = [0.085, 0.095, 0.11, 0.13];                                  // how far a fold springs open again, in radians
const LOOK_TIME = 0.95, FOLD_TIME = [1.75, 1.6, 1.45, 1.3], OPEN_TIME = [1.35, 1.1, 0.95, 0.85];      // seconds
const TURN = [0.2, 2.35, 2.6];                                            // step 5: when the packet turns, when it turns back, and when it starts to open

const Story = {
  step: 0, goal: GOAL, level: 0, p: 0, aim: { goal: GOAL, folds: 0 }, look: 0, show: -1, used: false,
  back: spring(0, { half: 0.11, bounce: 0.35 }), turn: spring(0, { half: 0.24 }), air: spring(0, { half: 0.2 }),
  /* The creases: kinks is what we see, rest is where they go. One angle for each border between two numbers. */
  kinks: new Float64Array(CELLS + 1), rest: new Float64Array(CELLS + 1),
  /* The marks lie in the paper like ink. wet: how far the brush has come, full: how strong the ink is. over: the number under the pointer */
  marks: Array.from({ length: CELLS }, () => ({ cur: { on: false, wet: 0, full: 0 }, ok: { on: false, wet: 0, full: 0 }, hover: 0 })), over: -1,

  folds() { return this.level + this.p; },
  target() { return this.aim.goal === this.goal ? this.aim.folds : 0; },      // for another number the strip has to be open first
  probe(k) { return foldsFor(this.goal)[k].c; },

  go(i, instant) {
    const folds = i <= 4 ? i : 0; this.step = i; this.show = -1;
    if (instant) { this.aim = { goal: GOAL, folds }; this.jump(); return; }
    if (i === 5) { this.aim = { goal: GOAL, folds: 4 }; this.show = 0; } else this.aim = { goal: i === 6 ? this.goal : GOAL, folds };
  },
  /* Free play: a click on a number folds the strip around it, and a click on the packet opens it again. cell is -1 if there was no number. */
  click(cell) {
    if (cell >= 0 && !(this.aim.folds && cell === this.aim.goal)) this.aim = { goal: cell, folds: 4 }; else if (this.aim.folds) this.aim = { goal: this.goal, folds: 0 }; this.used = true;
  },
  /* At once in the final state */
  jump() {
    const { goal, folds } = this.aim; this.goal = goal; this.level = Math.max(0, folds - 1); this.p = folds ? 1 : 0; this.look = 0; this.show = -1; this.back.set(folds ? BACK[folds - 1] : 0); this.turn.set(0); this.air.set(0);
    const made = this.step >= 5 ? 4 : folds, K = kinksOf(goal); this.each((j, k) => { this.rest[j] = this.kinks[j] = k < made ? K[j] : 0; });
    this.colour(); for (const m of this.marks) for (const q of [m.cur, m.ok]) q.wet = q.full = q.on ? 1 : 0;
  },
  /* Calls f(border, fold) for all borders. Each fold goes through all layers, so the first one makes 1 crease, and the next ones 2, 4 and 8. */
  each(f) { foldsFor(this.goal).forEach(({ c }, k) => { const S = stackOf(this.goal, k); for (let j = 1; j < CELLS; j++) if (S.base[j * PER] === c * PER) f(j, k); }); },

  /* The number that we compare with gets a blue ring, and the one that we've found a green one. */
  colour() {
    const f = this.folds(), still = this.p === 1 || f === 0, folding = f < this.target(), done = this.level === 3 && this.p === 1;
    const k = done ? -1 : folding ? (still ? Math.round(f) : this.level) : this.step < 5 ? Math.ceil(f - 0.02) - 1 : -1, probe = k >= 0 && k < 4 ? this.probe(k) : -1;
    const found = done || (this.step >= 5 && !folding && this.goal === this.aim.goal) ? this.goal : -1; this.marks.forEach((m, i) => { m.cur.on = i === probe; m.ok.on = i === found; });
  },

  /* One picture later. The result says whether something still moves. */
  run(dt) {
    let on = this.fold(dt); if (this.turnAround(dt)) on = true;
    for (const s of [this.back, this.turn, this.air]) if (s.go(dt)) on = true;
    if (this.creases(dt)) on = true;
    this.colour(); if (this.ink(dt)) on = true; return on;
  },
  fold(dt) {
    const f = this.folds(), target = this.target();
    if (f === 0 && this.aim.goal !== this.goal) { this.goal = this.aim.goal; return true; }
    /* A jump over several steps is quicker, and free play too. */
    const pace = this.step === 6 ? 0.7 : Math.abs(target - f) > 1.01 && !(this.step === 5 && f > target) ? 0.5 : 1;
    if (f < target) {
      if (f === 0 || this.p === 1) { this.look += dt / pace; this.back.to = 0; if (this.look > LOOK_TIME && this.back.x < 0.003) { this.level = Math.round(f); this.p = 0.0001; this.look = 0; this.back.set(0); } return true; }      // first look at the number, and then fold
      this.p = Math.min(1, this.p + dt / (FOLD_TIME[this.level] * pace)); if (this.p > 0.86) this.back.to = BACK[this.level];
      if (this.p === 1) { const K = kinksOf(this.goal); this.look = 0; this.each((j, k) => { if (k === this.level) this.rest[j] = this.kinks[j] = K[j]; }); }
      return true;
    }
    this.look = 0; if (f === target) { if (this.p === 1) this.back.to = BACK[this.level]; return false; }
    this.p -= dt / (OPEN_TIME[this.level] * pace); if (this.p < 1e-6) this.p = 0; if (this.p < 0.35) this.back.to = 0;
    if (this.p === 0 && this.level > 0) { this.level--; this.p = 1; this.back.set(0); }
    if (this.folds() < 0.0005) this.level = this.p = 0; return true;
  },
  /* Step 5: the packet turns, so that we see its 16 layers. Then it opens, one fold after the other, and each time the strip is twice as long. */
  turnAround(dt) {
    if (this.show < 0) { this.turn.to = this.air.to = 0; return false; } if (this.folds() < 4) return true;
    this.show += dt; this.turn.to = this.air.to = this.show > TURN[0] && this.show < TURN[1] ? 1 : 0; if (this.show > TURN[2]) { this.show = -1; this.aim = { goal: this.goal, folds: 0 }; } return true;
  },
  /* A crease stays in the paper. After a step back it's smoothed out again, so each step always looks the same. */
  creases(dt) {
    const f = this.folds(), made = this.step >= 5 ? 4 : Math.max(this.step, Math.ceil(f)); let on = false;
    if (made < 4) this.each((j, k) => { if (k >= made) this.rest[j] = 0; }); else if (f === 0 && !this.aim.folds) { const K = kinksOf(this.goal); this.each((j) => { this.rest[j] ||= K[j]; }); }
    for (let j = 1; j < CELLS; j++) { const d = this.rest[j] - this.kinks[j]; if (Math.abs(d) > 2e-4) { this.kinks[j] += d * (1 - Math.exp(-dt * 7)); on = true; } else this.kinks[j] = this.rest[j]; } return on;
  },
  ink(dt) {
    let on = false; const near = (q, to, speed) => { const old = q; q = to > q ? Math.min(to, q + dt * speed) : Math.max(to, q - dt * speed); if (q !== old) on = true; return q; };
    this.marks.forEach((m, i) => {
      for (const q of [m.cur, m.ok]) { if (q.on) { q.full = near(q.full, 1, 6); q.wet = near(q.wet, 1, 1.9 * (1.12 - q.wet)); } else { q.full = near(q.full, 0, 2.4); if (!q.full) q.wet = 0; } }
      m.hover = near(m.hover, this.step === 6 && i === (this.aim.folds ? this.aim.goal : this.over) && !m.ok.on ? 1 : 0, 5);      // a pale ring: the number under the pointer, and then the one that we look for
    }); return on;
  },
  /* How much the open strip is curved, in radians. A packet of several layers is stiffer and stands almost straight. */
  wave() { const W = [this.step >= 5 || this.used ? 0.12 : 0.24, 0.055, 0.03, 0.012, 0]; return blend(W[this.level], W[this.level + 1], ease(0, 0.6, this.p)); },
};
