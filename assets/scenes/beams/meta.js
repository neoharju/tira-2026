(window.TiraScenes ||= []).push({
  id: "beams", opens: true,
  title: "A product made of light",
  alt: "A dark room in the mist, seen from the front. Its left wall has 16 rows and 12 columns of small turquoise lamps, the numbers of a. The floor has 12 rows and 24 columns of yellow lamps, the numbers of b. The back wall is made of frosted glass and has 16 × 24 places, the numbers of c. In each step, lamps send beams through the room. Wherever a turquoise and a yellow beam cross, there is a green spark, and its light moves to the place behind it on the back wall. With a single number of c, 12 steps load 24 numbers for 12 multiply-adds. With a tile of 4 × 4 numbers, it's 96 for 192, and with 8 × 8 numbers 192 for 768. In the fourth step, six tiles fill the whole wall one after the other, with 1,152 numbers loaded and 4,608 multiply-adds. In the last step, a click on the back wall chooses the corner of a new tile.",
  steps: [
    { say: "Every lamp is a number of a or b, and every crossing is one multiply-add. For a single number of c, we must load two numbers just to get one crossing.", hold: 8.5 },
    { say: "Suppose that we compute 4 × 4 numbers of c together. The beams now pass through the whole tile, with every beam crossing four others.", hold: 8 },
    { say: "In a tile that is twice as wide and twice as high, twice as many beams give us four times as many crossings. A slow memory makes this very attractive.", hold: 8.5 },
    { say: "The whole of c consists of six such tiles. Computing its numbers one at a time would light up exactly the same crossings, but require eight times as many loads.", hold: 9 },
    { say: "Click on the back wall to choose the corner of another tile. If you can only load a certain number of lamps, which shape gives you the most crossings?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 690),
});
