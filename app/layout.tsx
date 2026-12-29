import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, Roboto } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import "./art.css";
import { siteConfig } from "@/config/site";
import { HeaderAndFooterWrapper } from "@/components/layout/HeaderAndFooterWrapper";
import { SITE_URL } from "@/lib/site-url";
import { CookieNotice } from "@/components/consent/CookieNotice";
import { GA4Script } from "@/components/analytics/GA4Script";
import { RouteTracker } from "@/components/analytics/RouteTracker";
import { SpeedInsights } from "@vercel/speed-insights/next";

// The website: Fraunces for headings, DM Sans for everything else (app/art.css). Self-hosted by next/font.
const headingFont = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-fraunces", display: "swap" });
const textFont = DM_Sans({ subsets: ["latin"], variable: "--font-dm", display: "swap" });
// The shop preview and the store and rider pages keep Roboto; it loads only where it is used.
const brandFont = Roboto({
  subsets: ["latin"],
  variable: "--font-roboto",
  display: "swap",
  preload: false,
});

export const viewport: Viewport = {
  themeColor: "#FAF8F3",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_VERIFICATION;
const yandexVerification = process.env.NEXT_PUBLIC_YANDEX_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Glowvai | Skin scan, 30-minute delivery and refund promise",
    template: "%s | Glowvai",
  },
  description: "A free skin scan in the Glowvai app, skincare that suits you in 30 minutes in Vijayawada, and your money back if a product causes a reaction.",
  authors: [{ name: siteConfig.name, url: SITE_URL }],
  creator: siteConfig.name,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: SITE_URL,
    title: "Glowvai | Skin scan, 30-minute delivery and refund promise",
    description: "A free skin scan in the Glowvai app, skincare that suits you in 30 minutes in Vijayawada, and your money back if a product causes a reaction.",
    siteName: siteConfig.name,
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Glowvai: a woman's face in profile, painted in ink and blue watercolour",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/opengraph-image"],
    creator: "@glowvai",
  },
  robots: {
    index: true,
    follow: true,
  },
  ...(googleVerification || yandexVerification
    ? {
        verification: {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(yandexVerification ? { yandex: yandexVerification } : {}),
        },
      }
    : {}),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-IN" className={`${brandFont.variable} ${headingFont.variable} ${textFont.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </head>
      <body className="min-h-screen text-ink flex flex-col font-sans selection:bg-brand selection:text-white">
        <GA4Script />
        <Suspense fallback={null}>
          <RouteTracker />
        </Suspense>
        <HeaderAndFooterWrapper>
          {children}
        </HeaderAndFooterWrapper>
        <CookieNotice />
        <SpeedInsights />
      </body>
    </html>
  );
}
