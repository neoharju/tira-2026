(window.TiraScenes ||= []).push({
  id: "drops", opens: true,
  title: "A sum on a misted window",
  alt: "A misted windowpane at night against the blurred lights of a town, with 32 raindrops of varying sizes clinging along the top edge. First, the drops trickle down one after another to a single point near the bottom, merging into one large drop over 32 serial steps. Next, neighbouring drops coalesce in pairs simultaneously; after five rounds, a single drop remains and the clear trails through the mist trace a binary tree. In the fourth step, 256 smaller drops condense into eight drops over five parallel rounds, which then merge into the final drop at the bottom in eight steps. Finally, each click doubles the count of drops, up to 512 drops in nine rounds.",
  steps: [
    { say: "Each drop is a number whose value is its volume; whenever two drops merge, we get their sum. How fast can we total them all?", hold: 8.5 },
    { say: "With a single atomic accumulator, the drops must trickle down one by one. We have plenty of threads, yet everyone queues behind the same shared sum.", hold: 11 },
    { say: "Inside a warp, lanes combine their values in pairs. The total is still 31 additions, but running them in parallel finishes in just five rounds.", hold: 10 },
    { say: "A block runs eight warps in lockstep. Their eight partial sums meet in shared memory, where a single thread adds the final eight.", hold: 13 },
    { say: "Click the window to double the number of drops. How many extra rounds does each doubling cost?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
