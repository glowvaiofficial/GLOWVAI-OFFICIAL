import type { Metadata } from "next";
import { Section } from "@/components/home/shared";
import { PageHero } from "@/components/pages/kit";
import { AffiliateDashboard } from "@/components/affiliate/AffiliateDashboard";

export const metadata: Metadata = {
  title: "Affiliate dashboard",
  description: "Your GlowVai affiliate link, clicks and attributed orders.",
  robots: { index: false, follow: false },
};

export default function AffiliateDashboardPage() {
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="dash-title"
        size="sm"
        eyebrow="Affiliate dashboard"
        title="Your affiliate account"
        crumbs={[{ label: "Home", href: "/" }, { label: "Affiliate", href: "/affiliate" }, { label: "Dashboard" }]}
      />
      <Section pad="tight">
        <div className="max-w-[880px]">
          <AffiliateDashboard />
        </div>
      </Section>
    </div>
  );
}
