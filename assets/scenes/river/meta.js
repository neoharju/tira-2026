(window.TiraScenes ||= []).push({
  id: "river", title: "A flow graph is a river",
  alt: "A landscape with five lakes at night, seen from above. Lake 0 lies highest, on the left, and lake 4 on the right opens into the sea. Six river beds join the lakes. A bed is as wide as the capacity of its edge, and its banks have one step for each unit. First all beds are dry. Then 4 units of water run from 0 over 1 and 2 to 4. After that, 3 units run from 0 to 2, and 1 sends 3 of its units over 3 instead of 2. At the end a green line crosses the two rivers that are full to the brim, from 1 to 3 and from 2 to 4.",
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
    { say: "Water wants to get from lake 0 down to the sea at 4. Every bed is as wide as its **capacity**, with one step on its banks for each unit. For now, all of them are dry.", hold: 6 },
    { say: "We open the way over 1 and 2. Only 4 units get through, since the bed from 2 to the sea is so narrow. It's full to the brim now.", hold: 9 },
    { say: "Now 3 units run from 0 straight to 2. Behind 2 there's no room for them, and 1 has to send 3 of its own units over 3 instead. Watch the river from 1 to 2 shrink.", hold: 10 },
    { say: "7 units reach the sea, and that's the **maximum flow**. The green line crosses only two rivers. Since both of them are full, nothing more can get across. This is a **minimum cut**.", hold: 8 },
    { say: "Click on a bed to make it wider. The water finds its new way, and the green line moves with it.", hold: 8 },
  ],
});
