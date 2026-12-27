(window.TiraScenes ||= []).push({
  id: "penguins", opens: true,
  title: "Penguins on the ice",
  alt: "Sixteen penguins stand in a row on an ice floe under green northern lights, each with a value between 0 and 99 above its head. In the second step, the ones with a value from 30 to 69 begin to glow, and a 1 or a 0 for each lane appears on the edge of the ice. In the third step, the 11 penguins with a 0 jump into the sea, and the other five slide on their bellies to the left until there are no gaps. They are still in the same order: 52, 66, 54, 38, 45. In the fourth step, they climb onto a higher shelf of ice, and two more rows of 16 follow. In the end, 19 of the 48 values stand there side by side. In the last step, a click brings 16 new values.",
  steps: [
    { say: "Sixteen values wait in the lanes of a register. We only want to keep the ones from 30 to 69, but we don't know in advance which lanes they're in.", hold: 6 },
    { say: "A single compare looks at all of them. Its result is a mask with one bit for each lane, and a 1 means that the value stays.", hold: 5.5 },
    { say: "Now we need `compress`: the lanes with a 0 are dropped, and all the others move together to the left. Nobody overtakes anybody, so their order is still the same.", hold: 7 },
    { say: "We store them behind the last results. The number of ones in the mask tells us where the next register must continue, so that there's never a gap between them.", hold: 15 },
    { say: "Click for sixteen new values. How many of them will stay this time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
