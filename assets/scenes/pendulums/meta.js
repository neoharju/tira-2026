(window.TiraScenes ||= []).push({
  id: "pendulums", opens: true,
  title: "Grover's search with pendulums",
  alt: "16 balls of glass hang on wires from a steel bar above a polished floor at night. All of them swing equally far, and leave short trails of light. Then one of them, number 10, gets a longer wire and turns yellow. Swing by swing, this pendulum goes further, while the turquoise ones slow down. After 6 swings, the others hang almost still, only the yellow one swings in a wide arc, and the bar is held. In the next step, the bar isn't held, and by the 13th swing, the motion has gone back to the others. Then there are 64 pendulums on the bar, which swing half as far at the start. Here it takes 13 swings until the marked one has all of the motion. In the last step, a click on any pendulum marks it.",
  steps: [
    { say: "Let's picture the numbers from 0 to 15 as pendulums on the same bar. How far a pendulum swings is its amplitude, and at the start they're all equal.", hold: 6.5 },
    { say: "The marked number gets a longer string. As all of them pull at the same bar, their motion gradually moves over to this pendulum. Then we hold the bar.", hold: 12.5 },
    { say: "What if we don't stop at the right moment? Then the marked pendulum returns all of its motion to the others, and we're back where we started.", hold: 17.5 },
    { say: "With 64 pendulums, there are four times as many, but it only takes about twice as many swings. This is the square root in Grover's search.", hold: 21 },
    { say: "Click any pendulum to mark it. The comparison comes from Grover himself, although a quantum computer only needs four qubits for our 16 pendulums.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
