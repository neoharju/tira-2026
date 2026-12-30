(window.TiraScenes ||= []).push({
  id: "fern", opens: true,
  title: "A leaf made of smaller leaves",
  alt: "A backlit fern frond at night, initially coiled like a snail shell before unfurling. Its central stem bears ten pairs of leaflets, and each leaflet repeats the same structure across three recursive levels, down to 8,000 tiny pinnules. The camera glides in on a single leaflet until it fills the frame just as the whole frond did. The frond then darkens and a program redraws it leaflet by leaflet, while a slender blue path from the root stem to the active leaflet traces the live call stack, never deeper than four frames. Next, the leaves are tallied from the tips upwards: 1 for a tiny leaflet, 21 for a sub-leaflet, 421 for a main leaflet and 8,421 for the entire frond. Finally, clicking any leaflet steps one recursive call deeper, while clicking beside it steps back out.",
  fi: {
    title: "Lehti, joka koostuu pienemmistä lehdistä",
    alt: "Saniaisen lehti yöllä, ja valo tulee sen takaa. Aluksi lehti on kiertynyt kuin kotilo, ja sitten se avautuu. Varressa on kymmenen paria sivulehtiä, ja jokainen sivulehti on taas varsi, jossa on kymmenen paria sivulehtiä. Tasoja on kolme, ja pienimpiä lehtiä on 8000. Kamera menee yhden sivulehden luo, ja se täyttää kuvan ja näyttää samalta kuin koko lehti äsken. Sitten lehti pimenee, ja ohjelma piirtää sen uudestaan sivulehti kerrallaan. Ohut sininen viiva varresta siihen lehteen, jota juuri piirretään, näyttää keskeneräiset kutsut, ja niitä on enintään neljä. Sen jälkeen lehdet lasketaan: pienimmän lehden tulos on 1, pienen lehden 21, sivulehden 421 ja koko lehden 8421. Lopuksi voit siirtyä sivulehdestä sivulehteen, aina yhden kutsun syvemmälle.",
    steps: [
      "Tämä on saniaisen lehti. Sen sivuilla on 20 pienempää lehteä, ja jokainen niistä näyttää samalta kuin koko lehti.",
      "Katsotaan yhtä niistä lähempää. Siinäkin on 20 pienempää lehteä, ja nekin näyttävät samalta kuin koko lehti.",
      "Siksi ohjelma voi piirtää saniaisen yhdellä pienellä funktiolla. Funktio piirtää varren ja kutsuu sitten **itseään** jokaiselle sivulehdelle.",
      "Sininen viiva näyttää kutsut, jotka ovat vielä kesken. Koko saniaiseen tarvitaan 8421 kutsua, mutta kesken on enintään neljä kerrallaan.",
      "Pienimpien lehtien kohdalla funktio ei enää kutsu itseään. Ilman tällaista loppua se jatkuisi ikuisesti.",
      "Montako lehteä on yhteensä? Jokainen lehti laskee itsensä ja lisää siihen 20 sivulehtensä vastaukset. Tulos on 1 + 20 · 421 = 8421.",
      "Nyt on sinun vuorosi. Klikkaa sivulehteä, niin mennään yksi kutsu syvemmälle. Klikkaus lehden viereen vie takaisin.",
    ],
  },
  steps: [
    { say: "Here is a fern frond. Twenty smaller leaflets branch from its stem, and every single one is a miniature copy of the whole.", hold: 13 },
    { say: "Zoom in on one of those leaflets, and the pattern repeats: twenty finer leaflets, each echoing the entire frond.", hold: 9 },
    { say: "That self-similarity lets one compact function draw the whole fern: trace a stem, then call **itself** for each of the twenty side leaflets.", hold: 13 },
    { say: "The blue thread traces the active call stack. Drawing the frond takes 8,421 calls in total, yet at most four are ever live at once.", hold: 12 },
    { say: "At the finest leaflets, the function stops recursing. Without that base case, the fern would keep branching forever.", hold: 9 },
    { say: "How many leaves are there in all? Each leaf counts itself and sums the totals returned by its 20 leaflets, giving 1 + 20 · 421 = 8,421.", hold: 13 },
    { say: "Click any leaflet to step one recursive call deeper; click outside the frond to unwind back out.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
