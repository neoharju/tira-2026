(window.TiraScenes ||= []).push({
  id: "drain", title: "A* search is water on its way to a drain",
  alt: "A nocturnal floor of small dark glass tiles divided by seven low walls. Water wells up from a source s on the left towards a drain t on the right. While the floor lies flat, water spreads outward at uniform speed, mirroring Dijkstra's algorithm; by the time it reaches t, 1,565 of the 1,914 tiles are wet and the shortest path illuminates. The floor then dries and tilts downwards towards t like a funnel, sloping lower the closer a tile lies to the drain. Now the water streams directly to the first wall, pools in front of it, skirts the corner and reaches t along the exact same shortest path while wetting just 296 tiles. Finally, clicking or dragging relocates the drain, reshaping the slope and the flow in real time.",
  steps: [
    { say: "How do we find the way from s to t? Let's pour water onto the floor at s and watch.", hold: 5 },
    { say: "On a flat floor, water spreads equally in every direction. **Dijkstra's algorithm** explores a graph in precisely this way.", hold: 7 },
    { say: "The water reaches t and traces the shortest path, at the cost of flooding 1,565 of the 1,914 tiles, most of them nowhere near the goal.", hold: 8 },
    { say: "Let's dry the floor and pull it downwards at t: the closer a tile sits to the drain, the lower it lies.", hold: 7 },
    { say: "Now the flow has a sense of direction. It rushes straight for the first wall, pools briefly behind it, and slips round the edge.", hold: 8 },
    { say: "We recover the exact same shortest path while wetting just 296 tiles. That is **A* search**: a floor sloped gently towards the target.", hold: 9 },
    { say: "Move the drain elsewhere: click or drag across the floor, and watch the slope and water adapt.", hold: 9 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
