import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BRAND_NAME } from "@/config/site";
import { APP_CTA_LABEL, GET_APP_HREF } from "@/config/app";
import { RETURN_WINDOW_DAYS } from "@/lib/shop/settings/rules";
import { SITE_URL } from "@/lib/site-url";
import { loadSharedProduct } from "@/lib/shop/productSharePage";
import { buildProductShareMetadata, priceLabel } from "@/lib/shop/productShareMeta";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  // A product from the shop (Firestore) is described by its own first picture, name and price: this is the link that
  // WhatsApp, iMessage and social previews read when the product is shared.
  // The website does not sell, so these pages are for people with the link, not for search.
  const robots = { index: false, follow: true };
  const shared = await loadSharedProduct(slug);
  if (shared) {
    const meta = buildProductShareMetadata(shared, { siteUrl: SITE_URL, brandName: BRAND_NAME, logoPath: "/brand/icon-512.png" });
    return {
      robots,
      title: meta.title,
      description: meta.description,
      alternates: { canonical: meta.canonical },
      openGraph: meta.openGraph,
      twitter: meta.twitter,
    };
  }
  return { robots };
}

// The page behind a shared product link: its picture, name and price, and the way into the app. Nothing is sold here.
export default async function SharedProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const shared = await loadSharedProduct(slug);
  if (!shared) notFound();
  const { name, picture, brand, description } = shared;
  const price = priceLabel(shared.price);

  return (
    <section aria-labelledby="product-title" className="a-sec-tight">
      <div className="gv-page a-pair">
        <div className="a-shelf">
          {/* Shop pictures are stored outside the site, so they are shown as plain images. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture && <img src={picture} alt={name} />}
        </div>
        <div className="a-stack">
          {brand && <p className="a-grey">{brand}</p>}
          <h1 id="product-title" className="a-h2">{name}</h1>
          {price && <p className="a-h3">{price}</p>}
          {description && <p className="a-text">{description}</p>}
          <p>Refund period: <strong>{RETURN_WINDOW_DAYS} days</strong> from delivery. <Link href="/refund-program" className="a-link">How it works</Link></p>
          <Link href={GET_APP_HREF} data-track="get_app_click" data-track-location="shared_product" className="a-btn">{APP_CTA_LABEL}</Link>
        </div>
      </div>
    </section>
  );
}
