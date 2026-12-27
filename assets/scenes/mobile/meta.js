(window.TiraScenes ||= []).push({
  id: "mobile", title: "A balanced tree hangs level",
  alt: "A search tree as a mobile that hangs in front of a wall. Each node is a thin metal plate with its number and carries a rod, and its two subtrees hang from the two ends of this rod. The colour of a plate goes with its number, from blue for 2 to yellow for 9. A rod tilts towards the side with the higher subtree, and small numbers below its middle show both heights. At first, 3 hangs on top, with 2 on its left and 7 with 5 and 8 on its right. A new plate 9 comes down past 3, 7 and 8 and is hung up at 8. Now the rod of 3 tilts strongly and turns red. The main wire moves from 3 to 7, 7 rises, 3 sinks to its left side, the 5 changes over to the rod of 3, and the mobile is level again. Then the 9 is taken away and a plate 6 is hung up at 5, so the rod of 3 is red again. This time 5 first moves up over 7, and then the whole mobile is hung up at 5, and it is level with 3 on the left and 7 on the right.",
  fi: {
    title: "Tasapainoinen puu roikkuu suorassa",
    alt: "Binäärihakupuu on mobile, joka roikkuu seinän edessä. Jokainen solmu on ohut metallilevy, jossa on sen luku, ja levy kantaa tankoa, jonka päissä roikkuvat solmun kaksi alipuuta. Väri kertoo luvun: 2 on sininen ja 9 keltainen. Tanko kallistuu korkeamman alipuun puolelle, ja pienet luvut sen keskikohdan alla näyttävät molemmat korkeudet. Aluksi 3 on ylimpänä, sen vasemmalla puolella on 2 ja oikealla 7, jonka lapset ovat 5 ja 8. Uusi levy 9 laskeutuu levyjen 3, 7 ja 8 ohi ja ripustetaan levyyn 8. Nyt levyn 3 tanko kallistuu voimakkaasti ja muuttuu punaiseksi. Kannatinlanka siirtyy levystä 3 levyyn 7, 7 nousee, 3 laskeutuu sen vasemmalle puolelle ja 5 siirtyy levyn 3 tankoon, ja mobile on taas suorassa. Sitten 9 otetaan pois ja levyyn 5 ripustetaan 6, joten levyn 3 tanko on taas punainen. Tällä kertaa 5 nousee ensin levyn 7 yläpuolelle, ja sitten koko mobile ripustetaan levystä 5. Se on suorassa, ja 3 on vasemmalla ja 7 oikealla.",
    steps: [
      "Tämä on binäärihakupuu, joka on ripustettu langan varaan. Jokaisen solmun alipuut roikkuvat tangon päissä, ja korkeampi alipuu vetää oman puolensa alas.",
      "Lisätään 9. Se on suurempi kuin 3, 7 ja 8, joten sen paikka on aivan oikealla.",
      "Nyt tasoja on yksi liikaa. Solmun 3 oikea puoli on **kaksi tasoa korkeampi** kuin vasen, ja kaikki roikkuu vinossa.",
      "Ripustetaan puu siis solmusta 7. Solmu 5 siirtyy solmun 3 tankoon, ja järjestys vasemmalta oikealle pysyy samana.",
      "Yhden kierron jälkeen puu on taas tasapainossa.",
      "Palataan takaisin ja lisätään tällä kertaa 6. Se päätyy solmujen 5 ja 7 väliin, keskelle puuta.",
      "Solmu 3 on taas epätasapainossa, mutta puun ripustaminen solmusta 7 ei auttaisi. Liian korkea osa on keskellä, ja se vain vaihtaisi puolta.",
      "Siksi 5 nostetaan ensin ylemmäs, ja sitten koko puu ripustetaan siitä. Tähän tapaukseen tarvitaan siis kaksi kiertoa.",
    ],
  },
  steps: [
    { say: "This is a search tree, hung up on a wire. Every node carries its two subtrees on a rod, and the higher subtree pulls its side down.", hold: 6 },
    { say: "We add a 9. It's larger than 3, 7 and 8, which takes it to the far right.", hold: 7 },
    { say: "That's one level too many. The right side of 3 is now **two levels higher** than the left one, and the whole tree hangs crooked.", hold: 6 },
    { say: "We hang it up at 7 instead. The 5 changes over to the rod of 3, and the order from left to right stays the same.", hold: 7 },
    { say: "After a single rotation, the tree is balanced again.", hold: 5 },
    { say: "Let's go back and add a 6 this time. It lands between 5 and 7, in the middle of the tree.", hold: 7 },
    { say: "The 3 is out of balance again, but hanging the tree up at 7 wouldn't help. The part that's too high sits in the middle, and it would merely change sides.", hold: 7 },
    { say: "We therefore move the 5 up first, and then we hang everything up there. This takes two rotations.", hold: 7 },
  ],
  tall: (w) => (w < 560 ? w * 1.22 : Math.min(640, Math.max(w * 0.52, 540))),
});
