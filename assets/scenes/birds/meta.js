(window.TiraScenes ||= []).push({
  id: "birds", opens: true, title: "PageRank is where the birds are",
  alt: "A dark land in the far north at night, seen from high above like out of a plane. Six dark lakes with a thin edge of ice lie in it, with the letters A to F beside them, and ten soft lines of light run from lake to lake, each in one direction only: A to B, B to A, B to C, C to A, C to D, D to A, D to E, E to C, F to D and F to E. First a single white swan flies along these routes from A to B, C, D and back to A, and it leaves a fine line behind it. Then it's bored and flies in a high, wide curve to F, although no route leads there. After that, 3,000 swans come from all sides, and 500 of them land on each lake and make a white island there. They fly for six rounds and never stop, and still the islands soon keep their size. In the end 28 percent of the birds are on A, 26 on B, 21 on C, 13 on D, 9 on E and 3 on F. The next step shows the wide stream of birds from A to B, and the two thin ones to E. In the last step a click on a route closes it or opens it again, and the birds find their new shares.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "The lakes are the pages of a small web and the routes between them are its links. Every route goes only one way.", hold: 8 },
    { say: "A bird starts on A and leaves every lake on one of its routes, chosen at random. This is our **random surfer**.", hold: 10 },
    { say: "In 15 of 100 cases, the bird gets bored and flies to any lake at all. This is the only way to F, since no route leads there.", hold: 9 },
    { say: "A single bird would take very long to show us the result. We therefore let 3,000 of them fly, starting with equally many on each lake.", hold: 8 },
    { say: "After four flights the shares hardly change any more, although all of the birds keep moving. These shares are the **PageRank**.", hold: 13 },
    { say: "Only one route leads to B, but it comes from A, the lake with the most birds. E has two routes and still gets only a third as many.", hold: 11 },
    { say: "Click on a route to close it and watch where the birds go.", hold: 30 },
  ],
});
