import { getProductBySlug } from "@/lib/catalog";
import { BRAND_NAME } from "./site";

/**
 * "Your routine, looking its best": the melting product window on the home page (components/home/prism).
 * Edit the words, the order, the crops and the colours here.
 *
 * Product names, sizes and links come from the catalogue (config/products.ts), so they always match the shop.
 * The pictures are web-sized copies of the catalogue photographs in public/images/prism (960 px square), because the
 * originals are 1024 px PNGs of about 400 KB each. `w` and `h` are the real pixel size of each file.
 * focus: where the crop keeps its centre in the window, [x, y], 0 = left / top, 1 = right / bottom.
 * No prices or claims here on purpose: only what the catalogue already says.
 */

export const PRISM_COLORS = {
  brand: "#0057FB",
  ink: "#0B1F52",
  paper: "#EAF1FF",
  /** the pale blue stage behind every photograph, also what the shader tints toward */
  stage: "#DCE8FF",
} as const;

export const PRISM_COPY = {
  eyebrow: "The shelf",
  title: "Your routine, looking its best.",
  lede: "Six GLOW VAI essentials, shown as they sit on the shelf. Tap any one for the full details.",
  shopAll: { label: "Shop all", href: "/shop" },
  wideAlt: "A GLOW VAI serum bottle resting on a lit stone with white lotus flowers on dark blue water",
  wideLine: "From cleanser to sun care, everything in one place.",
} as const;

/** the catalogue products shown, in the order they melt into each other */
const SHELF: { slug: string; focus: [number, number] }[] = [
  { slug: "velvet-cloud-cica-cleanser", focus: [0.55, 0.42] },
  { slug: "clarity-pop-niacinamide-serum", focus: [0.46, 0.6] },
  { slug: "dew-barrier-daily-hydrator", focus: [0.62, 0.34] },
  { slug: "sun-shield-invisible-fluid-spf50", focus: [0.52, 0.55] },
  { slug: "petal-plump-peptide-lip-butter", focus: [0.62, 0.45] },
  { slug: "velvet-smooth-body-lotion-aha", focus: [0.3, 0.45] },
];

export interface PrismItem {
  slug: string;
  href: string;
  name: string;
  brand: string;
  size: string;
  src: string;
  w: number;
  h: number;
  alt: string;
  focus: [number, number];
}

export function getPrismItems(): PrismItem[] {
  const out: PrismItem[] = [];
  for (const s of SHELF) {
    const p = getProductBySlug(s.slug);
    const file = p?.images?.[0]?.split("/").pop()?.replace(/\.\w+$/, "");
    if (!p || !file) continue;
    out.push({
      slug: p.slug,
      href: `/product/${p.slug}`,
      name: p.name,
      brand: p.brand || BRAND_NAME,
      size: p.size,
      src: `/images/prism/${file}.webp`,
      w: 960,
      h: 960,
      alt: `${p.name}, ${p.size}`,
      focus: s.focus,
    });
  }
  return out;
}

export const PRISM_WIDE = { src: "/images/prism/wide-lotus-serum.webp", w: 1600, h: 901, focus: [0.62, 0.5] as [number, number] };
