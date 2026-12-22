import { BRAND_NAME } from "./site";

export interface Product {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  price: number;
  originalPrice?: number;
  rating: number;
  reviewCount: number;
  concern: string;
  skinTypeTag: string;
  size: string;
  image: string;
  altText: string;
  artDirectionNote: string;
  badge?: string;
  featured?: boolean;
  description: string;
  keyIngredients: string[];
  howToUse: string;
}

export interface FAQItemData {
  question: string;
  answer: string;
  category: string;
}

export const bestsellerProducts: Product[] = [
  {
    id: "prod-1",
    slug: "dew-barrier-daily-hydrator",
    name: "Dew Barrier Daily Hydrator",
    subtitle: "Lightweight gel-cream with Hyaluronic Acid & Ceramide NP",
    price: 499,
    originalPrice: 599,
    rating: 0,
    reviewCount: 0,
    concern: "Dryness & Dullness",
    skinTypeTag: "Dry & Combination Skin",
    size: "50 ml / 1.7 fl oz",
    image: "/images/products/moisturiser-1.png",
    altText: `${BRAND_NAME} Dew Barrier Cream Jar`,
    artDirectionNote: "Close-up of matte glass cream jar showing creamy white texture swirl beside a splash of pure water.",
    badge: "",
    featured: true,
    description: "A light gel-cream with Hyaluronic Acid and Ceramide NP.",
    keyIngredients: ["Sodium Hyaluronate (2%)", "Ceramide NP", "Centella Asiatica Extract"],
    howToUse: "Smooth 2 pumps onto clean face and neck morning and night. Follow with sun care during the day.",
  },
  {
    id: "prod-2",
    slug: "clarity-pop-niacinamide-serum",
    name: "Clarity Pop Niacinamide Serum",
    subtitle: "10% Niacinamide + 1% Zinc PCA Pore Balancing Elixir",
    price: 549,
    originalPrice: 699,
    rating: 0,
    reviewCount: 0,
    concern: "Acne & Pores",
    skinTypeTag: "Oily & Acne-Prone",
    size: "30 ml / 1.0 fl oz",
    image: "/images/products/serum-1.png",
    altText: `${BRAND_NAME} Clarity Pop Serum dropper bottle`,
    artDirectionNote: "Dropper suspended above a crystal glass surface with golden hour sunlight shining through liquid.",
    badge: "",
    featured: false,
    description: "A serum with 10% Niacinamide and 1% Zinc PCA.",
    keyIngredients: ["Niacinamide (10%)", "Zinc PCA (1%)", "Sarcosine"],
    howToUse: "Apply 3-4 drops to cleansed skin before heavy creams. Use daily morning or evening.",
  },
  {
    id: "prod-3",
    slug: "velvet-cloud-cica-cleanser",
    name: "Velvet Cloud Cica Cleanser",
    subtitle: "pH 5.5 Gentle Hydrating Facial Wash",
    price: 399,
    originalPrice: 499,
    rating: 0,
    reviewCount: 0,
    concern: "Redness & Sensitivity",
    skinTypeTag: "All Skin Types",
    size: "120 ml / 4.0 fl oz",
    image: "/images/products/cleanser-1.png",
    altText: `${BRAND_NAME} Velvet Cloud Cleanser bottle`,
    artDirectionNote: "Clean mint green tube next to fresh botanical leaves and fluffy white lather.",
    badge: "",
    featured: false,
    description: "A gentle pH 5.5 facial wash with Centella Asiatica.",
    keyIngredients: ["Centella Asiatica (Cica)", "Colloidal Oatmeal", "Glycerin"],
    howToUse: "Massage onto wet face for 60 seconds. Rinse thoroughly with lukewarm water.",
  },
  {
    id: "prod-4",
    slug: "sun-shield-invisible-fluid-spf50",
    name: "Sun Shield Invisible Fluid SPF 50",
    subtitle: "PA++++ Zero White-Cast Weightless Sunscreen",
    price: 599,
    originalPrice: 749,
    rating: 0,
    reviewCount: 0,
    concern: "Sun Care & UV",
    skinTypeTag: "All Indian Skin Tones",
    size: "50 ml / 1.7 fl oz",
    image: "/images/products/sunscreen-1.png",
    altText: `${BRAND_NAME} Sun Shield Fluid SPF 50 bottle`,
    artDirectionNote: "Sleek white & blue tube standing on warm sunlit sand with clear water reflection.",
    badge: "",
    featured: false,
    description: "An SPF 50 PA++++ fluid sunscreen.",
    keyIngredients: ["Modern UV Filters (Tinosorb S)", "Vitamin E", "Aloe Barbadensis Leaf Juice"],
    howToUse: "Apply generously as the final step of your skincare routine 15 minutes before sun exposure.",
  },
];

export const faqItems: FAQItemData[] = [
  {
    question: "How does the face scan work?",
    answer: "You take or upload a photo and choose who the scan is for. A basic check looks for skin tones in the photo. The hydration, texture, tone and clarity scores are a typical estimate for the group you choose; they are not measured from your photo.",
    category: "Privacy & Scan",
  },
  {
    question: "Is my photo stored on a server?",
    answer: "Your photo is sent to us only when you submit your report, and it is stored privately. Delete your data anytime at glowvai.official@gmail.com.",
    category: "Privacy & Scan",
  },
  {
    question: "What data do you save?",
    answer: "When you submit your report: your name, mobile number, email if you give it, your answers, scores and photo, with approximate location and device details. If you place an order, we also keep what is needed to deliver it. See the Privacy Policy for the full list.",
    category: "Privacy & Scan",
  },
  {
    question: "Is this medical advice?",
    answer: "No. These are cosmetic skin insights. They are not a diagnosis. If you have a skin condition, a rash or persistent irritation, please see a dermatologist.",
    category: "Privacy & Scan",
  },
  {
    question: "How fast is delivery?",
    answer: "About 15 minutes in covered areas of Vijayawada. Time depends on distance, traffic and stock. Check your pincode in the delivery section to see if we reach you.",
    category: "Delivery",
  },
  {
    question: "Will it suit my skin type?",
    answer: "The face scan does not choose products for your skin; every report shows the same routine. Patch test any new product on a small area first, and stop using it if you notice irritation.",
    category: "Formulation",
  },
  {
    question: "What is your returns policy?",
    answer: "We offer a 14-day Skin Satisfaction Guarantee. Contact support if a product does not suit your skin. Read the full policy on the Returns and refunds page.",
    category: "Orders & Returns",
  },
  {
    question: "Can I use the scan without buying anything?",
    answer: "Yes. The scan is free and you are under no obligation to buy.",
    category: "Privacy & Scan",
  },
  {
    question: "Does lighting or makeup affect the result?",
    answer: "Not the scores, which come from the group you choose. Good, even light helps your photo pass the basic skin-tone check.",
    category: "Privacy & Scan",
  },
  {
    question: "How do I contact you?",
    answer: "Message us on WhatsApp at +91 89778 55998 or email glowvai.official@gmail.com.",
    category: "Orders & Returns",
  },
];
