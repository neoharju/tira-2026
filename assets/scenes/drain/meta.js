(window.TiraScenes ||= []).push({
  id: "drain", title: "A* search is water on its way to a drain",
  alt: "A floor of small dark glass tiles at night, with seven low walls on it. Water comes out of a hole at s on the left, and there's a drain at t on the right. On the flat floor, the water spreads in all directions at the same speed, like Dijkstra's algorithm. When it gets to t, 1,565 of the 1,914 tiles are wet, and the shortest path lights up. Then the floor is dry again and sinks at t like a funnel, and the closer a tile is to t, the lower it lies. Now the water runs straight down to the first wall, fills the corner in front of it, runs round the wall and gets to t. The path is the same as before, but only 296 tiles are wet. At the end, we can move the drain, and the floor and the water follow.",
  steps: [
    { say: "How do we get from s to t? Let's ask the water and pour some of it on the floor at s.", hold: 5 },
    { say: "The floor is flat, and the water runs in all directions at the same speed. **Dijkstra's algorithm** searches in exactly this way.", hold: 7 },
    { say: "Now the water has found t, and with it the shortest path. But 1,565 of the 1,914 tiles are wet, and we didn't need most of them.", hold: 8 },
    { say: "We dry the floor and pull it down at t. The closer a tile is to t, the lower it lies now.", hold: 7 },
    { say: "This time the water knows where to go. It runs down to the first wall, fills the space in front of it, and finds its way round.", hold: 8 },
    { say: "We get the same path, but only 296 tiles are wet. This is **A* search**, and all it requires is a floor that falls towards the target.", hold: 9 },
    { say: "Put the drain somewhere else. Click on the floor or drag it, and the water finds its new way.", hold: 9 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
