(window.TiraScenes ||= []).push({
  id: "glacier", opens: true, title: "An LSM tree is a glacier",
  alt: "A cut through a glacier at night. At the bottom lies dark blue rock with a scale from 0 to 11, one mark for each key, and soft snow lies on top, with a dark valley far behind it. Each value is a snow crystal with a digit in it, and it stands in the column of its key. First four flakes fall: 5 into column 2, 3 into column 7, 8 into column 4 and 1 into column 9. They freeze together into a thin white layer. Two more snowfalls bring 6 for key 1, 2 for key 4, 9 for key 7 and 4 for key 11, and then 7 for key 3, 6 for key 9, 5 for key 6 and 1 for key 2, and each of them freezes into its own layer on top of the older ones. A value that has a newer one above it gets dark blue. Then the weight presses the three layers into one thick layer of clear blue ice with eight values: 1 has 6, 2 has 1, 3 has 7, 4 has 2, 6 has 5, 7 has 9, 9 has 6 and 11 has 4. The four old values are gone. Two new flakes stay in the fresh snow: 2 for key 7 and 8 for key 10. An ice drill with a ring of light then looks for three keys from the top. It finds the 2 of key 4 deep in the ice, it finds the 2 of key 7 right in the fresh snow, above the old 9, and for key 8 it finds nothing and goes down to the rock, where its light turns red. At the end the reader can drill in any column or let more snow fall.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "New data falls like snow. Every flake is a value, and it falls into the column of its key.", hold: 8 },
    { say: "Four flakes are enough for a layer, and they freeze together. Nobody changes this layer any more. New snow simply falls on top of it.", hold: 9 },
    { say: "Now we have three thin layers. Some of the keys are in two of them, and the newer value always lies higher.", hold: 7 },
    { say: "Then the weight presses them into one thick layer of ice, with only the newest value of every key left in it. In databases and in glaciers, this is known as **compaction**.", hold: 9 },
    { say: "To read the key 4, we drill down from the top and stop at the first value that we find.", hold: 7 },
    { say: "The key 7 has just been written again, and we find it right in the fresh snow. The old 9 is still down there in the ice, but nobody will ever see it.", hold: 9 },
    { say: "There's no key 8. To be sure of this, we have to drill through every layer, right down to the rock.", hold: 7 },
    { say: "Drill somewhere yourself, or click into the sky to let it snow.", hold: 8 },
  ],
});
