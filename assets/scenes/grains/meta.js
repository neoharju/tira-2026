(window.TiraScenes ||= []).push({
  id: "grains", opens: true,
  title: "Counters as hourglass necks",
  alt: "A set of 1,200 keys, rendered as coloured sand grains in eight hues, one per digit value, sits in eight tall hourglasses with narrow necks. When the necks open, each lets only one grain pass per step, building an eight-column histogram below until the fullest glass (digit 3) finally empties after 273 steps. Next, the grains are partitioned across four blocks, each with its own eight slender glasses, producing four local histograms on shelves in just 77 steps. The blocks then merge their columns into the global histogram on the floor in turn, requiring just 32 additions in total. Finally, clicking any glass skews a third of all keys to that digit and restarts the count.",
  steps: [
    { say: "The keys queue above their counters. No matter how many threads we throw at it, an atomic counter acts like an hourglass neck: only one grain passes at a time.", hold: 8.5 },
    { say: "All eight necks drain in parallel. Most empty quickly, leaving the whole GPU waiting on whichever digit occurs most often.", hold: 11.5 },
    { say: "Now each block keeps private counters in shared memory. Because it tallies only its own slice of keys, every queue behind a neck shrinks dramatically.", hold: 8 },
    { say: "At the end, each block folds its local counts into global GPU memory. No matter how tall a column grew, it's just a single integer requiring one addition.", hold: 8.5 },
    { say: "Click a glass to skew a third of all keys to its digit. How much do per-block histograms help under heavy skew?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 690),
});
