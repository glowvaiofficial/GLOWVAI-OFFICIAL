import type { Metadata } from "next";
import "@/app/pages-kit.css";
import { SharedTracking } from "./SharedTracking";

// A tracking link that a customer shared (/shop?track=ID&k=TOKEN comes here). It shows the stage of one order and nothing else.
export const metadata: Metadata = {
  title: "Order tracking",
  description: "The status of a shared GlowVai order.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TrackPage() {
  return <SharedTracking />;
}
