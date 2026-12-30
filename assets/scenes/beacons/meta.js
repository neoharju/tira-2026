(window.TiraScenes ||= []).push({
  id: "beacons",
  title: "A linked list is a chain of lighthouses",
  alt: "A dark sea at night dotted with ten rocks, viewed from above at an angle. Five rocks hold lighthouses numbered 1 to 5, scattered out of left-to-right order. A beam of light runs from 1 to 2, 2 to 3, 3 to 4 and 4 to 5, while lighthouse 5 casts no beam. A small boat sets out from 1 and follows the beams to 5. Next, lighthouse 6 rises on a vacant rock and aims its beam at 3; lighthouse 2 then swings its beam from 3 to 6, splicing 6 between 2 and 3 without moving a single lighthouse. After that, lighthouse 3 swings its beam from 4 to 5, and lighthouse 4's lamp goes dark. Finally, the boat sets out from 1 again and follows three beams to reach the element at index 3. Click a beam to insert a new lighthouse, or click a lighthouse to remove it.",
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
    { say: "Here is the list 1, 2, 3, 4, 5. Its elements can sit anywhere in memory, since each one points the way to the next.", hold: 7 },
    { say: "We start at 1 and follow the beams, visiting the entire list in order. Lighthouse 5 casts no beam: that's where the list ends.", hold: 9 },
    { say: "Suppose we want to insert 6 between 2 and 3. Any vacant rock will do; we first aim its beam at 3.", hold: 7 },
    { say: "Next, we swing 2's beam over to 6, and we're done. Not a single other element had to move.", hold: 7 },
    { say: "Removal is just as effortless. Lighthouse 3 now shines straight to 5, leaving 4 quietly stranded in the dark.", hold: 7 },
    { say: "Where, though, is the element at index 3? We must start at the head and follow three beams; in a long **linked list**, that's a slow voyage.", hold: 9 },
    { say: "Click a beam to insert a new element there, or click a lighthouse to remove it.", hold: 30 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
