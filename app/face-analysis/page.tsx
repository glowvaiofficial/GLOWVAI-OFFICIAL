import React from "react";
import { FaceAnalysisClient } from "./FaceAnalysisClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildWebPageSchema } from "@/lib/seo/schema";
import { SITE_URL } from "@/lib/site-url";

export const metadata = {
  title: "Free Face Scan & Skin Check",
  description: "Take a photo in your browser and get a free skin report. Scores are estimated for the group you choose, not measured from your photo.",
  alternates: {
    canonical: `${SITE_URL}/face-analysis`,
  },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Free Face Scan & Skin Check | GLOW VAI",
    description: "30-second skin check with estimated hydration, texture, tone and clarity scores.",
    url: `${SITE_URL}/face-analysis`,
    siteName: "GLOW VAI",
    type: "website",
  },
};

export default function FaceAnalysisPage() {
  const pageSchema = {
    "@context": "https://schema.org",
    "@graph": [
      buildWebPageSchema(
        "/face-analysis",
        "GLOW VAI | Free Face Scan & Skin Report",
        "A free 30-second skin check with a plain-language report of estimated scores."
      ),
    ],
  };

  return (
    <>
      <JsonLd data={pageSchema} />
      <FaceAnalysisClient />
    </>
  );
}
