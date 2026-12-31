(window.TiraScenes ||= []).push({
  id: "light", title: "A Bloom filter is a plate with holes",
  alt: "A long, slim metal plate floats in a dark hall, pierced by 16 round holes numbered 0 to 15, each fitted with a camera-like shutter. At first every shutter is closed. The word ant appears at a lamp above the plate; its three beams strike holes 2, 7 and 12, twisting their shutters open to cast three round pools of light on the floor. Adding bee and cat opens holes 1, 4, 9 and 14. Next come queries. One of dog's beams hits the closed shutter at 10 as a red spot, leaving the floor beneath dark. All three of cat's beams reach the floor. So do fox's, even though fox was never inserted: cat opened hole 1, bee opened hole 4 and ant opened hole 12. By the end, 7 of the 16 holes stand open, and a readout beside the plate shows that 8.4% of absent keys slip through. Clicking a hole toggles its shutter, and clicking a word switches on its lamp.",
  tall: (w) => (w < 760 ? Math.min(w * 1.62, 800) : Math.min(w * 0.52, 640)),
  steps: [
    { say: "This plate holds 16 closed shutters. Each key fires three beams of light, aimed by its hash values.", hold: 6 },
    { say: "We insert “ant”. Its three beams click open holes 2, 7 and 12.", hold: 6 },
    { say: "Next come “bee” and “cat”. Some of their holes are already open, which does no harm at all.", hold: 8 },
    { say: "Is “dog” in the set? One beam hits closed metal, so “dog” was definitely never inserted; no false negatives are possible.", hold: 7 },
    { say: "All three beams for “cat” pass straight through. It's probably in the set.", hold: 5 },
    { say: "The beams for “fox” get through too, even though we never added it, because three earlier keys opened its holes. This is a **false positive**.", hold: 8 },
    { say: "Seven of the 16 holes are now open, letting roughly 1 in 12 unseen keys slip past. The fuller the filter gets, the higher that rate climbs.", hold: 8 },
  ],
});
