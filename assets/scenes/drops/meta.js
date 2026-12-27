(window.TiraScenes ||= []).push({
  id: "drops", opens: true,
  title: "A sum on a misted window",
  alt: "A misted window at night, with the blurred lights of a town behind it. At the top of the glass hang 32 drops of water in different sizes. In the second step, they run down to the same place near the bottom, one after the other, and a large drop grows there in 32 steps. In the third step, neighbouring drops run together in pairs, all pairs at the same time. After five rounds, there is a single large drop, and the clear tracks in the mist have the shape of a tree. In the fourth step, there are 256 smaller drops. They become eight drops in five rounds, and these run into the large drop at the bottom in eight more steps. In the last step, every click doubles the number of drops, up to 512 drops with nine rounds.",
  steps: [
    { say: "The drops are numbers, and the volume of a drop is its value. Whenever two drops run together, we get their sum. How quickly can we add up all of them?", hold: 8.5 },
    { say: "With an atomic addition for every number, the drops run down one after the other. There would be enough threads for all of them, but there's only one sum to change.", hold: 11 },
    { say: "In a warp, the lanes add up their numbers in pairs. This still takes 31 additions, but since most of them happen in parallel, five rounds are enough.", hold: 10 },
    { say: "A block has eight warps, which all do this simultaneously. Their eight sums meet in the shared memory, where a single thread adds them up.", hold: 13 },
    { say: "Click on the window to double the number of drops. How many additional rounds does this require?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
