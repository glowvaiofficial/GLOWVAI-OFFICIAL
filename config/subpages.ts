// Content for the footer sub-pages. Facts here are only what the business has stated or what the site does.
export type SubSection = { title: string; items: string[] };
export type SubPageData = {
  slug: string;
  title: string;
  eyebrow: string;
  intro: string;
  sections: SubSection[];
  apply?: { label: string; emailKey: "careers" | "partners" | "support" | "returns" | "privacy" | "contact"; subject: string };
};

export const careerAreas: SubPageData[] = [
  {
    slug: "marketing-sales-revenue",
    eyebrow: "Careers",
    title: "Marketing, sales and revenue",
    intro: "Grow Glowvai in Andhra Pradesh and turn interest into orders.",
    sections: [
      { title: "What you would do", items: ["Plan and run campaigns for the free skin scan in our app.", "Work with partner stores, campus ambassadors and auto partners.", "Track sales and revenue and report what is working."] },
      { title: "What we look for", items: ["Clear writing in English, Telugu or both.", "Comfort talking to customers and shop owners.", "Curiosity about numbers."] },
    ],
    apply: { label: "Apply for marketing and sales", emailKey: "careers", subject: "Marketing, sales and revenue" },
  },
  {
    slug: "operations-delivery",
    eyebrow: "Careers",
    title: "Operations and delivery",
    intro: "Keep orders moving from partner store to door.",
    sections: [
      { title: "What you would do", items: ["Coordinate packing at partner stores.", "Manage riders and delivery times.", "Fix stock and delay problems the same day."] },
      { title: "What we look for", items: ["Calm under pressure.", "Good knowledge of Vijayawada or Visakhapatnam roads.", "Honest reporting."] },
    ],
    apply: { label: "Apply for operations", emailKey: "careers", subject: "Operations and delivery" },
  },
  {
    slug: "engineering-product",
    eyebrow: "Careers",
    title: "Engineering and product",
    intro: "Build the skin scan app, the shop and the order system.",
    sections: [
      { title: "What you would do", items: ["Work on the Next.js website and its forms.", "Improve the skin scan app and its results screen.", "Keep the site fast, accessible and secure."] },
      { title: "What we look for", items: ["TypeScript and React experience.", "Care for accessibility and privacy.", "Willingness to ship small and often."] },
    ],
    apply: { label: "Apply for engineering", emailKey: "careers", subject: "Engineering and product" },
  },
  {
    slug: "customer-care",
    eyebrow: "Careers",
    title: "Customer care",
    intro: "Be the friendly voice customers meet first.",
    sections: [
      { title: "What you would do", items: ["Answer WhatsApp and email questions.", "Help with orders, returns and scan results.", "Pass problems to the right team."] },
      { title: "What we look for", items: ["Patience and clear replies.", "English and Telugu.", "Basic skincare interest."] },
    ],
    apply: { label: "Apply for customer care", emailKey: "careers", subject: "Customer care" },
  },
];

export const helpTopics: SubPageData[] = [
  {
    slug: "orders",
    eyebrow: "Help center",
    title: "Orders and cancellations",
    intro: "How to place, change or cancel an order.",
    sections: [
      { title: "Placing an order", items: ["Add items to your bag in the Glowvai app, choose your address and place the order.", "The order page in the app shows each step until delivery."] },
      { title: "Changing or cancelling", items: ["Open the order in the app and choose cancel. This works until the store has packed it.", "After that, contact support with your order number."] },
      { title: "Something wrong with your order", items: ["Missing or damaged items: write to support with a photo.", "Late order: see how delivery works on the delivery page."] },
    ],
    apply: { label: "Email order support", emailKey: "support", subject: "Order help" },
  },
  {
    slug: "payments",
    eyebrow: "Help center",
    title: "Payments",
    intro: "How you pay for an order.",
    sections: [
      { title: "Ways to pay", items: ["Checkout in the app shows the ways you can pay for that order: online, or cash on delivery."] },
      { title: "Prices", items: ["Prices are at MRP or lower. You always see the MRP next to our price."] },
      { title: "Payment problems", items: ["Money taken but no confirmation: write to support with the time and amount."] },
    ],
    apply: { label: "Email payment support", emailKey: "support", subject: "Payment help" },
  },
  {
    slug: "face-scan",
    eyebrow: "Help center",
    title: "App skin scan help",
    intro: "The skin scan is in the Glowvai app. Get a good result.",
    sections: [
      { title: "Before you scan", items: ["Face a window for even light.", "Remove glasses.", "Keep hair off your face."] },
      { title: "Your photo", items: ["Your scan is analysed on your phone. Nothing leaves it unless you choose to save a scan.", "Delete your data anytime by writing to support@glowvai.in."] },
      { title: "If the scan will not start", items: ["Allow camera access for the Glowvai app in your phone settings.", "Close other apps that use the camera and try again."] },
    ],
    apply: { label: "Email us about the scan", emailKey: "contact", subject: "Face scan help" },
  },
];

export const partnerKinds: SubPageData[] = [
  {
    slug: "stores",
    eyebrow: "Partners",
    title: "Partner stores",
    intro: "Pack and hand over orders close to customers.",
    sections: [
      { title: "What you do", items: ["Keep genuine stock.", "Pack orders quickly when a rider arrives.", "Tell us when an item runs out."] },
      { title: "What we look for", items: ["A shop in or near Vijayawada.", "Valid purchase invoices.", "Clean, safe storage."] },
    ],
    apply: { label: "Apply as a partner store", emailKey: "partners", subject: "Partner store" },
  },
  {
    slug: "brands",
    eyebrow: "Partners",
    title: "Brands and suppliers",
    intro: "Want your skincare stocked on Glowvai?",
    sections: [
      { title: "What to send", items: ["Your catalogue with MRP.", "Batch and expiry details.", "Proof you may sell the products."] },
      { title: "How we decide", items: ["Genuine, labelled stock only.", "Full ingredient lists.", "Fair prices."] },
    ],
    apply: { label: "Send your catalogue", emailKey: "partners", subject: "Brand listing" },
  },
  {
    slug: "rider",
    eyebrow: "Partners",
    title: "Become a rider",
    intro: "Deliver Glowvai orders in your area.",
    sections: [
      { title: "What you do", items: ["Collect orders from partner stores.", "Deliver to the customer quickly and safely.", "Keep the customer informed."] },
      { title: "What to send", items: ["Your name, phone number and area.", "Vehicle type and licence details."] },
    ],
    apply: { label: "Apply as a rider", emailKey: "partners", subject: "Rider" },
  },
];
