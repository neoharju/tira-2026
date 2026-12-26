(window.TiraScenes ||= []).push({
  id: "islands",
  title: "A spanning tree in a falling sea",
  alt: "A winter archipelago from above. Five snowy islands carry the numbers 0 to 4, and each has a glowing coast in its own colour. Six ridges lie under the water between them, one for each edge of the graph, and each ridge is as deep as the weight of its edge: 1–2 has weight 1, 0–1 and 1–3 have weight 2, 0–2 has weight 4, 3–4 has weight 5 and 2–4 has weight 7. A tide gauge at the right side shows the numbers 0 to 8, and the water line on it is the current weight. The sea falls step by step. The ridge 1–2 comes out first and makes one island out of two. Then 0–1 and 1–3 come out and each of them joins one more island. The ridge 0–2 only closes a ring around a lake, so it's skipped. The ridge 3–4 joins the last island. The ridge 2–4 closes a second lake and is skipped too. At the end the four ridges that joined two islands shine along their crest, and they are the minimum spanning tree.",
  fi: {
    title: "Virittävä puu laskevassa meressä",
    alt: "Talvinen saaristo ylhäältä katsottuna. Viidellä lumisella saarella on numerot 0–4, ja jokaisella on omanvärisensä hehkuva ranta. Saarten välissä on veden alla kuusi harjannetta, yksi jokaista verkon kaarta kohden, ja jokainen harjanne on yhtä syvällä kuin kaaren paino: kaaren 1–2 paino on 1, kaarten 0–1 ja 1–3 paino on 2, kaaren 0–2 paino on 4, kaaren 3–4 paino on 5 ja kaaren 2–4 paino on 7. Oikealla on vedenkorkeuden mittari, jossa ovat luvut 0–8, ja veden pinta osoittaa siinä nykyisen painon. Meri laskee vaihe vaiheelta. Ensimmäisenä nousee esiin harjanne 1–2 ja yhdistää kaksi saarta yhdeksi. Sitten nousevat 0–1 ja 1–3, ja kumpikin liittää mukaan yhden saaren. Harjanne 0–2 vain sulkee renkaan järven ympärille, joten se ohitetaan. Harjanne 3–4 liittää mukaan viimeisen saaren. Harjanne 2–4 sulkee toisen järven, joten sekin ohitetaan. Lopuksi ne neljä harjannetta, jotka yhdistivät kaksi saarta, loistavat, ja ne ovat pienin virittävä puu.",
    steps: [
      "Jokainen solmu on saari, ja jokaista kaarta kohden veden alla on harjanne. Mitä pienempi kaaren paino on, sitä korkeampi harjanne on.",
      "Annetaan meren laskea. Ensimmäisenä nousee esiin kevyin kaari, ja se yhdistää kaksi saarta yhdeksi.",
      "Seuraavat kaksi harjannetta tekevät samoin. Kumpikin johtaa saareen, johon ei vielä päässyt, joten molemmat otetaan mukaan.",
      "Tämä on erilainen. Saaresta 0 pääsee jo kävelemään saareen 2, joten harjanne vain sulkee renkaan järven ympärille. Se on **sykli**, ja Kruskalin algoritmi ohittaa tämän kaaren.",
      "Nyt viimeinenkin saari on yhteydessä muihin, ja koko maa on yhtenäinen.",
      "Viimeinen harjanne sulkee toisen renkaan, joten se tulee liian myöhään.",
      "Neljä harjannetta, jotka yhdistivät kaksi saarta, ovat **pienin virittävä puu**.",
    ],
  },
  steps: [
    { say: "Each node is an island, and there's a ridge under the water for each edge. The cheaper the edge, the higher its ridge.", hold: 6.5 },
    { say: "We let the sea fall. The first ridge that comes out is the cheapest edge, and it makes one island out of two.", hold: 6.5 },
    { say: "The next two ridges do the same. Each of them leads to an island that we couldn't reach before, so we keep both.", hold: 7 },
    { say: "This one is different. We can already walk from 0 to 2, so all it does is close a ring around a lake. That's a **cycle**, and Kruskal's algorithm skips this edge.", hold: 7 },
    { say: "Now the last island is connected too, and all of the land is in one piece.", hold: 6 },
    { say: "The last ridge closes another ring, so it comes too late.", hold: 6 },
    { say: "The four ridges that joined two islands are the **minimum spanning tree**.", hold: 6.5 },
  ],
  /* The gauge can be dragged up and down, and the page doesn't scroll then. The numbers are its place in land.js. */
  grab: (x, y, w, h) => { const k = Math.min(w / 1280, h / 640), tall = w < 1.3 * h, at = tall ? (w * 812) / 900 : w / 2 + 532 * k * (1 + Math.min(0.3, (w / k - 1280) / 2560)); return Math.abs(x - at) < (tall ? 34 : 48) && y > 0.08 * h && y < 0.85 * h; },
});
