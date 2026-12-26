(window.TiraScenes ||= []).push({
  id: "beacons",
  title: "A linked list is a chain of lighthouses",
  alt: "A dark sea at night with ten rocks, seen from above at an angle. Five of them have a lighthouse with a number, 1 to 5, and the numbers aren't in order from left to right. A beam of light goes from 1 to 2, from 2 to 3, from 3 to 4 and from 4 to 5, and the lamp of 5 has no beam. A small boat starts at 1 and follows the beams until it's at 5. Then a new lighthouse with the number 6 rises on a free rock, and its beam turns to 3. After this, the beam of 2 turns from 3 to 6, so 6 is between 2 and 3 now, and no lighthouse has moved. In the next step, the beam of 3 turns from 4 to 5, and the lamp of 4 goes out. At the end, the boat starts at 1 again and follows three beams to get to the element at index 3. You can click on a beam to put a new lighthouse into the list, or on a lighthouse to take it out.",
  steps: [
    { say: "This is the list 1, 2, 3, 4, 5. The elements can be anywhere in memory, because each of them shows us where the next one is.", hold: 7 },
    { say: "So we start at 1 and follow the light. It takes us to all of the others in the right order, and at 5 the list ends.", hold: 9 },
    { say: "Let's put a 6 between 2 and 3. It can go on any free rock, and we turn its light to 3.", hold: 7 },
    { say: "Then the light of 2 turns to the 6, and that's all. No other element had to move.", hold: 7 },
    { say: "Taking one out is just as easy. The light of 3 now goes straight to 5, and nobody gets to the 4 any more.", hold: 7 },
    { say: "But where's the element at index 3? We have to start at the front and follow three lights to find it. In a long **linked list**, that takes a while.", hold: 9 },
    { say: "Click on a light to put a new element there, or on a lighthouse to take it out.", hold: 30 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
