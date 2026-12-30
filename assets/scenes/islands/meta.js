(window.TiraScenes ||= []).push({
  id: "islands",
  title: "A spanning tree in a falling sea",
  alt: "An overhead view of a winter archipelago. Five snow-covered islands numbered 0 to 4 glow along their coastlines in distinct colours, separated by six submerged ridges representing the graph's edges, each lying at a depth equal to its weight: 1–2 at weight 1, 0–1 and 1–3 at weight 2, 0–2 at weight 4, 3–4 at weight 5 and 2–4 at weight 7. On the right, a tide gauge marked 0 to 8 tracks the falling water level. As the sea recedes step by step, ridge 1–2 surfaces first, fusing two islands into one; ridges 0–1 and 1–3 emerge next, each connecting another island. Ridge 0–2 merely encloses an inland lake and is skipped. Ridge 3–4 joins the final island, while ridge 2–4 closes a second loop and is skipped as well. At the end, the four ridges that united separate islands gleam along their crests as the minimum spanning tree.",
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
    { say: "Each node is an island and each edge is a submerged ridge: the lighter the edge, the closer its crest sits to the surface.", hold: 6.5 },
    { say: "Let the tide fall. The first ridge to break the surface is the lightest edge, fusing two islands into one.", hold: 6.5 },
    { say: "The next two ridges do the same, each linking an island we couldn't reach before, so we keep them both.", hold: 7 },
    { say: "This ridge is different: we can already walk from 0 to 2, so it merely traps a lake. Because it forms a **cycle**, Kruskal's algorithm skips it.", hold: 7 },
    { say: "Now the final island joins the mainland, uniting the entire archipelago.", hold: 6 },
    { say: "The last ridge only closes another loop; it surfaces too late.", hold: 6 },
    { say: "The four ridges that united separate islands form the **minimum spanning tree**.", hold: 6.5 },
  ],
  /* The gauge can be dragged up and down, and the page doesn't scroll then. The numbers are its place in land.js. */
  grab: (x, y, w, h) => { const k = Math.min(w / 1280, h / 640), tall = w < 1.3 * h, at = tall ? (w * 812) / 900 : w / 2 + 532 * k * (1 + Math.min(0.3, (w / k - 1280) / 2560)); return Math.abs(x - at) < (tall ? 34 : 48) && y > 0.08 * h && y < 0.85 * h; },
});
