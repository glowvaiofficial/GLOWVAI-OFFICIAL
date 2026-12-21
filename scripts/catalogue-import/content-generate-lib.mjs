// Short, safe, deterministic text for STAGED catalogue docs that still have no description / usage / benefits after the brand-site step.
// Everything here is a template filled with the product's REAL name, brand, size and shade. No model, no randomness, no network.
// Never generated: ingredients (only ever copied from a real source). Every generated field is marked for admin review.
import { CAPS, isEmptyField } from "./content-lib.mjs";

export const GENERATED_SOURCE = "generated-template";
export const GENERATED_FIELDS = ["productDescription", "usage", "benefits"];

// ── Banned-claims lint ──────────────────────────────────────────────────────────────────────────────────
// A phrase may appear in generated text ONLY if the product's own name already says it (e.g. "SPF 50" in a sunscreen's name).
export const BANNED = [
  "dermatologically tested", "dermatologist tested", "dermatologist approved", "dermatologist recommended", "clinically proven", "clinically tested", "clinically shown", "clinically",
  "cruelty free", "cruelty-free", "vegan", "paraben free", "paraben-free", "sulfate free", "sulphate free", "silicone free", "alcohol free", "fragrance free", "toxin free", "chemical free",
  "organic", "natural", "ayurvedic", "herbal", "hypoallergenic", "non-comedogenic", "non comedogenic", "allergy tested", "safe for all", "suitable for all skin", "suits all skin",
  "guarantee", "guaranteed", "100%", "proven", "instant", "instantly", "miracle", "permanent", "results", "overnight", "in just", "within days", "in days", "in weeks",
  "cure", "cures", "treat", "treats", "treatment", "heal", "heals", "prevent", "prevents", "repair", "repairs", "reverse", "reverses", "anti-aging", "anti aging", "anti-ageing", "anti ageing",
  "wrinkle", "acne", "pimple", "eczema", "psoriasis", "dermatitis", "pigmentation", "dark spots", "scar", "whitening", "fairness", "lightening", "bleach", "detox", "medical", "medicated", "therapeutic",
  "spf", "pa+", "uva", "uvb", "uv protection", "broad spectrum", "waterproof", "water-proof", "smudge proof", "smudge-proof", "transfer proof", "long lasting", "long-lasting", "all day", "24 hour", "24h", "12 hour",
  "best", "number one", "#1", "award", "doctor", "pharmacist", "fda", "iso ", "certified", "approved", "hair growth", "hair fall", "grow", "thicker", "volumi",
];
// Percentages and ingredient-style claims (retinol, vitamin c, niacinamide, ...) are only allowed if present in the product name.
const PATTERNS = [/\b\d+(?:\.\d+)?\s?%/, /\b(?:retinol|niacinamide|hyaluronic|salicylic|glycolic|lactic|vitamin\s?[a-ek]|ceramide|peptide|collagen|keratin|argan|aloe|shea|kojic|bakuchiol|squalane|panthenol|charcoal|turmeric|neem|tea tree|rosemary|biotin|caffeine|zinc|aha|bha|pha)\b/i];

/** Banned phrases that appear in `text` but not in the product name. [] = clean. */
export function lintText(text, productName = "") {
  const t = ` ${String(text ?? "").toLowerCase().replace(/\s+/g, " ")} `;
  const n = String(productName ?? "").toLowerCase();
  const hits = [];
  for (const p of BANNED) {
    const needle = p.toLowerCase();
    const re = /^[a-z]+$/.test(needle) ? new RegExp(`\\b${needle}\\b`) : null;
    const present = re ? re.test(t) : t.includes(needle);
    if (present && !n.includes(needle)) hits.push(p);
  }
  for (const re of PATTERNS) {
    const m = re.exec(t);
    if (m && !n.includes(m[0].toLowerCase().trim())) hits.push(m[0].trim());
  }
  return [...new Set(hits)];
}

