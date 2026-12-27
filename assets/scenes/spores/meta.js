(window.TiraScenes ||= []).push({
  id: "spores", opens: true,
  title: "Light in a net of mushrooms",
  alt: "A forest floor at night, with 260 mushrooms and 900 thin strands between them. Six of the mushrooms are large and have very many strands. At first, only one small mushroom on the left glows. In the second step, light runs along the strands from every mushroom that has just begun to glow. The strands to mushrooms that already glow turn red, and at the end, all mushrooms glow after 1,800 looks along an edge. In the third step, the dark mushrooms search for a glowing neighbour along their own strands, one after the other, and this takes 3,373 looks. In the fourth step, there are two rounds of the first kind and then four of the second kind, with only 550 looks. In the last step, the search begins at a mushroom that you click on.",
  steps: [
    { say: "The mushrooms are nodes, and the strands between them are the edges of a network. A few nodes have very many neighbours. How does the first light reach all others?", hold: 7.5 },
    { say: "With push, every node of the frontier looks along all of its edges. After two rounds, most of them lead to nodes that already have their light, which is shown in red.", hold: 11 },
    { say: "With pull, the dark nodes look for a neighbour in the frontier. At the beginning, hardly any of them has one, so they search their whole lists for nothing.", hold: 14 },
    { say: "We therefore push for two rounds and then change to pull. By this time, most dark nodes do have a neighbour in the frontier, and they stop at the first one.", hold: 10 },
    { say: "Click on a mushroom to start the search there. How many edges do we save by changing the direction?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
