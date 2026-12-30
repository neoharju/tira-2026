(window.TiraScenes ||= []).push({
  id: "sticks",
  title: "Topological order with pick-up sticks",
  alt: "Six glass sticks numbered 0 to 5 rest across one another on dark ice at night, like a pile of pick-up sticks: 3 rests on 0 and 4, 0 on 1, 4 on 1 and 2, 1 on 2, and 2 on 5. Only sticks with nothing resting on them glow. At first only 3 glows; it lifts off, glides to the right and settles there, lighting up 0 and 4. Next 0 departs, followed by 4, 1, 2 and 5 as each becomes free, lining up on the right in the order 3, 0, 4, 1, 2, 5. Thin arrows of light connect each stick to those that lay beneath it, every arrow pointing right. Next, three other sticks interlock in a ring — 0 on 1, 1 on 2, and 2 on 0 — so none glows while a pulse loops endlessly around them. Finally, a fresh heap of nine sticks appears, and clicking removes any free stick.",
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
    { say: "Think of pick-up sticks: we may lift a stick only when nothing rests on top of it. Right now, stick 3 is the lone candidate.", hold: 7.5 },
    { say: "We lift 3 away. Nothing else pinned down 0 or 4, so both are now free.", hold: 6.5 },
    { say: "Next we take 0. Stick 1 still has to wait its turn, because 4 is resting on it too.", hold: 6.5 },
    { say: "The rest unwinds the same way: 4 goes next, then 1, then 2, and finally 5.", hold: 8 },
    { say: "That gives us a **topological order**. Every arrow runs from a stick to one that lay beneath it, and every single arrow points to the right.", hold: 9 },
    { say: "Now look at these three: 0 pins 1, 1 pins 2, and 2 pins 0, so none is ever free. Any graph containing a **cycle** has no topological order.", hold: 10 },
    { say: "Over to you: click the glowing free sticks until the pile clears. There's more than one valid order.", hold: 9 },
  ],
});
