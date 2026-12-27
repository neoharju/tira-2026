(window.TiraScenes ||= []).push({
  id: "lock", opens: true,
  title: "A mutex is a lock on a canal",
  alt: "A canal on a winter night, seen from above at an angle, with snow on its stone banks. In the middle lies a lock: a narrow chamber between two steel gates, lit from inside, so its water glows turquoise and everything around it is dark. A number stands on the wall behind the chamber as light in the stone, and it's the data that all threads share. The boats are threads, and each has its own colour and a letter on its deck. At first both gates are open. Boats A and B go in together, both read the 5, both make a 6 out of it, and both write the 6 back, so the wall shows a red 6 instead of a 7 and one of the two writes is lost. Then everything starts again with closed gates. Boat A goes in alone, and boat B waits at a red light. A turns the 5 into a 6 while the water rises, and leaves on the other side. Then the gate opens for B, and B turns the 6 into a 7. After that, B stays inside, and three more boats, C, D and E, wait in a queue on the dark water. Then the camera moves on to two locks in a row with the numbers 1 and 2, and each number takes the colour of the boat that has the lock. Boat A comes from the left and is in lock 1, boat B comes from the right and is in lock 2, and they stand bow to bow at the closed gate between them, with red lights on both sides. Neither can move, and that's a deadlock. At the end the two start again, but now both have to take lock 1 first. B waits outside at a red light until A is through both locks, and then B goes through both as well.",
  tall: (w) => Math.min(w * 0.5, 640),
  steps: [
    { say: "Every boat is a thread, and the number on the wall is the data that they share. A boat reads the number, adds 1, and writes it back.", hold: 8 },
    { say: "Here the gates are open, and two boats go in together. Both read the 5, and both write a 6. One of them has worked for nothing. This is a **data race**.", hold: 10 },
    { say: "We start again, this time with the gates closed. Only one boat fits into the lock, and the other one must wait outside.", hold: 8 },
    { say: "The first boat turns the 5 into a 6 and leaves. Only then does the gate open for the next one, which makes it a 7.", hold: 10 },
    { say: "A **mutex** does nothing more than this. It keeps the data safe, but everybody has to queue. A boat shouldn't stay inside for longer than necessary.", hold: 8 },
    { say: "With two locks in a row, things can go wrong. One boat goes up, another one goes down, and each needs the lock that the other is in. Nobody can ever move again. This is a **deadlock**.", hold: 11 },
    { say: "The cure is a simple rule: everybody takes lock 1 first, even the boat from the other side. It waits outside until lock 1 is free, and nobody gets stuck.", hold: 10 },
  ],
});
