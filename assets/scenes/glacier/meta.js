(window.TiraScenes ||= []).push({
  id: "glacier", opens: true, title: "An LSM tree is a glacier",
  alt: "A nocturnal cross-section through a glacier resting on dark blue bedrock marked with keys 0 to 11, backed by a distant valley. Each value is a snow crystal bearing a digit, falling into its key's column. Four crystals settle first (5 at key 2, 3 at key 7, 8 at key 4 and 1 at key 9) and freeze into a thin white stratum. Two further snowfalls deposit (1: 6, 4: 2, 7: 9, 11: 4) and (3: 7, 9: 6, 6: 5, 2: 1), each freezing atop the previous layer while superseded values dim to dark blue. Overburden pressure then compresses all three strata into one thick slab of clear blue ice containing only the eight latest values (1: 6, 2: 1, 3: 7, 4: 2, 6: 5, 7: 9, 9: 6 and 11: 4), discarding the four stale entries. Two fresh flakes (2 for key 7 and 8 for key 10) rest in loose surface snow. A glowing ice drill then probes downwards for three keys: it retrieves 2 for key 4 deep in the ice, hits 2 for key 7 straight away in the fresh snow above the obsolete 9, and drills all the way to bedrock for missing key 8, where its lamp flashes red. Finally, clicking a column drills there, and clicking the sky triggers more snow.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Incoming writes settle like snow. Each crystal carries a value and drifts down into its key's column.", hold: 8 },
    { say: "Once four flakes accumulate, they freeze into an immutable stratum. We never edit it in place: later writes simply fall on top.", hold: 9 },
    { say: "We now have three thin strata. Several keys appear more than once, with the fresher value always sitting higher up.", hold: 7 },
    { say: "Pressure fuses the three strata into one dense slab of ice, keeping only the latest value for each key. In glaciers and databases alike, this is **compaction**.", hold: 9 },
    { say: "To read key 4, we drill straight down from the surface and stop at the very first hit.", hold: 7 },
    { say: "Key 7 was just updated, so the drill strikes it immediately in the fresh snow. The stale 9 still sits buried in the ice, invisible to every future read.", hold: 9 },
    { say: "Key 8 isn't here at all; to be certain, we must drill through every stratum right down to bedrock.", hold: 7 },
    { say: "Click any column to drill there, or click the sky to bring down more snow.", hold: 8 },
  ],
});
