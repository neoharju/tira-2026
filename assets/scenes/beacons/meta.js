(window.TiraScenes ||= []).push({
  id: "beacons",
  title: "A linked list is a chain of lighthouses",
  alt: "A dark sea at night with ten rocks, seen from above at an angle. Five of them have a lighthouse with a number, 1 to 5, and the numbers aren't in order from left to right. A beam of light goes from 1 to 2, from 2 to 3, from 3 to 4 and from 4 to 5, and the lamp of 5 has no beam. A small boat starts at 1 and follows the beams until it's at 5. Then a new lighthouse with the number 6 rises on a free rock, and its beam turns to 3. After this, the beam of 2 turns from 3 to 6, so 6 is between 2 and 3 now, and no lighthouse has moved. In the next step, the beam of 3 turns from 4 to 5, and the lamp of 4 goes out. At the end, the boat starts at 1 again and follows three beams to get to the element at index 3. You can click on a beam to put a new lighthouse into the list, or on a lighthouse to take it out.",
  fi: {
    title: "Linkitetty lista on majakoiden ketju",
    alt: "Pimeä meri yöllä vinosti ylhäältä katsottuna. Meressä on kymmenen luotoa, ja viidellä niistä on majakka, jolla on numero 1–5. Numerot eivät ole järjestyksessä vasemmalta oikealle. Valokeila kulkee majakasta 1 majakkaan 2, siitä majakkaan 3, siitä majakkaan 4 ja siitä majakkaan 5, eikä majakan 5 lampulla ole valokeilaa. Pieni vene lähtee majakalta 1 ja seuraa valokeiloja, kunnes se on majakalla 5. Sitten vapaalle luodolle nousee uusi majakka, jonka numero on 6, ja sen valokeila kääntyy majakkaan 3. Tämän jälkeen majakan 2 valokeila kääntyy majakasta 3 majakkaan 6, joten 6 on nyt alkioiden 2 ja 3 välissä, eikä yksikään majakka ole liikkunut. Seuraavassa vaiheessa majakan 3 valokeila kääntyy majakasta 4 majakkaan 5, ja majakan 4 lamppu sammuu. Lopuksi vene lähtee taas majakalta 1 ja seuraa kolmea valokeilaa päästäkseen kohdassa 3 olevaan alkioon. Kun valokeilaa klikkaa, listaan tulee uusi majakka, ja kun majakkaa klikkaa, se poistuu listasta.",
    steps: [
      "Tässä on lista 1, 2, 3, 4, 5. Alkiot voivat olla missä tahansa kohdissa muistia, koska jokainen niistä näyttää, missä seuraava on.",
      "Lähdetään alkiosta 1 ja seurataan valoa. Se vie kaikkiin muihin alkioihin oikeassa järjestyksessä, ja lista päättyy alkioon 5.",
      "Lisätään 6 alkioiden 2 ja 3 väliin. Sille kelpaa mikä tahansa vapaa luoto, ja sen valo käännetään alkioon 3.",
      "Sitten alkion 2 valo kääntyy alkioon 6, ja siinä kaikki. Yhdenkään muun alkion ei tarvinnut liikkua.",
      "Poistaminen on yhtä helppoa. Alkion 3 valo kulkee nyt suoraan alkioon 5, eikä alkioon 4 pääse enää mistään.",
      "Mutta missä on kohdan 3 alkio? Se löytyy vain niin, että lähdetään listan alusta ja seurataan kolmea valoa. Pitkässä **linkitetyssä listassa** siihen menee aikaa.",
      "Klikkaa valoa, niin siihen kohtaan tulee uusi alkio, tai klikkaa majakkaa, niin se poistuu listasta.",
    ],
  },
  steps: [
    { say: "Here's the list 1, 2, 3, 4, 5. Its elements can sit anywhere in memory, since every one of them shows us the way to the next.", hold: 7 },
    { say: "We start at 1 and simply follow the light, which takes us through the whole list in the right order. The 5 has no light. This is where the list ends.", hold: 9 },
    { say: "We'd like to insert a 6 between 2 and 3. Any free rock will do for it, and we start by turning its light to the 3.", hold: 7 },
    { say: "Then we turn the light of the 2 to the 6, and we're done. None of the other elements had to move.", hold: 7 },
    { say: "Removing an element is just as easy. The light of the 3 now goes straight to the 5, and nobody will ever find the 4 again.", hold: 7 },
    { say: "But where's the element at index 3? To find it, we must start at the front and follow three lights. In a long **linked list**, this can take a while.", hold: 9 },
    { say: "Click on a light to insert a new element there, or on a lighthouse to remove it.", hold: 30 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
