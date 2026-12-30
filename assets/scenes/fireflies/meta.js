(window.TiraScenes ||= []).push({
  id: "fireflies", opens: true,
  title: "Lanterns and fireflies",
  alt: "A nocturnal meadow dotted with 1,200 fireflies gathered into six natural clusters, alongside six coloured lanterns. Initially pale, each firefly adopts the colour of its nearest lantern; each lantern then drifts to the mean position of its fireflies, leaving a faint trail behind. After 14 iterations the layout freezes in a poor local minimum: two lanterns split a single cluster at the top left while one pale lantern hovers midway between two clusters on the right. Finally, clicking anywhere in the meadow moves the sparsest lantern there and restarts the iterations; placing it inside either right-hand cluster lets every cluster claim a lantern of its own.",
  steps: [
    { say: "The fireflies are our data vectors and the six lanterns are centroids, initially scattered at random across the meadow.", hold: 6.5 },
    { say: "First, each firefly adopts the colour of its nearest lantern, which requires checking its distance to all six.", hold: 6 },
    { say: "Next, each lantern drifts to the centre of its swarm. Some fireflies now lie closer to a rival lantern, calling for another round.", hold: 6 },
    { say: "After 14 rounds everything converges — to a local minimum. Two lanterns split one cluster on the left while the pale lantern straddles two on the right, and no number of extra rounds will unstick them.", hold: 15 },
    { say: "Click anywhere in the meadow to relocate the sparsest lantern there. Can you guide every cluster to a lantern of its own?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
