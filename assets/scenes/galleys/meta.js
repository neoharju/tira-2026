(window.TiraScenes ||= []).push({
  id: "galleys", opens: true,
  title: "A warp as a 32-oar galley",
  alt: "Overhead views of 32-oar galleys on a moonlit sea, each with a stern lamp flashing to the beat of its drum as it rows towards a dashed finish line on the right, with its stroke count displayed above. First, all 32 oars pull in unison and cross the line in 8 strokes. Next, a second galley has half its oars coloured yellow; its turquoise and yellow halves must take turns rowing, doubling the count to 16 strokes. In the third step, the two colours are separated onto two galleys (one wholly turquoise, one wholly yellow), and both finish in 8 strokes. In the fourth step, oars on the upper galley drop out one by one until a lone oar finishes the race in 19 strokes, whereas the lower galley reassigns idle oars immediately and completes the same work in 8 strokes. Finally, clicking any oar switches its colour.",
  steps: [
    { say: "A warp is a galley with 32 oars, one per lane. There's only a single drum on deck, so every active oar must pull the exact same stroke.", hold: 8.5 },
    { say: "Half the lanes in the lower galley take the other branch. Because the drum can beat for only one path at a time, the two halves must row in turns, doubling the trip.", hold: 14.5 },
    { say: "We still execute both branches here, but each galley handles only one of them. Not a single oar sits idle.", hold: 8.5 },
    { say: "When lanes exit a loop at different times, the upper galley keeps beating the drum for its slowest lone straggler. The lower galley hands fresh work to every idle oar as soon as it finishes.", hold: 17 },
    { say: "Click any oar to send its lane down the other branch. How few divergent lanes does it take to halve the galley's speed?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
