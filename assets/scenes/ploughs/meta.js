(window.TiraScenes ||= []).push({
  id: "ploughs", opens: true,
  title: "Four ploughs in the snow",
  alt: "A field at night, covered with snow that is deep on the left and shallow on the right. It has 32 strips, and four snowploughs in turquoise, yellow, green and red wait in front of it. In the second step, each plough gets a quarter of the field. The red one on the right is done at the time 6.5, and the turquoise one in the deep snow only at the time 35. In the third step, the ploughs work next to each other, and each of them takes the next strip as soon as it's done with the last one. They all finish at the time 18. Small lamps in front of the strips show which plough has cleared them. In the fourth step, the ploughs take four strips at a time, and the last one finishes at the time 20. In the last step, a click on the field makes a new snowdrift, and the ploughs start again.",
  steps: [
    { say: "The field is a table, and the snow is deep wherever many rows pass the filter. But nobody has measured the snow. What is a fair way to divide this field?", hold: 8 },
    { say: "Equal parts seem fair, but the first rows of our table pass much more often than the last ones. Three of the ploughs soon have nothing left to do.", hold: 11.5 },
    { say: "Now a plough simply takes the next strip whenever it's done with the last one. Deep snow keeps it busy for longer, leaving more strips for the others.", hold: 8.5 },
    { say: "The pieces can also be larger, here with four strips. The ploughs no longer finish together, though, and with eight strips we'd be back at equal parts.", hold: 8.5 },
    { say: "Click on the field to let more snow fall there. Do the four ploughs still finish at about the same time?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 670),
});
