(window.TiraScenes ||= []).push({
  id: "grains", opens: true,
  title: "Counters as the necks of hourglasses",
  alt: "1,200 keys as grains of sand in eight colours, one for each value of a digit. They lie in eight tall glasses with a narrow neck at the bottom. In the second step, the necks open, and every neck lets one grain through in each step. The grains fall down and form a histogram with eight columns. The glass of digit 3 is the last one that runs empty, after 273 steps. In the third step, the grains are divided between four blocks, each with eight thin glasses, and four small histograms stand on four shelves after 77 steps. In the fourth step, the blocks pour their columns into the histogram on the floor, one block after the other, with 32 additions in total. In the last step, a click on a glass gives its digit to a third of all keys, and the counting begins again.",
  steps: [
    { say: "The keys wait in front of their counters. Although there are plenty of threads, an atomic counter is like the neck of an hourglass: only one key gets through at a time.", hold: 8.5 },
    { say: "All necks work in parallel. Most of the glasses are soon empty, however, and in the end we're merely waiting for the most frequent digit.", hold: 11.5 },
    { say: "Now every block has its own counters in the shared memory. A block only counts its own keys, and there are far fewer of them in front of any neck.", hold: 8 },
    { say: "Finally, the blocks add their counters to the ones in the memory of the GPU. However tall a column is, it's just one number and takes a single addition.", hold: 8.5 },
    { say: "Click on a glass to give its digit to a third of all keys. How much do the blocks help in this case?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.54, 690),
});
