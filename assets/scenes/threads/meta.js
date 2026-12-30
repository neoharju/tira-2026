(window.TiraScenes ||= []).push({
  id: "threads", opens: true,
  title: "k-means with elastic threads",
  alt: "A dark meadow at night dotted with 190 dewdrops lying in four loose clusters, with four glass spheres — turquoise, yellow, red and green — hovering above them, three bunched close together. First, an elastic thread stretches from every dewdrop to its nearest sphere, while glowing lines on the ground mark the boundaries between the spheres. Released, the threads pull each sphere to the mean of its drops. Some drops now lie closer to a different sphere, so their threads switch over. Repeating those two steps until nothing moves leaves each cluster with its own sphere. In the last step, you can drag the spheres to new starting spots and watch where the threads settle.",
  steps: [
    { say: "Our vectors sit as dewdrops in a meadow, forming four loose clusters. We suspend four spheres at arbitrary spots above them.", hold: 6.5 },
    { say: "Each drop attaches an elastic thread to its nearest sphere, while the glowing ground lines trace the exact midlines between neighbouring spheres.", hold: 6.5 },
    { say: "Now we let go. Because longer elastic threads pull harder, every sphere swings straight to the exact mean of its drops.", hold: 6.5 },
    { say: "Having moved, a sphere may no longer be nearest to all its drops. Their threads simply snap across to a closer one.", hold: 6 },
    { say: "We alternate those two steps, shortening the threads each round, until no drop switches sides and the spheres settle.", hold: 14.5 },
    { say: "Does the starting layout matter? Drag the spheres elsewhere — try dropping two into the same cluster — and see where they land.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
