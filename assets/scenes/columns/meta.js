(window.TiraScenes ||= []).push({
  id: "columns", opens: true,
  title: "Snapshots in columns of ice",
  alt: "Six columns of ice for the accounts A to F grow upwards in the dark, all at the same speed, so the height is the time. Each layer has the value that the account had at this time, and all of them begin with 100. A transfer gives two columns a new layer at the same height. In the second step, a report reads one account after the other, a little higher each time, and gets the wrong sum 650. In the third step, a flat sheet of turquoise light goes through all columns at one height. The layers that it touches add up to 600, while the columns grow on above it. Then a second report with a green sheet reads other values at a larger height, with the sum 600 as well. When the first report has finished, all layers that end below the green sheet disappear. In the last step, a click moves the sheet to any height.",
  steps: [
    { say: "Our accounts are columns of ice that grow with time. A transfer changes two of them, and both get a new layer at the same height.", hold: 8 },
    { say: "A report reads one account after the other. Meanwhile a transfer moves 50 from B to F, and the report counts this money twice.", hold: 8.5 },
    { say: "With a **snapshot**, the report reads all accounts at the height at which it began. New layers simply grow on top, and nobody needs to wait.", hold: 8.5 },
    { say: "The second report begins later and has a height of its own. The two reports see different values, but both sums are right.", hold: 8.5 },
    { say: "Having finished, the first report no longer needs its height. No one will ever read the layers that end below the other sheet, and we can throw them away.", hold: 8 },
    { say: "Click at any height to take a snapshot of this moment. Can you find a height at which the sum isn't 600?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
