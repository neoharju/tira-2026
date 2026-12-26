(window.TiraScenes ||= []).push({
  id: "hike", opens: true,
  title: "Prefix sums are altitudes",
  alt: "A snowy mountain ridge at night, seen from the side, above a sea of fog. A glowing path runs along the ridge from the left to the right, with nine stops. Between two stops stands one number of the list 2, 3, 5, −3, 4, 4, 6, 2, and it says how far the path goes up or down there. First a light walks along the whole path, and below each piece appears a small ruler that is as long as the number: it has six units for the 6 and four for each 4. Then it walks again, a bright line shows its altitude on the whole mountain, and each stop gets its altitude: 0, 2, 5, 10, 7, 11, 15, 21 and 23. These are the prefix sums. After that, the four numbers 5, −3, 4, 4 in the middle are marked, and the light adds them up on its way: 5, 2, 6, 10. In the next step nobody walks. The fog rises to the stop at 5, where this part begins, and a green line measures from the fog up to the stop at 15, where it ends: ten lines of altitude, because 15 − 5 = 10. At the end the reader can choose the two stops.",
  steps: [
    { say: "Each number in this list is a piece of a hike. A 5 means that we go up by 5, and −3 means that we go down by 3.", hold: 11 },
    { say: "At each stop we write down how high we are. These altitudes 0, 2, 5, 10, 7 and so on are the **prefix sums** of the list.", hold: 12 },
    { say: "Now we want the sum of the four numbers in the middle. We could walk along and add them up: 5 − 3 + 4 + 4 = 10.", hold: 10 },
    { say: "But we don't have to walk at all. We start at 5 and arrive at 15, so the sum is 15 − 5 = 10, whatever the path does in between.", hold: 11 },
    { say: "Now you: click on two stops. One subtraction is enough, even if there are a million numbers between them.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
