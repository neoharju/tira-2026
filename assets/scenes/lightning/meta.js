(window.TiraScenes ||= []).push({
  id: "lightning", opens: true,
  title: "A trie as a flash of lightning",
  alt: "A night thunderstorm over the sea, with eleven words floating on the water in alphabetical order: rain, river, rock, sand, snow, star, stone, storm, wave, wind and wolf. A bolt of lightning breaks from the clouds and forks down through s, t, o, r and m to strike storm. A second bolt follows the same path through s, t and o before branching through n and e to stone. Bolts then strike all remaining words, filling the sky with a branching tree labelled with a letter at every fork. Looking up stop terminates in mid-air below s, t and o beside a red p and a question mark. Next, the entire subtree beneath s and t lights up, leading to star, stone and storm. At the end, clicking any letter or word sends down a fresh bolt.",
  steps: [
    { say: "Looking up “storm” works like a bolt of lightning: it breaks from the cloud, and at every fork the next letter chooses the branch.", hold: 6.5 },
    { say: "Because “stone” shares the first three letters, its bolt follows the exact same channel and only splits off at the fourth.", hold: 6.5 },
    { say: "Insert all eleven words and the sky fills with this tree. The longer the prefix two words share, the further they travel together.", hold: 11 },
    { say: "“stop” isn't in the trie: below “sto”, no branch leads to p. The bolt dies in mid-air without touching a single other word.", hold: 7.5 },
    { say: "Every word starting with “st” hangs beneath the same fork, which is why autocomplete can suggest them while we're still typing.", hold: 7 },
    { say: "Click any letter to highlight the words beneath it, or click a word to send down a bolt.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
