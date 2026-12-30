(window.TiraScenes ||= []).push({
  id: "embers", opens: true,
  title: "The coldest page has to go",
  alt: "Six numbered stones rest in a row on black sand at night, each representing a page in a buffer pool. A freshly accessed page glows bright yellow and cools through orange and red towards black with every request directed elsewhere. First, nearly cold pages 5 and 8 are touched again and flare bright. Next, page 7 is requested and misses the pool: the coldest stone, page 1, highlights in blue and sinks into the sand, and a glowing page 7 drops into its slot. Pages 3 and 5 are then hit repeatedly and stay incandescent, while pages 6 and 4 evict the coldest slots. Finally, a scan brings in ten fresh pages touched only once each, sweeping every older page out of the pool. At the end, clicking a stone accesses its page again, while clicking the sand requests a page not currently in the pool.",
  steps: [
    { say: "Our buffer pool holds six pages. Picture them as heated stones: each glows brightly when touched, then steadily cools.", hold: 6.5 },
    { say: "Every hit reheats its page. Page 8 had nearly gone cold, yet one access makes it the hottest stone in the pool.", hold: 6 },
    { say: "Page 7 misses the pool, so an existing page must yield its slot. We evict the coldest one: the **least recently used** page.", hold: 7 },
    { say: "Pages 3 and 5 are accessed over and over. Because they never have time to cool, they remain resident while colder pages rotate out.", hold: 9.5 },
    { say: "Now a sequential scan streams ten new pages through, touching each only once. Every one arrives white-hot — and by the finish, both of our genuinely hot pages have been evicted.", hold: 11 },
    { say: "Click a stone to access its page again, or click the sand to request a page missing from the pool.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.47, 600),
});
