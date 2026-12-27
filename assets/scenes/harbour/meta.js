(window.TiraScenes ||= []).push({
  id: "harbour", opens: true,
  title: "How far away is the data?",
  alt: "A bay at night from above, with a harbour on the left. Two small islands lie right in front of it, the L1 cache with 1.8 nanoseconds and the L2 cache with 5. A larger island, the L3 cache, is a little further out with 28 nanoseconds, and on the other side of the bay is the coast of the main memory with 246. All distances are to scale. A value is fetched by a boat with a lamp, which comes back with its cargo. The boats to the near islands return at once, while the one to the main memory draws a long wake through the whole bay. When four boats leave together, the first one has made 137 trips, the second one 50 and the third one 9 before the boat from the main memory is back. This boat brings 16 values, and the other 15 of them are then fetched from the L1 cache. In the last step, a click on an island sends a boat there.",
  steps: [
    { say: "Reading a value is like sending a boat to fetch it. The **caches** are small memories right in front of our harbour, and a trip there is over at once.", hold: 7.5 },
    { say: "The main memory is on the other side of the bay, with all distances to scale. Until this boat is back, the core in the harbour can only wait.", hold: 12 },
    { say: "How often can the other boats go back and forth in the meantime? The numbers count their trips until the memory has delivered a single value.", hold: 11.5 },
    { say: "At least a boat never returns with just one value. It brings a whole **cache line**, and the other 15 numbers then wait for us in the L1 cache.", hold: 16 },
    { say: "Click on an island to send a boat there. There's no need to wait until it's back: you can send several boats, one right after the other.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
