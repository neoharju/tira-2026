(window.TiraScenes ||= []).push({
  id: "tide", opens: true,
  title: "The ten highest rocks in a rising sea",
  alt: "A sea at night with 200 rocks. Each rock is a document, and its height is the score. In the first step, there are only ten rocks, and all of their tips glow. The water stands at the tip of the lowest one. In the second step, the other rocks grow from left to right. If a rock comes through the surface, its tip begins to glow, the lowest of the glowing rocks goes under, and the water rises. At the end, 46 of the 200 documents have been in the heap, and the ten highest rocks still stand out of the water. In the third step, the scores come in increasing order, so all 200 documents get into the heap. In the last step, a click makes a rock higher.",
  steps: [
    { say: "Every rock is a document, and its height is the score. The first ten get into the heap without any competition, and the water stands at the lowest of them.", hold: 7 },
    { say: "From now on, a document must reach the surface to get in. The worst of the ten then goes under, and the water rises. Most rocks never get that far.", hold: 14 },
    { say: "Here the scores come in increasing order. This is the worst case: every document is better than all the ones before it, so the heap changes 200 times.", hold: 14 },
    { say: "Click on a rock to give the document a better score. When does the water rise?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
