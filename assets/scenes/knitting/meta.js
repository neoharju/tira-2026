(window.TiraScenes ||= []).push({
  id: "knitting", opens: true,
  title: "A knitted text",
  alt: "A knitted cloth resting on a dark table, displaying the text: sing a song of sixpence, sing a song of sixpence, a pocket full of rye, rye, rye, rye, rye, rye, rye! The cloth is then knitted anew from the 60 bytes of the compressed block. Literal letters are yellow, each fed by a thread from a ball of yarn; copied letters are turquoise. The first 25 letters are literals, after which a copy of all 25 lifts from the cloth and settles behind them. After 13 more literals, the word of is copied from the opening line. Following the first rye, the next five are copied character by character from 5 positions back. The final rye with its exclamation mark is literal again. In the last step, clicking any letter traces where it was copied from.",
  steps: [
    { say: "This text repeats itself shamelessly. How little would we need to store if we could copy from what's already there?", hold: 6 },
    { say: "Yellow stitches are literals, each drawn straight from the yarn. For the next 25 bytes, the block simply says: step back 25 bytes and copy 25.", hold: 8 },
    { say: "Next come 13 literals, then a short word already in the first line. Even a tiny match like this pays off.", hold: 6 },
    { say: "Now the distance is just 5, yet we copy 25 bytes. The copy reads letters it wrote moments earlier, turning a single \"rye\" into six.", hold: 10 },
    { say: "Click any letter to trace its origin. Which stitch has the longest chain back to a literal?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.46, 600),
});
