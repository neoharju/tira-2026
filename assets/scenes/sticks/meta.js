(window.TiraScenes ||= []).push({
  id: "sticks",
  title: "Topological order with pick-up sticks",
  alt: "Six glass sticks with the numbers 0 to 5 lie on dark ice at night, one on top of another, as in the game of pick-up sticks. Stick 3 lies on 0 and 4, stick 0 lies on 1, stick 4 lies on 1 and 2, stick 1 lies on 2, and stick 2 lies on 5. Only a stick with no other one on it glows. At first that's 3. It rises, flies to the right and lies down there, and now 0 and 4 glow. Then 0 goes, and after it 4, 1, 2 and 5, always as soon as nothing lies on them. On the right they lie side by side in the order 3, 0, 4, 1, 2, 5. Thin arrows of light go from each stick to the ones that it lay on, and all of them point to the right. Then we see three other sticks that lie on each other in a ring: 0 on 1, 1 on 2, and 2 on 0. None of them glows, and a light runs round between them. At the end there's a pile of nine sticks, and a click takes away a stick that's free.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Do you know pick-up sticks? We can only take a stick if no other one lies on it. At the moment, only 3 is free.", hold: 7.5 },
    { say: "So we take 3. Now 0 and 4 are free, because nothing else lay on them.", hold: 6.5 },
    { say: "Then we take 0. Stick 1 still has to wait, because 4 lies on it too.", hold: 6.5 },
    { say: "The rest goes in the same way: 4, then 1, then 2, and 5 at the end.", hold: 8 },
    { say: "That's a **topological order**. Each arrow goes from a stick to one that was below it, and all of them point to the right.", hold: 9 },
    { say: "But look at these three. 0 lies on 1, 1 lies on 2, and 2 lies on 0, so none of them is free. A graph with such a **cycle** has no topological order.", hold: 10 },
    { say: "Now you: click on the sticks that are free until nothing is left. There's more than one right order.", hold: 9 },
  ],
});
