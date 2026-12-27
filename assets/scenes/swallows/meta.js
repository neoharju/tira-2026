(window.TiraScenes ||= []).push({
  id: "swallows", opens: true,
  title: "Swallows on a wire",
  alt: "Ten poles at night with 20 swallows on their arms, and a long wire above them with 28 marked places. Every pole is a row of the large table, and its swallows are the partners of this row. In the second step, a number under every pole shows how many there are: 2, 0, 3, 1, 5, 0, 4, 2, 0 and 3. In the third step, the sum of all the numbers before it appears above every pole, and a line leads to this place on the wire: 0, 2, 2, 5, 6, 11, 11, 15, 17 and 17. In the fourth step, all of the swallows fly up at the same time and sit down next to each other without a gap. In the last step, a click on a pole adds a swallow, and all swallows of the poles after it move one place further.",
  steps: [
    { say: "Every pole is a row of the large table, and the swallows on it are its partners. They all want to go to the wire at once. But where should each of them sit?", hold: 6.5 },
    { say: "In the first pass, every row only counts its partners. Some of the rows don't have any.", hold: 4.5 },
    { say: "The scan adds up the numbers before every row. The sum tells the row where its first place is, and the sum of all numbers is the size of the result.", hold: 7 },
    { say: "In the second pass, all of them fly at the same time. Nobody has to wait or look for a free place, and there's no gap between two flocks.", hold: 7 },
    { say: "Click on a pole to give its row one more partner. Which of the other swallows must move?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 680),
});
