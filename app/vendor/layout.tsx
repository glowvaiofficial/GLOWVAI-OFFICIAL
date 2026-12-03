import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/components/vendor-web/vendor.css";
import { PwaRegister } from "@/components/vendor-web/PwaRegister";

// The store pages are for signed-in vendors only: keep them out of search results.
export const metadata: Metadata = {
  title: "GlowVai store",
  robots: { index: false, follow: false },
  manifest: "/vendor/manifest.webmanifest",
  appleWebApp: { capable: true, title: "GlowVai Store", statusBarStyle: "default" },
};

// Same Roboto stack as the shop (--gv-font in glowvai-app/glowvai.css, face loaded in app/layout.tsx).
const VENDOR_FONT = "var(--font-roboto), Roboto, system-ui, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

export default function VendorLayout({ children }: { children: ReactNode }) {
  return (
    <div className="vendor-web min-h-screen" style={{ fontFamily: VENDOR_FONT }}>
      <PwaRegister />
      {children}
    </div>
  );
}
