/**
 * "Go deeper than the surface": the scroll-driven descent into the skin (components/home/descent).
 * Edit the words and the scene colours here. Keep it plain and truthful: the scan is a cosmetic check, not a diagnosis.
 * Four zones, in order. The first title is the section's main heading (h2); the others are h3.
 */
export type DescentZone = {
  id: string;
  /** small label above the title, e.g. "01 · The surface" */
  label: string;
  title: string;
  body: string;
  chips: string[];
};

export const DESCENT_ZONES: DescentZone[] = [
  {
    id: "surface",
    label: "01 · The surface",
    title: "Go deeper than the surface.",
    body: "Sun, sunscreen and the shine on your forehead: most skincare starts with what you can see. Your skin barrier is what meets all of it first.",
    chips: ["Sun and weather", "Sunscreen", "Your skin barrier"],
  },
  {
    id: "epidermis",
    label: "02 · The epidermis",
    title: "Under the glow, living cells.",
    body: "Just beneath is the epidermis: layers of living cells that hold in water and take the wear of every day. What they are doing shows up as hydration, texture and tone.",
    chips: ["Hydration", "Texture", "Tone"],
  },
  {
    id: "beneath",
    label: "03 · Beneath",
    title: "Our AI looks for what matters.",
    body: "Your scan reads your photo layer by layer for visible signs, and each one lights up as a point on your report. It is a cosmetic check, not a medical diagnosis.",
    chips: ["Clarity", "Dark circles", "Barrier look"],
  },
  {
    id: "routine",
    label: "04 · Your routine",
    title: "Then the glow gets simple.",
    body: "Your report ends with a short routine matched to what the scan found, from products you can order here. The scan is free and takes about 30 seconds.",
    chips: ["Matched to your report", "Start with one step"],
  },
];

export const DESCENT_CTA = { label: "Start your free scan", href: "/face-analysis" };

/** Name for the progress gauge. */
export const DESCENT_GAUGE = "Depth into the skin";

/** Scene colours (GlowVai blues only). */
export const DESCENT_COLORS = {
  /** top of the water: pale, bright */
  surface: "#9cc2ff",
  /** the deep: near-black navy */
  abyss: "#020a14",
  /** brand blue */
  brand: "#0057FB",
  pale: "#cfe0ff",
  white: "#ffffff",
};
