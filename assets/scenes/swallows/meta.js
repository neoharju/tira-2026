(window.TiraScenes ||= []).push({
  id: "swallows", opens: true,
  title: "Swallows on a wire",
  alt: "Ten telegraph poles at night holding 20 swallows perched on their crossarms, beneath a long overhead wire marked with 28 slots. Each pole represents a row of the large table, and its swallows represent that row's matching partners. In the second step, a count appears beneath each pole: 2, 0, 3, 1, 5, 0, 4, 2, 0 and 3. In the third step, the exclusive prefix sum appears above each pole — 0, 2, 2, 5, 6, 11, 11, 15, 17 and 17 — with a line guiding it to that starting slot on the wire. In the fourth step, all 20 swallows take flight at once and settle shoulder to shoulder along the wire with zero gaps. In the final step, clicking a pole adds a swallow, shifting every swallow from later poles one slot further along.",
  steps: [
    { say: "Each pole is a table row, and its swallows are its join partners. All want to land on the wire at once — but who perches where?", hold: 6.5 },
    { say: "Pass one simply counts each row's partners. A few poles sit completely empty.", hold: 4.5 },
    { say: "A prefix scan totals the counts before each pole, handing every row its starting offset — and giving us the exact size of the output array.", hold: 7 },
    { say: "In pass two, every swallow launches at once. Nobody waits or fights over a slot, and no gaps open between flocks.", hold: 7 },
    { say: "Click any pole to add another partner to its row. Which other swallows have to shuffle down the wire?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 680),
});
