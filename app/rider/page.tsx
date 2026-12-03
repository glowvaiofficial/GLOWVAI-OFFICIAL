import type { Metadata, Viewport } from "next";
import { RiderApp } from "./RiderApp";

// Delivery partners only. Not for search engines, and nothing on the page is cached. Installable: /rider/manifest.webmanifest.
export const metadata: Metadata = {
  title: "GlowVai Delivery",
  robots: { index: false, follow: false, nocache: true },
  manifest: "/rider/manifest.webmanifest",
  appleWebApp: { capable: true, title: "GlowVai Delivery", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#0057FB", width: "device-width", initialScale: 1 };

export default function RiderPage() {
  return <RiderApp />;
}