// ── Templates ───────────────────────────────────────────────────────────────────────────────────────────
const PATCH = "Do a patch test on a small area of skin before first use and stop using it if irritation occurs.";
const T = (noun, what, usage, benefits, { patch = false, article } = {}) => ({ noun, what, usage, benefits, patch, article });
export const TEMPLATES = {
  lipstick: T("lipstick", "A lipstick is a makeup product that adds colour to the lips.",
    ["Start with clean, dry lips.", "Apply the colour along the lip line and fill in.", "Blot or reapply as you like and close the pack after use."],
    ["Adds colour to the lips", "Suits everyday and occasion makeup", "Compact enough to carry in a bag"]),
  "lip-gloss": T("lip gloss", "A lip gloss is a makeup product that gives the lips a glossy finish.",
    ["Start with clean, dry lips.", "Apply the gloss from the applicator, on its own or over lip colour.", "Reapply as you like and close the pack after use."],
    ["Gives the lips a glossy finish", "Can be worn alone or over lip colour", "Compact enough to carry in a bag"]),
  foundation: T("foundation", "A foundation is a base makeup product used to even out the look of skin tone.",
    ["Start with clean, moisturised skin.", "Dot a small amount on the face and blend outward with a sponge, brush or clean fingers.", "Build coverage in thin layers if needed."],
    ["Evens out the look of skin tone", "Works as a base before other makeup", "Can be built up in thin layers"]),
  concealer: T("concealer", "A concealer is a makeup product used to cover small areas of discolouration.",
    ["Start with clean, moisturised skin.", "Dab a small amount on the area and blend gently with a brush, sponge or fingertip.", "Set with powder if you like."],
    ["Covers small areas of discolouration", "Blends into base makeup", "Used on the face and under the eyes"]),
  primer: T("primer", "A primer is applied before makeup to prepare the skin for the base products.",
    ["Start with clean, moisturised skin.", "Apply a small amount over the face and let it settle for a minute.", "Follow with foundation or other makeup."],
    ["Prepares the skin before makeup", "Used as the first step of face makeup", "Fits into a daily makeup routine"]),
  "compact-powder": T("compact powder", "A compact powder is a pressed powder used to set makeup and reduce shine.",
    ["Start after your base makeup.", "Use the puff or a brush to press a light layer over the face.", "Touch up through the day as needed."],
    ["Sets base makeup", "Reduces the look of shine", "Compact and easy to carry"]),
  blush: T("blush", "A blush is a makeup product that adds colour to the cheeks.",
    ["Smile and apply a little colour to the apples of the cheeks.", "Blend upward and outward with a brush, sponge or fingertips.", "Build up gradually for a stronger look."],
    ["Adds colour to the cheeks", "Blends for a soft or bold look", "Suits everyday and occasion makeup"]),
  highlighter: T("highlighter", "A highlighter is a makeup product that adds a glow to the high points of the face.",
    ["Apply after base makeup.", "Sweep a small amount on the cheekbones, brow bone and bridge of the nose.", "Blend the edges and build up as you like."],
    ["Adds a glow to the high points of the face", "Used after base makeup", "Can be layered for more intensity"]),
  eyeshadow: T("eyeshadow", "An eyeshadow is a makeup product that adds colour to the eyelids.",
    ["Start with clean, dry eyelids, with or without an eye primer.", "Apply the shade on the lid with a brush or fingertip and blend the edges.", "Layer shades for more depth."],
    ["Adds colour to the eyelids", "Shades can be blended and layered", "Suits day and evening looks"]),
  eyeliner: T("eyeliner", "An eyeliner is a makeup product used to define the eyes along the lash line.",
    ["Keep the eyelid still and the skin dry.", "Draw along the lash line from the inner to the outer corner.", "Close the pack after use."],
    ["Defines the eyes along the lash line", "Can be drawn thin or bold", "Suits day and evening looks"]),
  kajal: T("kajal", "A kajal is an eye pencil used to line and define the eyes.",
    ["Keep the eyelid still and the skin dry.", "Draw along the lash line or waterline as you prefer.", "Close the pack after use."],
    ["Defines the eyes", "Can be applied along the lash line or waterline", "Compact enough to carry in a bag"]),
  mascara: T("mascara", "A mascara is a makeup product applied to the eyelashes to colour and define them.",
    ["Hold the wand at the base of the lashes.", "Wiggle it upward to the tips, then repeat for more.", "Close the tube firmly after use."],
    ["Colours and defines the lashes", "Can be layered", "Suits day and evening looks"]),
  "setting-spray": T("setting spray", "A setting spray is a mist applied over finished makeup.",
    ["Complete your makeup first.", "Hold the bottle at arm's length with eyes closed and spray evenly over the face.", "Let it dry on its own."],
    ["Used as the final step of a makeup routine", "Applied as a fine mist", "Easy to carry"]),
  "makeup-remover": T("makeup remover", "A makeup remover is used to take off makeup at the end of the day.",
    ["Apply to a cotton pad or as directed on the pack, keeping away from the eyes unless the pack says it is for eyes.", "Wipe or massage gently over the face.", "Rinse or wash the face as directed on the pack."],
    ["Used to take off makeup", "Part of an evening routine", "Easy to use with cotton pads"], { patch: true }),
  cleanser: T("cleanser", "A cleanser is a skin care product used to clean the face.",
    ["Wet the face and take a small amount in your palms.", "Massage gently on the skin and rinse with water.", "Pat dry and follow with the rest of your routine."],
    ["Cleans the face", "First step of a skin care routine", "Easy to rinse off"], { patch: true }),
  "face-wash": T("face wash", "A face wash is a skin care product used to clean the face.",
    ["Wet the face and take a small amount in your palms.", "Massage gently on the skin and rinse with water.", "Pat dry and follow with the rest of your routine."],
    ["Cleans the face", "First step of a skin care routine", "Easy to rinse off"], { patch: true }),
  toner: T("toner", "A toner is a liquid skin care product used after cleansing.",
    ["After cleansing, apply to a cotton pad or your palms.", "Sweep or pat over the face and neck.", "Follow with serum or moisturiser."],
    ["Used after cleansing", "Fits between cleanser and moisturiser", "Applied with cotton or palms"], { patch: true }),
  serum: T("serum", "A serum is a lightweight skin care product used under moisturiser.",
    ["Cleanse the face and pat dry.", "Take a few drops and press gently into the face and neck.", "Follow with moisturiser, and sunscreen in the morning."],
    ["Lightweight texture", "Used before moisturiser", "Fits into a morning or evening routine"], { patch: true }),
  moisturizer: T("moisturiser", "A moisturiser is a skin care product used to keep skin soft and hydrated.",
    ["Apply on clean skin.", "Take a small amount and spread evenly over the face and neck.", "Use morning and evening, or as directed on the pack."],
    ["Helps keep skin soft", "Used daily as part of a routine", "Easy to spread"], { patch: true }),
  sunscreen: T("sunscreen", "A sunscreen is a skin care product applied on skin that will be exposed to the sun.",
    ["Apply as the last step of your morning skin care routine, about 15 minutes before going out in the sun.", "Use an amount equal to two fingers' length for the face and neck.", "Reapply every 2 to 3 hours when outdoors, and after swimming or sweating."],
    ["Applied on skin exposed to the sun", "Last step of a morning routine", "Used on the face and neck"], { patch: true }),
  "face-mask": T("face mask", "A face mask is a skin care product left on the face for a short time and then removed.",
    ["Apply an even layer on clean skin, avoiding the eyes and lips.", "Leave on for the time given on the pack.", "Rinse or remove as directed and follow with moisturiser."],
    ["Used as a weekly or occasional step", "Applied on clean skin", "Easy to remove"], { patch: true }),
  "lip-care": T("lip care product", "A lip care product is applied on the lips to keep them soft.",
    ["Apply a thin layer on clean, dry lips.", "Reapply through the day as needed.", "Close the pack after use."],
    ["Applied on the lips", "Used through the day as needed", "Compact enough to carry in a bag"]),
  "eye-cream": T("eye cream", "An eye cream is a skin care product made for the delicate skin around the eyes.",
    ["Take a very small amount.", "Dot it gently around the eye area with your ring finger, avoiding the eyes themselves.", "Use morning and evening, or as directed on the pack."],
    ["Made for the area around the eyes", "Used morning or evening", "Small amount per use"], { patch: true }),
  exfoliator: T("exfoliator", "An exfoliator is a skin care product used to remove dead cells from the surface of the skin.",
    ["Apply to damp skin and massage gently, avoiding the eyes.", "Rinse well with water.", "Use only as often as the pack suggests and follow with moisturiser."],
    ["Used on the skin's surface", "Used a few times a week at most", "Rinses off with water"], { patch: true }),
  "acne-care": T("skin care product", "This is a skin care product from the brand's targeted skin care range.",
    ["Apply on clean skin as directed on the pack.", "Avoid the eyes and lips.", "Follow with moisturiser and, in the morning, sunscreen."],
    ["Fits into a daily skin care routine", "Applied on clean skin", "Used as directed on the pack"], { patch: true }),
  shampoo: T("shampoo", "A shampoo is a hair care product used to clean the hair and scalp.",
    ["Wet the hair and take a small amount in your palms.", "Massage into the scalp and hair, then rinse well.", "Repeat if needed and follow with conditioner."],
    ["Cleans the hair and scalp", "Easy to rinse out", "Used as the first step of hair washing"]),
  conditioner: T("conditioner", "A conditioner is a hair care product used after shampooing.",
    ["After shampooing, squeeze out excess water.", "Apply from mid-length to the ends and leave for the time given on the pack.", "Rinse well."],
    ["Used after shampoo", "Applied on the lengths and ends", "Easy to rinse out"]),
  "hair-mask": T("hair mask", "A hair mask is a hair care product left on the hair for a few minutes and then rinsed.",
    ["After shampooing, squeeze out excess water.", "Apply on the lengths and ends and leave for the time given on the pack.", "Rinse well."],
    ["Used as a weekly or occasional step", "Applied on the lengths and ends", "Easy to rinse out"]),
  "hair-oil": T("hair oil", "A hair oil is a hair care product applied to the hair and scalp.",
    ["Take a small amount on your fingertips.", "Apply to the scalp and hair as directed on the pack.", "Leave on for the time suggested and wash out with shampoo."],
    ["Applied on hair and scalp", "Used before washing or as directed", "Small amount per use"], { patch: true }),
  "hair-colour": T("hair colour", "A hair colour is used to change or cover the colour of the hair.",
    ["Do a patch test as directed on the pack before use and read the instructions inside the pack in full.", "Wear the gloves provided and mix and apply exactly as directed.", "Keep away from eyes and rinse as directed."],
    ["Changes or covers hair colour", "Comes with instructions inside the pack", "Shade as shown on the pack"]),
  "body-lotion": T("body lotion", "A body lotion is a skin care product used on the body to keep skin soft.",
    ["Apply on clean skin after a bath.", "Spread evenly over the body and massage in.", "Use daily or as directed on the pack."],
    ["Helps keep skin soft", "Used on the body", "Easy to spread"], { patch: true }),
  "body-wash": T("body wash", "A body wash is a bath product used to clean the body.",
    ["Wet the skin and take a small amount on a puff or your palms.", "Lather over the body and rinse well.", "Avoid contact with the eyes."],
    ["Cleans the body", "Used in the bath or shower", "Easy to rinse off"], { patch: true }),
  brow: T("eyebrow product", "An eyebrow product is used to fill in and define the eyebrows.",
    ["Brush the brows into shape.", "Fill in sparse areas with short, light strokes following the direction of the brow hairs.", "Blend with a brow brush and close the pack after use."],
    ["Fills in and defines the brows", "Can be built up gradually", "Compact enough to carry in a bag"]),
  "lip-liner": T("lip liner", "A lip liner is a pencil used to outline the lips.",
    ["Start with clean, dry lips.", "Outline the lips from the centre outward, and fill in if you like.", "Apply lip colour over it and close the pack after use."],
    ["Outlines the lips", "Can be worn under lip colour", "Compact enough to carry in a bag"]),
  bronzer: T("bronzer", "A bronzer is a powder or cream used to add warmth to the face.",
    ["Apply after base makeup.", "Sweep a small amount over the cheekbones, forehead and jawline with a brush.", "Blend the edges and build up as you like."],
    ["Adds warmth to the face", "Used after base makeup", "Can be layered"]),
  "nail-polish": T("nail polish", "A nail polish is a coloured lacquer applied on the nails.",
    ["Start with clean, dry nails.", "Apply thin coats from base to tip, letting each coat dry.", "Use in a well-ventilated room and keep away from children."],
    ["Adds colour to the nails", "Applied in thin coats", "Comes in a small bottle with a brush"]),
  fragrance: T("fragrance", "A fragrance is a scented product worn on the skin or clothes.",
    ["Spray or dab on clean, dry skin such as the wrists and neck, from a distance given on the pack.", "Keep away from eyes and broken skin.", "Store away from heat and direct sunlight."],
    ["Worn on skin or clothes", "Comes in a portable pack", "Suits daily or occasion wear"], { patch: true }),
  generic: T("product", "This is a personal care product from the brand's range.",
    ["Read the label on the pack before use.", "Use as directed on the pack.", "Store in a cool, dry place."],
    ["Use as directed on the pack", "Check the pack for full details"], { patch: true }),
};

