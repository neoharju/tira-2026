(window.TiraScenes ||= []).push({
  id: "fireflies", opens: true,
  title: "Lanterns and fireflies",
  alt: "A meadow at night with 1,200 fireflies, which form six groups, and six lanterns in different colours. At the beginning, the fireflies are pale. Then each firefly takes the colour of the nearest lantern, and each lantern floats to the middle of its fireflies and leaves a thin trail. After 14 rounds, nothing changes any more. Two lanterns share one group at the top left, and one lantern hangs between two groups on the right. In the last step, a click sends the lantern with the fewest fireflies to a new place, and the rounds begin again. If it goes to one of the two groups on the right, each group gets its own lantern.",
  steps: [
    { say: "The fireflies are our vectors, and the six lanterns are the centroids. They still hang at random places, so most of them are far from the middle of a group.", hold: 6.5 },
    { say: "In the first half of a round, every firefly takes the colour of the nearest lantern. For this, we need its distance to all of the lanterns.", hold: 6 },
    { say: "Then every lantern floats to the middle of its fireflies. Some of the fireflies are now nearer to another lantern, so we need another round.", hold: 6 },
    { say: "After 14 rounds, nothing changes any more. But two lanterns share one group on the left, and the pale one hangs between two groups. More rounds wouldn't help here.", hold: 15 },
    { say: "Click on a place in the meadow, and the lantern with the fewest fireflies flies there. Can you give every group its own lantern?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
