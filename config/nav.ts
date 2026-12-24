export interface NavItem {
  title: string;
  href: string;
  badge?: string;
}

// Sections of the landing page.
export const navLinks: NavItem[] = [
  { title: "How it works", href: "/#how-it-works" },
  { title: "The routine", href: "/#products" },
  { title: "Delivery", href: "/#delivery" },
  { title: "Questions", href: "/#faq" },
];

export const footerLinks = {
  help: [
    { title: "Help center", href: "/help" },
    { title: "Orders and cancellations", href: "/help/orders" },
    { title: "Payments", href: "/help/payments" },
    { title: "App skin scan help", href: "/help/face-scan" },
    { title: "Contact us", href: "/contact" },
  ],
  policies: [
    { title: "Delivery", href: "/delivery" },
    { title: "Returns and refunds", href: "/returns" },
    { title: "Delete your account", href: "/delete-account" },
  ],
  legal: [
    { title: "Privacy policy", href: "/privacy" },
    { title: "Terms", href: "/terms" },
    { title: "Grievance redressal", href: "/grievance" },
  ],
};

