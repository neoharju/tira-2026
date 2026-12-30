(window.TiraScenes ||= []).push({
  id: "lock", opens: true,
  title: "A mutex is a lock on a canal",
  alt: "A canal on a winter night viewed from above at an angle, snow lining its stone banks. At its centre sits a lock: a narrow chamber between two steel gates, lit from within so its water glows turquoise against the dark channel. A number shines on the stone wall behind the chamber, representing shared data, while each coloured boat carries a letter on its deck to represent a thread. With both gates left open, boats A and B enter together, both read 5, both add 1, and both write 6 back — leaving a red 6 on the wall instead of 7, with one update lost. The scene resets with the gates closed. Boat A enters alone while B waits at a red signal; A turns 5 into 6 as the water rises and exits the far side, after which the gate opens for B to turn 6 into 7. Next, B lingers inside while three more boats — C, D and E — queue in the dark water. The camera then shifts to two locks in series, labelled 1 and 2, each glowing in the colour of the boat holding it. Boat A arrives from the left in lock 1 and boat B from the right in lock 2; they stop bow to bow at the closed gate between them beneath twin red lights, deadlocked. Finally, both restart under a lock-ordering rule: everyone must acquire lock 1 first, so B waits outside until A clears both locks, and then sails straight through.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Each boat is a thread, and the glowing number on the wall is their shared data. Every boat reads the value, adds 1, and writes the result back.", hold: 8 },
    { say: "With the gates left open, two boats slip in together. Both read 5 and both write back 6, silently wiping out one update — a classic **data race**.", hold: 10 },
    { say: "Let's replay that with the gates working. Only one boat fits inside the lock at a time, so the second must wait outside.", hold: 8 },
    { say: "Boat A updates the 5 to a 6 and clears the chamber. Only then does the gate open for B, which turns it into a 7.", hold: 10 },
    { say: "That's all a **mutex** really does. It keeps shared state intact at the price of a queue — so don't linger inside the lock longer than you need.", hold: 8 },
    { say: "Two locks in a row bring a subtler hazard. One boat heads upstream, the other downstream, each holding the lock the other needs: neither can ever budge. This is a **deadlock**.", hold: 11 },
    { say: "The fix is a strict convention: acquire lock 1 first, even from the far side. Boat B waits outside until lock 1 clears, and nobody gets stuck.", hold: 10 },
  ],
});
