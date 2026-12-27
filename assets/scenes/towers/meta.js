(window.TiraScenes ||= []).push({
  id: "towers", opens: true,
  title: "One light in every tower",
  alt: "A town at night, with 24 towers in a row at the water. Each tower has 64 windows, and at first all of them are lit. In the second step, 90 % of the lights go out at random places, but all 24 towers are still there, because each of them has at least one lit window. In the third step, 99 % of the lights are out. The towers without any light sink into the water, and 13 of them remain. In the fourth step, each tower has only eight large windows. With 90 % of the lights out, 14 towers remain. In the last step, the towers have 64 windows again. After a click on a tower, its lights fly to the same places in another tower where these windows are dark, and the empty tower sinks.",
  steps: [
    { say: "A tower is a span of our heap, and a lit window is a block in use. Only when all windows of a tower are dark can the heap give it back to the system.", hold: 8 },
    { say: "The program has freed 90 % of its blocks, but the town hasn't lost a single tower. The blocks were freed at random places, so there's still a light in all of them.", hold: 9.5 },
    { say: "Even with 99 % of the blocks freed, about half of the towers remain. It only takes one block that the program needs for a long time to keep a whole span.", hold: 9.5 },
    { say: "With larger blocks, there are only eight of them in a span. Now it does help to free 90 %, since eight dark windows are far more likely than 64.", hold: 9 },
    { say: "Click on a tower. If the lights of another tower are at different places, the two can share a single span. An allocator can do this unnoticed by the program.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
