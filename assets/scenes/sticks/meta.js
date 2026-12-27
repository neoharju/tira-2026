(window.TiraScenes ||= []).push({
  id: "sticks",
  title: "Topological order with pick-up sticks",
  alt: "Six glass sticks with the numbers 0 to 5 lie on dark ice at night, one on top of another, as in the game of pick-up sticks. Stick 3 lies on 0 and 4, stick 0 lies on 1, stick 4 lies on 1 and 2, stick 1 lies on 2, and stick 2 lies on 5. Only a stick with no other one on it glows. At first that's 3. It rises, flies to the right and lies down there, and now 0 and 4 glow. Then 0 goes, and after it 4, 1, 2 and 5, always as soon as nothing lies on them. On the right they lie side by side in the order 3, 0, 4, 1, 2, 5. Thin arrows of light go from each stick to the ones that it lay on, and all of them point to the right. Then we see three other sticks that lie on each other in a ring: 0 on 1, 1 on 2, and 2 on 0. None of them glows, and a light runs round between them. At the end there's a pile of nine sticks, and a click takes away a stick that's free.",
  tall: (w) => Math.min(w * 0.5, 640),
  fi: {
    title: "Topologinen järjestys mikadotikuilla",
    alt: "Tummalla jäällä on yöllä kuusi lasitikkua päällekkäin kuin mikadopelissä, ja niiden numerot ovat 0–5. Tikku 3 on tikkujen 0 ja 4 päällä, tikku 0 tikun 1 päällä, tikku 4 tikkujen 1 ja 2 päällä, tikku 1 tikun 2 päällä ja tikku 2 tikun 5 päällä. Tikku hehkuu vain, jos sen päällä ei ole mitään. Aluksi se on 3. Se nousee, lentää oikealle ja asettuu sinne, ja nyt 0 ja 4 hehkuvat. Sitten menee 0 ja sen jälkeen 4, 1, 2 ja 5, aina heti kun niiden päällä ei ole mitään. Oikealla tikut ovat vierekkäin järjestyksessä 3, 0, 4, 1, 2, 5. Ohuet valonuolet kulkevat jokaisesta tikusta niihin tikkuihin, joiden päällä se oli, ja kaikki nuolet osoittavat oikealle. Sitten nähdään kolme muuta tikkua, jotka ovat toistensa päällä renkaana: 0 on tikun 1 päällä, 1 tikun 2 päällä ja 2 tikun 0 päällä. Mikään niistä ei hehku, ja valo kiertää niiden välillä. Lopuksi näkyvissä on yhdeksän tikun kasa, ja voit ottaa siitä vapaan tikun klikkaamalla sitä.",
    steps: [
      "Tunnetko mikadon? Siinä tikun saa ottaa vain, jos sen päällä ei ole muita tikkuja. Juuri nyt vain 3 on vapaa.",
      "Otetaan siis 3. Nyt 0 ja 4 ovat vapaita, koska niiden päällä ei ollut muuta.",
      "Otetaan sitten 0. Tikun 1 pitää vielä odottaa, koska myös 4 on sen päällä.",
      "Loput menevät samalla tavalla: ensin 4, sitten 1, sitten 2 ja viimeisenä 5.",
      "Tämä on **topologinen järjestys**. Jokainen nuoli vie tikusta sellaiseen tikkuun, joka oli sen alla, ja kaikki nuolet osoittavat oikealle.",
      "Katso kuitenkin näitä kolmea. 0 on tikun 1 päällä, 1 tikun 2 päällä ja 2 tikun 0 päällä, joten mikään niistä ei ole vapaa. Kun verkossa on tällainen **sykli**, topologista järjestystä ei ole.",
      "Nyt on sinun vuorosi. Klikkaa vapaita tikkuja, kunnes mitään ei ole jäljellä. Oikeita järjestyksiä on useita.",
    ],
  },
  steps: [
    { say: "Do you know pick-up sticks? We can only take a stick if nothing lies on it. At the moment, this is only true for 3.", hold: 7.5 },
    { say: "We take the 3. Nothing else lay on 0 and 4, and now both of them are free.", hold: 6.5 },
    { say: "Next we take the 0. Stick 1 still has to wait, since the 4 lies on it too.", hold: 6.5 },
    { say: "The rest goes in the same way: first 4, then 1 and 2, and finally 5.", hold: 8 },
    { say: "This is a **topological order**. An arrow always goes from a stick to one that was below it, and all of the arrows point to the right.", hold: 9 },
    { say: "But look at these three. 0 lies on 1, 1 lies on 2, and 2 lies on 0, which means that none of them is ever free. A graph with such a **cycle** has no topological order.", hold: 10 },
    { say: "Now it's your turn: click on the sticks that are free until nothing is left. There's more than one right order.", hold: 9 },
  ],
});
