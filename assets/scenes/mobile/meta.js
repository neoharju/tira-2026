(window.TiraScenes ||= []).push({
  id: "mobile", title: "A balanced tree hangs level",
  alt: "A binary search tree suspended as a mobile in front of a dark wall. Each node is a thin, numbered metal plate carrying a horizontal rod, with its two subtrees hanging from the ends. Plate colours run from blue for 2 to yellow for 9. Each rod tilts towards the taller subtree, with small numbers beneath its centre showing both subtree heights. Initially, 3 hangs at the top, with 2 on its left and 7 (carrying 5 and 8) on its right. A new plate 9 descends past 3, 7 and 8 and hooks onto 8, tipping node 3's rod sharply red. The main wire shifts from 3 to 7: 7 rises, 3 drops to its left, 5 swings across onto 3's rod, and the mobile levels out. Next, 9 is removed and plate 6 hooks onto 5, tipping 3's rod red again. This time 5 first rotates up above 7, and then the whole mobile suspends from 5, hanging level with 3 on the left and 7 on the right.",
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
    { say: "Here is a search tree hung on a wire. Each node balances its two subtrees on a rod, tilting towards the taller side.", hold: 6 },
    { say: "We insert 9. Because it's larger than 3, 7 and 8, it lands on the far right.", hold: 7 },
    { say: "One level too many: node 3's right side is now **two levels higher** than its left, leaving the tree lopsided.", hold: 6 },
    { say: "So we suspend the tree from 7 instead. Node 5 swings across onto 3's rod, keeping the left-to-right order completely intact.", hold: 7 },
    { say: "One rotation later, the mobile hangs level again.", hold: 5 },
    { say: "Let's rewind and insert 6 instead. It settles between 5 and 7, right in the middle of the tree.", hold: 7 },
    { say: "Node 3 is lopsided again, yet hanging the tree from 7 won't save us: the heavy branch sits in the middle and would simply swap sides.", hold: 7 },
    { say: "Instead, we lift 5 up first and then suspend the whole tree from it. Fixing this zig-zag takes two rotations.", hold: 7 },
  ],
  tall: (w) => (w < 560 ? w * 1.22 : Math.min(640, Math.max(w * 0.52, 540))),
});
