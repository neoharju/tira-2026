(window.TiraScenes ||= []).push({
  id: "cairn", opens: true,
  title: "A stack of stones",
  alt: "A pebble beach at night, with moonlight on the sea. Six flat stones with the numbers 1 to 6 lie in a row. In the second step, they fly one after another to a pile on the left, with stone 1 at the bottom and stone 6 at the top. The top stone always glows. In the third step, the stones 6 and 5 are taken away again. In the fourth step, the other four move to a second pile on the right, and stone 1, which was at the bottom, is now at the top. In the last step, a click on the top stone of a pile moves it to the other pile. A click on any other stone only makes its pile shake.",
  fi: {
    title: "Kivistä koottu pino",
    alt: "Kivinen ranta yöllä, kuunvalo merellä. Kuusi litteää kiveä, joissa on numerot 1–6, on rivissä. Toisessa vaiheessa ne lentävät yksi kerrallaan vasemmalle pinoksi, jossa kivi 1 on alimpana ja kivi 6 ylimpänä. Päällimmäinen kivi hehkuu aina. Kolmannessa vaiheessa kivet 6 ja 5 otetaan taas pois. Neljännessä vaiheessa muut neljä siirtyvät oikealle toiseksi pinoksi, ja alimpana ollut kivi 1 on nyt päällimmäisenä. Viimeisessä vaiheessa pinon päällimmäinen kivi siirtyy klikkaamalla toiseen pinoon. Minkä tahansa muun kiven klikkaaminen vain heiluttaa pinoa.",
    steps: [
      "Näistä kivistä tehdään pino, jossa vain yksi pää on käytössä. Mikä kivi on silloin helpoin ottaa takaisin?",
      "`push` laittaa kiven pinon päällimmäiseksi. Jokainen uusi kivi peittää edellisen, ja `top` näyttää vain ylimmän, hehkuvan kiven.",
      "`pop` ottaa päällimmäisen kiven pois. Viimeisenä tullut kivi lähtee siis ensimmäisenä, eikä muihin tarvitse koskea.",
      "Kun kivet siirretään yksi kerrallaan toiseen pinoon, niiden järjestys kääntyy. Alimpana ollut kivi on nyt päällimmäisenä.",
      "Klikkaa kiveä, niin se siirtyy toiseen pinoon. Mitä tapahtuu, jos kivi ei ole päällimmäisenä?",
    ],
  },
  steps: [
    { say: "We're going to build a stack from these stones, and we'll only work at one end of it. Which stone will then be the easiest one to take back?", hold: 6.5 },
    { say: "`push` puts a stone on the top. Every new stone covers the one before it, and `top` only shows us the highest one, which glows.", hold: 9 },
    { say: "`pop` takes the top stone away. The stone that came last is therefore the first to leave, and we never need to touch the others.", hold: 6.5 },
    { say: "If we move the stones to a second stack, one at a time, their order is reversed. The stone that was at the bottom is now at the top.", hold: 8 },
    { say: "Click on a stone to move it to the other stack. What happens if it isn't at the top?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
