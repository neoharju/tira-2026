(window.TiraScenes ||= []).push({
  id: "deltas", opens: true,
  title: "Two rivers to the sea",
  alt: "Two river deltas at night, seen from above, with moonlight on the water. Both reach the sea with 64 channels. On the left, every channel splits into 2, so there are 6 levels, and on the right, it splits into 4, so there are only 3. A light, which is the key, goes down in both deltas at the same time. On every level it stops until the next channels are lit, and then it takes one of them. When the light on the right has reached the sea after 3 levels and 12 comparisons, the one on the left has only finished 3 of its 6 levels. In the end, it also needs 12 comparisons.",
  steps: [
    { say: "Two heaps have the same number of keys on their lowest level. On the left, every key has 2 children, and on the right it has 4. Which way down is shorter?", hold: 6.5 },
    { say: "The key must wait on every level until its children have come from memory. The 4 children on the right are neighbours, so they arrive together and take no longer than 2.", hold: 7 },
    { say: "Both keys are compared equally often on their way down. But the one on the right waits only half as many times, and it's already there when the other one is halfway.", hold: 9 },
    { say: "Click to send another key down. Can the left one ever be first?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
