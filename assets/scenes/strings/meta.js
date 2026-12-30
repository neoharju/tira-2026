(window.TiraScenes ||= []).push({
  id: "strings",
  title: "Shortest paths with strings",
  alt: "A weighted graph built as a net of string: five heavy glass spheres numbered 0 to 4 serve as nodes, linked by seven cords cut to the lengths of their edge weights. Initially the whole net rests on a polished table. Node 0 is then lifted steadily by a thin wire, trailing a vertical scale that reads off distances. The remaining nodes lift clear of the table in turn: node 2 at height 1, node 3 at 3, node 1 at 4 and node 4 at 6. Cords 0–2, 2–3, 3–1 and 3–4 pull taut and carry light down from node 0, while cords 0–1, 2–1 and 1–4 hang slack in curves. In the final step, clicking any other node lifts the net from there instead.",
  tall: (w) => Math.round(w < 560 ? w * 1.36 : Math.min(w * 0.52, 640)),
  fi: {
    title: "Lyhimmät polut narujen avulla",
    alt: "Verkko, joka on rakennettu narusta. Viisi raskasta lasipalloa, joiden numerot ovat 0–4, ovat solmuja, ja seitsemän narua ovat kaaria. Jokainen naru on yhtä pitkä kuin sen paino. Aluksi verkko makaa kiiltävällä pöydällä. Sitten solmua 0 nostetaan hitaasti ohuella langalla, ja siitä roikkuva mitta näyttää etäisyydet. Muut solmut irtoavat pöydästä yksi kerrallaan: solmu 2 korkeudella 1, solmu 3 korkeudella 3, solmu 1 korkeudella 4 ja solmu 4 korkeudella 6. Kireiksi tulevat narut 0–2, 2–3, 3–1 ja 3–4, ja niitä pitkin kulkee valo solmusta 0. Narut 0–1, 2–1 ja 1–4 roikkuvat löysinä kaarina. Lopuksi voit tarttua mihin tahansa muuhun solmuun, ja verkko roikkuu siitä.",
    steps: [
      "Tässä verkko on rakennettu narusta. Jokainen kaari on yhtä pitkä kuin sen paino, ja koko verkko makaa pöydällä.",
      "Tartutaan solmuun 0 ja nostetaan sitä hitaasti. Ensimmäisenä pöydästä irtoaa solmu, joka on lyhimmän narun päässä.",
      "Seuraavaksi nousee solmu 3. Se roikkuu kahden peräkkäisen narun varassa, ja yhdessä ne ovat lyhyempi reitti kuin mikään muu.",
      "Naru solmusta 0 suoraan solmuun 1 on yhä löysällä, koska reitti solmujen 2 ja 3 kautta on vain puolet siitä. Se kiristyi ensin.",
      "Solmu 4 tulee viimeisenä. Solmut irtosivat pöydästä täsmälleen siinä järjestyksessä, jossa Dijkstran algoritmi valitsee ne.",
      "Nyt kaikki roikkuu, ja jokainen solmu on etäisyytensä verran solmun 0 alapuolella. **Kireät narut** ovat lyhimmät polut, eikä löysiä tarvita.",
      "Voit tarttua mihin tahansa muuhun solmuun ja nostaa verkon siitä.",
    ],
  },
  steps: [
    { say: "This graph is built from cord, each edge cut to its weight, lying slack on the table.", hold: 5 },
    { say: "We lift node 0 slowly upwards. First to leave the table is the neighbour tethered by the shortest cord.", hold: 6.5 },
    { say: "Node 3 lifts next, suspended by two cords in series whose combined length beats every rival route.", hold: 7 },
    { say: "The direct cord from 0 to 1 still hangs slack: the detour via 2 and 3 is only half as long, so it pulled taut first.", hold: 7 },
    { say: "Node 4 rises last. Gravity has lifted the nodes off the table in the exact order Dijkstra's algorithm settles them.", hold: 7 },
    { say: "Every node now hangs at its exact distance below 0. The **tight strings** trace the shortest paths — snip the slack cords and nothing shifts.", hold: 7 },
    { say: "Click any other node to lift the net from there instead.", hold: 7 },
  ],
});
