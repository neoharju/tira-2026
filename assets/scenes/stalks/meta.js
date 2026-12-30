(window.TiraScenes ||= []).push({
  id: "stalks", opens: true,
  title: "One centimetre for every step",
  alt: "Five glowing stalks stand side by side at night, representing the time complexities log n, n, n log n, n² and n³, with each stalk growing one centimetre per step. At n = 4, they range from 2 to 64 centimetres and sit comfortably in the grass. At n = 100, the camera pulls back as the n² stalk towers 100 metres above the trees. At n = 1,000, the Earth appears whole from space with the n³ stalk jutting 10,000 kilometres outward, while the other four shrink out of sight. At n = 1,000,000, n log n climbs 200 kilometres high while log n stays a modest 20 centimetres. In the final step, clicking chooses n.",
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
    { say: "Each stalk represents an algorithm, growing one centimetre per step. On a four-element list, it barely matters which one we pick.", hold: 7 },
    { say: "At 100 elements, n log n matches a small tree, n² rivals a skyscraper, and n³ punches straight through the clouds.", hold: 9 },
    { say: "At 1,000 elements, the n³ stalk reaches 10,000 km into space. From orbit, the other four aren't even visible.", hold: 10 },
    { say: "At a million elements, log n still barely tops the grass — while light itself would take over a year to reach the tip of n³.", hold: 11 },
    { say: "Click anywhere to pick n, from 2 on the left to 10,000 on the right. The camera pulls back to frame the full height of n².", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.52, 660),
});
