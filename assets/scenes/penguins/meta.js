(window.TiraScenes ||= []).push({
  id: "penguins", opens: true,
  title: "Penguins on the ice",
  alt: "Sixteen penguins stand in a line on an ice floe beneath green northern lights, each displaying a number from 0 to 99 overhead. In the second step, those carrying values between 30 and 69 light up, and a 1 or 0 bit for each lane appears along the ice edge. In the third step, the 11 penguins marked 0 dive into the sea while the remaining five slide on their bellies to the left until no gaps remain, preserving their exact order: 52, 66, 54, 38, 45. In the fourth step, they hop onto an upper ice shelf and two more rows of 16 follow, leaving 19 of the 48 values lined up side by side. In the final step, clicking deals 16 fresh values.",
  steps: [
    { say: "Sixteen values wait in a SIMD register. We want only those from 30 to 69, with no idea beforehand which lanes hold them.", hold: 6 },
    { say: "One vector comparison tests all sixteen at once, yielding a bitmask with a 1 for every lane we keep.", hold: 5.5 },
    { say: "Next comes `compress`: the 0-lanes drop out, and the survivors slide left into a tight block. Nobody overtakes anyone, so their relative order stays intact.", hold: 7 },
    { say: "We store the packed survivors right behind the previous batch. Counting the ones in the mask tells us exactly where the next register should continue, leaving zero gaps.", hold: 15 },
    { say: "Click to deal sixteen fresh values. How many survive the filter this time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
