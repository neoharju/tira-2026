(window.TiraScenes ||= []).push({
  id: "braid", opens: true,
  title: "Sixteen ribbons in a sorting network",
  alt: "Sixteen parallel lanes run from left to right across dark ground, linked by 80 thin comparator lines arranged in ten stages of eight pairs each. Sixteen values enter on the left as glowing ribbons, colored from blue for the smallest to yellow for the largest. At every comparator, the two ribbons swap lanes if the larger value sits above the smaller, and otherwise stay put; by the right-hand edge, every color emerges in sorted order. Next, a fresh set of values follows different crossings through the exact same wiring. After that, the input consists solely of blue ribbons for zeros and yellow ones for ones, and every zero finishes above every one. Finally, each click sends a new batch of values through the network.",
  steps: [
    { say: "Sixteen values line up on the left, colored by size. Every comparator on the ground is fixed in advance, regardless of the input.", hold: 7 },
    { say: "At each comparator, the two ribbons swap if they're out of order. Not a single branch is needed, because no outcome ever alters what gets compared next.", hold: 11 },
    { say: "Fresh inputs take different crossings, yet the wiring never changes. This maps directly to SIMD: all eight pairs in a stage can be compared in a single vector step.", hold: 11 },
    { say: "Does this work for every input? By the zero-one principle, it suffices to test zeros and ones: if they always emerge in order, arbitrary values must too.", hold: 11 },
    { say: "Click to send 16 new values through the network. How many of the 80 comparators swap this time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
