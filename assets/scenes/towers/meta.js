(window.TiraScenes ||= []).push({
  id: "towers", opens: true,
  title: "One light in every tower",
  alt: "A waterfront skyline at night with 24 towers standing in a row, each showing 64 lit windows. In the second step, 90% of the lights switch off at random, yet all 24 towers remain standing because every single one still holds at least one lit window. In the third step, 99% of the lights go out: completely dark towers sink beneath the water, leaving 13 still standing. In the fourth step, each tower carries only eight large windows, so switching off 90% leaves 14 towers standing. In the final step, the 64-window towers return; clicking a tower transfers its lit windows into matching dark slots of another tower, sinking the emptied tower.",
  steps: [
    { say: "Each tower is a span of our heap, and each lit window is an allocated block. Only when every window goes dark can the allocator return that span to the OS.", hold: 8 },
    { say: "The program frees 90% of its blocks, yet the skyline doesn't lose a single tower. Random frees leave at least one stubborn light burning in every span.", hold: 9.5 },
    { say: "Even with 99% of blocks freed, over half the towers still stand. Just one long-lived allocation is enough to pin an entire span in memory.", hold: 9.5 },
    { say: "Larger blocks fit only eight to a span. Now freeing 90% really pays off, because eight dark windows together are far more likely than 64.", hold: 9 },
    { say: "Click a tower: if another tower has dark windows in those exact slots, the two can share one physical span — without the program ever noticing.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
