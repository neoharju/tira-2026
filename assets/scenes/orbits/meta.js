(window.TiraScenes ||= []).push({
  id: "orbits",
  title: "A connected component is a solar system",
  alt: "Eight bodies with the numbers 0 to 7 float in deep space, and each number stands beside its body. The more bodies belong to a sun or a planet, the larger it is: with itself and two others, it covers three times the area of a single one. At first all of them are small white-hot suns with soft light around them. Then 0 starts to circle around 3, 1 and 5 around 4, and 2 and 7 around 6. The five that circle go out and become dark worlds with a surface of ice or stone, and only the side that faces their sun is lit. Thin ellipses of light show their orbits, and the planets throw their shadows onto a disc of fine dust. In the next step, two lights jump from 1 and from 5 to the sun 4. After that, the system of 3 comes to the heavier system of 4: the sun 3 goes out, gets a crust, and circles around 4 with 0 as its moon. The same happens to the sun 6 with its moons 2 and 7, so only the sun 4 is left, and it's the largest one now. Then a light jumps from 0 to 3 and from there to 4. The moon 0 leaves 3, gets an orbit of its own around the sun, and the next light needs only one jump. At the end there are eight suns again, and a click on two bodies joins their systems.",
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
    { say: "These eight nodes don't have a single edge yet. Every one of them is a sun of its own.", hold: 7 },
    { say: "Joining 0 and 3 makes 0 circle around 3. In the same way, the sun 4 catches 1 and 5, and the sun 6 catches 2 and 7.", hold: 11 },
    { say: "Are 1 and 5 connected? We ask both of them for their sun. The answer is 4 both times, which means yes. We call the sun the **representative** of its component.", hold: 10 },
    { say: "Now we join 0 and 1. The system of 3 is lighter, since it has fewer bodies. The 3 therefore has to circle around 4, taking 0 along as its moon.", hold: 11 },
    { say: "When we join 5 and 7, the same happens to the sun 6. We only change one link each time, no matter how many bodies come along.", hold: 11 },
    { say: "From the moon 0 it's two steps to the sun. Since we know the sun now, we can link 0 directly to it, and next time a single step is enough. This is **path compression**.", hold: 12 },
    { say: "Now it's your turn: click on two bodies to join them and watch which system has to circle around the other one.", hold: 40 },
  ],
});
