(window.TiraScenes ||= []).push({
  id: "birch",
  title: "Recursion that grows like a tree",
  alt: "A young birch stands in moonlit snow, tracing the call tree of a recursive function that finds the fewest coins summing to 8 from denominations 1, 4 and 5. At first only the trunk appears, labelled 8 with three buds; it then forks into three branches labelled 7, 4 and 3. The whole tree grows branch by branch in call order until 35 branches spread out, ending in 11 leaf-tufted twigs for the base case of sum 0. Next, all four branches for sum 3 light up, identical in shape. The repeated branches then retract into their buds as the wind sweeps away their leaves, leaving a single stem marked with the nine sums from 8 down to 0.",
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
    { say: "We want to make the sum 8 using as few coins as possible from the values 1, 4 and 5. The initial call forms the trunk.", hold: 8 },
    { say: "The last coin must be 1, 4 or 5, so the function calls itself on 7, 4 and 3, sprouting three branches from the trunk.", hold: 7 },
    { say: "Each call repeats the pattern. Once the remaining sum hits 0, there's nothing left to pay, and the branch finishes in a tuft of leaves.", hold: 8 },
    { say: "Look closely at the four branches for sum 3. They're completely identical, yet the recursion grew every one of them from scratch.", hold: 7.5 },
    { say: "We'd do much better to record each answer once we find it. Whenever the same sum reappears, a quick lookup saves growing the entire subtree again.", hold: 8 },
    { say: "All that remains is a single stem: each sum is now computed only once.", hold: 6 },
  ],
});
