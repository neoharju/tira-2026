(window.TiraScenes ||= []).push({
  id: "journey", opens: true,
  title: "A journey through the layers",
  alt: "A dark country at night is seen from high above, with 620 towns as small groups of lights around a large lake. In the first step, thin roads join neighbouring towns. A traveller starts in the west and takes 16 roads towards the target q in the east, but gets stuck at the southern shore of the lake, where a red ring appears. In the second step, green arcs join 122 of the towns, and high turquoise arcs join 22 of these. In the third step, the traveller takes 5 flights along the lake and lands close to q. In the fourth step, 3 trains and 1 road lead to the town that is nearest to q. In the last step, a click anywhere in the country is a new target, and the number of flights, trains and roads stands in the corner.",
  steps: [
    { say: "We travel from town to town, always to the neighbour that is nearest to q. On the shore of the lake, all neighbours are farther away than we are: we're stuck in a local minimum.", hold: 12 },
    { say: "HNSW adds more layers. Some of the towns also have a station, and only a few of these have an airport. The fewer towns there are on a layer, the longer its links.", hold: 9 },
    { say: "The journey begins at an airport, and we fly on as long as this takes us nearer to q. From up here, the lake is merely a nice view.", hold: 9 },
    { say: "When no flight takes us any nearer, we change to the trains in the same town, and finally to the roads. Only short steps are left at this point.", hold: 9 },
    { say: "Click anywhere to travel to the nearest town. The journey always begins at the same airport in the west.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.475, 610),
});
