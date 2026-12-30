(window.TiraScenes ||= []).push({
  id: "dam", opens: true,
  title: "The queue as a lake behind a dam",
  alt: "A nocturnal cross-section of a dam and its reservoir. A river pours in on the left, while a sluice at the base discharges 1,000 requests per second into the valley. The water represents the queue, layered in arrival order so that the lowest layer drains first. At 900 requests per second the reservoir stays nearly empty, then swells as inflow surges to 1,200 per second. A dashed red line marks the level from which drainage takes one second; water arriving above that line turns red, as those callers will have timed out before being served. After ten seconds the reservoir rises to twice the threshold and only red water emerges. Even after inflow drops back to 900 per second, the level falls sluggishly and expired red water continues draining for a long time. Next, a spillway is cut at half the threshold height: during the exact same surge, excess water spills straight out, keeping the reservoir shallow so that every admitted request exits turquoise. Finally, clicking repositions the spillway and replays the flood.",
  steps: [
    { say: "Picture a service queue as a reservoir behind a dam. Requests pour in from the left, while the outlet drains 1,000 per second.", hold: 6.5 },
    { say: "Then a traffic surge arrives. Inflow outpaces the outlet, and the reservoir starts to climb.", hold: 5.5 },
    { say: "Arriving water must wait for every layer beneath it to drain. Above the red line that wait exceeds a second, by which point users have already given up.", hold: 8 },
    { say: "Even once the surge subsides, the lake drains painfully slowly. For a long stretch, the service spends all its capacity producing answers that nobody is waiting for.", hold: 13 },
    { say: "Cap the queue, and the surplus spills straight over an overflow instead. This is **load shedding**: a few excess requests are dropped immediately so every admitted one finishes in time.", hold: 13 },
    { say: "How deep should the queue be? Click at any height to move the spillway, and watch how the same surge behaves.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
