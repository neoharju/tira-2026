(window.TiraScenes ||= []).push({
  id: "cairn", opens: true,
  title: "A stack of stones",
  alt: "A moonlit pebble beach beside the sea, where six flat stones numbered 1 to 6 lie in a row. One by one they rise onto a stack on the left, stone 1 at the base and stone 6 on top, with the topmost stone always glowing. Next, stones 6 and 5 are popped off the stack. The remaining four then transfer one at a time onto a second stack on the right, reversing their order so that stone 1, once buried at the bottom, now sits on top. Finally, clicking the top stone of either stack moves it across, whereas clicking any lower stone merely makes the stack shudder.",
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
    { say: "We'll build a stack from these stones, touching only one end. Which stone will be the easiest to lift back off?", hold: 6.5 },
    { say: "`push` places a stone onto the top, burying the one beneath it. `top` lets us inspect only that highest, glowing stone.", hold: 9 },
    { say: "`pop` lifts the top stone off: last in, first out, while the rest of the stack stays completely undisturbed.", hold: 6.5 },
    { say: "Transferring the stones one by one onto a second stack reverses their order. The stone that began at the bottom now crowns the pile.", hold: 8 },
    { say: "Click a stone to move it across to the other stack. What happens if you try to pull one from beneath the top?", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.50, 640),
});
