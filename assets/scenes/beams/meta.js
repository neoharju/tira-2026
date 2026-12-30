(window.TiraScenes ||= []).push({
  id: "beams", opens: true,
  title: "A product made of light",
  alt: "A dark, misty room viewed from the front. Its left wall carries a 16 × 12 grid of small turquoise lamps representing the entries of a, the floor carries a 12 × 24 grid of yellow lamps representing b, and the frosted-glass back wall holds 16 × 24 cells for c. At each step, lamps project beams across the room; wherever a turquoise beam crosses a yellow one, a green spark flashes and projects onto its cell on the back wall. Computing a single entry of c takes 12 steps, loading 24 numbers for 12 multiply-adds. A 4 × 4 tile loads 96 numbers for 192 multiply-adds, and an 8 × 8 tile loads 192 for 768. Next, six tiles sweep across the entire wall in turn, requiring 1,152 loads for 4,608 multiply-adds. Finally, clicking the back wall selects the corner of a new tile.",
  steps: [
    { say: "Each lamp holds an entry of a or b, and each beam crossing is one multiply-add. Computing a single entry of c forces us to load two numbers for every crossing.", hold: 8.5 },
    { say: "Suppose we compute a 4 × 4 tile of c together. Each beam now cuts right across the tile, intersecting four others on the way.", hold: 8 },
    { say: "Double the tile's width and height, and twice as many beams yield four times as many crossings. When memory is slow, that's a bargain we can't ignore.", hold: 8.5 },
    { say: "The whole matrix c breaks into six such tiles. Computing its entries one by one would spark the exact same crossings, at eight times the memory traffic.", hold: 9 },
    { say: "Click the back wall to place another tile. Given a fixed budget of lamps to load, which tile shape maximises the number of crossings?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 690),
});
