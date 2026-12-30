(window.TiraScenes ||= []).push({
  id: "orbits",
  title: "A connected component is a solar system",
  alt: "Eight numbered celestial bodies, 0 to 7, float in deep space with labels beside them. Each body's visible area scales with the number of members in its subtree: a body holding itself and two others spans three times the area of a lone one. At first all eight shine as small white-hot suns wrapped in soft halos. Then 0 enters orbit around 3, 1 and 5 around 4, and 2 and 7 around 6. Those five cool into dark worlds of ice and stone, lit only on the hemisphere facing their sun, with fine glowing ellipses tracing their orbits and shadows cast onto a faint dust disc. Next, two pulses of light leap from 1 and 5 to sun 4. Then system 3 merges into the heavier system 4: sun 3 dims, crusts over, and orbits 4 with 0 trailing as its moon. Sun 6 meets the same fate with its moons 2 and 7, leaving only sun 4, now grown largest of all. A pulse of light then hops from 0 to 3 and on to 4; moon 0 detaches from 3 into a direct orbit around the sun, so the next pulse arrives in a single hop. Finally, all eight reset as separate suns, and clicking any two bodies merges their systems.",
  fi: {
    title: "Jokainen joukko on aurinkokunta",
    alt: "Kahdeksan taivaankappaletta, joilla on numerot 0–7, leijuu syvässä avaruudessa, ja jokaisen numero on kappaleen vieressä. Mitä useampi kappale kuuluu aurinkoon tai planeettaan, sitä suurempi se on: jos siihen kuuluu sen itsensä lisäksi kaksi muuta, sen pinta-ala kuvassa on kolme kertaa yksittäisen kappaleen pinta-ala. Aluksi kaikki ovat pieniä valkohehkuisia aurinkoja, joiden ympärillä on pehmeää valoa. Sitten 0 alkaa kiertää alkiota 3, alkiot 1 ja 5 alkiota 4 ja alkiot 2 ja 7 alkiota 6. Nämä viisi sammuvat ja muuttuvat tummiksi jään tai kiven peittämiksi maailmoiksi, joista on valaistu vain aurinkoon päin oleva puoli. Ohuet valosta tehdyt ellipsit näyttävät radat, ja planeettojen varjot lankeavat hienon pölyn muodostamalle kiekolle. Seuraavassa vaiheessa kaksi valoa hyppää alkioista 1 ja 5 aurinkoon 4. Sen jälkeen alkion 3 järjestelmä tulee raskaamman alkion 4 järjestelmän luo: aurinko 3 sammuu, saa kuoren ja kiertää alkiota 4, ja 0 on sen kuu. Samoin käy auringolle 6 ja sen kuille 2 ja 7, joten jäljelle jää vain aurinko 4, joka on nyt kaikista suurin. Sitten valo hyppää alkiosta 0 alkioon 3 ja sieltä alkioon 4. Kuu 0 jättää alkion 3 ja saa oman radan auringon ympäri, ja seuraavalle valolle riittää yksi hyppy. Lopuksi aurinkoja on taas kahdeksan, ja kun klikkaa kahta kappaletta, niiden järjestelmät yhdistetään.",
    steps: [
      "Aluksi jokainen kahdeksasta alkiosta on omassa joukossaan. Jokainen niistä on siis oma aurinkonsa.",
      "Kun yhdistämme alkiot 0 ja 3, alkio 0 alkaa kiertää alkiota 3. Samalla tavalla aurinko 4 saa kiertolaisikseen alkiot 1 ja 5 ja aurinko 6 alkiot 2 ja 7.",
      "Kuuluvatko 1 ja 5 samaan joukkoon? Kysymme molemmilta niiden aurinkoa. Vastaus on kummallakin kerralla 4, joten ne kuuluvat. Aurinko on joukon **edustaja**.",
      "Nyt yhdistämme alkiot 0 ja 1. Kevyempi järjestelmä on se, jossa on vähemmän kappaleita, joten 3 joutuu kiertämään alkiota 4 ja ottaa alkion 0 mukaansa kuuksi.",
      "Kun yhdistämme alkiot 5 ja 7, auringolle 6 käy samoin. Joka kerta muuttuu vain yksi viittaus, vaikka mukana tulisi kuinka monta kappaletta tahansa.",
      "Kuusta 0 on kaksi askelta aurinkoon. Koska aurinko on nyt tiedossa, alkio 0 voi viitata suoraan siihen, ja seuraavalla kerralla riittää yksi askel. Tämä on **polun tiivistäminen**.",
      "Nyt on sinun vuorosi. Klikkaa kahta kappaletta, niin ne yhdistetään, ja katso, kumpi järjestelmä jää kiertämään toista.",
    ],
  },
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "None of these eight nodes has an edge yet, so each shines as a sun of its own.", hold: 7 },
    { say: "Merging 0 and 3 pulls 0 into orbit around 3. Likewise, sun 4 captures 1 and 5, while sun 6 captures 2 and 7.", hold: 11 },
    { say: "Are 1 and 5 connected? We trace both back to their sun. Both answer 4, so yes — that sun is the **representative** of their component.", hold: 10 },
    { say: "Next we join 0 and 1. System 3 has fewer bodies and is therefore lighter, so 3 cools into a planet orbiting 4, bringing 0 along as its moon.", hold: 11 },
    { say: "Joining 5 and 7 does the same to sun 6. No matter how many worlds tag along, each union alters just a single pointer.", hold: 11 },
    { say: "From moon 0 it takes two hops to reach the sun. Once we've found it, we re-link 0 directly to sun 4 so future queries need just one hop — that's **path compression**.", hold: 12 },
    { say: "Over to you: click any two bodies to merge their systems and see which one gets pulled into orbit.", hold: 40 },
  ],
});
