(window.TiraScenes ||= []).push({
  id: "deltas", opens: true,
  title: "Two rivers to the sea",
  alt: "Two moonlit river deltas viewed from above at night, both fanning out into 64 channels at the coast. On the left, each channel forks into 2 across 6 levels; on the right, each forks into 4 across just 3 levels. A glowing key descends both deltas simultaneously, pausing at every level until the next child channels illuminate before choosing one. By the time the right-hand key reaches the sea after 3 levels and 12 comparisons, the left-hand key is only halfway down its 6 levels, and ultimately performs the same 12 comparisons.",
  steps: [
    { say: "Both heaps span 64 keys at the base. On the left each node has 2 children; on the right it has 4. Which descent is faster?", hold: 6.5 },
    { say: "At each level, the key stalls for memory. On the right, all 4 children sit side by side, arriving together just as fast as 2.", hold: 7 },
    { say: "Both keys perform the exact same number of comparisons. Yet the four-way heap stalls half as often, reaching the sea while the binary heap is still halfway down.", hold: 9 },
    { say: "Click to release another key. Can the binary delta on the left ever win the race?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
