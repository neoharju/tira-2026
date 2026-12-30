(window.TiraScenes ||= []).push({
  id: "birds", opens: true, title: "PageRank is where the birds are",
  alt: "An aerial view over a dark northern landscape at night, where six ice-rimmed lakes labelled A to F are joined by ten faintly glowing one-way routes: A to B, B to A, B to C, C to A, C to D, D to A, D to E, E to C, F to D and F to E. First, a lone white swan traces a delicate path along the routes from A to B, C, D and back to A, then grows restless and arcs high across to F even though no route leads there. Next, 3,000 swans sweep in from all sides, 500 alighting on each lake in a bright cluster. They migrate for six rounds without ever pausing, yet the clusters quickly settle into steady sizes: 28 % on A, 26 % on B, 21 % on C, 13 % on D, 9 % on E and 3 % on F. The following step contrasts the wide stream flowing from A to B with the two thin trickles feeding E. Finally, clicking any route closes or reopens it, letting the flock settle into a new equilibrium.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Each lake stands for a page in a small web, and the glowing routes are its links. Every route runs one way only.", hold: 8 },
    { say: "A swan starts at A and departs each lake along one of its outgoing routes chosen at random. This is our **random surfer**.", hold: 10 },
    { say: "With 15 % probability, the swan grows restless and flies off to any lake at random. That's the only way to reach F, which has no incoming routes.", hold: 9 },
    { say: "Waiting for a single swan to reveal the long-run distribution would test anyone's patience. Instead, we release 3,000 at once, split evenly across the lakes.", hold: 8 },
    { say: "After just four rounds the proportions barely budge, even though every bird keeps flying. Those stationary shares are the **PageRank**.", hold: 13 },
    { say: "Lake B has only a single incoming route, yet it comes from A, the busiest lake of all. Lake E receives two routes and still draws barely a third as many birds.", hold: 11 },
    { say: "Click any route to close or reopen it, and watch how the flock redistributes.", hold: 30 },
  ],
});
