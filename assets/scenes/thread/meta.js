(window.TiraScenes ||= []).push({
  id: "thread", title: "Depth-first search with a ball of thread",
  alt: "An aerial view of a snow-carved labyrinth at night, linking five round chambers numbered 0 to 4 with seven winding corridors: 0–1, 0–2, 0–3, 1–3, 1–4, 2–3 and 3–4. A ball of glowing green thread provides the sole light, spilling around corners and glowing through the ice walls. Anchored in room 0, the ball rolls through 1, 3 and 2, shrinking as its thread pays out behind it. Finding nothing unvisited at 2, it retraces its path to 3 while winding the thread back in, visits 4, and winds all the way home, leaving tracks in the snow wherever it passed. At the end, a second highlight marks the direct corridor from 0 to 2. Clicking any room restarts the search from there.",
  fi: {
    title: "Syvyyshaku lankakerän avulla",
    alt: "Labyrintti syvässä lumessa yöllä ylhäältä katsottuna. Siinä on viisi pyöreää huonetta, joiden numerot ovat 0–4, ja niiden välillä seitsemän mutkittelevaa käytävää: 0–1, 0–2, 0–3, 1–3, 1–4, 2–3 ja 3–4. Hehkuva vihreä lankakerä on ainoa lamppu. Sen valo kiertää kulmien taakse ja kuultaa jääseinien läpi. Kerä vierii huoneesta 0 huoneisiin 1, 3 ja 2, ja lanka jää sen taakse maahan, joten kerä pienenee. Huoneessa 2 ei ole mitään uutta, joten kerä vierii takaisin huoneeseen 3 ja kelaa lankansa. Sitten se käy huoneessa 4 ja palaa kotiin asti. Siellä, missä kerä on käynyt, lumessa on jälki. Lopuksi toinen viiva näyttää käytävän, joka menee huoneesta 0 suoraan huoneeseen 2. Voit aloittaa haun toisesta huoneesta klikkaamalla sitä.",
    steps: [
      "Tässä lumisessa labyrintissa on viisi huonetta. Lankakerä tutkii sen, ja langan pää jää huoneeseen 0.",
      "Jokaisessa huoneessa kerä valitsee käytävän ensimmäiseen naapuriin, jossa se ei ole vielä käynyt. Se vierii siis huoneesta 0 huoneeseen 1, sitten huoneeseen 3 ja sitten huoneeseen 2.",
      "Katso lankaa. Se kulkee huoneiden 0, 1, 3 ja 2 kautta, koska mikään niistä ei ole vielä valmis. Ohjelmassa tämä on **kutsupino**.",
      "Huoneessa 2 ei ole mitään uutta. Molemmat käytävät johtavat huoneisiin, joissa lumessa on jo jälki, joten kerä vierii takaisin huoneeseen 3 ja kelaa lankansa.",
      "Huoneesta 3 pääsee vielä huoneeseen 4. Nyt jokaisessa huoneessa on jälki, ja kerä vierii kotiin. Järjestys oli 0, 1, 3, 2, 4.",
      "Huoneesta 0 on käytävä suoraan huoneeseen 2, mutta kerä kulki kolmen käytävän kautta. **Syvyyshaku** löytää kaikki huoneet, mutta se ei välitä lyhimmästä polusta.",
      "Klikkaa toista huonetta, niin kerä aloittaa sieltä.",
    ],
  },
  steps: [
    { say: "This snowy labyrinth holds five rooms. A ball of thread explores them for us, anchored in room 0.", hold: 5 },
    { say: "In each room, the ball takes the first corridor leading to an unvisited neighbor, rolling from 0 to 1, then 3, then 2.", hold: 8.2 },
    { say: "Follow the glowing thread: it snakes through 0, 1, 3 and 2, every room we're still inside. In code, that thread is our **call stack**.", hold: 7 },
    { say: "Room 2 is a dead end. Every exit leads to tracks already in the snow, so the ball backs out to 3, winding up its thread.", hold: 7 },
    { say: "Room 3 still offers a fresh corridor to 4. Once that's explored, every chamber has tracks and the ball rolls home, visiting the rooms in the order 0, 1, 3, 2, 4.", hold: 10 },
    { say: "There's a direct corridor from 0 to 2, though our ball took three hops. **Depth-first search** visits every room, just not always by the shortest route.", hold: 8 },
    { say: "Click any other room to drop the ball there instead.", hold: 6 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
