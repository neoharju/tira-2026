(window.TiraScenes ||= []).push({
  id: "fuses",
  title: "Breadth-first search with fuses",
  alt: "A snowy field at night with ten lanterns of ice, numbered from 0 to 9. Eleven fuses of the same length lie on the snow in loose curves and join the lanterns: 0–1, 0–2, 0–3, 1–4, 2–5, 3–6, 5–6, 5–7, 5–8, 6–8 and 7–8. Lantern 9 has none. At first everything is dark. Then lantern 0 is lit, and sparks run along its three fuses at the same speed, so the lanterns 1, 2 and 3 catch fire at the same moment. From there the fire goes on to 4, 5 and 6, and then to 7 and 8. The fuses 5–6 and 7–8 burn from both ends and go out in the middle. Each lantern glows in the colour of its distance and shows it as a number above it: 0 for node 0, 1 for 1, 2 and 3, 2 for 4, 5 and 6, and 3 for 7 and 8. Lantern 9 stays dark. At the end, a click on any lantern starts the fire there.",
  tall: (w) => Math.min(w * 0.5, 640),
  fi: {
    title: "Leveyshaku sytytyslankojen avulla",
    alt: "Luminen pelto yöllä ja kymmenen jäälyhtyä, joiden numerot ovat 0–9. Lumella kulkee yksitoista yhtä pitkää sytytyslankaa, jotka yhdistävät lyhtyjä: 0–1, 0–2, 0–3, 1–4, 2–5, 3–6, 5–6, 5–7, 5–8, 6–8 ja 7–8. Lyhtyyn 9 ei tule lankaa. Aluksi kaikki on pimeää. Sitten lyhty 0 syttyy, ja kipinät etenevät sen kolmea lankaa pitkin yhtä nopeasti, joten lyhdyt 1, 2 ja 3 syttyvät samalla hetkellä. Niistä tuli jatkaa lyhtyihin 4, 5 ja 6 ja sitten lyhtyihin 7 ja 8. Langat 5–6 ja 7–8 palavat molemmista päistä ja sammuvat keskellä. Jokainen lyhty hehkuu etäisyytensä värissä, ja etäisyys näkyy lyhdyn yläpuolella: solmulla 0 se on 0, solmuilla 1, 2 ja 3 se on 1, solmuilla 4, 5 ja 6 se on 2 ja solmuilla 7 ja 8 se on 3. Lyhty 9 jää pimeäksi. Lopuksi voit sytyttää minkä tahansa lyhdyn klikkaamalla sitä.",
    steps: [
      "Jokainen solmu on jäälyhty ja jokainen kaari on sytytyslanka. Kaikki langat ovat yhtä pitkiä.",
      "Sytytetään solmun 0 lyhty. Tuli etenee kaikkia sen lankoja pitkin yhtä nopeasti, joten 1, 2 ja 3 syttyvät samalla hetkellä.",
      "Jokainen niistä sytyttää vuorollaan omat lankansa. Kahden langan jälkeen tuli on solmuissa 4, 5 ja 6.",
      "Myös solmujen 5 ja 6 välillä on lanka. Se palaa molemmista päistä ja sammuu keskellä, joten sitä pitkin ei löydy mitään uutta.",
      "Solmuun 8 tulee kaksi tulta yhtä aikaa. Ei ole väliä, kumpi niistä valitaan, koska molemmat reitit ovat kolmen langan pituisia.",
      "Lyhdyn yläpuolella oleva luku kertoo, monenko langan päässä lyhty on. Se on solmun **etäisyys**, ja kaikki etäisyydet saadaan yhdellä haulla. Solmuun 9 ei johda lankaa, joten se jää pimeäksi.",
      "Klikkaa mitä tahansa lyhtyä, niin tuli lähtee siitä.",
    ],
  },
  steps: [
    { say: "Every node is a lantern of ice, and every edge is a fuse. All of the fuses are equally long.", hold: 6 },
    { say: "We light the lantern at node 0. The fire runs along all of its fuses at the same speed, which means that 1, 2 and 3 catch fire at the same moment.", hold: 9 },
    { say: "They light their own fuses in turn. After two fuses, the fire has reached 4, 5 and 6.", hold: 8 },
    { say: "There's also a fuse between 5 and 6. It burns from both ends and goes out in the middle, without leading us to anything new.", hold: 7.5 },
    { say: "Two fires reach 8 at once. It doesn't matter which of them we take, since both ways are three fuses long.", hold: 7 },
    { say: "The number above a lantern tells us how many fuses away it is. This is its **distance**, and a single search gives us all of them. No fuse leads to 9. It stays dark.", hold: 9 },
    { say: "Click on any lantern to start the fire there.", hold: 8 },
  ],
});
