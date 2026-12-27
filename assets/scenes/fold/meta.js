(window.TiraScenes ||= []).push({
  id: "fold", title: "Binary search is folding paper",
  alt: "A strip of heavy white paper stands on its edge on a table, and light shines through it from behind. The 16 sorted numbers 2, 5, 8, 11, 14, 17, 21, 24, 28, 31, 35, 37, 42, 46, 50 and 57 are printed on it. We look for 37. First a blue mark appears on 28, and the left half is folded behind the right one, so 28 to 57 are left. Then 42 gets the mark, and the right half goes behind, so 28 to 37 are left. After 35, the left half goes, and after one more fold only 37 is left. It gets a green mark. The camera comes closer with each fold, and the paper gets darker, because there are more layers for the light. The small packet turns and shows its 16 layers from above. Then it opens again, one fold after the other, until the whole strip stands there with its creases and the green 37. At the end, a click on any number folds the strip until only this number is left.",
  tall: (w) => (w < 560 ? w * 1.62 : Math.min(w * 0.52, 640)),
  steps: [
    { say: "Here are 16 sorted numbers on a strip of paper, and we're looking for the 37.", hold: 5 },
    { say: "We look at the number right behind the middle. It's a 28, which means that the 37 must be on the right. We can fold the left half away.", hold: 7 },
    { say: "The next one is 42. That's too large, and this time we fold the right half away.", hold: 6 },
    { say: "35 is still too small, and the left half goes again.", hold: 6 },
    { say: "One more fold, and only the 37 is left.", hold: 6 },
    { say: "Four folds were enough for 16 numbers. For a million numbers it would only take 20.", hold: 7 },
    { say: "Look for another number yourself. Click on it, and the strip folds until nothing else is left.", hold: 7 },
  ],
});
