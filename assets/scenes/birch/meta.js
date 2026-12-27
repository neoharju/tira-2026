(window.TiraScenes ||= []).push({
  id: "birch",
  title: "A recursion that grows like a tree",
  alt: "A young birch stands on snow in the moonlight, and it is the tree of all calls of a recursive function. The function looks for the smallest number of coins with the sum 8, and the coins have the values 1, 4 and 5. At first there is only the trunk with the number 8 and three buds. Then the trunk gets three branches with the numbers 7, 4 and 3. After that the whole tree grows branch by branch, in the order of the calls, until there are 35 branches. The 11 calls for the sum 0 are twigs with a tuft of leaves. Then the four branches for the sum 3 glow, and all four look the same. In the next step the branches of all repeated calls go back into their buds, and the wind takes their leaves. In the end a single stem is left, with the nine sums from 8 down to 0 on it.",
  fi: {
    title: "Rekursio, joka kasvaa kuin puu",
    alt: "Nuori koivu seisoo lumessa kuutamolla, ja se on rekursiivisen funktion kutsujen puu. Funktio etsii pienimmän määrän kolikoita, joiden summa on 8, ja kolikoiden arvot ovat 1, 4 ja 5. Aluksi on vain runko, jossa on luku 8 ja kolme silmua. Sitten runkoon kasvaa kolme oksaa, joiden luvut ovat 7, 4 ja 3. Sen jälkeen koko puu kasvaa oksa kerrallaan kutsujen järjestyksessä, kunnes siinä on 35 oksaa. Summan 0 kutsuja on 11, ja ne ovat pieniä oksia, joiden päässä on lehtiä. Sitten summan 3 neljä oksaa alkavat hehkua, ja ne ovat kaikki samanlaisia. Seuraavassa vaiheessa kaikkien toistuvien kutsujen oksat vetäytyvät takaisin silmuihinsa, ja tuuli vie niiden lehdet. Lopuksi jäljellä on yksi ainoa runko, jossa ovat yhdeksän summaa luvusta 8 lukuun 0.",
    steps: [
      "Summa 8 halutaan maksaa mahdollisimman vähillä kolikoilla, ja kolikoiden arvot ovat 1, 4 ja 5. Funktion ensimmäinen kutsu on puun runko.",
      "Ensimmäinen kolikko on 1, 4 tai 5, joten funktio kutsuu itseään summille 7, 4 ja 3. Runkoon kasvaa kolme oksaa.",
      "Jokainen kutsu toimii samalla tavalla, ja oksa päättyy, kun summa on 0. Siihen kasvaa lehtiä.",
      "Katso nyt oksia, joiden summa on 3. Niitä on neljä, ne ovat kaikki samanlaisia, ja funktio on kasvattanut jokaisen alusta asti.",
      "Siksi jokainen valmis tulos kirjoitetaan muistiin. Kun sama summa tulee uudestaan vastaan, tulos vain katsotaan muistista, eikä koko oksan tarvitse kasvaa.",
      "Jäljelle jää yksi ainoa runko, koska jokainen summa lasketaan vain kerran.",
    ],
  },
  steps: [
    { say: "We want to pay the sum 8 with as few coins as possible, and our coins have the values 1, 4 and 5. The first call of the function is the trunk.", hold: 8 },
    { say: "The last coin is a 1, a 4 or a 5. The function therefore calls itself for the sums 7, 4 and 3, and the trunk gets three branches.", hold: 7 },
    { say: "All of these calls do the same again. When the sum is 0, there's nothing left to pay, and the branch ends with a few leaves.", hold: 8 },
    { say: "Now look at the branches for the sum 3. All four of them are the same, and the function has grown every single one from the beginning.", hold: 7.5 },
    { say: "We'd better write down every result that we know. When a sum comes up again, we simply look it up, and the whole branch no longer has to grow.", hold: 8 },
    { say: "What's left is a single stem, since every sum is now worked out only once.", hold: 6 },
  ],
});
