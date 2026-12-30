(window.TiraScenes ||= []).push({
  id: "river", title: "A flow graph is a river",
  alt: "An aerial night view of five lakes linked by six riverbeds. Lake 0 sits highest on the left, while lake 4 on the right opens onto the sea. Each riverbed's width matches its edge capacity, with one terraced step along its banks per unit. All beds begin dry. First, 4 units of water flow from 0 via 1 and 2 to 4. Next, 3 units flow directly from 0 to 2, forcing 1 to reroute 3 of its own units via 3 instead of 2. Finally, a green line slices across the two channels filled to capacity: 1 to 3 and 2 to 4.",
  tall: (w) => (w < 560 ? w * 1.58 : Math.min(w * 0.52, 660)),
  fi: {
    title: "Virtausverkko on joki",
    alt: "Yöllinen maisema, jossa on viisi järveä, ylhäältä katsottuna. Järvi 0 on korkeimmalla vasemmalla, ja oikealla oleva järvi 4 aukeaa mereen. Kuusi jokiuomaa yhdistää järvet. Uoma on yhtä leveä kuin sen kaaren kapasiteetti, ja sen reunoilla on yksi porras jokaista yksikköä kohden. Aluksi kaikki uomat ovat kuivia. Sitten 4 yksikköä vettä virtaa järvestä 0 järvien 1 ja 2 kautta järveen 4. Sen jälkeen 3 yksikköä virtaa järvestä 0 järveen 2, ja järvi 1 lähettää 3 yksikköään järven 3 kautta eikä järven 2. Lopuksi vihreä viiva ylittää ne kaksi jokea, jotka ovat reunojaan myöten täynnä: järvestä 1 järveen 3 ja järvestä 2 järveen 4.",
    steps: [
      "Vesi haluaa järvestä 0 alas mereen 4. Jokainen uoma on yhtä leveä kuin sen **kapasiteetti**, ja jokainen porras sen reunoilla on yksi yksikkö. Vielä kaikki uomat ovat kuivia.",
      "Avataan reitti solmujen 1 ja 2 kautta. Vain 4 yksikköä pääsee läpi, koska uoma solmusta 2 mereen on kapea. Nyt se on reunojaan myöten täynnä.",
      "Nyt 3 yksikköä virtaa solmusta 0 suoraan solmuun 2. Sen jälkeen niille ei ole tilaa, joten solmu 1 lähettää 3 omaa yksikköään solmun 3 kautta. Katso, miten joki solmusta 1 solmuun 2 kapenee.",
      "Mereen päätyy 7 yksikköä, ja se on **maksimivirtaus**. Vihreä viiva ylittää vain kaksi jokea. Molemmat ovat täynnä, joten yli ei pääse enempää. Viiva on **minimileikkaus**.",
      "Klikkaa uomaa, niin se levenee. Vesi löytää uuden reitin, ja vihreä viiva siirtyy sen mukana.",
    ],
  },
  steps: [
    { say: "Water wants to reach the sea at 4 from lake 0. Each bed's width is its **capacity** (one step per unit), and all start dry.", hold: 6 },
    { say: "We send flow via 1 and 2. Only 4 units fit, bottlenecked by the narrow channel from 2 to the sea, which is now brimming.", hold: 9 },
    { say: "Next, 3 units head straight from 0 to 2. With no room beyond 2, lake 1 reroutes 3 of its own units via 3 instead — watch the river from 1 to 2 narrow.", hold: 10 },
    { say: "Seven units reach the sea: that's the **maximum flow**. The green line crosses just two rivers, both full to the brim, proving no more can pass — a **minimum cut**.", hold: 8 },
    { say: "Click any riverbed to widen it. The flow reroutes automatically, and the green cut shifts with it.", hold: 8 },
  ],
});
