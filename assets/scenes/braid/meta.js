(window.TiraScenes ||= []).push({
  id: "braid", opens: true,
  title: "Sixteen ribbons in a sort network",
  alt: "Sixteen lanes run from left to right over dark ground, with 80 thin lines on the ground that join pairs of lanes, in ten steps with eight pairs each. Sixteen values enter on the left as glowing ribbons, with colours from blue for the smallest to yellow for the largest value. At each line, the two ribbons cross if the larger value is in the upper lane, and otherwise they stay in their lanes. On the right, all colours are in order. In the third step, other values take other ways through the same lines. In the fourth step, there are only blue ribbons for zeros and yellow ones for ones, and all zeros end up above all ones. In the last step, each click sends new values through the network.",
  steps: [
    { say: "Sixteen values wait on the left, with a colour for their size. The lines on the ground join the lanes that we'll compare, and all of them were chosen in advance.", hold: 7 },
    { say: "At a line, the two values change places if they're in the wrong order. There's no branch, since the result never decides which values are compared next.", hold: 11 },
    { say: "With other values, other ribbons cross, but the lines remain the same. This is precisely what SIMD needs: the eight pairs of a step can be compared at once.", hold: 11 },
    { say: "Does this work for every input? It turns out that we only need to test zeros and ones. If these always end up in order, all other values do as well.", hold: 11 },
    { say: "Click to send 16 new values through the network. How many of the 80 pairs change places this time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
