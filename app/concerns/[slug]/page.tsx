import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowRight, ScanLine } from "lucide-react";
import { SITE_URL } from "@/lib/site-url";
import { Section, focusRing, pillCta } from "@/components/home/shared";
import { PageHero, ScanBand, SectionHead, textLink } from "@/components/pages/PageKit";
import { ConcernProducts } from "@/components/concerns/ConcernProducts";
import { concernPages, concernBySlug } from "@/config/concerns";
import { filterProducts } from "@/lib/catalog";
import { MEDICAL_NOTE } from "@/config/privacy-copy";

export const dynamicParams = false;

export function generateStaticParams() {
  return concernPages.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = concernBySlug(slug);
  if (!c) return {};
  const title = `${c.name} Skincare`;
  return {
    title,
    description: c.intro,
    alternates: { canonical: `${SITE_URL}/concerns/${c.slug}` },
    openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }], title: `${title} | GLOW VAI`, description: c.intro, url: `${SITE_URL}/concerns/${c.slug}` },
  };
}

export default async function ConcernLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = concernBySlug(slug);
  if (!c) notFound();
  const products = filterProducts({ concern: c.key });
  const link = `gv-link-inline underline underline-offset-4 rounded ${focusRing}`;

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="concern-title"
        n="01"
        label={`Shop by concern · ${c.name}`}
        title={c.title}
        intro={c.intro}
        crumbs={[{ label: "Shop", href: "/shop" }, { label: "Concerns", href: "/concerns" }, { label: c.name }]}
        actions={
          <>
            <a href="#products" className={pillCta}>
              <span>See {products.length} product{products.length === 1 ? "" : "s"}</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </a>
            <Link href="/face-analysis" className={textLink}>
              <ScanLine className="h-4 w-4" aria-hidden="true" />
              Not sure? See the app's skin scan
            </Link>
          </>
        }
        aside={
          <div className="gv-scanring mx-auto max-w-[420px] rounded-full" data-always="">
            <div className="relative aspect-square w-full overflow-hidden rounded-full gv-ring">
              <Image src={c.image} alt={c.imageAlt} fill priority sizes="(max-width: 1024px) 80vw, 420px" className="object-cover" />
            </div>
          </div>
        }
      />
      <Section pad="tight" className="!pt-0 !pb-0 sm:!pt-0 sm:!pb-0 lg:!pt-0 lg:!pb-0">
        {/* Concern switcher: the shop filter as links */}
        <nav aria-label="Shop by concern" className="flex flex-wrap gap-2">
          {concernPages.map((x) => (
            <Link
              key={x.slug}
              href={`/concerns/${x.slug}`}
              aria-current={x.slug === c.slug ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full px-5 text-[15px] font-medium transition-colors ${focusRing} ${
                x.slug === c.slug ? "bg-brand text-white" : "bg-white text-ink gv-ring-soft hover:text-brand"
              }`}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      </Section>

      {/* Signs and ingredients */}
      <Section tone="deep" pad="tight" labelledBy="signs-title">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-10">
          <div className="lg:col-span-5">
            <SectionHead n="02" label="Signs" id="signs-title" title="You might notice" className="mb-6" />
            <ul className="gv-card gv-reveal divide-y divide-ink/10 px-6">
              {c.signs.map((s) => (
                <li key={s} className="py-4 text-lg">{s}</li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-7">
            <SectionHead n="03" label="Ingredients" id="look-title" title="What to look for" className="mb-6" />
            <ul className="gv-card gv-reveal divide-y divide-ink/10 px-6">
              {c.look.map((l) => (
                <li key={l.name} className="grid grid-cols-1 gap-x-6 gap-y-1 py-4 sm:grid-cols-[200px_1fr]">
                  <span className="font-display font-bold text-lg">{l.name}</span>
                  <span className="text-ink-muted">{l.why}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* Products */}
      <Section id="products" pad="tight" labelledBy="products-title" className="scroll-mt-0">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
          <SectionHead n="04" label="Products" id="products-title" title={`Products for ${c.name.toLowerCase()}`} className="mb-0" />
          <Link href={`/shop?concern=${c.key}`} className={textLink}>
            Filter in the shop <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
        <ConcernProducts products={products} />
      </Section>

      {/* Routine and avoid */}
      <Section tone="deep" pad="tight" labelledBy="routine-title">
        <SectionHead n="05" label="Routine" id="routine-title" title="A simple routine" className="mb-0" />
        <ol className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8">
          {c.routine.map((r, i) => (
            <li key={r.step} className="gv-card gv-reveal p-6">
              <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white font-mono text-xs font-medium text-brand gv-ring-soft">0{i + 1}</span>
              <h3 className="mt-4 font-display font-bold text-2xl">{r.step}</h3>
              <p className="mt-1 text-ink-muted">{r.tip}</p>
            </li>
          ))}
        </ol>
        <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-6 border-t border-ink/20 pt-8">
          <h2 className="lg:col-span-4 font-display font-bold text-2xl">Try to avoid</h2>
          <ul className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {c.avoid.map((a) => (
              <li key={a} className="rounded-full bg-white px-5 py-3 gv-ring-soft">{a}</li>
            ))}
          </ul>
        </div>
        <p className="mt-8 text-[14px] text-ink-muted">{MEDICAL_NOTE} See a dermatologist if a problem is painful, spreading or not improving.</p>
      </Section>
      <ScanBand id="concern-scan" />
    </div>
  );
}
