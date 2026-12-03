import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/components/vendor-web/vendor.css";

// Delivery partner account pages: signed-in riders only, kept out of search results. Same look as the vendor portal.
export const metadata: Metadata = {
  title: "GlowVai Delivery",
  robots: { index: false, follow: false, nocache: true },
};

const FONT = "var(--font-roboto), Roboto, system-ui, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

export default function RiderAccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="vendor-web min-h-screen" style={{ fontFamily: FONT }}>
      {children}
    </div>
  );
}