// Keywords on the product name to find a template when subcategory is empty (hair care, body care and others have none).
const NAME_RULES = [
  [/\b(eye ?brow|brow)\b/i, "brow"], [/\blip ?(liner|pencil)\b/i, "lip-liner"], [/\b(bronzer|contour)\b/i, "bronzer"], [/\bnail (polish|paint|enamel|lacquer|colou?r)\b/i, "nail-polish"],
  [/\bshampoo\b/i, "shampoo"], [/\bconditioner\b/i, "conditioner"], [/\bhair (mask|pack|spa)\b|\bmask\b.*\bhair\b/i, "hair-mask"], [/\bhair oil\b|\boil\b.*\bhair\b/i, "hair-oil"],
  [/\b(hair )?(colou?r|dye)\b/i, "hair-colour"], [/\bbody (lotion|butter|cream|milk)\b/i, "body-lotion"], [/\b(body wash|shower gel|soap|bathing bar)\b/i, "body-wash"],
  [/\b(perfume|eau de|deodorant|body mist|cologne)\b/i, "fragrance"],
];
const SUB_ALIAS = { "": null, cleanser: "cleanser", "face-wash": "face-wash" };

export function pickTemplate(doc) {
  const sub = String(doc.subcategory ?? "");
  if (TEMPLATES[sub]) return { key: sub, tpl: TEMPLATES[sub] };
  const name = String(doc.productName ?? doc.name ?? "");
  for (const [re, key] of NAME_RULES) if (re.test(name)) return { key, tpl: TEMPLATES[key] };
  return { key: "generic", tpl: TEMPLATES.generic };
}

