(window.TiraScenes ||= []).push({
  id: "floes",
  title: "Merge sort lets rivers flow together",
  alt: "An aerial view over a snowfield on a winter night. Eight narrow dark-water brooks enter along the top edge, each carrying a single glowing ice floe numbered by its width (coloured from blue for 1 through turquoise and green to lemon for 9), reading 5, 1, 2, 9, 7, 5, 4 and 2 from left to right. Wherever two streams converge, a dark steel gate opens gradually with a bright line across its gap, releasing whichever floe is narrow enough to slip through first. After the first four gates, four sorted streams carry (1, 5), (2, 9), (5, 7) and (2, 4); after two more gates, two streams hold (1, 2, 5, 9) and (2, 4, 5, 7), with only the two leading floes lit since only they can pass next. Past the final gate, all eight float in order along the bottom river: 1, 2, 2, 4, 5, 5, 7, 9. The final merge then replays with 9 placed ahead of 1, 2 and 5 in the left stream: 2, 4, 5 and 7 slip through from the right before 9 jams the gate, trapping 1, 2 and 5 behind it as a red warning lamp lights. Finally, luminous trails trace each floe through its three gates, and clicking any floe at the top changes its width and restarts the merge.",
  fi: {
    title: "Lomitusjärjestäminen antaa jokien yhtyä",
    alt: "Laaja lumikenttä talviyönä hyvin korkealta katsottuna. Yläreunasta tulee kahdeksan kapeaa puroa, joiden vesi on mustaa, ja jokaisessa kelluu yksi jäälautta, jonka sisällä on valo. Jäässä oleva luku kertoo, kuinka leveä lautta on, ja lautan väri vaihtuu luvun 1 sinisestä turkoosin ja vihreän kautta luvun 9 sitruunankeltaiseen. Vasemmalta oikealle luvut ovat 5, 1, 2, 9, 7, 5, 4 ja 2. Kahden puron yhtymäkohdassa on portti, jossa on kaksi tummaa teräsvartta ja niiden välisessä raossa kirkas valoviiva. Kaikki portit aukeavat hyvin hitaasti, ja lautta pääsee läpi heti, kun rako on yhtä leveä kuin lautta, joten kapeampi menee aina ensin. Neljän ensimmäisen portin jälkeen on neljä jokea, joissa ovat 1 ja 5, 2 ja 9, 5 ja 7 sekä 2 ja 4. Kahden seuraavan portin jälkeen on kaksi jokea, joissa ovat 1, 2, 5, 9 ja 2, 4, 5, 7, ja vain kaksi ensimmäistä lauttaa hohtavat, koska vain ne voivat olla seuraavia. Viimeisen portin jälkeen kaikki kahdeksan lauttaa ovat yhdessä joessa alareunassa, ja vasemmalta oikealle luetaan 1, 2, 2, 4, 5, 5, 7, 9. Sitten viimeinen portti aloittaa alusta, mutta vasemmassa joessa 9 on lukujen 1, 2 ja 5 edellä. Toisen joen 2, 4, 5 ja 7 pääsevät läpi, ja sitten 9 juuttuu porttiin, 1, 2 ja 5 odottavat sen takana ja pieni punainen valo syttyy. Sen jälkeen valoviiva näyttää jokaisen lautan reitin kolmen portin läpi paikalleen järjestettyyn jokeen. Lopuksi jokaista lauttaa voi klikata yläreunassa, jolloin sen luku vaihtuu ja kaikki lautat lähtevät uudelleen liikkeelle.",
    steps: [
      "Jokaisessa kahdeksasta purosta kelluu yksi jäälautta. Luku kertoo, kuinka leveä lautta on.",
      "Kahden puron yhtymäkohdassa on portti, joka aukeaa hyvin hitaasti. Kapeampi lautta pääsee aina ensin läpi.",
      "Tästä eteenpäin lautat saapuvat järjestyksessä, kapein edellä. Portilla seuraava voi olla vain jompikumpi ensimmäisistä, joten muita ei tarvitse katsoa lainkaan.",
      "Vielä yksi portti, ja kaikki kahdeksan lauttaa tulevat ulos järjestyksessä. Tämä on **lomitusjärjestäminen**.",
      "Tämä toimii vain, jos molemmat joet ovat valmiiksi järjestyksessä. Tässä 9 tulee liian aikaisin ja tukkii portin takanaan olevilta kapeammilta lautoilta.",
      "Jokainen lautta on kulkenut kolmen portin läpi. Jos puroja olisi 16, portteja olisi neljä, ja miljoonallakin purolla vain 20. Siksi lomitusjärjestäminen on nopea kaikilla syötteillä.",
      "Klikkaa lauttaa, niin sen leveys muuttuu ja kaikki lautat lähtevät uudelleen liikkeelle.",
    ],
  },
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Each of the eight brooks carries a single ice floe, numbered by its width.", hold: 7 },
    { say: "Where two brooks converge, a gate widens steadily, so the narrower floe always slips through first.", hold: 10 },
    { say: "From here onwards, every stream arrives sorted with its narrowest floe in front. Only the two leading floes can ever pass next, so we never need to glance behind them.", hold: 11 },
    { say: "One final gate, and all eight floes emerge in sorted order. This is **merge sort**.", hold: 11 },
    { say: "Merging relies on both incoming rivers already being sorted. Put 9 at the front by mistake, and it jams the gate while narrower floes pile up behind it.", hold: 10 },
    { say: "Each floe passed just three gates. Sixteen brooks would need four, and a million only 20, which is why merge sort stays fast on every input.", hold: 9 },
    { say: "Click any floe at the top to change its width and watch the rivers merge anew.", hold: 30 },
  ],
});
