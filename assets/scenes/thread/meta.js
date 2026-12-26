(window.TiraScenes ||= []).push({
  id: "thread", title: "Depth-first search with a ball of thread",
  alt: "A labyrinth in deep snow at night, seen from above. It has five round rooms with the numbers 0 to 4 and seven winding corridors between them: 0–1, 0–2, 0–3, 1–3, 1–4, 2–3 and 3–4. A ball of glowing green thread is the only lamp. Its light goes round the corners and shines through the walls of ice. The ball rolls from room 0 to the rooms 1, 3 and 2, and its thread stays on the ground behind it, so the ball gets smaller. At 2 there's nothing new, so it rolls back to 3 and winds up the thread again. Then it goes to 4 and all the way home. Where it has been, there's a track in the snow. At the end, a second line shows the corridor that goes directly from 0 to 2. You can click on a room to start the search there.",
  steps: [
    { say: "This labyrinth in the snow has five rooms. A ball of thread searches it for us, and the end of the thread stays at 0.", hold: 5 },
    { say: "In each room, the ball takes the corridor to the first neighbour that's still new. So it rolls from 0 to 1, then to 3, and then to 2.", hold: 8.2 },
    { say: "Look at the thread. It goes through 0, 1, 3 and 2, because we haven't finished any of these rooms yet. In the program, that's the **call stack**.", hold: 7 },
    { say: "At 2 there's nothing new. Both corridors lead to rooms with a track in the snow, so the ball rolls back to 3 and winds up its thread.", hold: 7 },
    { say: "From 3 it can still go to 4. Now every room has a track, and the ball rolls home. The order was 0, 1, 3, 2, 4.", hold: 10 },
    { say: "There's a corridor from 0 straight to 2, but the ball took three of them. **Depth-first search** finds every room, and it doesn't care about the shortest path.", hold: 8 },
    { say: "Click on another room, and the ball starts there.", hold: 6 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
