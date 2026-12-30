(window.TiraScenes ||= []).push({
  id: "bridges", opens: true,
  title: "A path without valleys",
  alt: "A moonlit mountain ridge dotted with 14 huts along a path from s on the left to t on the right. Each hut's elevation represents its contraction rank, and small numbers label the length of every leg. Mist rises from the valley floor: whenever it swallows a hut sitting in a dip, a rope bridge spans the two higher neighbours on either side, labelled with the sum of the two legs it replaces, such as 7 + 2. After seven bridges, every valley has vanished and the mist subsides. The path now climbs monotonically in blue and then descends in orange, with the exact same total length as before. Finally, clicking reshuffles the hut ranks at random and lets the mist rise again.",
  steps: [
    { say: "Here is a shortest path from s to t, with each hut's elevation showing its rank. It dips into valleys that upward-only searches can't enter.", hold: 7.5 },
    { say: "The mist rises in contraction order. As it swallows the lowest valley hut, a rope-bridge shortcut links its two neighbours at the exact same distance.", hold: 7 },
    { say: "A bridge may itself terminate in another valley, in which case a longer span replaces both. Contracting the lowest hut first pushes every remaining dip higher up the ridge.", hold: 11 },
    { say: "Not a single valley remains. Forward search climbs the blue ascent, backward search climbs the orange one from t, and they meet at the peak.", hold: 8 },
    { say: "Click to assign the huts a random rank order. Does every valley still disappear?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
