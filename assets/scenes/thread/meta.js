(window.TiraScenes ||= []).push({
  id: "thread", title: "Depth-first search with a ball of thread",
  alt: "A labyrinth in deep snow at night, seen from above. It has five round rooms with the numbers 0 to 4 and seven winding corridors between them: 0–1, 0–2, 0–3, 1–3, 1–4, 2–3 and 3–4. A ball of glowing green thread is the only lamp. Its light goes round the corners and shines through the walls of ice. The ball rolls from room 0 to the rooms 1, 3 and 2, and its thread stays on the ground behind it, so the ball gets smaller. At 2 there's nothing new, so it rolls back to 3 and winds up the thread again. Then it goes to 4 and all the way home. Where it has been, there's a track in the snow. At the end, a second line shows the corridor that goes directly from 0 to 2. You can click on a room to start the search there.",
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
    { say: "This labyrinth in the snow has five rooms. A ball of thread searches it for us, with the end of its thread staying in room 0.", hold: 5 },
    { say: "In every room, the ball takes the corridor to the first neighbour that's still new. It rolls from 0 to 1, then to 3, and then to 2.", hold: 8.2 },
    { say: "Look at the thread. It runs through 0, 1, 3 and 2, since we haven't finished any of these rooms yet. In our program, this is the **call stack**.", hold: 7 },
    { say: "There's nothing new at 2. Both corridors lead to rooms with a track in the snow, and the ball rolls back to 3, winding up its thread.", hold: 7 },
    { say: "From 3 it can still go to 4. After this, every room has a track and the ball rolls home. The order was 0, 1, 3, 2, 4.", hold: 10 },
    { say: "There's a corridor from 0 straight to 2, but our ball took three of them. **Depth-first search** finds every room, although not always by the shortest path.", hold: 8 },
    { say: "Click on another room, and the ball starts there.", hold: 6 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
