(window.TiraScenes ||= []).push({
  id: "sieves", opens: true,
  title: "Quicksort is a sieve for stones",
  alt: "A sieve like the ones in a gravel pit, at night, with cold light from behind. Eight stones of frosted sea glass lie on a shelf above it, with the numbers 5, 1, 2, 9, 7, 5, 4 and 2. A stone with a larger number is larger too, and the colours go from blue for the 1 over turquoise and green to yellow for the 9. The sieve is made of steel wire and slopes down to the right. Its holes are tiny at first, and then they open until they're exactly as wide as a 5. The first 5 rolls down and gets stuck in the last hole. The other stones follow one after the other. 1, 2, 4 and 2 fall through and land on a tray below, on the left. The second 5 gets stuck as well, and 9 and 7 roll off at the end and land on a fine net on the right. Then each side gets a sieve of its own, with holes for a 2 on the left and holes for a 7 on the right. On the left the 1 falls through, both 2s get stuck and the 4 rolls off, and on the right the 7 gets stuck and the 9 rolls off. Then the stuck stones drop out, and all eight stones lie on the ground in one row: 1, 2, 2, 4, 5, 5, 7, 9. After that, the same stones go over five sieves in a row, with holes for a 1, a 2, a 4, a 5 and a 7. Nothing falls through, each sieve only keeps the stones of its own size, and the 9 rolls over all five. At the end you can click on a stone. Then the first sieve gets its size, and the stones roll again.",
  steps: [
    { say: "We want to put these eight stones in order. As in a gravel pit, we do it with a sieve.", hold: 7 },
    { say: "Its holes open until one of the stones fits exactly. This stone is called the **pivot**, and here we've chosen a 5.", hold: 7 },
    { say: "The smaller stones fall through and the larger ones roll off at the end. Both 5s get stuck in between, which is already their final place in the order.", hold: 11 },
    { say: "The same thing now happens again on each side. This time the pivots are a 2 and a 7.", hold: 9 },
    { say: "The stones now lie in order. **Quicksort** does all of its work on the way down, so there's nothing left to merge at the end.", hold: 9 },
    { say: "This is what happens if the pivot is always the smallest stone. Nothing falls through, and the 9 has to roll over five sieves rather than two.", hold: 12 },
    { say: "A pivot chosen at random is rarely that bad. Click on a stone to make it the first pivot and watch all of them roll again.", hold: 30 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
