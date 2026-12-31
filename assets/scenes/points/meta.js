(window.TiraScenes ||= []).push({
  id: "points", opens: true,
  title: "A train that must guess its track",
  alt: "A railway line winding through a night clearing, running left to right before looping back. Along the route, the line splits twenty times into twin tracks that soon rejoin, each junction marked by a blue or yellow signal lamp: blue calls for the upper track, yellow for the lower. In the second step, the train must commit to a track before seeing the lamp. Facing random colors, it guesses wrong nine times; each misprediction forces it to brake, reverse to the switch and take the other branch, staining the wrong stretch red for a total of 247 cycles. In the third step, ten blue lamps precede ten yellow ones, leaving just two mispredictions and 72 cycles. In the fourth step, a single straight branchless track replaces the junctions, finishing in 40 cycles. In the final step, clicking any lamp flips its color.",
  steps: [
    { say: "Blue lamps mean true and yellow mean false, each with its own branch track. The snag: the train only sees a lamp after it has already passed the switch.", hold: 8 },
    { say: "So the CPU core guesses from recent lamps. On random data it guesses wrong nearly half the time, and reversing a mispredicted branch costs more than flying cleanly past all twenty lamps.", hold: 22 },
    { say: "Sort the exact same lamps and prediction becomes much easier. Only the switch from blue to yellow catches the predictor out, and two misses later it expects yellow.", hold: 9 },
    { say: "Remove the branch and one straight track remains. The train works slightly harder at each lamp, yet colors can never trip it up.", hold: 7 },
    { say: "Click any lamp to flip its color. Can you craft a pattern that fools the predictor almost every time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
