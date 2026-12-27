(window.TiraScenes ||= []).push({
  id: "floes",
  title: "Merge sort lets rivers flow together",
  alt: "A wide field of snow on a winter night, seen from high above. Eight narrow brooks with black water come in at the top edge, and on each of them there's one plate of ice with a light inside. The number in the ice says how wide the plate is, and its colour goes from blue for 1 over turquoise and green to lemon for 9. From left to right the numbers are 5, 1, 2, 9, 7, 5, 4 and 2. Where two brooks meet, there's a gate with two dark steel arms and a bright line of light in the gap between them. All gates open very slowly, and a floe gets through as soon as the gap is as wide as the floe, so the narrower one always goes first. After the first four gates there are four rivers with 1 and 5, 2 and 9, 5 and 7, 2 and 4. After the next two gates there are two rivers with 1, 2, 5, 9 and 2, 4, 5, 7, and only the two front floes shine, because only they can be next. After the last gate all eight floes lie in one river along the bottom edge, and we read 1, 2, 2, 4, 5, 5, 7, 9 from left to right. Then the last gate starts again, but in the left river the 9 is in front of the 1, the 2 and the 5. The 2, 4, 5 and 7 from the other river get through, and then the 9 is stuck in the gate, the 1, 2 and 5 wait behind it, and a small red light goes on. After that, a line of light shows the way of each floe through its three gates down to its place in the sorted river. At the end every floe can be clicked at the top, its number changes, and all of them flow again.",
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
    { say: "Every one of these brooks carries a single ice floe. The number tells us how wide it is.", hold: 7 },
    { say: "Where two brooks meet, a gate opens very slowly. The narrower floe always gets through first.", hold: 10 },
    { say: "From here on the floes arrive in order, the narrowest in front. Only one of the two front floes can be next at a gate, which means that we never have to look at the others.", hold: 11 },
    { say: "One more gate, and all eight floes come out in order. This is **merge sort**.", hold: 11 },
    { say: "It only works if both rivers are already in order. Here the 9 comes too early and blocks the gate for the narrow floes behind it.", hold: 10 },
    { say: "Every floe has passed three gates. With 16 brooks there would be four, and even with a million only 20. This makes merge sort fast for every input.", hold: 9 },
    { say: "Click on a floe to change its width and watch all of them flow again.", hold: 30 },
  ],
});
