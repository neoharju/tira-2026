(window.TiraScenes ||= []).push({
  id: "bridges", opens: true,
  title: "A path without valleys",
  alt: "A mountain ridge at night with 14 huts, and a path from the hut s on the left to the hut t on the right. The height of a hut is its rank, and small numbers show how long each part of the path is. Fog rises from below. Whenever it covers a hut in a valley, a rope bridge appears between the two higher huts beside it, and its number is the sum of the two parts that it replaces, for example 7 + 2. After seven bridges, no valley is left. Then the fog sinks again. The path now goes only up, in blue, and then only down, in orange, and it's exactly as long as before. In the last step, a click gives the huts a random order, and the fog rises again.",
  steps: [
    { say: "This is a shortest path from s to t, and the height of a hut is its rank. On the way, it goes down into several valleys, where our searches would never go.", hold: 7.5 },
    { say: "The fog covers the huts in the order in which they were contracted. The first one lies in a valley, so its two neighbours have got a shortcut that is just as long as the way through it.", hold: 7 },
    { say: "A bridge can also end in the next valley, and then a longer one replaces both. Since we always take the lowest valley, the ones that are left are higher and higher up.", hold: 11 },
    { say: "Now no valley is left. The forward search finds the blue part and the backward search the orange one, although both of them only ever climb.", hold: 8 },
    { say: "Click to give the huts a random order. Does the path still lose all of its valleys?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
