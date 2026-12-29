import { SITE_URL } from "@/lib/site-url";

export const BRAND_NAME = "GLOW VAI";

export const siteConfig = {
  name: BRAND_NAME,
  legalName: "GLOW VAI Technologies Pvt. Ltd.",
  description: "A free skin scan in the GlowVai app, and a simple routine from our shop.",
  url: SITE_URL,
  ogImage: `${SITE_URL}/opengraph-image`,
  // The only place for the public contact details. Every page, form and email template reads these.
  supportEmail: "support@glowvai.in",
  foundersEmail: "founders@glowvai.in",
  phone: "+91 8977855998",
  city: "Vijayawada, Andhra Pradesh, India",
  // The dark store's own phone for the order tracking "Call store" button. Empty until the owner supplies it: no button is shown.
  storePhone: "",
  address: "A8 FF6, Vambay Colony, near GNR Towers, Ajith Singh Nagar, Vijayawada, Andhra Pradesh 520015",
  deliveryEstimateMinutes: 30,
  defaultCity: "Vijayawada",
  LEGAL_APPROVED: true, // Set to true when privacy & terms text is final
  // Real ratings and customer counts go here ONLY when verified before launch.
  // If empty, components hide them automatically.
  rating: "", // e.g. "4.95 / 5" when verified
  customerCount: "", // e.g. "18,000+ happy customers" when verified
  // TODO: Founders to fill manufacturing and compliance details before launch (required for cosmetic sales in India)
  compliance: {
    manufacturerName: "", // e.g. "GLOW VAI Laboratories Pvt. Ltd."
    licenceNumber: "", // e.g. "COS-AP-2024-8891"
  },
  socials: {
    instagram: "https://www.instagram.com/glowvai",
    twitter: "https://x.com/Glowvai",
    youtube: "",
    linkedin: "https://www.linkedin.com/company/glowvai/",
  },
};

const phoneDigits = siteConfig.phone.replace(/\D/g, "");
export const phoneHref = `tel:+${phoneDigits}`;
/** A WhatsApp chat with Glowvai, with the first message already written. */
export const whatsappHref = (message?: string) => `https://wa.me/${phoneDigits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
