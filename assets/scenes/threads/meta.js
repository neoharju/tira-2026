(window.TiraScenes ||= []).push({
  id: "threads", opens: true,
  title: "k-means with elastic threads",
  alt: "A dark meadow at night with 190 drops of dew, which lie in four loose groups. Four balls of glass in turquoise, yellow, red and green hang above them, three of them close together. First an elastic thread grows from every drop to its nearest ball, and lines of light on the ground show the borders between the balls. Then the threads pull, and every ball swings to the mean of its drops. After this, some drops are closer to another ball, so their threads move there. The two steps are repeated until nothing changes any more, and at the end each group has its own ball. In the last step, the balls can be dragged to other places, and the threads pull them from there.",
  steps: [
    { say: "Our vectors are drops of dew in a meadow, and there seem to be four groups. We start with four balls at arbitrary places above them.", hold: 6.5 },
    { say: "Every drop gets an elastic thread to its nearest ball. The lines on the ground show where two balls are equally far away.", hold: 6.5 },
    { say: "Now we let go of the balls. Since a longer thread pulls harder, every ball comes to rest exactly at the mean of its drops.", hold: 6.5 },
    { say: "Having moved, a ball may no longer be the nearest one for all of its drops. Their threads simply move over to another ball.", hold: 6 },
    { say: "We repeat the two steps, with the threads getting shorter every time. At some point nothing changes any more, and we're done.", hold: 14.5 },
    { say: "Does the start matter? Drag the balls to other places, for example two of them into the same group, and see where they end up.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
