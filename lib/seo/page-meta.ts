import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-url";

/** Title, description, canonical address and share picture of one website page. */
export function pageMeta(path: string, title: string, description: string): Metadata {
  const images = [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Glowvai: a woman's face in profile, painted in ink and blue watercolour" }];
  return { title, description, alternates: { canonical: `${SITE_URL}${path}` }, openGraph: { title: `${title} | Glowvai`, description, url: `${SITE_URL}${path}`, images }, twitter: { card: "summary_large_image", title: `${title} | Glowvai`, description, images: ["/opengraph-image"] } };
}
