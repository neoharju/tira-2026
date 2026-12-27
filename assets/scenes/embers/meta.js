(window.TiraScenes ||= []).push({
  id: "embers", opens: true,
  title: "The coldest page has to go",
  alt: "Six stones lie in a row on black sand at night. Each of them is a page in the buffer pool and has its number on it. A page that has just been used glows bright yellow, and with every request that isn't for this page, it cools down over orange and red to black. First the pages 5 and 8, which were nearly cold, are used again and light up. Then page 7 is needed, which isn't in the pool. The coldest stone, page 1, is marked in blue and sinks into the sand, and page 7 falls into its place, glowing. After that, the pages 3 and 5 are used several times and always stay hot, while the pages 6 and 4 take the places of the coldest stones. Then ten new pages come, and each of them is used only once. In the end, none of the old pages is left. In the last step, we can click on a stone to use its page, or on the sand to ask for a new page.",
  steps: [
    { say: "Our pool has room for six pages. Let's think of them as stones: a page glows after it has been used, and from then on it cools down.", hold: 6.5 },
    { say: "Every request heats up its page again. Page 8 was almost cold, but now it's the hottest one of them all.", hold: 6 },
    { say: "Page 7 isn't in the pool, so another page must make room for it. We take the coldest one, which is the **least recently used** page.", hold: 7 },
    { say: "The pages 3 and 5 are needed again and again. Since they never get cold, they stay in the pool while the others come and go.", hold: 9.5 },
    { say: "Now a scan reads ten other pages, but only once each. All of them arrive hot, and by the end, both of our useful pages are gone.", hold: 11 },
    { say: "It's your turn: click on a stone to use this page again, or on the sand to ask for a page that isn't in the pool.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.47, 600),
});
