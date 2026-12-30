(window.TiraScenes ||= []).push({
  id: "sieves", opens: true,
  title: "Quicksort is a sieve for stones",
  alt: "A gravel-pit wire sieve backlit at night, with eight frosted sea-glass stones resting on a shelf above it, numbered 5, 1, 2, 9, 7, 5, 4 and 2. Stone size scales with its number, coloured from blue for 1 through turquoise and green to yellow for 9. The steel-wire sieve slopes down to the right; its holes widen from tiny openings until they match a 5. The first 5 rolls down and wedges in the last hole. The remaining stones follow: 1, 2, 4 and 2 drop through onto a lower left tray, the second 5 catches in the mesh, and 9 and 7 roll off the end onto a fine net on the right. Each side then receives its own sieve, sized for 2 on the left and 7 on the right: on the left, 1 drops through, both 2s catch and 4 rolls off; on the right, 7 catches and 9 rolls off. Finally the wedged stones drop free, lining up on the ground in sorted order: 1, 2, 2, 4, 5, 5, 7, 9. Next, the same stones run across five consecutive sieves sized for 1, 2, 4, 5 and 7: nothing drops through, each sieve traps only its own size, and 9 rolls over all five. At the end, clicking any stone sets it as the first sieve's size and reruns the sort.",
  steps: [
    { say: "We want these eight stones sorted by size. Just as in a gravel pit, we can grade them with a sieve.", hold: 7 },
    { say: "The mesh opens until one chosen stone fits snugly. That stone is our **pivot** — here, a 5.", hold: 7 },
    { say: "Smaller stones drop through, larger ones roll straight off the end, and both 5s catch in the mesh — already resting in their final positions.", hold: 11 },
    { say: "We repeat the exact same trick on each side, taking 2 and 7 as the next pivots.", hold: 9 },
    { say: "All eight stones now lie in order. **Quicksort** does all of its work on the way down, leaving nothing left to merge at the bottom.", hold: 9 },
    { say: "Watch what happens if we always pick the smallest stone as our pivot: nothing falls through, and the 9 tumbles across five sieves instead of two.", hold: 12 },
    { say: "Fortunately, a random pivot is rarely that unlucky. Click any stone to make it the first pivot and send them rolling again.", hold: 30 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
