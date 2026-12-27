(window.TiraScenes ||= []).push({
  id: "light", title: "A Bloom filter is a plate with holes",
  alt: "A long, slim metal plate floats in a hall. It has 16 round holes with the numbers 0 to 15, and each hole has a shutter like the one in a camera. First all shutters are closed. Then the word ant appears at a lamp above the plate. Its three beams of light fall on the holes 2, 7 and 12, the shutters there turn open, and three round pools of light appear on the floor. The keys bee and cat open the holes 1, 4, 9 and 14. After that we only ask. One beam of dog ends on the closed shutter 10 as a red spot, and below it the floor stays dark. All three beams of cat reach the floor. The beams of fox do so too, although nobody has added fox: cat opened hole 1, bee opened hole 4 and ant opened hole 12. At the end 7 of the 16 holes are open, and a number beside the plate says that 8.4 % of all strange keys get through. A click opens or closes a hole, and a click on a word turns its lamp on.",
  tall: (w) => (w < 760 ? Math.min(w * 1.62, 800) : Math.min(w * 0.52, 640)),
  steps: [
    { say: "This plate has 16 holes, and all of them are closed. A key sends three beams of light, with its hash values deciding where they go.", hold: 6 },
    { say: "We add “ant”. Its three beams open the holes 2, 7 and 12.", hold: 6 },
    { say: "Then come “bee” and “cat”. Some of their holes are already open, which does no harm.", hold: 8 },
    { say: "Is “dog” in the set? One of its beams ends on the metal. Nobody can have added this key, and we know this for sure.", hold: 7 },
    { say: "All three beams of “cat” get through. It's probably in the set.", hold: 5 },
    { say: "The beams of “fox” get through as well, although we've never added it. Three other keys have opened its holes. We call this a **false positive**.", hold: 8 },
    { say: "7 of the 16 holes are open now, and about 1 in 12 strange keys gets through. The more keys we add, the more often this happens.", hold: 8 },
  ],
});
