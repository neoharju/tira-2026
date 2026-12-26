(window.TiraScenes ||= []).push({
  id: "river", title: "A flow graph is a river",
  alt: "A white landscape with five lakes, seen from above. Lake 0 lies highest, on the left, and lake 4 on the right opens into the sea. Six river beds join the lakes. A bed is as wide as the capacity of its edge, and its banks have one step for each unit. First all beds are dry. Then 4 units of water run from 0 over 1 and 2 to 4. After that, 3 units run from 0 to 2, and 1 sends 3 of its units over 3 instead of 2. At the end a green line crosses the two rivers that are full to the brim, from 1 to 3 and from 2 to 4.",
  tall: (w) => (w < 560 ? w * 1.58 : Math.min(w * 0.52, 660)),
  steps: [
    { say: "Water wants to get from lake 0 down to the sea at 4. Each bed is as wide as its **capacity**, and every step on its banks is one unit. For now, all of them are dry.", hold: 6 },
    { say: "We open the way over 1 and 2. Only 4 units get through, because the bed from 2 to the sea is narrow. It's full to the brim now.", hold: 9 },
    { say: "Now 3 units run from 0 straight to 2. There's no room for them behind 2, so 1 sends 3 of its own units over 3 instead. Watch the river from 1 to 2 shrink.", hold: 10 },
    { say: "7 units reach the sea, and that's the **maximum flow**. The green line crosses only two rivers. Both are full, so nothing more can get across. We call it a **minimum cut**.", hold: 8 },
    { say: "Click on a bed to make it wider. The water finds its new way, and the green line moves with it.", hold: 8 },
  ],
});
