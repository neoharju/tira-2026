(window.TiraScenes ||= []).push({
  id: "strings",
  title: "Shortest paths with strings",
  alt: "A graph as a net of string. Five heavy glass balls with the digits 0 to 4 are the nodes, and seven pieces of cord are the edges, each of them as long as its weight. At first the net lies on a polished table. Then node 0 is lifted slowly on a thin wire, and a ruler that hangs from it shows the distances. The other nodes leave the table one after the other: node 2 at the height 1, node 3 at 3, node 1 at 4 and node 4 at 6. The strings that become tight are 0 to 2, 2 to 3, 3 to 1 and 3 to 4, and light from node 0 runs through them. The strings 0 to 1, 2 to 1 and 1 to 4 hang loose in curves. In the last step any other node can be taken, and then the net hangs from it.",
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
    { say: "We've built the graph out of string. Every edge is as long as its weight, and for now the whole net lies on the table.", hold: 5 },
    { say: "We take node 0 and lift it slowly. The first node that leaves the table is the one on the shortest string.", hold: 6.5 },
    { say: "Node 3 is next. It hangs on two strings, one after the other, which together are shorter than any other way to it.", hold: 7 },
    { say: "The string from 0 straight to 1 is still loose. The way through 2 and 3 is only half as long, and it was pulled tight first.", hold: 7 },
    { say: "Node 4 comes last. The nodes have left the table in exactly the order in which Dijkstra's algorithm picks them.", hold: 7 },
    { say: "Now everything hangs, with every node as far below 0 as its distance. The **tight strings** are the shortest paths. We could cut all of the others, and nothing would move.", hold: 7 },
    { say: "You can take any other node and lift the net there.", hold: 7 },
  ],
});
