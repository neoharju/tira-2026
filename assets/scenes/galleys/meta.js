(window.TiraScenes ||= []).push({
  id: "galleys", opens: true,
  title: "A warp as a ship with 32 oars",
  alt: "Ships with 32 oars are seen from above on a dark sea in the light of the moon. A lamp at the stern flashes with every stroke of the drum, and a dashed line on the right is the goal. The number of strokes stands above each ship. In the first step, all oars pull together, and the ship reaches the goal after 8 strokes. In the second step, half of the oars of a second ship are yellow. Its turquoise and its yellow oars take turns, and it needs 16 strokes. In the third step, one ship has only turquoise oars and the other one only yellow ones, and both need 8 strokes. In the fourth step, the oars of the upper ship stop one after the other until a single oar is left, which takes 19 strokes. The lower ship has the same work, but a free oar gets new work at once, and it needs 8 strokes. In the last step, a click on an oar changes its colour.",
  steps: [
    { say: "A warp is a ship with 32 oars, one for every lane. There is only a single drum, and all oars that take part in a stroke must therefore do the same.", hold: 8.5 },
    { say: "Half of the lanes in the lower ship take the other branch. Since the drum can only lead one branch at a time, the two halves must take turns.", hold: 14.5 },
    { say: "Both branches are still needed here, but every ship only has to deal with one of them. No oar ever waits.", hold: 8.5 },
    { say: "Some lanes leave a loop much earlier than others. The upper ship rows on until its last lane is done, while the lower one gives new work to every free oar.", hold: 17 },
    { say: "Click on an oar to send its lane into the other branch. How many lanes does it take to make the ship half as fast?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
