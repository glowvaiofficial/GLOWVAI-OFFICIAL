export interface NavItem {
  title: string;
  href: string;
  badge?: string;
}

export const navLinks: NavItem[] = [
  { title: "How it works", href: "/how-it-works" },
  { title: "Refund program", href: "/refund-program" },
  { title: "Partners", href: "/partners" },
  { title: "Investors", href: "/investors" },
  { title: "About", href: "/about" },
  { title: "Contact", href: "/contact" },
];

export const footerLinks = {
  explore: [{ title: "Home", href: "/" }, ...navLinks],
  help: [
    { title: "Help center", href: "/help" },
    { title: "Orders and cancellations", href: "/help/orders" },
    { title: "Payments", href: "/help/payments" },
    { title: "App skin scan help", href: "/help/face-scan" },
    { title: "Contact us", href: "/contact" },
  ],
  policies: [
    { title: "Delivery", href: "/delivery" },
    { title: "Refund and cancellation", href: "/refund-policy" },
    { title: "Delete your account", href: "/delete-account" },
  ],
  legal: [
    { title: "Privacy policy", href: "/privacy" },
    { title: "Terms", href: "/terms" },
    { title: "Grievance redressal", href: "/grievance" },
  ],
};

