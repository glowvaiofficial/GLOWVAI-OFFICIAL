import { Metadata } from "next";
import { siteConfig } from "@/config/site";
import { SITE_URL } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "Free Face Scan & Skin Check",
  description: "Free 30-second skin check. Scores are estimated for the group you choose, not measured from your photo, with a daily routine.",
  alternates: {
    canonical: `${SITE_URL}/face-analysis`,
  },
  openGraph: {
    title: "Free Face Scan & Skin Check | GLOW VAI",
    description: "Free 30-second skin check. Scores are estimated for the group you choose, not measured from your photo, with a daily routine.",
    url: `${SITE_URL}/face-analysis`,
    images: [{ url: `${SITE_URL}/opengraph-image`, width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Free Face Scan & Skin Check | GLOW VAI",
    description: "Free 30-second skin check. Scores are estimated for the group you choose, not measured from your photo, with a daily routine.",
    images: [`${SITE_URL}/opengraph-image`],
  },
};

export default function FaceAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
