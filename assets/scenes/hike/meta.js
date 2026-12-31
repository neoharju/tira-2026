(window.TiraScenes ||= []).push({
  id: "hike", opens: true,
  title: "Prefix sums are altitudes",
  alt: "A side view of a snowy mountain ridge at night rising above a sea of mist. A luminous trail runs left to right across nine stops, with each leg labeled by an entry from 2, 3, 5, −3, 4, 4, 6, 2 showing its ascent or descent. First a light walks the entire ridge, projecting a scaled vertical bar beneath each leg (six units for 6, four for each 4). On a second pass, a bright contour records the cumulative altitude at every stop: 0, 2, 5, 10, 7, 11, 15, 21 and 23, the prefix sums. Next, the four middle numbers 5, −3, 4, 4 are highlighted and summed step by step along the trail: 5, 2, 6, 10. In the following step nobody walks at all: the mist rises to altitude 5 at the start of the segment, and a green gauge measures straight up to altitude 15 at its end, reading 10 units because 15 − 5 = 10. Finally, clicking any two stops queries the range between them.",
  steps: [
    { say: "Picture the array as a mountain hike: a 5 climbs by 5 units, while −3 descends by 3.", hold: 11 },
    { say: "At every stop we record our altitude: 0, 2, 5, 10, 7 and so on. Those running altitudes are the array's **prefix sums**.", hold: 12 },
    { say: "What is the sum of the four middle entries? We could hike that stretch and add as we go: 5 − 3 + 4 + 4 = 10.", hold: 10 },
    { say: "Yet we don't need to walk a step. That stretch starts at altitude 5 and ends at 15, so the sum must be 15 − 5 = 10, regardless of what happens in between.", hold: 11 },
    { say: "Click any two stops to test a range. One subtraction suffices, even with a million entries between them.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
