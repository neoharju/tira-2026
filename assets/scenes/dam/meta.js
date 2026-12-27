(window.TiraScenes ||= []).push({
  id: "dam", opens: true,
  title: "The queue as a lake behind a dam",
  alt: "A dam at night, cut open so that we look into the lake from the side. A river falls into the lake on the left, and at the bottom of the dam, an outlet lets 1,000 requests per second out into the valley. The water is the queue: it lies in layers in the order in which it came, and the lowest layer leaves first. With 900 requests per second, the lake is almost empty. Then 1,200 come in every second, and the lake rises. A dashed red line shows the height from which the water needs one second to get out. All water that arrives above the line is red, because its users have given up by then. After ten seconds, the lake is twice as high as the line, and only red water leaves the dam. The river goes back to 900 requests per second, but the lake sinks very slowly, and the water that comes out stays red for a long time. In the next step, the dam has a second opening at half the height of the line. During the same flood, the rest of the water runs off through it at once, the lake stays low and all other water comes out turquoise. At the end, a click puts this opening at another height, and the flood comes again.",
  steps: [
    { say: "Let's picture the queue of a service as a lake. A river of requests flows in, and the outlet can let 1,000 of them through per second.", hold: 6.5 },
    { say: "Then a flood comes. The river brings more water than the outlet can take, and the lake starts to fill up.", hold: 5.5 },
    { say: "New water must wait until everything below it has left. Above the line, this takes longer than a second, and by then the users have given up.", hold: 8 },
    { say: "Although the flood is over, the lake sinks very slowly. For a long time, the only thing that comes out are answers that nobody is waiting for any more.", hold: 13 },
    { say: "With a limit for the queue, the rest of the flood runs off through an overflow at once. This is known as **load shedding**, and all other requests are answered in time.", hold: 13 },
    { say: "How long should the queue be? Click at any height to move the overflow there, and see what the same flood does now.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
