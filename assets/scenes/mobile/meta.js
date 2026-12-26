(window.TiraScenes ||= []).push({
  id: "mobile", title: "A balanced tree hangs level",
  alt: "A search tree as a mobile that hangs in front of a wall. Each node is a thin metal plate with its number and carries a rod, and its two subtrees hang from the two ends of this rod. The colour of a plate goes with its number, from blue for 2 to yellow for 9. A rod tilts towards the side with the higher subtree, and small numbers below its middle show both heights. At first, 3 hangs on top, with 2 on its left and 7 with 5 and 8 on its right. A new plate 9 comes down past 3, 7 and 8 and is hung up at 8. Now the rod of 3 tilts strongly and turns red. The main wire moves from 3 to 7, 7 rises, 3 sinks to its left side, the 5 changes over to the rod of 3, and the mobile is level again. Then the 9 is taken away and a plate 6 is hung up at 5, so the rod of 3 is red again. This time 5 first moves up over 7, and then the whole mobile is hung up at 5, and it is level with 3 on the left and 7 on the right.",
  steps: [
    { say: "This is a search tree, hung up on a wire. Each node carries its two subtrees on a rod, and the higher subtree pulls its side down.", hold: 6 },
    { say: "We add 9. It's larger than 3, 7 and 8, so it goes to the far right.", hold: 7 },
    { say: "That's one level too many. The right side of 3 is now **two levels higher** than the left one, and everything hangs crooked.", hold: 6 },
    { say: "So we hang it up at 7 instead. The 5 changes over to the rod of 3, and the order from left to right stays the same.", hold: 7 },
    { say: "After one rotation, the tree is balanced again.", hold: 5 },
    { say: "Let's go back and add 6 this time. It lands between 5 and 7, in the middle of the tree.", hold: 7 },
    { say: "The 3 is out of balance again, but hanging it up at 7 wouldn't help. The part that's too high is in the middle, and it would only change sides.", hold: 7 },
    { say: "So the 5 first moves up, and then we hang everything up there. That's why this case needs two rotations.", hold: 7 },
  ],
  tall: (w) => (w < 560 ? w * 1.22 : Math.min(640, Math.max(w * 0.52, 540))),
});
