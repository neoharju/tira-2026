(window.TiraScenes ||= []).push({
  id: "lilies", opens: true,
  title: "A wave among water lilies",
  alt: "A dark pond at night dotted with 192 closed water lilies. A stone drops into the water at point q and sends out a circular ripple. Each flower the ripple reaches opens and glows until 10 have bloomed, at which point the wave fades. In the second step, faint lines on the surface outline 24 bounding boxes of 8 lilies each. In the third step, the stone drops again: whenever the ripple touches a box, its outline and leaf edges light up turquoise and its flowers open in distance order. By the tenth bloom, the wave has touched only 3 of the 24 boxes. In the final step, clicking anywhere on the pond drops a stone at a new query point.",
  steps: [
    { say: "Which 10 lilies lie nearest to q? Drop a stone there and watch the ripple: it meets the flowers strictly in order of distance, so we can stop at the tenth.", hold: 9.5 },
    { say: "Our program has no water to watch, only the tree's bounding boxes. Crucially, no lily can sit closer to q than the box that encloses it.", hold: 7 },
    { say: "A priority queue stands in for the ripple. When the queue reaches a box, we unpack its lilies into the queue; boxes beyond the tenth flower are never opened.", hold: 11 },
    { say: "Click the water to drop a stone elsewhere. Can you spot a query point where the ripple must touch six boxes?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.49, 630),
});
