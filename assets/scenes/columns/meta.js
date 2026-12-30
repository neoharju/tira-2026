(window.TiraScenes ||= []).push({
  id: "columns", opens: true,
  title: "Snapshots in columns of ice",
  alt: "Six columns of ice representing accounts A to F rise upwards in the dark at the same steady rate, so vertical height corresponds to time. Each stratum stores an account's balance during that interval, all starting at 100, and every transfer adds a fresh layer to two columns at the same height. Next, a report scans the accounts one after another, reading slightly higher each time and returning a spurious total of 650. In the third step, a horizontal turquoise plane slices across all six columns at a single height; the intersected layers sum cleanly to 600 while new layers continue growing above. A second report slices higher up with a green plane, seeing different balances that likewise sum to 600. Once the first report completes, every layer ending below the green plane melts away. Finally, clicking anywhere moves the snapshot plane to that height.",
  steps: [
    { say: "Our six accounts are ice columns rising with time. Each transfer updates two accounts by adding a fresh layer to both at the exact same height.", hold: 8 },
    { say: "A report scans the accounts one by one. Mid-scan, a transfer moves 50 from B to F — and the report cheerfully counts that money twice.", hold: 8.5 },
    { say: "With a **snapshot**, the report reads every account at the height where it began. New layers keep growing above, and neither reader nor writer has to wait.", hold: 8.5 },
    { say: "A second report starts later at its own height. The two reports observe different balances, yet both see a consistent total.", hold: 8.5 },
    { say: "Once the first report finishes, its plane is no longer needed. Any layer ending below the remaining snapshot can never be read again, so we can safely reclaim it.", hold: 8 },
    { say: "Click at any height to take a snapshot there. Can you find a single level whose sum isn't 600?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
