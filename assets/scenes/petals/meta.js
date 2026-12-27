(window.TiraScenes ||= []).push({
  id: "petals", opens: true,
  title: "The sum of six lights",
  alt: "Six flowers of glass with six petals lie in a ring on a dark floor. They are the GPUs 0 to 5, and every flower shines in a colour of its own: blue, turquoise, yellow, red, orange and green. In the second step, the flowers send all of their petals to GPU 0, one flower after the other. This flower turns white, and then its petals fly back to the others in the same way, until all petals are white at the time 60. In the third step, all flowers send a single petal to the next one at the same time, five times. The colours mix, and at the time 5 every flower has one white petal. In the fourth step, the white petals go around the ring, and all petals are white at the time 10. In the last step, a click on a flower turns its light off or on.",
  steps: [
    { say: "Every GPU has an array in a colour of its own, cut into six pieces. All six colours together give white, and we want this sum in every petal of every GPU.", hold: 8 },
    { say: "We could collect everything on GPU 0 and send the sums back. The clock counts the pieces that follow one another, and nearly all of the GPUs are merely waiting.", hold: 12 },
    { say: "In a ring, everybody sends at once. A petal takes up the colour of every GPU that it visits, and in the end each GPU has a single petal that is complete.", hold: 8.5 },
    { say: "The white petals now go around the ring once more. They only need to be copied this time, and soon the sum is everywhere.", hold: 8.5 },
    { say: "Click on a flower to turn off its light. Which colour do the others end up with?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.53, 680),
});
