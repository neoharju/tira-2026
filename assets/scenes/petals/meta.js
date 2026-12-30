(window.TiraScenes ||= []).push({
  id: "petals", opens: true,
  title: "The sum of six lights",
  alt: "Six glass flowers, each with six petals, lie in a ring on a dark floor to represent GPUs 0 to 5, each glowing in its own colour: blue, turquoise, yellow, red, orange and green. In the second step, the flowers send all of their petals to GPU 0 one after another; GPU 0 turns white and sends the summed petals back the same way, completing at time 60. In the third step, every flower passes a single petal simultaneously to the next flower for five rounds; the colours add as they travel, and by time 5 each GPU holds one pure white petal. In the fourth step, those white petals travel around the ring, leaving every petal white by time 10. In the last step, clicking a flower switches its light off or on.",
  steps: [
    { say: "Each GPU holds an array in its own colour, split into six slices. All six colours sum to white, and we want that total in every petal of every GPU.", hold: 8 },
    { say: "The obvious plan gathers everything onto GPU 0 and broadcasts the sums back. The clock counts serial transfers — and almost every GPU spends the time sitting idle.", hold: 12 },
    { say: "In a ring, every GPU transmits in parallel. Each petal absorbs the colour of every GPU it visits until, five steps later, every GPU holds one complete white petal.", hold: 8.5 },
    { say: "Now those white petals make one more lap around the ring, copied straight into place. Six times faster, and every GPU has the full sum.", hold: 8.5 },
    { say: "Click any flower to switch off its light. What colour do the remaining flowers converge to?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.53, 680),
});
