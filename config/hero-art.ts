/**
 * Hero artwork. Three dark blue images cross fade in the home hero (HeroSlides). Files live in public/images/hero/.
 * `position` is the CSS object-position that keeps the subject in view: `desktop` for the wide hero, `mobile` for the tall band on phones.
 * Leave HERO_SLIDES empty to fall back to the code made scene (botanical linework and 3D products).
 */
export interface HeroSlide {
  src: string;
  alt: string;
  desktop: string;
  mobile: string;
  /** Optional picture used on phones instead of `src` (a portrait made for the tall phone band). */
  mobileSrc?: string;
  mobileAlt?: string;
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    src: "/images/hero/hero-night-portrait.webp",
    alt: "A woman with closed eyes and glowing skin beside a glass serum bottle and white lotus flowers, in deep blue night light.",
    desktop: "62% 40%",
    mobile: "50% 34%",
    mobileSrc: "/images/hero/hero-mobile-glow.webp",
    mobileAlt: "A smiling woman in a blue outfit touching her cheek beside a glass dropper bottle and white jasmine flowers, in soft blue light.",
  },
  {
    src: "/images/hero/hero-lotus-serum.webp",
    alt: "A glass serum bottle on a stone ledge among white lotus and jasmine flowers over a calm blue pond.",
    desktop: "72% 50%",
    mobile: "76% 50%",
  },
  {
    src: "/images/hero/hero-dewy-portrait.webp",
    alt: "A woman with dewy skin and closed eyes beside a glass dropper bottle and jasmine flowers on a blue background.",
    desktop: "66% 38%",
    mobile: "66% 28%",
  },
];

/** The cream engraving behind the tagline section further down the home page. */
export const TAGLINE_ART = {
  src: "/images/hero/tagline-engraving.webp",
  alt: "A blue engraving of a glass serum bottle on a rock among lotus and jasmine flowers, with a temple tower beside a calm river.",
};

/**
 * Pictures for the home sections below the hero. Each slot is one file in public/images/.
 * Replace `src` to drop a new picture in. Set `src` to null and the slot shows a calm blue glow with a ring,
 * so the page never looks broken while a picture is missing.
 */
export interface ArtSlotConfig {
  src: string | null;
  alt: string;
  /** CSS object-position for the crop inside the round or rounded frame. */
  position?: string;
}

export const HOME_ART = {
  scanLens: {
    src: "/images/home-ai/ai_scan.png",
    alt: "A smiling woman holding a phone that shows a face scan",
    position: "50% 35%",
  },
  deliveryRider: {
    src: "/images/home-ai/express_delivery.png",
    alt: "A delivery rider in a blue shirt holding a blue GLOW VAI box",
    position: "62% 40%",
  },
  deliveryStore: {
    src: "/images/home-ai/vendor_store.png",
    alt: "A partner skincare store with shelves and a counter",
    position: "50% 50%",
  },
  storyLab: {
    src: "/images/story-ai/lab.png",
    alt: "GLOW VAI skincare formulation and ingredient research",
    position: "50% 50%",
  },
  finalScan: {
    src: "/images/hero/face-scan-selfie.webp",
    alt: "A face being scanned by a phone camera",
    position: "50% 30%",
  },
  finalRoutine: {
    src: "/images/products/serum-2.png",
    alt: "A glass dropper releasing a drop of serum in warm light",
    position: "30% 40%",
  },
  finalDoorstep: {
    src: "/images/home-ai/express_delivery.png",
    alt: "A delivery rider handing over a blue GLOW VAI box",
    position: "62% 40%",
  },
  /** One picture per concern lens, keyed by the concern slug. */
  concerns: {
    acne: { src: "/images/home/concern-breakouts.webp", alt: "Close-up of cheek skin with pores and a few small spots in soft blue light", position: "50% 40%" },
    dullness: { src: "/images/products/serum-2.png", alt: "A serum drop falling from a glass dropper in warm light", position: "30% 40%" },
    dryness: { src: "/images/products/moisturiser-2.png", alt: "A scoop of light gel cream on a wet glass dish", position: "50% 45%" },
    pigmentation: { src: "/images/products/serum-1.png", alt: "An amber serum dropper bottle on a wooden block by a window", position: "50% 50%" },
    "sun-care": { src: "/images/products/sunscreen-1.png", alt: "A white sunscreen bottle standing on sand under a blue sky", position: "78% 30%" },
    "hair-body": { src: "/images/products/body-1.png", alt: "A white pump bottle of body lotion on a marble counter", position: "35% 50%" },
  } as Record<string, ArtSlotConfig>,
} satisfies Record<string, ArtSlotConfig | Record<string, ArtSlotConfig>>;
