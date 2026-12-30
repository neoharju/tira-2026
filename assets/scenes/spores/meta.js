(window.TiraScenes ||= []).push({
  id: "spores", opens: true,
  title: "Light in a net of mushrooms",
  alt: "A forest floor at night covered with 260 mushrooms linked by 900 thin strands, six of them large hubs with dense webs of connections. Initially only one small mushroom on the left glows. In the second step, light pushes outward along every strand leaving the newly lit frontier; strands hitting already-lit mushrooms flash red, lighting the whole network after 1,800 edge checks. In the third step, unvisited dark mushrooms pull instead, scanning their own strands in turn for a glowing neighbour, which costs 3,373 edge checks. In the fourth step, two push rounds followed by four pull rounds illuminate every mushroom in just 550 edge checks. In the final step, clicking any mushroom starts the search from there.",
  steps: [
    { say: "Each mushroom is a node and the strands are edges, with a few giant hubs linked to almost everywhere. How cheaply can light reach the whole network?", hold: 7.5 },
    { say: "In a push step, every frontier node checks all of its outgoing edges. Two rounds in, most edges hit mushrooms already lit — shown here in red.", hold: 11 },
    { say: "In a pull step, each dark node scans its neighbours for one in the frontier. Early on, almost none exist, so dark nodes inspect their whole adjacency lists in vain.", hold: 14 },
    { say: "The hybrid cure: push for two rounds, then switch to pull. By then nearly every dark node touches the frontier and stops at the very first hit.", hold: 10 },
    { say: "Click any mushroom to start the search there. How many edge checks does switching direction save?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
