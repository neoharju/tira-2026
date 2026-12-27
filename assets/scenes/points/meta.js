(window.TiraScenes ||= []).push({
  id: "points", opens: true,
  title: "A train that must guess its track",
  alt: "A railway line in a clearing at night. It runs from left to right, turns, and comes back. On its way, the line divides twenty times into two tracks that join again, with a blue or yellow lamp between them. At a blue lamp, the upper track is the right one, and at a yellow lamp, the lower one. In the second step, the train guesses the track before it can see the lamp. With random colours, it's wrong nine times. Each time, it stops, goes back to the points and takes the other track, and the wrong piece stays red. The trip takes 247 cycles. In the third step, ten blue lamps come first and then ten yellow ones. There are two wrong guesses and 72 cycles. In the fourth step, there's only one straight track, and the trip takes 40 cycles. In the last step, you can click on a lamp to change its colour.",
  steps: [
    { say: "The lamps show if a condition is true (blue) or false (yellow), and each colour has its own track. But the train only sees a lamp when it has already passed the points.", hold: 8 },
    { say: "The core therefore guesses, based on the last few lamps. With random colours, this often fails. Going back takes longer than passing twenty lamps without a mistake.", hold: 22 },
    { say: "The same lamps in sorted order are far easier. Only the change of the colour comes as a surprise, and after two mistakes, the core expects yellow.", hold: 9 },
    { say: "Without a branch, there's just one track. The train does a little more work at every lamp, but the colours no longer matter.", hold: 7 },
    { say: "Click on a lamp to change its colour. Can you find an order in which almost every guess is wrong?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
