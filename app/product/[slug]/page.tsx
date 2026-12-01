import React from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Section, SectionTitle, focusRing, chipClass } from "@/components/home/shared";
import { Crumbs, StepNode, pillGhost, pillCta } from "@/components/pages/kit";
import { ProductStickyBar } from "@/components/product/ProductStickyBar";
import { ProductBuyBox } from "@/components/product/ProductBuyBox";
import { getProducts, getProductBySlug, getRelatedProducts, computeDiscountPercent } from "@/lib/catalog";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { BRAND_NAME, siteConfig } from "@/config/site";
import { CheckCircle2, ScanLine } from "lucide-react";

import { SITE_URL, getAbsoluteUrl } from "@/lib/site-url";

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
  const shared = await loadSharedProduct(slug);
  if (shared) {
    const meta = buildProductShareMetadata(shared, { siteUrl: SITE_URL, brandName: BRAND_NAME, logoPath: "/brand/icon-512.png" });
    return {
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

import { buildProductSchema, buildBreadcrumbSchema } from "@/lib/seo/schema";
import { JsonLd } from "@/components/seo/JsonLd";
import { loadSharedProduct } from "@/lib/shop/productSharePage";
import { buildProductShareMetadata, priceLabel } from "@/lib/shop/productShareMeta";

// A shop product that is not in the static catalogue: its picture, name and price, with a way into the shop.
function SharedProductPage({ product }: { product: NonNullable<Awaited<ReturnType<typeof loadSharedProduct>>> }) {
  const price = priceLabel(product.price);
  return (
    <div className="bg-paper text-ink">
      <Section pad="tight" labelledBy="product-title" className="gv-pg-halo">
        <Crumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: product.name }]} />
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="gv-ring relative aspect-[4/5] w-full overflow-hidden rounded-[32px] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
              {product.picture && (
                // Shop pictures are stored outside the site, so they are shown as plain images.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.picture} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
              )}
            </div>
          </div>
          <div className="gv-pg-card gv-ring-soft space-y-5 p-6 sm:p-8 lg:col-span-5">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">{product.brand}</p>
            <h1 id="product-title" className="font-display text-[clamp(1.75rem,1.4rem+1.5vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.02em]">{product.name}</h1>
            {price && <p className="font-display text-3xl font-semibold">{price}</p>}
            {product.description && <p className="text-[17px] leading-relaxed text-ink-muted">{product.description}</p>}
            <Link href={`/shop?product=${encodeURIComponent(product.id)}`} className={`${pillCta} w-full`}>
              Open in the GlowVai shop
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = getProductBySlug(slug);

  if (!product) {
    const shared = await loadSharedProduct(slug);
    if (!shared) notFound();
    return <SharedProductPage product={shared} />;
  }

  const related = getRelatedProducts(product.slug, 3);
  const discount = computeDiscountPercent(product.price, product.mrp);

  const breadcrumbs = [
    { name: "Home", urlPath: "/" },
    { name: "Shop", urlPath: "/shop" },
    { name: product.name },
  ];

  const productGraph = {
    "@context": "https://schema.org",
    "@graph": [
      buildProductSchema(product, []),
      buildBreadcrumbSchema(breadcrumbs, `/product/${product.slug}`),
    ],
  };

  return (
    <div className="bg-paper text-ink">
      <JsonLd data={productGraph} />

      <Section pad="tight" labelledBy="product-title" className="gv-pg-halo !pb-10 sm:!pb-14">
        <Crumbs items={[{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }, { label: product.name }]} />

        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-12">
          {/* Gallery: the picture in a glow ring frame, the other views as round lenses */}
          <div className="space-y-5 lg:col-span-7">
            <div className="gv-ring relative aspect-[4/5] w-full overflow-hidden rounded-[32px] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
              <Image
                src={getAssetPath(product.images[0] || "/images/hero/product.webp")}
                alt={product.name}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 60vw"
                className="object-cover"
              />
              {discount > 0 && (
                <span className="gv-ring-soft absolute left-4 top-4 rounded-full bg-white px-3.5 py-1.5 font-mono text-xs font-medium uppercase tracking-[0.1em] text-brand">
                  {discount}% off
                </span>
              )}
            </div>
            {product.images.length > 1 && (
              <ul className="flex flex-wrap gap-4 px-1">
                {product.images.map((img, idx) => (
                  <li key={idx} className="gv-ring-soft relative h-20 w-20 overflow-hidden rounded-full bg-white sm:h-24 sm:w-24">
                    <Image src={getAssetPath(img)} alt={`${product.name}, view ${idx + 1}`} fill sizes="96px" className="object-cover" />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Buy box */}
          <div className="space-y-5 lg:sticky lg:top-[96px] lg:col-span-5">
            <ProductBuyBox product={product} />
            <div className="gv-pg-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-lg font-semibold">Not sure this suits you?</p>
                <p className="text-[15px] text-ink-muted">A 30-second face scan checks your hydration and barrier scores.</p>
              </div>
              <Link href="/face-analysis" className={`${pillGhost} min-h-[48px] shrink-0 px-5 font-semibold`}>
                <ScanLine className="h-5 w-5 text-brand" aria-hidden="true" />
                Scan my face
              </Link>
            </div>
          </div>
        </div>
      </Section>

      {/* Details */}
      <Section tone="deep" pad="tight" labelledBy="details-title">
        <SectionTitle id="details-title">Formula and details</SectionTitle>
        <div className="mt-10 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-5">
            <div>
              <h3 className="font-display text-xl font-semibold">About this product</h3>
              <p className="mt-2 text-[17px] leading-relaxed text-ink-muted">{product.description}</p>
            </div>
            <div>
              <h3 className="font-display text-xl font-semibold">Key actives</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {product.keyIngredients.map((ing) => (
                  <li key={ing} className={`${chipClass} gv-ring-soft min-h-[36px] bg-white px-4 text-[15px]`}>
                    {ing}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-display text-xl font-semibold">How to use</h3>
              <ol className="mt-4 space-y-4 text-ink-muted">
                {product.howToUse.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-3">
                    <StepNode>{String(idx + 1).padStart(2, "0")}</StepNode>
                    <span className="pt-1.5">{step}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-5 inline-flex items-start gap-2 text-[15px] text-ink">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                <span>{product.cautions}</span>
              </p>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-7">
            <div className="gv-pg-card p-6 sm:p-8">
              <h3 className="font-display text-xl font-semibold">Full ingredient list (INCI)</h3>
              <p className="mt-3 font-mono text-[13px] leading-relaxed text-ink-muted">{product.ingredients}</p>
            </div>
            <div className="gv-pg-card p-6 sm:p-8">
              <h3 className="font-display text-xl font-semibold">Product information</h3>
              <dl className="mt-4 border-t border-brand/15">
                {[
                  ["Net quantity", product.size],
                  ["Shelf life", product.shelfLife],
                  ["Country of origin", product.countryOfOrigin],
                  ["Marketer", `${product.marketerName}, ${product.marketerAddress}`],
                ].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-1 gap-x-6 border-b border-ink/10 sm:grid-cols-[180px_1fr]">
                    <dt className="py-3 text-[15px] font-semibold">{k}</dt>
                    <dd className="py-3 text-[15px] text-ink-muted">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </Section>

      {related.length > 0 && (
        <Section pad="tight" labelledBy="related-title" className="gv-clear-sticky-cta">
          <SectionTitle id="related-title">Pairs well with</SectionTitle>
          <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-3">
            {related.map((rel) => (
              <li key={rel.id} className="gv-pg-card gv-lift flex flex-col p-3">
                <Link href={`/product/${rel.slug}`} className={`group block rounded-[22px] ${focusRing}`}>
                  <div className="relative aspect-square overflow-hidden rounded-[22px] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
                    <Image src={getAssetPath(rel.images[0] || "/images/hero/product.webp")} alt={rel.name} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                  </div>
                  <h3 className="mt-4 px-2 font-display text-lg font-semibold leading-snug underline-offset-4 group-hover:underline">{rel.name}</h3>
                </Link>
                <p className="mt-1 px-2 font-semibold">{formatPrice(rel.price)}</p>
                <Link href={`/product/${rel.slug}`} className={`${pillGhost} mx-2 mb-2 mt-3 min-h-[44px] font-semibold`}>
                  View product
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <ProductStickyBar product={product} />
    </div>
  );
}
