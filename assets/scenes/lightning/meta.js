(window.TiraScenes ||= []).push({
  id: "lightning", opens: true,
  title: "A trie as a flash of lightning",
  alt: "A thunderstorm over the sea at night. Eleven words lie on the water in alphabetical order: rain, river, rock, sand, snow, star, stone, storm, wave, wind and wolf. A bolt of lightning starts in the clouds and goes down over the letters s, t, o, r and m to the word storm. A second bolt takes the same way over s, t and o, and then turns off over n and e to the word stone. After this, bolts go to all other words, and the sky is full of a tree with a letter at every fork. A search for stop ends in the air below s, t and o, with a red p and a question mark. In the next step, everything below s and t is bright, and leads to star, stone and storm. At the end, a click on a letter or on a word sends another bolt there.",
  steps: [
    { say: "A search for “storm” is like a flash of lightning. It starts up in the cloud, and at every fork, the next letter decides where it goes.", hold: 6.5 },
    { say: "Since “stone” begins with the same three letters, its bolt takes the same way at first. It only turns off at the fourth letter.", hold: 6.5 },
    { say: "With all eleven words, the sky looks like this. The more letters two words share, the longer they stay together on their way down.", hold: 11 },
    { say: "“stop” isn't one of our words: after “sto”, no way leads to a p. The bolt ends in mid-air, and we didn't have to look at any other word.", hold: 7.5 },
    { say: "All words that begin with “st” hang below the same fork. A dictionary could therefore suggest them while we're still typing.", hold: 7 },
    { say: "Click on a letter to see all words below it, or on a word to send a bolt there.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
