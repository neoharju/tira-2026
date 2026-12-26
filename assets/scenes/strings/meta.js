(window.TiraScenes ||= []).push({
  id: "strings",
  title: "Shortest paths with strings",
  alt: "A graph as a net of string. Five heavy glass balls with the digits 0 to 4 are the nodes, and seven pieces of cord are the edges, each of them as long as its weight. At first the net lies on a polished table. Then node 0 is lifted slowly on a thin wire, and a ruler that hangs from it shows the distances. The other nodes leave the table one after the other: node 2 at the height 1, node 3 at 3, node 1 at 4 and node 4 at 6. The strings that become tight are 0 to 2, 2 to 3, 3 to 1 and 3 to 4, and light from node 0 runs through them. The strings 0 to 1, 2 to 1 and 1 to 4 hang loose in curves. In the last step any other node can be taken, and then the net hangs from it.",
  tall: (w) => Math.round(w < 560 ? w * 1.36 : Math.min(w * 0.52, 640)),
  steps: [
    { say: "Here we've built the graph out of string. Each edge is as long as its weight, and the whole net lies on the table.", hold: 5 },
    { say: "We take node 0 and lift it slowly. The first node that leaves the table is the one on the shortest string.", hold: 6.5 },
    { say: "Node 3 is next. It hangs on two strings, one after the other, and together they're shorter than any other way to it.", hold: 7 },
    { say: "The string from 0 straight to 1 is still loose, because the way through 2 and 3 is only half as long. It was pulled tight first.", hold: 7 },
    { say: "Node 4 comes last. The nodes have left the table in exactly the order in which Dijkstra's algorithm picks them.", hold: 7 },
    { say: "Now everything hangs, and each node is as far below 0 as its distance. The **tight strings** are the shortest paths, and the loose ones aren't needed.", hold: 7 },
    { say: "You can take any other node and lift the net there.", hold: 7 },
  ],
});
