(window.TiraScenes ||= []).push({
  id: "cuckoos", opens: true,
  title: "Eggs with two nests",
  alt: "Ten woven nests stand in two rows between the reeds of a dark lake. Six of them contain an egg, and a thread of light leads from every egg to its other nest. In the second step, a new egg comes down and lies in the free one of its two nests. In the third step, both nests of the new egg are taken. It throws out a green egg, which flies along its thread to its other nest and throws out the next one, and after 3 kicks, the last egg finds a free nest. In the fourth step, the eggs throw each other out in a circle. After 14 kicks, an egg is still in the air, although two nests are free. In the fifth step, every nest has room for two eggs, and 17 eggs lie in the ten nests. In the last step, a click on two nests lays a new egg for them.",
  steps: [
    { say: "Every egg belongs to two nests and always lies in one of them, with a thread leading to the other one. To find an egg, we never need to look into more than two nests.", hold: 9 },
    { say: "The nests of a new egg are determined by its key. One of the two is still free, and this is all that the egg needs.", hold: 7 },
    { say: "This time, both nests are taken. The new egg throws out the old one, which flies to its other nest and may do the same there, until an egg finds a free nest.", hold: 9.5 },
    { say: "Four eggs now share the same three nests. All they can do is throw each other out in a circle, even though two other nests are free. The table must grow.", hold: 14 },
    { say: "With room for two eggs in every nest, the same eggs fit easily, and so do many more. A search still ends after two nests.", hold: 13 },
    { say: "Click on two nests to lay an egg that belongs to them. How many of the ten nests can you fill?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
