/**
 * "Your routine, on its way": the scroll-driven fly-through above the delivery section (components/home/aether).
 * Edit the words and the colours here. The copy only repeats what the site already says about delivery:
 * a local service in Vijayawada, about 15 minutes in covered areas, packed at partner stores, sent by rider.
 */

export const AETHER_COLORS = {
  /** the night sky and the page behind the canvas */
  sky: "#020a14",
  /** deep blue for buildings and water */
  deep: "#0a2a5c",
  /** GLOW VAI blue: the light trail, the sign, the parcel ribbon */
  brand: "#0057FB",
  /** pale blue: the horizon glow and the trail core */
  pale: "#CFE0FF",
  white: "#FFFFFF",
  /** the only warm tone: a few lit windows and the doorstep lamp */
  window: "#FFE9C8",
} as const;

export const AETHER_COPY = {
  eyebrow: "Delivery in Vijayawada",
  title: "Your routine, on its way.",
  lede: "Follow one order from a partner store to a doorstep. The glowing line is the Glow Ring light trail.",
  note: "An illustration, not a live map. Delivery is local, and the time depends on distance. Check your pincode just below.",
  stepsLabel: "Delivery steps",
} as const;

export const AETHER_STEPS = [
  { n: "01", title: "Order placed", body: "You pick a routine or take the scan, and your order goes to a partner store near you." },
  { n: "02", title: "Packed and picked up", body: "The store packs your order and a rider collects it." },
  { n: "03", title: "Across the city", body: "Your rider heads to your address. The time depends on the distance." },
  { n: "04", title: "At your door", body: "About 15 minutes in covered areas in Vijayawada." },
] as const;

/** where each step starts along the scroll, 0 to 1 */
export const AETHER_STAGE_STARTS = [0, 0.24, 0.5, 0.8] as const;
