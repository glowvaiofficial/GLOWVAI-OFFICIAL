/**
 * "Your skin, in light" (components/home/nova): particles gather and change shape as you scroll through the section.
 * Change the words and colours here. Keep the copy plain and cosmetic: no numbers beyond the scan time, no medical claims.
 * Colours are the GlowVai blues only.
 */
export const NOVA_COLORS = {
  bg: "#020a14",
  brand: "#0057FB",
  pale: "#cfe0ff",
  white: "#ffffff",
} as const;

export const NOVA_HEAD = {
  id: "nova-title",
  title: "Your skin, in light",
};

export interface NovaStage {
  label: string;
  title: string;
  body: string;
}

/** One stage per shape, in order: scattered dust, the Glow Ring, the face lens, a serum drop, a bloom. */
export const NOVA_STAGES: NovaStage[] = [
  { label: "Start", title: "A lot of small things", body: "Oil, dryness, uneven tone, tired eyes. Up close it can feel like a scatter of signals." },
  { label: "The Glow Ring", title: "One ring to centre your face", body: "Open the scan and place your face inside the ring. It takes about 30 seconds." },
  { label: "The scan", title: "A close, careful look", body: "The scan reads your photo for cosmetic signs like hydration, texture, tone and clarity." },
  { label: "Your routine", title: "Matched to what it saw", body: "Your report points to products that suit those signs, so you are not guessing at the shelf." },
  { label: "Your move", title: "Then it is yours to try", body: "Take the scan, read your report, and choose what feels right." },
];

export const NOVA_CTA = { label: "Start your free scan", href: "/face-analysis" };
export const NOVA_NOTE = "Cosmetic skin insights, not medical advice.";
