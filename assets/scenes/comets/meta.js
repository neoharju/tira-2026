(window.TiraScenes ||= []).push({
  id: "comets", opens: true,
  title: "One telescope for fifteen comets",
  alt: "A clear night over mountains, with an observatory in the middle. Fifteen comets fly from left to right on their own paths, and all of them move at the same speed. The telescope can only follow one of them at a time, with a turquoise beam. Comets that it follows from beginning to end turn turquoise, and those that it misses turn red. If it takes the shortest comet first, it sees three. If it takes the comet that begins first, it sees two, because the second one lasts for half of the night. If it takes the comet that ends first, it sees five, and this is the largest possible number. In the last step, you choose the comets with a click.",
  steps: [
    { say: "Every comet is an event with a start and an end, and our telescope can only follow one at a time. How many comets can it see from beginning to end?", hold: 7 },
    { say: "Let's take the shortest comet first, and then the shortest one that still fits. But such a comet can lie between two longer ones, and then we lose both of them.", hold: 12 },
    { say: "What if we always take the comet that begins first? The second one keeps the telescope busy for half of the night, and everything else flies past in the meantime.", hold: 12 },
    { say: "It's best to take the comet that ends first. The telescope is then free again as early as possible, which leaves the most time for all the others.", hold: 12 },
    { say: "Click on the comets that you want to see. Can you find a choice that is as good as the last one?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
