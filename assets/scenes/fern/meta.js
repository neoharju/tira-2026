(window.TiraScenes ||= []).push({
  id: "fern", opens: true,
  title: "A leaf made of smaller leaves",
  alt: "A leaf of a fern at night, with light from behind. At first it's rolled up like a snail shell, and then it opens. A stem has ten pairs of side leaves, and each side leaf is again a stem with ten pairs of side leaves, over three levels, down to 8000 tiny leaves. The camera goes to one of the side leaves, and it fills the picture and looks like the whole leaf did before. Then the leaf becomes dark, and a program draws it once more, one side leaf after the other. A thin blue line from the stem to the leaf that's drawn now shows the calls that are still open, and there are never more than four. After that, the leaves are counted: a tiny leaf counts 1, a small leaf 21, a side leaf 421 and the whole leaf 8421. At the end the reader can go from side leaf to side leaf, one call deeper each time.",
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
    { say: "This is the leaf of a fern. It has 20 smaller leaves at its sides, and every one of them looks just like the whole leaf.", hold: 13 },
    { say: "Let's have a closer look at one of them. It has 20 smaller leaves as well, which again look like the whole leaf.", hold: 9 },
    { say: "This allows us to draw the whole fern with a single small function. It draws a stem and then calls **itself** for every leaf at the sides.", hold: 13 },
    { say: "The blue line shows the calls that are still open. The fern takes 8421 calls, but there are never more than four of them open.", hold: 12 },
    { say: "At the smallest leaves, the function no longer calls itself. Without such an end, it would go on forever.", hold: 9 },
    { say: "How many leaves are there? Every leaf counts itself and adds the answers of its 20 side leaves. For the whole fern, this gives us 1 + 20 · 421 = 8421.", hold: 13 },
    { say: "Now it's your turn: click on a side leaf, and we go one call deeper. A click next to the leaf brings us back.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
