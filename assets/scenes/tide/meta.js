(window.TiraScenes ||= []).push({
  id: "tide", opens: true,
  title: "The ten highest rocks in a rising sea",
  alt: "A dark sea at night studded with 200 rocks, each representing a document whose height is its relevance score. At first only ten rocks appear, all with glowing peaks, and the waterline sits level with the lowest of the ten. In the second step, the remaining rocks rise from left to right: whenever a rock pierces the surface, its peak lights up, the lowest glowing rock submerges, and the tide climbs. By the end, 46 of the 200 documents have entered the heap, leaving the ten tallest rocks above water. In the third step, scores arrive in strictly ascending order, forcing all 200 documents into the heap. In the final step, clicking any rock raises its score.",
  steps: [
    { say: "Each rock is a document, its height its score. The first ten enter the heap uncontested, setting the tide line at the shortest peak.", hold: 7 },
    { say: "From here on, a rock must break the surface to earn a spot: the weakest of the ten goes under, and the tide rises. Most candidates never come close.", hold: 14 },
    { say: "Feed the scores in ascending order and we hit the worst case: every single document beats the waterline, updating the heap all 200 times.", hold: 14 },
    { say: "Click any rock to boost its document's score. When does the tide actually rise?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.48, 620),
});
