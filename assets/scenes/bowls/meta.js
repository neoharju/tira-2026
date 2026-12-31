(window.TiraScenes ||= []).push({
  id: "bowls", opens: true,
  title: "A ring of fires",
  alt: "Sixteen stone bowls stand in a circle on wet flagstones at night. A golden light circuits the ring, kindling one bowl after another while its counter tail increments with each flame. Next, a turquoise drop trails behind with its counter head, dousing each fire in a puff of steam so that an arc of six lit bowls travels around the ring. When the drop pauses, all 16 bowls blaze and the golden light halts at tail 25, head 9. When the golden light pauses instead, the drop quenches every flame until both counters read 25. In the next step, tail advances before the flame is lit; the drop rushes in immediately, hits an unlit bowl that flashes red, and the fire catches only after it has gone. Finally, clicking either light pauses or resumes it.",
  steps: [
    { say: "Each flame is a queued item. The producer thread circuits the ring, lighting bowls in turn while **tail** counts every fire it has kindled.", hold: 7.5 },
    { say: "The consumer follows behind, quenching each flame and tracking them with **head**. The lit arc holds every item waiting to be read.", hold: 11.5 },
    { say: "The consumer has stalled. Looping all the way around, the producer runs into a bowl still alight: the ring is full, so it must wait.", hold: 9.5 },
    { say: "Now the producer stops instead. The consumer catches up until both counters match, signaling that the ring is empty.", hold: 13 },
    { say: "Memory ordering matters. If the producer advances tail before the flame actually catches, the consumer trusts the counter and arrives to an empty bowl.", hold: 8.5 },
    { say: "Click either light to pause or resume it. Notice that neither thread ever writes to the other's counter.", hold: 40 },
  ],
  tall: (w) => Math.min(w * 0.5, 640),
});
