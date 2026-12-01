import Link from "next/link";
import { focusRing } from "@/components/home/shared";
import { PageHero, pillCta } from "@/components/pages/kit";
import { SELLER_STATEMENT, type SellerEntry } from "@/lib/shop/affiliate/seller";

// "Sell on GlowVai": explains that sellers use the GlowVai Vendor app, and links to the vendor onboarding page only when
// the owner has set VENDOR_APPLY_URL. Otherwise it says applications open soon and shows no link.
export function SellOnGlowVai({ entry }: { entry: SellerEntry }) {
  return (
    <PageHero
      id="sell-title"
      eyebrow="Sell on GlowVai"
      title="Bring your brand to GlowVai shoppers"
      intro={SELLER_STATEMENT}
      art={{ src: "/images/home-ai/vendor_store.png", alt: "A GLOW VAI partner store counter" }}
      actions={
        <>
          {entry.open ? (
            <a href={entry.href} target="_blank" rel="noopener noreferrer" className={pillCta}>
              Apply to sell
              <span className="sr-only"> (opens the vendor onboarding page in a new tab)</span>
            </a>
          ) : (
            <p role="status" className="gv-ring-soft rounded-full bg-white px-5 py-3 text-ink-light">{entry.message}</p>
          )}
        </>
      }
    >
      <p className="mt-8 text-sm text-ink-muted">
        Questions about selling? <Link href="/contact" className={`gv-link-inline rounded underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>Contact GlowVai</Link>.
      </p>
    </PageHero>
  );
}
