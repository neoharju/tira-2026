(window.TiraScenes ||= []).push({
  id: "ploughs", opens: true,
  title: "Four ploughs in the snow",
  alt: "A snow-covered field at night, deep on the left and shallow on the right, divided into 32 strips with four snowploughs — turquoise, blue, green and red — lined up at the edge. In the second step, each plough is statically assigned a quarter of the field: the red plough on the right finishes at time 6.5, while the turquoise plough in the deep drifts labours on until time 35. In the third step, the ploughs claim one strip at a time dynamically as soon as they finish the previous one, and all four finish together at time 18, with small lamps marking which plough cleared each strip. In the fourth step, they claim chunks of four strips at a time, stretching completion to time 20. In the last step, clicking anywhere on the field piles up a fresh snowdrift and restarts the run.",
  steps: [
    { say: "This field is a table, with deep snow wherever many rows pass our filter. Nobody knows the drift depths in advance — so how should we divide the work?", hold: 8 },
    { say: "Four equal quarters look fair on paper, yet the early rows match far more often than the late ones. Three ploughs soon sit idle watching the fourth dig out.", hold: 11.5 },
    { say: "Instead, each plough grabs the next unclaimed strip as soon as it finishes one. Deep snow slows a plough down naturally, leaving more strips for its colleagues.", hold: 8.5 },
    { say: "We can hand out larger morsels — here four strips at a time — to cut coordination overhead. Make them eight strips wide, though, and we're right back to static quarters.", hold: 8.5 },
    { say: "Click anywhere on the field to dump a fresh snowdrift. Do all four ploughs still finish neck and neck?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
