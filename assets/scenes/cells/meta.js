(window.TiraScenes ||= []).push({
  id: "cells", opens: true,
  title: "A page that splits like a cell",
  alt: "Living cells drifting in dark water under a microscope, each representing a page of a B+ tree whose bright nuclei are keys in ascending order. Every page holds up to four keys. The first cell contains 20, 40 and 60, and easily absorbs 50. When 30 arrives as a fifth key, the membrane flushes orange, pinches at the waist and divides in two: 20, 30 and 40 remain on the left while 50 and 60 move into the new cell. A ring-shaped copy of 40 rises into a parent page above, tethered by filaments to both children. Key 70 routes through the parent into the right-hand leaf. Nine insertions later, five leaves sit linked in a row and the parent itself is full; inserting 75 splits a leaf and cascades upwards into the parent, promoting its middle key 55 into a new root. Finally, clicking a cell inserts a new key into that page.",
  steps: [
    { say: "Picture a B+ tree page as a living cell. It holds at most four keys, always kept in sorted order.", hold: 5.5 },
    { say: "A fourth key still fits comfortably: the larger keys shift aside, and the rest of the tree doesn't budge.", hold: 5.5 },
    { say: "A fifth key is one too many. The page **splits** just as a cell divides, sending a copy of its middle key upwards.", hold: 8 },
    { say: "That promoted copy acts as a signpost: since 70 exceeds 40, we turn right into the leaf where it belongs.", hold: 6.5 },
    { say: "Each leaf split hands the parent one more separator key and one more child. Eventually, the parent fills to capacity too.", hold: 13.5 },
    { say: "Then the parent splits in turn, promoting its middle key into a new root. Because the tree grows from the top, every leaf remains at the exact same depth.", hold: 10 },
    { say: "Click any leaf to insert a key there. Can you trigger a split that cascades all the way to the root?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
