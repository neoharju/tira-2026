(window.TiraScenes ||= []).push({
  id: "islands",
  title: "A spanning tree in a falling sea",
  alt: "A winter archipelago from above. Five snowy islands carry the numbers 0 to 4, and each has a glowing coast in its own colour. Six ridges lie under the water between them, one for each edge of the graph, and each ridge is as deep as the weight of its edge: 1–2 has weight 1, 0–1 and 1–3 have weight 2, 0–2 has weight 4, 3–4 has weight 5 and 2–4 has weight 7. A tide gauge at the right side shows the numbers 0 to 8, and the water line on it is the current weight. The sea falls step by step. The ridge 1–2 comes out first and makes one island out of two. Then 0–1 and 1–3 come out and each of them joins one more island. The ridge 0–2 only closes a ring around a lake, so it's skipped. The ridge 3–4 joins the last island. The ridge 2–4 closes a second lake and is skipped too. At the end the four ridges that joined two islands shine along their crest, and they are the minimum spanning tree.",
  steps: [
    { say: "Each node is an island, and there's a ridge under the water for each edge. The cheaper the edge, the higher its ridge.", hold: 6.5 },
    { say: "We let the sea fall. The first ridge that comes out is the cheapest edge, and it makes one island out of two.", hold: 6.5 },
    { say: "The next two ridges do the same. Each of them leads to an island that we couldn't reach before, so we keep both.", hold: 7 },
    { say: "This one is different. We can already walk from 0 to 2, so all it does is close a ring around a lake. That's a **cycle**, and Kruskal's algorithm skips this edge.", hold: 7 },
    { say: "Now the last island is connected too, and all of the land is in one piece.", hold: 6 },
    { say: "The last ridge closes another ring, so it comes too late.", hold: 6 },
    { say: "The four ridges that joined two islands are the **minimum spanning tree**.", hold: 6.5 },
  ],
  /* The gauge can be dragged up and down, and the page doesn't scroll then. The numbers are its place in land.js. */
  grab: (x, y, w, h) => { const k = Math.min(w / 1280, h / 640), tall = w < 1.3 * h, at = tall ? (w * 812) / 900 : w / 2 + 532 * k * (1 + Math.min(0.3, (w / k - 1280) / 2560)); return Math.abs(x - at) < (tall ? 34 : 48) && y > 0.08 * h && y < 0.85 * h; },
});
