(window.TiraScenes ||= []).push({
  id: "pendulums", opens: true,
  title: "Grover's search with pendulums",
  alt: "Sixteen glass spheres hang on wires from a steel bar above a polished floor at night, swinging equally wide and leaving short trails of light. Pendulum 10 then lengthens its wire and glows yellow. Swing by swing, its arc widens while the turquoise pendulums die down; after 6 swings the rest hang nearly still, the yellow pendulum sweeps a wide arc, and the bar is clamped. In the next step the bar is left free, and by the 13th swing the energy drains back into the other pendulums. Next, 64 pendulums hang along the bar, starting at half the initial amplitude; this time it takes 13 swings to concentrate all the motion into the marked one. In the final step, clicking any pendulum marks it.",
  steps: [
    { say: "Picture 0 to 15 as pendulums on one bar. Each swing's width is its amplitude, and all sixteen start equal.", hold: 6.5 },
    { say: "We lengthen the wire of the marked number. Coupled through the same bar, the rest steadily feed their energy into it — and right at the peak, we clamp the bar.", hold: 12.5 },
    { say: "What if we don't stop at the peak? The marked pendulum hands all of its motion straight back to the crowd, leaving us right where we started.", hold: 17.5 },
    { say: "Quadruple the count to 64 pendulums, and the peak takes only about twice as many swings. That square-root scaling is the heart of Grover's search.", hold: 21 },
    { say: "Click any pendulum to mark it. The analogy is Grover's own — though a real quantum computer packs all 16 pendulums into just four qubits.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
