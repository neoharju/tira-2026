(window.TiraScenes ||= []).push({
  id: "fuses",
  title: "Breadth-first search with fuses",
  alt: "A snowy field at night with ten lanterns of ice, numbered from 0 to 9. Eleven fuses of the same length lie on the snow in loose curves and join the lanterns: 0–1, 0–2, 0–3, 1–4, 2–5, 3–6, 5–6, 5–7, 5–8, 6–8 and 7–8. Lantern 9 has none. At first everything is dark. Then lantern 0 is lit, and sparks run along its three fuses at the same speed, so the lanterns 1, 2 and 3 catch fire at the same moment. From there the fire goes on to 4, 5 and 6, and then to 7 and 8. The fuses 5–6 and 7–8 burn from both ends and go out in the middle. Each lantern glows in the colour of its distance and shows it as a number above it: 0 for node 0, 1 for 1, 2 and 3, 2 for 4, 5 and 6, and 3 for 7 and 8. Lantern 9 stays dark. At the end, a click on any lantern starts the fire there.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Each node is a lantern of ice, and each edge is a fuse. All of the fuses have the same length.", hold: 6 },
    { say: "We light the one at node 0. The fire runs along all of its fuses at the same speed, so 1, 2 and 3 catch fire at the same moment.", hold: 9 },
    { say: "Each of them lights its own fuses in turn. After two lengths, the fire is at 4, 5 and 6.", hold: 8 },
    { say: "There's also a fuse between 5 and 6. It burns from both ends and goes out in the middle, so it doesn't lead to anything new.", hold: 7.5 },
    { say: "Two fires get to 8 at once. It doesn't matter which one we take, because both ways are three fuses long.", hold: 7 },
    { say: "The number above a lantern says how many fuses away it is. That's its **distance**, and we get all of them in one go. No fuse leads to 9, so it stays dark.", hold: 9 },
    { say: "Click on any lantern to start the fire there.", hold: 8 },
  ],
});
