(window.TiraScenes ||= []).push({
  id: "fold", title: "Binary search is folding paper",
  alt: "A backlit strip of heavy white paper standing upright on a table, printed with 16 sorted numbers: 2, 5, 8, 11, 14, 17, 21, 24, 28, 31, 35, 37, 42, 46, 50 and 57. Searching for 37, a blue mark highlights 28 and the left half folds behind the right, leaving 28 to 57. Next, 42 is marked and the right half folds away, narrowing the strip to 28 through 37. Checking 35 folds away the left half, and one final fold isolates 37, which lights up green. With each fold the camera draws closer and the stacked paper darkens as more layers block the light; the folded packet then rotates to display all 16 layers from above before unfolding step by step to reveal the creased strip with 37 marked in green. Finally, clicking any number folds the strip down to that target.",
  tall: (w) => (w < 560 ? w * 1.62 : Math.min(w * 0.52, 640)),
  steps: [
    { say: "Sixteen sorted numbers sit along a strip of paper, and we're searching for 37.", hold: 5 },
    { say: "We probe near the middle and find 28. Since 37 must lie to its right, we fold the entire left half away.", hold: 7 },
    { say: "Next comes 42, which is too large, so this time we fold the right half behind.", hold: 6 },
    { say: "At 35 we're still too low, so the left half folds away once more.", hold: 6 },
    { say: "One last fold, and only 37 remains.", hold: 6 },
    { say: "Four folds sufficed for 16 numbers; a million numbers would take just 20.", hold: 7 },
    { say: "Pick another target yourself: click any number, and watch the strip fold right down to it.", hold: 7 },
  ],
});
