// All home page copy lives here. Edit text in this file; no component changes needed.
// Anything in [SQUARE BRACKETS] is a visible placeholder that must be replaced with confirmed content.
// The privacy statement itself lives in config/privacy-copy.ts. FAQ answers live in config/content.ts (faqItems).

export const howSteps = [
  { stamp: "1", title: "Scan", body: "Open the GlowVai app and take one photo in good light.", icon: "scan" },
  { stamp: "2", title: "Result", body: "See visible signs marked on your photo, with estimates.", icon: "layers" },
  { stamp: "3", title: "Shop the routine", body: "Order a simple routine from our range, delivered in about 15 minutes.", icon: "bag" },
] as const;

export const scanTips = [
  { label: "Face a window", icon: "sun" },
  { label: "Remove glasses", icon: "glasses" },
  { label: "Hair off your face", icon: "user" },
] as const;

export const scanMarkers = [
  { title: "Breakouts", body: "Pimples, blackheads and whiteheads.", icon: "droplet" },
  { title: "Other marks", body: "Such as dark spots or redness, shown with low confidence.", icon: "layers" },
  { title: "Skin type", body: "An estimate, when the photo is clear enough.", icon: "sun" },
  { title: "Skin score", body: "Labelled as an estimate, not a medical score.", icon: "heart" },
] as const;

export const scanPrivacyChecks = [
  "Photo analysed on your phone",
  "Saving a scan is optional",
  "Delete your data anytime",
] as const;

export const concernCards = [
  { slug: "acne", title: "Breakouts and pores", line: "Breakouts that won’t take a hint.", icon: "target" },
  { slug: "dullness", title: "Dullness and glow", line: "Skin that looks tired by 3 pm.", icon: "sun" },
  { slug: "dryness", title: "Dehydration", line: "Tight, flaky, thirsty skin.", icon: "droplet" },
  { slug: "pigmentation", title: "Dark spots", line: "Marks that overstayed their welcome.", icon: "dot" },
  { slug: "sun-care", title: "Sun protection", line: "Sunscreen you’ll actually wear.", icon: "sunMedium" },
  { slug: "hair-body", title: "Scalp and body", line: "Elbows, knees, everything below the chin.", icon: "user" },
] as const;

export const routineProducts = [
  {
    step: "Cleanse",
    slug: "velvet-cloud-cica-cleanser",
    name: "Velvet Cloud Cica Cleanser",
    descriptor: "pH 5.5 gentle hydrating facial wash",
    skin: "All skin types",
    actives: ["Cica", "pH 5.5"],
    image: "/images/products/cleanser-1.png",
  },
  {
    step: "Treat",
    slug: "clarity-pop-niacinamide-serum",
    name: "Clarity Pop Niacinamide Serum",
    descriptor: "10% Niacinamide + 1% Zinc PCA pore balancing serum",
    skin: "Oily and acne-prone",
    actives: ["Niacinamide 10%", "Zinc PCA 1%"],
    image: "/images/products/serum-1.png",
  },
  {
    step: "Moisturise",
    slug: "dew-barrier-daily-hydrator",
    name: "Dew Barrier Daily Hydrator",
    descriptor: "Lightweight gel-cream with Hyaluronic Acid and Ceramide NP",
    skin: "Dry and combination",
    actives: ["Hyaluronic Acid", "Ceramide NP", "Centella Asiatica"],
    image: "/images/products/moisturiser-1.png",
  },
  {
    step: "Protect",
    slug: "sun-shield-invisible-fluid-spf50",
    name: "Sun Shield Invisible Fluid SPF 50",
    descriptor: "PA++++ weightless sunscreen with zero white cast",
    skin: "All skin types",
    actives: ["SPF 50", "PA++++"],
    image: "/images/products/sunscreen-1.png",
  },
] as const;

export const brandSourcePlaceholder =
  "";

export const deliverySteps = [
  { title: "Order", body: "Pick your products in the shop.", icon: "bag" },
  { title: "Packed", body: "A partner store near you packs it.", icon: "box" },
  { title: "Rider on the way", body: "Your rider heads to your address.", icon: "bike" },
  { title: "At your door", body: "About 15 minutes in covered areas.", icon: "home" },
] as const;

export const storyParagraphs = [
  "Buying skincare often means guessing in a shop aisle or waiting days for a delivery. Many people spend money on products that do not match their skin.",
  "We asked a simple question: what if your phone could make choosing skincare take 30 seconds, and the right products reached you in 15 minutes?",
  "GLOW VAI began with three founders in Vijayawada, Visakhapatnam and Hyderabad. We are building it in Andhra Pradesh and listening closely to every message we get.",
] as const;

export const storyQuote = "What if the best tool for understanding your skin was already in your pocket?";

export const founders = [
  { name: "Sardar Musthafa", role: "Founder and CEO", bio: "Leads the company, the partner stores and delivery.", photo: "teamAtDesk", position: "object-center" },
  { name: "Nalla Satvik", role: "Co-Founder and Technical Lead", bio: "Builds the website, the face scan and the ordering system.", photo: "workingMoment", position: "object-center" },
  { name: "Rehmit", role: "Co-Founder and Head of Marketing, Sales and Revenue", bio: "Leads marketing, sales and revenue growth.", photo: "productCloseUp", position: "object-top" },
] as const;

export const timeline = [
  { date: "Feb 2025", iso: "2025-02", title: "The first conversation" },
  { date: "Mar 2025", iso: "2025-03", title: "Listening to the beauty industry" },
  { date: "Jan 2026", iso: "2026-01", title: "GLOW VAI V1 goes live" },
  { date: "Sep 2026", iso: "2026-09", title: "Satvik joins as Co-Founder and Technical Lead" },
] as const;

export const promises = [
  { n: "01", title: "Honest picks", body: "We show full ingredient lists and explain what each active does, in plain words." },
  { n: "02", title: "Privacy first", body: "Your scan photo stays on your phone unless you choose to save the scan. You can ask us to delete it at any time." },
  { n: "03", title: "Fair prices", body: "Prices are at MRP or lower. You always see the MRP next to our price." },
  {
    n: "04",
    title: "Clear labels",
    body: "Every product page lists the ingredients, size and price, so you know what you are buying.",
  },
] as const;

export const referralStrip = {
  eyebrow: "Referral program",
  title: "Share GLOW VAI. Get paid.",
  terms:
    "Auto drivers and campus ambassadors earn ₹10 per verified referral, plus a ₹1,000 bonus at 100 verified referrals in a month.",
  button: "Join the referral program",
} as const;

export const feedbackUses = [
  "We read every submission personally.",
  "We fix what is broken and refine our picks.",
  "We publish feedback only with your explicit permission.",
] as const;
