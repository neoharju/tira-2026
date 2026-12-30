(window.TiraScenes ||= []).push({
  id: "cuckoos", opens: true,
  title: "Eggs with two nests",
  alt: "Ten woven nests sit in two rows among the reeds of a dark lake. Six hold an egg, each linked by a filament of light to its alternative nest. First, a new egg descends straight into the vacant one of its two nests. Next, an incoming egg finds both of its nests occupied: it evicts a green egg, which arcs along its filament to its alternative nest and evicts the occupant there, until after 3 evictions the final displaced egg lands in an empty nest. In the fourth step, eggs evict one another around a closed cycle; after 14 evictions an egg still hangs in mid-air even though two nests stand empty. Next, each nest is widened to hold two eggs, comfortably accommodating 17 eggs across the ten nests. Finally, clicking any two nests lays a new egg assigned to that pair.",
  steps: [
    { say: "Each egg belongs to two nests and always sits in one of them, tethered by a thread to the other. A lookup therefore checks at most two nests.", hold: 9 },
    { say: "Two hash functions pick the pair of nests for a new key. Here one nest is vacant, so the egg settles straight in.", hold: 7 },
    { say: "Now both nests are occupied. The newcomer evicts the resident, which flies to its alternative nest and repeats the trick until someone finds an empty spot.", hold: 9.5 },
    { say: "Four eggs now compete for just three nests. They evict one another in an endless cycle even with empty nests nearby, leaving the table no choice but to rehash and grow.", hold: 14 },
    { say: "Give each nest room for two eggs, and the very same keys fit with ease, along with plenty more. Every lookup still touches at most two nests.", hold: 13 },
    { say: "Click any two nests to lay an egg belonging to that pair. How many of the ten nests can you fill before a cycle strikes?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
