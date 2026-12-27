/* The queue of a service as a lake. A request is a little water: it comes in at the top and leaves through the outlet at the bottom, in the order in which it came. The outlet lets 1,000 requests out per
   second, so the height of the lake says how long new water has to wait. DEEP: the height of 1,000 requests, which is one second. */
"use strict";
const OUT = 1000, FLOOR = -2.86, DEEP = 2.72, PATIENCE = 1000, STRIPE = 250;
/* left: how many requests have gone out. So water at the height of h requests has the number left + h, and its colour only depends on this number. late: the numbers that waited for too long, from … to */
const Flood = {
  t: 0, left: 0, q: 0, rate: 900, over: 0, late: [-1, -1], lost: 0, came: 0, tooLate: 0,
  begin() { Object.assign(this, { t: 0, left: 1e4, q: 0, rate: 900, over: 0, late: [-1, -1], lost: 0, came: 0, tooLate: 0 }); },
  /* plan: [[until, requests per second], …], room: the limit of the queue, or Infinity */
  go(dt, plan, room) {
    const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.t += h; const part = plan.find((p) => this.t < p[0]) || plan[plan.length - 1]; this.rate = part[1]; let more = this.rate * h; const out = Math.min(this.q + more, OUT * h); const free = room - (this.q - out); if (more > free) { this.lost += more - free; this.over = (more - free) / h; more = free; } else this.over = 0;
      if (this.q > PATIENCE) { const at = this.left + this.q; if (this.late[0] < 0 || at > this.late[1] + 5) this.late = [at, at]; this.late[1] = at + more; this.tooLate += more; } this.came += more; this.q += more - out; this.left += out;
    }
  },
};
/* The steps: how long they run in seconds of the service, what comes in, and the height of the overflow. from: the step whose end is the beginning of this one */
const LONG = 1e9, PARTS = [
  { time: 4, plan: [[LONG, 900]] },
  { time: 4.9, plan: [[LONG, 1200]] },
  { time: 5.1, plan: [[LONG, 1200]] },
  { time: 20.5, plan: [[LONG, 900]] },
  { time: 13, plan: [[1, 900], [11, 1200], [LONG, 900]], room: 500, fresh: true },
  { time: 0, plan: [[LONG, 900]], room: 500, fresh: true },
];
