(window.TiraScenes ||= []).push({
  id: "lilies", opens: true,
  title: "A wave among water lilies",
  alt: "A pond at night with 192 water lilies, whose flowers are closed. A stone falls into the water at the point q, and a round wave spreads. Every flower that it reaches opens and shines, until 10 of them are open and the wave fades away. In the second step, fine lines on the water show 24 boxes, each with 8 lilies. In the third step, the stone falls again. A box that the wave touches lights up in turquoise together with the edges of its leaves, and the flowers open one after the other. When the tenth flower opens, the wave has touched 3 of the 24 boxes. In the last step, a click drops a stone at another place.",
  steps: [
    { say: "Which 10 lilies are nearest to q? We drop a stone there and watch the wave, which reaches the lilies in the order of their distance. After the tenth flower, we can stop.", hold: 9.5 },
    { say: "Our program can't see a wave, but it knows the boxes of the tree. A lily is never nearer to q than the box that contains it.", hold: 7 },
    { say: "The queue of the search takes the place of the wave. Whenever it gets to a box, the lilies of this box join the queue. The boxes farther away are never opened.", hold: 11 },
    { say: "Click on the water to drop another stone. Can you find a place where the wave has to touch six boxes?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.49, 630),
});
