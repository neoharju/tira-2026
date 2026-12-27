(window.TiraScenes ||= []).push({
  id: "knitting", opens: true,
  title: "A knitted text",
  alt: "A knitted cloth on a dark table, with the text: sing a song of sixpence, sing a song of sixpence, a pocket full of rye, rye, rye, rye, rye, rye, rye! Then the cloth is knitted again from the 60 bytes of the block. New letters are yellow, and a thread leads from a ball of yarn to each of them. Copied letters are turquoise. The first 25 letters are new, and then a copy of all of them rises from the cloth and lands behind them. After 13 more new letters, the word of is copied from the beginning. After the first rye, the next five are copied letter by letter from 5 places before. The last rye with the exclamation mark is new again. In the last step, a click on a letter shows where it was copied from.",
  steps: [
    { say: "This text repeats itself a lot. How much of it would we have to write down if we were allowed to copy from what is already there?", hold: 6 },
    { say: "The yellow letters are literals, so we need the yarn for each of them. For the next 25, the block only says: go back 25 bytes, and copy 25 from there.", hold: 8 },
    { say: "Then there are 13 new letters, but the short word after them already stands in the first line. Even such a short match is worth it.", hold: 6 },
    { say: "Now the distance is only 5, but we copy 25 bytes. The copy reads letters that it has written itself just before, and one \"rye\" turns into six.", hold: 10 },
    { say: "Click on a letter to see where it comes from. Which one has the longest way back to a literal?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.46, 600),
});
