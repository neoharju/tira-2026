(window.TiraScenes ||= []).push({
  id: "harbour", opens: true,
  title: "How far away is the data?",
  alt: "An overhead view of a moonlit bay with a harbor on the left. Two small islets sit right off the quay (the L1 cache at 1.8 nanoseconds and the L2 cache at 5 nanoseconds), followed farther out by the larger L3 cache island at 28 nanoseconds, with the distant coastline of main memory across the bay at 246 nanoseconds, all distances drawn to scale. Lantern-lit boats sail out to fetch values and return with cargo: boats to the near islets come straight back, while the boat to main memory carves a long wake across the bay. When all four depart together, the L1 boat completes 137 round trips, L2 makes 50 and L3 makes 9 before main memory's boat returns. That slow boat carries 16 values aboard, allowing the remaining 15 to be fetched straight from L1. Finally, clicking any island dispatches a boat there.",
  steps: [
    { say: "Reading a value is like sending a boat to fetch it. The **caches** sit right outside our harbor, so a round trip finishes almost instantly.", hold: 7.5 },
    { say: "Main memory lies across the far side of the bay, drawn strictly to scale. Until that boat returns, the core in the harbor has little to do but wait.", hold: 12 },
    { say: "How many round trips can the closer boats complete in the meantime? The counters tick up while we wait for main memory to return a single value.", hold: 11.5 },
    { say: "Fortunately, a boat never crosses the bay for a single number. It hauls back a full **cache line**, leaving the other 15 values waiting for us right in L1.", hold: 16 },
    { say: "Click any island to dispatch a boat. You don't need to wait for one to return: try launching several in quick succession.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
