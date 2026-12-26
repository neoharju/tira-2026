(window.TiraScenes ||= []).push({
  id: "lanterns",
  title: "A heap of sky lanterns",
  alt: "Ten paper lanterns hang in a blue winter night over a frozen lake, and they are a binary heap. Each lantern has a flame inside and a number on its paper, and its colour goes from blue for 1 to yellow for 9. The places form a tree with four rows, and thin threads tie each place to the two places below it. Row by row the numbers are 1, then 3 and 5, then 4, 5, 8 and 9, and then 7, 8 and 5. In the second step a new lantern with the number 2 is lit on the ice and rises to the next free place in the last row. Then it changes places with the 5 above it and with the 3 above that, and it stays below the 1. After that the 1 flies away into the night, and the last lantern, a 5, rises through the middle to the empty place at the top. It is too heavy there, so it sinks: first the 2 and then the 3 change places with it. In the next step a soft light goes from the last row to the top, row by row. At the end a click on the top lantern takes it away, and a click into the sky sends up a new one.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Each lantern carries a number, and a small number is light. No lantern is ever heavier than the two below it, so the lightest one is always at the top.", hold: 8 },
    { say: "A new one with the number 2 comes in. It gets the next free place in the last row.", hold: 6 },
    { say: "It's lighter than the 5 above it, so the two change places. The same happens with the 3. Now there's only the 1 above it, and that one is lighter.", hold: 8.5 },
    { say: "We always take the lantern at the top, because it has the smallest number. It flies away into the night.", hold: 6.5 },
    { say: "The last lantern has to fill the gap. It's a 5, and that's far too heavy for this place.", hold: 6 },
    { say: "So it sinks, and each time the lighter one of the two below it rises. After two swaps, everything is in order again.", hold: 8 },
    { say: "There can never be more swaps than rows, and a million lanterns only need 20 rows. That's why a heap is so fast.", hold: 7 },
    { say: "Take the top one yourself, or click into the sky to send up a new one.", hold: 8 },
  ],
});
