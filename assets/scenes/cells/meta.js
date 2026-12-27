(window.TiraScenes ||= []).push({
  id: "cells", opens: true,
  title: "A page that splits like a cell",
  alt: "Cells under a microscope in dark water. Each cell is a page of a B+ tree, and the bright nuclei in it are the keys in increasing order. A page has room for four keys. The first one holds 20, 40 and 60, and the key 50 still fits in. When 30 arrives as the fifth key, the skin of the cell turns orange, the cell gets a waist and divides into two: 20, 30 and 40 stay, 50 and 60 go into the new page. A copy of the 40, drawn as a ring, rises and becomes the first key of a page above, and threads connect this parent with its two children. The key 70 goes through the parent into the right child. After nine more keys, there are five leaves in a row, linked by short threads, and the parent is full. The key 75 splits a leaf and then the parent as well, whose middle key 55 goes up into a new root. At the end, a click drops a new key into the page at this place.",
  steps: [
    { say: "Let's think of a page as a living cell. This one has room for four keys, and they always stay in order.", hold: 5.5 },
    { say: "One more key still fits in. The larger ones move aside, and nothing else in the tree needs to change.", hold: 5.5 },
    { say: "But a fifth key is one too many. The page therefore **splits** in the same way as a cell divides, and a copy of its middle key goes up.", hold: 8 },
    { say: "This copy shows us the way: since 70 is larger than 40, we turn right and find the page where the new key belongs.", hold: 6.5 },
    { say: "With every split, the parent gets another key and another child. After a while, there's no room left in the parent either.", hold: 13.5 },
    { say: "Then the parent splits as well, and its middle key moves up into a new root. Since the tree grows at the top, all of its leaves stay at the same depth.", hold: 10 },
    { say: "Now it's your turn: click on a page to add a key there. Can you make the tree split all the way up to the root?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
