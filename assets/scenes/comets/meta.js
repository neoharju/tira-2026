(window.TiraScenes ||= []).push({
  id: "comets", opens: true,
  title: "One telescope for fifteen comets",
  alt: "A clear mountain night centred on an observatory. Fifteen comets cross the sky from left to right along parallel tracks at identical speed, while the telescope tracks one at a time with a turquoise beam. Comets followed from start to finish glow turquoise; missed ones turn red. Picking the shortest comet first captures three. Picking the earliest-starting comet captures only two, as the second spans half the night. Picking the earliest-ending comet captures five, the maximum possible. Finally, clicking comets lets you build your own schedule.",
  steps: [
    { say: "Each comet is an interval with a start and a finish, and our telescope can track only one at a time. How many can we observe in full?", hold: 7 },
    { say: "Picking the shortest available comet looks tempting. Unfortunately, a brief comet can straddle two longer ones, costing us both for the sake of one.", hold: 12 },
    { say: "What if we always pick the comet that starts first? The second one hogs the telescope for half the night while the rest of the sky streams past.", hold: 12 },
    { say: "The winning rule is to pick the comet that finishes earliest. That frees the telescope as soon as possible, leaving the maximum room for what follows.", hold: 12 },
    { say: "Click the comets you want to track. Can you find a schedule that matches five?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
