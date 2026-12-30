(window.TiraScenes ||= []).push({
  id: "fuses",
  title: "Breadth-first search with fuses",
  alt: "A moonlit snowfield holding ten ice lanterns numbered 0 to 9, linked by eleven equal-length fuses curving across the snow: 0–1, 0–2, 0–3, 1–4, 2–5, 3–6, 5–6, 5–7, 5–8, 6–8 and 7–8, while lantern 9 sits isolated. Starting in darkness, lantern 0 ignites and sparks race along its three fuses at identical speed, lighting lanterns 1, 2 and 3 simultaneously. The wave advances to 4, 5 and 6, and then to 7 and 8, while fuses 5–6 and 7–8 burn inwards from both ends and fizzle out in the middle. Each lit lantern glows in a colour coding its distance and displays that distance above it: 0 at node 0, 1 at nodes 1, 2 and 3, 2 at nodes 4, 5 and 6, and 3 at nodes 7 and 8, with lantern 9 remaining dark. Finally, clicking any lantern restarts the fire from that node.",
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
    { say: "Each node is an ice lantern and each edge is a fuse, all cut to the exact same length.", hold: 6 },
    { say: "We light lantern 0. Sparks race along all three fuses at identical speed, so lanterns 1, 2 and 3 ignite simultaneously.", hold: 9 },
    { say: "Each newly lit lantern ignites its own fuses in turn. Two fuse-lengths out, the wave reaches 4, 5 and 6.", hold: 8 },
    { say: "A fuse also links 5 and 6. Burning inwards from both ends, it meets in the middle and fizzles out without discovering a new node.", hold: 7.5 },
    { say: "Two sparks arrive at 8 together. Either route will do, as both are three fuses long.", hold: 7 },
    { say: "The number floating above each lantern is its **distance** in hops, all found in one sweep. No fuse reaches 9, so it remains dark.", hold: 9 },
    { say: "Click any lantern to start the fire from there.", hold: 8 },
  ],
});