// ── Building the text ───────────────────────────────────────────────────────────────────────────────────
const SIZE_ANY = /\b\d+(?:\.\d+)?\s?(?:ml|g|gm|l|kg|oz)\b/gi;
const SIZE_TAIL = /\s*[,\-–—]?\s*\b\d+(?:\.\d+)?\s?(?:ml|g|gm|l|kg|oz)\b\s*$/i;
const cleanName = (s) => String(s ?? "").replace(/\s+/g, " ").replace(SIZE_TAIL, "").trim();
const article = (w) => (/^[aeiou]/i.test(w) ? "an" : "a");

export function buildFacts(doc) {
  const brand = String(doc.brandName ?? doc.brand ?? "").trim();
  let name = cleanName(doc.productName ?? doc.name);
  const shadeRaw = String(doc.variant ?? "").trim();
  let shade = shadeRaw;
  if (!shade) { const m = /\s[-–—]\s([^-–—]{2,40})$/.exec(name); if (m && (/\d/.test(m[1]) || /^(shade|tone|colou?r|no\.?|nude)\b/i.test(m[1].trim())) && m[1].trim().split(/\s+/).length <= 4 && !/\b(ml|g|gm|kg|l|oz)\b/i.test(m[1])) { shade = m[1].trim(); name = name.slice(0, m.index).trim(); } }
  const size = String(doc.size || doc.volume || "").trim();
  // Drop " - segment" parts of the name that would trip the claims lint (e.g. "- Acne Safe") and inline sizes, so the description never repeats a claim.
  const segs = name.split(/\s[-–—]\s/).map((x) => x.replace(SIZE_ANY, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const safeSegs = segs.filter((x, i) => i === 0 || lintText(x, "").length === 0);
  const flat = lintText(safeSegs[0] ?? "", "").length ? "" : safeSegs.join(" - ");
  name = flat || "product";
  const full = brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name;
  return { brand, name, full, shade, size };
}
const clampSentences = (s, max) => (s.length <= max ? s : s.slice(0, s.lastIndexOf(". ", max) + 1) || s.slice(0, max));

/** -> { productDescription, usage, benefits:[...], template } for one doc. Pure and deterministic. */
export function generateFor(doc) {
  const { key, tpl } = pickTemplate(doc);
  const f = buildFacts(doc);
  const bits = [`${f.full} is ${article(tpl.noun)} ${tpl.noun}${f.brand && !f.full.startsWith(f.brand) ? ` from ${f.brand}` : ""}.`, tpl.what];
  const extra = [];
  if (f.shade) extra.push(`This listing is for the ${f.shade} variant.`);
  if (f.size) extra.push(`It comes in a ${f.size} pack.`);
  const description = clampSentences([...bits, ...extra].join(" "), CAPS.description);
  const usage = clampSentences([...tpl.usage, ...(tpl.patch ? [PATCH] : [])].join(" "), CAPS.usage);
  const benefits = tpl.benefits.slice(0, 4).map((b) => (b.length > CAPS.benefit ? b.slice(0, CAPS.benefit) : b));
  return { productDescription: description, usage, benefits, template: key };
}

/**
 * The Firestore update for one doc, or null. Only empty fields among description / usage / benefits are written (never ingredients, never an
 * edited doc, never a field that already has content). A field set that fails the lint is dropped whole and reported.
 */
export function buildGeneratePatch(doc, nowIso) {
  const meta = doc.importMeta ?? {};
  if (meta.contentEditedBy) return { data: null, skip: "edited_by_admin" };
  const need = GENERATED_FIELDS.filter((f) => isEmptyField(doc[f]));
  if (!need.length) return { data: null, skip: "nothing_missing" };
  const g = generateFor(doc);
  if (g.template === "generic") return { data: null, skip: "generic_template" };
  const name = String(doc.productName ?? doc.name ?? "");
  const data = {}, filled = [], lint = {};
  for (const f of need) {
    const text = f === "benefits" ? g.benefits.join("\n") : g[f];
    const hits = lintText(text, f === "productDescription" ? "" : name);
    if (hits.length) { lint[f] = hits; continue; }
    data[f] = text; filled.push(f);
  }
  if (!filled.length) return { data: null, skip: "lint_failed", lint };
  const hadSource = meta.contentSource && meta.contentSource !== "none";
  const out = {
    ...data,
    ...(hadSource ? {} : { "importMeta.contentSource": GENERATED_SOURCE }),
    ...Object.fromEntries(filled.map((f) => [`importMeta.contentSources.${f}`, GENERATED_SOURCE])),
    "importMeta.contentReview": "needed",
    "importMeta.contentGeneratedAt": nowIso,
    "importMeta.contentGeneratedFields": [...new Set([...(meta.contentGeneratedFields ?? []), ...filled])],
    "importMeta.contentTemplate": g.template,
  };
  return { data: out, filled, lint, template: g.template };
}
