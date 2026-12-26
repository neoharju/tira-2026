(window.TiraScenes ||= []).push({
  id: "street", opens: true,
  title: "A hash table is a street with parking places",
  alt: "A one-way street at night after rain, seen from above. Ten parking places lie side by side, with the numbers 0 to 9 painted on the wet ground in front of them. Cars come from the left, and each car has a two-digit number on its roof. The last digit is the place where the car belongs, and all cars that belong to the same place have the same colour. 23 parks at place 3 and 47 at place 7. 33 finds place 3 taken and parks at 4, 24 finds 4 taken and parks at 5, and 63 has to go on to 6. Now the places from 3 to 7 are full. Light flows over the ground under these five cars, and then the lamp over the empty place 8 gets bright. Then a cone of white light from above looks for 63: it stops at 3, 4 and 5 and turns green at 6. When it looks for 53, it goes on to the empty place 8 and turns red. After car 33 has left, the same search for 63 stops at the empty place 4 and turns red, although 63 still stands at 6 and blinks with its lamps. With a glowing traffic cone in place 4, the light goes on over it and finds 63. At the end you can send more cars and let them drive away.",
  steps: [
    { say: "This street has 10 parking places. The last digit on the plate says where a car belongs, so 23 goes to place 3 and 47 goes to place 7.", hold: 8 },
    { say: "33 belongs to place 3 too, but somebody is already there. So it drives on and takes the next free place.", hold: 7 },
    { say: "24 finds a stranger in its place and goes on to 5. And 63 has to pass three cars before it finds a free place.", hold: 9 },
    { say: "Now the places from 3 to 7 are all taken. The next car that belongs to any of them ends up at 8, so a long row gets longer and longer.", hold: 8 },
    { say: "Where is 63? We start at place 3 and walk along the row until we see its plate.", hold: 7 },
    { say: "53 isn't here. We know that as soon as we come to an empty place.", hold: 7 },
    { say: "Now 33 leaves. If we look for 63 again, we stop at the gap and miss it.", hold: 8 },
    { say: "So we put a cone into the gap. It says that a car was here, and that the search has to go on.", hold: 8 },
    { say: "Park some cars yourself. Click on a place to send a car that belongs there, or on a car to let it drive away.", hold: 9 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
