(window.TiraScenes ||= []).push({
  id: "bowls", opens: true,
  title: "A ring of fires",
  alt: "Sixteen stone bowls stand in a ring on a wet stone floor at night. A golden light goes round the ring and lights a fire in one bowl after the other. Next to it stands the counter tail, which grows by 1 with every fire. In the second step, a drop of turquoise light follows with the counter head and puts the fires out, with a small cloud of steam each time, so that a burning arc of six fires wanders round the ring. In the third step, the drop stands still, all 16 bowls burn, and the golden light waits with tail 25 and head 9. In the fourth step, the golden light stands still, and the drop puts out all fires until both counters are 25. In the fifth step, tail grows before the fire burns. The drop comes at once, finds a bowl without a fire, which lights up in red, and the fire begins to burn only after the drop has left. In the last step, a click stops one of the two lights or lets it go on.",
  steps: [
    { say: "A fire is a value. One thread, the producer, goes round the ring and lights one bowl after the other, and **tail** counts all of the fires that it has lit so far.", hold: 7.5 },
    { say: "Another thread, the consumer, follows and puts the fires out, counting them with **head**. The arc that burns contains the values which nobody has taken yet.", hold: 11.5 },
    { say: "The consumer has stopped. Having come all the way round, the producer meets a fire that still burns: the ring is full, and it must wait.", hold: 9.5 },
    { say: "Now it's the producer that has stopped. The consumer catches up until both counters are equal, which means that the ring is empty.", hold: 13 },
    { say: "The order matters. If the producer moves tail before the fire really burns, the consumer trusts the counter and comes too early.", hold: 8.5 },
    { say: "Click on one of the two lights to stop it, or to let it go on. Neither of them ever changes the counter of the other one.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
