import { Megaphone, Sparkles, Star, Store, Truck, Users, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";

/**
 * Sections the vendor app lists as "coming later" (not connected to live store data). The web shows the same honest card
 * instead of sample figures. Returns and batches/expiry already work in the portal, so they are not listed here.
 */
export interface LaterItem {
  slug: string;
  title: string;
  heading: string;
  body: string;
  icon: ComponentType<LucideProps>;
  /** An existing page that covers part of this, if any. */
  alt?: { href: string; label: string };
}

export const LATER_ITEMS: readonly LaterItem[] = [
  { slug: "reviews", title: "Reviews", heading: "Reviews are not shown yet", body: "Customer reviews of your products will appear here once GlowVai connects them to your store.", icon: Star },
  {
    slug: "recommended-skus",
    title: "Recommended products",
    heading: "Recommendations are not shown yet",
    body: "Fast-moving products suggested for your store will appear here once GlowVai connects demand data. Nothing is guessed in the meantime.",
    icon: Sparkles,
    alt: { href: "/vendor/product-requests", label: "Request a product" },
  },
  {
    slug: "procurement",
    title: "Procurement",
    heading: "Procurement is not available yet",
    body: "Supplier purchase orders are not connected to your store. For restocking questions, contact GlowVai support.",
    icon: Truck,
    alt: { href: "/vendor/support", label: "Contact support" },
  },
  { slug: "promotions", title: "Promotions", heading: "Promotions are not available yet", body: "Offers and campaigns for your products will be managed here once GlowVai opens them to stores.", icon: Megaphone },
  {
    slug: "multi-store",
    title: "Multiple stores",
    heading: "Multiple stores are not available yet",
    body: "Each account manages one store for now. To add another store, contact GlowVai support.",
    icon: Store,
    alt: { href: "/vendor/support", label: "Contact support" },
  },
  { slug: "team", title: "Team", heading: "Team access is not available yet", body: "Adding staff with their own sign-in is not available yet. Everyone shares this account for now, so keep the password private.", icon: Users },
];
