(window.TiraScenes ||= []).push({
  id: "hike", opens: true,
  title: "Prefix sums are altitudes",
  alt: "A snowy mountain ridge at night, seen from the side, above a sea of fog. A glowing path runs along the ridge from the left to the right, with nine stops. Between two stops stands one number of the list 2, 3, 5, −3, 4, 4, 6, 2, and it says how far the path goes up or down there. First a light walks along the whole path, and below each piece appears a small ruler that is as long as the number: it has six units for the 6 and four for each 4. Then it walks again, a bright line shows its altitude on the whole mountain, and each stop gets its altitude: 0, 2, 5, 10, 7, 11, 15, 21 and 23. These are the prefix sums. After that, the four numbers 5, −3, 4, 4 in the middle are marked, and the light adds them up on its way: 5, 2, 6, 10. In the next step nobody walks. The fog rises to the stop at 5, where this part begins, and a green line measures from the fog up to the stop at 15, where it ends: ten lines of altitude, because 15 − 5 = 10. At the end the reader can choose the two stops.",
  steps: [
    { say: "Think of the list as a hike in the mountains. A 5 means that the path climbs by 5, and with −3 it drops by 3.", hold: 11 },
    { say: "At every stop we write down our altitude: 0, 2, 5, 10, 7 and so on. These altitudes are the **prefix sums** of the list.", hold: 12 },
    { say: "What's the sum of the four numbers in the middle? We could walk along and add them up: 5 − 3 + 4 + 4 = 10.", hold: 10 },
    { say: "But there's no need to walk. This part of the path begins at 5 and ends at 15, which means that the sum must be 15 − 5 = 10. What happens in between doesn't matter.", hold: 11 },
    { say: "Now it's your turn: click on two stops. A single subtraction is enough, even with a million numbers between them.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
