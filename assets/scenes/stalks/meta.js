(window.TiraScenes ||= []).push({
  id: "stalks", opens: true,
  title: "One centimetre for every step",
  alt: "Five glowing stalks stand next to each other at night, one for each of the time complexities log n, n, n log n, n² and n³. A stalk is as many centimetres high as the algorithm takes steps. For n = 4, they are between 2 and 64 centimetres high and stand in the grass. For n = 100, the camera is further away, and the stalk of n² is 100 metres high and stands above the trees. For n = 1,000, we see the whole Earth from space, with the stalk of n³ sticking out 10,000 kilometres, while the others are too short to be seen. For n = 1,000,000, the stalk of n log n is 200 kilometres high, and the one of log n only 20 centimetres. In the last step, a click chooses n.",
  fi: {
    title: "Yksi senttimetri jokaista askelta kohti",
    alt: "Viisi hehkuvaa kasvin vartta seisoo yöllä vierekkäin, yksi jokaista aikavaativuutta log n, n, n log n, n² ja n³ kohti. Varsi on yhtä monta senttimetriä korkea kuin algoritmissa on askelia. Kun n = 4, varret ovat 2–64 senttimetriä korkeita ja seisovat ruohikossa. Kun n = 100, kamera on kauempana, ja varsi n² on 100 metriä korkea ja kohoaa puiden yläpuolelle. Kun n = 1 000, koko maapallo näkyy avaruudesta. Varsi n³ ulottuu 10 000 kilometrin päähän, ja muut ovat niin lyhyitä, ettei niitä näe. Kun n = 1 000 000, varsi n log n on 200 kilometriä korkea ja varsi log n vain 20 senttimetriä. Viimeisessä vaiheessa n:n voi valita klikkaamalla.",
    steps: [
      "Jokainen varsi on algoritmi, ja jokainen askel kasvattaa sitä yhden senttimetrin. Neljän alkion listalla ei ole juuri väliä, minkä algoritmin valitsee.",
      "Kun alkioita on 100, varsi n log n on pienen puun korkuinen. Varsi n² on jo kuin pilvenpiirtäjä, ja n³ katoaa kauas pilvien yläpuolelle.",
      "Kun alkioita on 1 000, varsi n³ ulottuu 10 000 kilometrin päähän avaruuteen. Näin kaukaa muita neljää ei näe lainkaan.",
      "Kun alkioita on miljoona, log n ei ole vieläkään ruohoa korkeampi. Valolta taas kuluisi yli vuosi matkaan varren n³ huipulle.",
      "Valitse n klikkaamalla: vasemmalla se on 2 ja oikealla 10 000. Kamera siirtyy niin kauas, että koko varsi n² näkyy.",
    ],
  },
  steps: [
    { say: "Every stalk is an algorithm, and each step makes it one centimetre higher. For a list with four elements, it hardly matters which algorithm we choose.", hold: 7 },
    { say: "With 100 elements, the stalk of n log n is as high as a small tree. The one of n² already looks like a skyscraper, and n³ disappears far above the clouds.", hold: 9 },
    { say: "With 1,000 elements, the stalk of n³ reaches 10,000 km into space. From so far away, we can't see the other four at all.", hold: 10 },
    { say: "With a million elements, log n is still no higher than the grass. Light, on the other hand, would travel for more than a year to reach the top of n³.", hold: 11 },
    { say: "Click to choose n, from 2 on the left to 10,000 on the right. The camera then moves back until we can see the whole stalk of n².", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
