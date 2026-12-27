/* A sort network for 16 values with ten steps. In every step there are eight pairs of lanes, and the smaller value goes to the lower lane. */
"use strict";
const LANES = 16;
const NETWORK = (() => { const steps = []; for (let k = 2; k <= LANES; k *= 2) { const first = []; for (let b = 0; b < LANES; b += k) for (let i = 0; i < k / 2; i++) first.push([b + i, b + k - 1 - i]); steps.push(first); for (let h = k / 4; h >= 1; h /= 2) { const s = []; for (let b = 0; b < LANES; b += 2 * h) for (let i = 0; i < h; i++) s.push([b + i, b + i + h]); steps.push(s); } } return steps; })();
/* lanes[v][s]: the lane of the value that began in lane v, after s steps. swaps[s][g]: did the pair g change places? */
function send(values) { const at = values.map((_, i) => i), lanes = values.map((_, i) => [i]), swaps = []; for (const step of NETWORK) { swaps.push(step.map(([a, b]) => { if (values[at[a]] <= values[at[b]]) return false; [at[a], at[b]] = [at[b], at[a]]; return true; })); at.forEach((v, lane) => { lanes[v].push(lane); }); } return { lanes, swaps, out: at.map((v) => values[v]), count: swaps.flat().filter((x) => x).length }; }
function shuffled(seed) { const r = random(seed), a = Array.from({ length: LANES }, (_, i) => i); for (let i = LANES - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
