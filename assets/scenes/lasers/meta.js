(window.TiraScenes ||= []).push({
  id: "lasers", opens: true,
  title: "Backtracking with lasers",
  alt: "A dark glass board at night, seen from above at an angle. On it stand white chess queens, and each of them has a laser in eight directions, along its row, its column and both diagonals. The squares that a laser hits glow, and all others stay dark. First the board has 4 × 4 squares. The first queen goes into the corner, and the second one on the first dark square of the second row. After that, every square of the third row is hit and turns red. So the second queen moves on to the next dark square. Now there's one place in the third row, but then the whole last row is hit. The queens go back one after the other, the first one moves to the next square, and this time all four find a dark square, in the columns 1, 3, 0 and 2. The light turns green. Then the board grows to 8 × 8 squares, and the same search runs in fast motion until eight queens stand on it. At the end the board is empty, and we can place the queens with clicks.",
  steps: [
    { say: "A queen can move in eight directions. Let's give it a laser for each of them, so that we can see all the squares it can reach.", hold: 6.5 },
    { say: "We want one queen in each row, and none of them may stand in a beam. So the second one goes on the first dark square of its row.", hold: 8 },
    { say: "Now every square in the third row is hit. There's no place for the next queen, so we can stop here.", hold: 6.5 },
    { say: "We go back and move the last queen to the next dark square. That's called **backtracking**.", hold: 6 },
    { say: "This time there's a place in the third row. But now the whole last row is hit, and we have to go back again.", hold: 7.5 },
    { say: "Even the first queen has to move. And then all four of them find a dark square.", hold: 9 },
    { say: "There are almost 17 million ways to put one queen into each row of a real chessboard. But the search goes back early, so its 114th board is already a solution.", hold: 18 },
    { say: "Now you: click on a dark square to put a queen there. Can you get all eight on the board?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
