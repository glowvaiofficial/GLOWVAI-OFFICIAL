import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Section } from "@/components/home/shared";
import { Crumbs, pillCta } from "@/components/pages/kit";
import { getProducts, getProductBySlug } from "@/lib/catalog";
import { getAssetPath } from "@/lib/utils";
import { BRAND_NAME } from "@/config/site";
import { GET_APP_HREF } from "@/config/app";
import { SITE_URL, getAbsoluteUrl } from "@/lib/site-url";
import { loadSharedProduct } from "@/lib/shop/productSharePage";
import { buildProductShareMetadata, priceLabel } from "@/lib/shop/productShareMeta";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const products = getProducts();
  return products.map((p) => ({ slug: p.slug }));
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
  const product = getProductBySlug(slug);
  if (!product) return {};

  const titleClean = (product.seo.title || product.name).replace(/\s*\|\s*GLOW VAI/gi, "");
  const canonicalUrl = getAbsoluteUrl(`/product/${product.slug}`);
  const ogImageUrl = product.images[0] ? getAbsoluteUrl(product.images[0]) : `${SITE_URL}/opengraph-image`;

  return {
    robots,
    title: titleClean,
    description: product.seo.description || product.description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      title: `${titleClean} | ${BRAND_NAME}`,
      description: product.seo.description || product.description,
      url: canonicalUrl,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: product.name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${titleClean} | ${BRAND_NAME}`,
      description: product.seo.description || product.description,
      images: [ogImageUrl],
    },
  };
}

// The page behind a shared product link: its picture, name and price, and the way into the app. Nothing is sold here.
export default async function SharedProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const shared = await loadSharedProduct(slug);
  const own = shared ? null : getProductBySlug(slug);
  if (!shared && !own) notFound();
  const name = shared?.name ?? own!.name;
  const picture = shared ? shared.picture : getAssetPath(own!.images[0] || "/images/hero/product.webp");
  const price = priceLabel(shared?.price ?? own!.price);
  const description = shared?.description ?? own!.description;

  return (
    <div className="bg-paper text-ink">
      <Section pad="tight" labelledBy="product-title" className="gv-pg-halo">
        <Crumbs items={[{ label: "Home", href: "/" }, { label: name }]} />
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="gv-ring relative aspect-square w-full overflow-hidden rounded-[28px] bg-white">
              {/* Shop pictures are stored outside the site, so they are shown as plain images. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {picture && <img src={picture} alt={name} className="absolute inset-0 h-full w-full object-contain" />}
            </div>
          </div>
          <div className="gv-pg-card gv-ring-soft space-y-5 p-6 sm:p-8 lg:col-span-5">
            {shared?.brand && <p className="text-sm font-medium text-ink-muted">{shared.brand}</p>}
            <h1 id="product-title" className="font-display text-[clamp(1.75rem,1.4rem+1.5vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.02em]">{name}</h1>
            {price && <p className="font-display text-3xl font-semibold">{price}</p>}
            {description && <p className="text-[17px] leading-relaxed text-ink-muted">{description}</p>}
            <Link href={GET_APP_HREF} data-track="get_app_click" data-track-location="shared_product" className={`${pillCta} w-full`}>
              Get it in the app
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
}
