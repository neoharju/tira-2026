(window.TiraScenes ||= []).push({
  id: "journey", opens: true,
  title: "A journey through the layers",
  alt: "A dark landscape at night seen from high above, with 620 towns glowing as small clusters of lights around a large lake. In the first step, thin roads join neighbouring towns. A traveller sets out from the west and follows 16 roads towards the target q in the east, only to get stuck on the southern shore of the lake, marked by a red ring. In the second step, green arcs link 122 of the towns, and high turquoise arcs link 22 of those. In the third step, the traveller takes 5 flights along the lake and lands close to q. In the fourth step, 3 trains and 1 road lead to the town nearest to q. In the final step, clicking anywhere on the map sets a new target, with the counts of flights, trains and roads displayed in the corner.",
  steps: [
    { say: "We travel from town to town, always stepping to the neighbour nearest to q. At the lake's shore, every neighbour lies farther from q than we do: we're trapped in a local minimum.", hold: 12 },
    { say: "HNSW adds express layers above the roads. Some towns have a railway station, and a select few have an airport; the sparser the layer, the longer its links.", hold: 9 },
    { say: "We now set off from an airport and keep flying while each hop brings us closer to q. From this altitude, the lake is just scenery.", hold: 9 },
    { say: "Once no flight gets us any closer, we drop down to the trains in the same town and finally to the roads. By then, only a few short hops remain.", hold: 9 },
    { say: "Click anywhere to route to the nearest town. Every journey starts from the same western airport.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.475, 610),
});
