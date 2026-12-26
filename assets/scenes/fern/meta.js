(window.TiraScenes ||= []).push({
  id: "fern", opens: true,
  title: "A leaf made of smaller leaves",
  alt: "A leaf of a fern at night, with light from behind. At first it's rolled up like a snail shell, and then it opens. A stem has ten pairs of side leaves, and each side leaf is again a stem with ten pairs of side leaves, over three levels, down to 8000 tiny leaves. The camera goes to one of the side leaves, and it fills the picture and looks like the whole leaf did before. Then the leaf becomes dark, and a program draws it once more, one side leaf after the other. A thin blue line from the stem to the leaf that's drawn now shows the calls that are still open, and there are never more than four. After that, the leaves are counted: a tiny leaf counts 1, a small leaf 21, a side leaf 421 and the whole leaf 8421. At the end the reader can go from side leaf to side leaf, one call deeper each time.",
  steps: [
    { say: "This is the leaf of a fern. It has 20 smaller leaves at its sides, and each of them looks just like the whole leaf.", hold: 13 },
    { say: "Let's go closer to one of them. It has 20 smaller leaves too, and they look like the whole leaf again.", hold: 9 },
    { say: "So a program can draw the fern with one small function. It draws a stem, and then it calls **itself** for each leaf at the sides.", hold: 13 },
    { say: "The blue line shows the calls that are still open. The whole fern needs 8421 calls, but there are never more than four of them open.", hold: 12 },
    { say: "At the smallest leaves, the function doesn't call itself any more. Without such an end, it would go on forever.", hold: 9 },
    { say: "How many leaves are there? Each leaf counts itself and adds the answers of its 20 side leaves. That's 1 + 20 · 421 = 8421.", hold: 13 },
    { say: "Now you: click on a side leaf, and we go one call deeper. A click next to the leaf brings us back.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
