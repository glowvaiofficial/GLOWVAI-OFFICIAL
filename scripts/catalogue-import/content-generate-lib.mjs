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
const T = (noun, what, usage, benefits, { patch = false, article, baseOnly = false } = {}) => ({ noun, what, usage, benefits, patch, article, baseOnly });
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
    ["Apply generously as the last step of your morning skin care routine, before going out.", "Cover all exposed areas of the face and neck.", "Reapply as directed on the pack."],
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
  essence: T("essence", "An essence is a light liquid skin care product used after cleansing.",
    ["Cleanse the face and pat dry.", "Press a small amount into the face and neck with your palms or a cotton pad.", "Follow with serum or moisturiser as directed on the pack."],
    ["Light liquid texture", "Used after cleansing", "Fits into a morning or evening routine"], { patch: true }),
  "face-mist": T("face mist", "A face mist is a fine spray applied over the face.",
    ["Close your eyes and hold the bottle at arm's length.", "Spray lightly over the face and let it settle, or pat in with clean hands.", "Use as directed on the pack."],
    ["Applied as a fine mist", "Easy to carry", "Can be used through the day"], { patch: true }),
  "face-oil": T("face oil", "A face oil is a skin care product applied on the face in small amounts.",
    ["Cleanse the face and pat dry.", "Warm a few drops between your palms and press gently onto the face.", "Use as directed on the pack and follow with sunscreen in the morning."],
    ["Applied in small amounts", "Pressed gently onto the face", "Fits into a morning or evening routine"], { patch: true }),
  "lip-balm": T("lip balm", "A lip balm is a lip care product applied on the lips to keep them soft.",
    ["Apply a thin layer on clean, dry lips.", "Reapply through the day as needed.", "Close the pack after use."],
    ["Applied on the lips", "Used through the day as needed", "Compact enough to carry in a bag"], { patch: true }),
  "hand-cream": T("hand cream", "A hand cream is a skin care product applied on the hands to keep them soft.",
    ["Take a small amount on clean, dry hands.", "Rub it in over the hands and fingers.", "Reapply through the day as needed."],
    ["Applied on the hands", "Used through the day as needed", "Compact enough to carry in a bag"], { patch: true }),
  "foot-cream": T("foot cream", "A foot cream is a skin care product applied on the feet to keep them soft.",
    ["Wash and dry the feet.", "Take a small amount and massage it over the feet and heels.", "Use daily or as directed on the pack."],
    ["Applied on the feet", "Used daily or as directed", "Easy to spread"], { patch: true }),
  "cleansing-oil": T("cleansing oil", "A cleansing oil is used to clean the face and take off makeup.",
    ["Apply to dry skin and massage gently, keeping away from the eyes.", "Add a little water to the skin and massage again.", "Rinse well and follow with your usual face wash if the pack says so."],
    ["Used to clean the face and take off makeup", "Applied on dry skin", "Rinses off with water"], { patch: true }),
  "cleansing-balm": T("cleansing balm", "A cleansing balm is used to clean the face and take off makeup.",
    ["Scoop a small amount and warm it between your palms.", "Massage gently over dry skin, keeping away from the eyes.", "Rinse well with water or wipe off as directed on the pack."],
    ["Used to clean the face and take off makeup", "Applied on dry skin", "Easy to rinse off"], { patch: true }),
  "micellar-water": T("micellar water", "A micellar water is a liquid cleanser applied with a cotton pad.",
    ["Soak a cotton pad with the liquid.", "Wipe gently over the face, keeping away from the eyes unless the pack says it is for eyes.", "Rinse or follow with your routine as directed on the pack."],
    ["Applied with a cotton pad", "Used to clean the face", "Part of a morning or evening routine"], { patch: true }),
  "hair-serum": T("hair serum", "A hair serum is a hair care product applied on the hair in small amounts.",
    ["Take a small amount on your palms.", "Smooth it over the lengths and ends of towel-dried or dry hair.", "Use as directed on the pack."],
    ["Applied on the lengths and ends", "Small amount per use", "Used on dry or towel-dried hair"]),
  deodorant: T("deodorant", "A deodorant is a personal care product applied on the underarms.",
    ["Apply on clean, dry skin as directed on the pack.", "Keep away from eyes and broken skin.", "Allow to dry before dressing."],
    ["Applied on the underarms", "Comes in a portable pack", "Used daily as directed"], { patch: true }),
  perfume: T("perfume", "A perfume is a scented product worn on the skin or clothes.",
    ["Spray or dab on clean, dry skin such as the wrists and neck, from a distance given on the pack.", "Keep away from eyes and broken skin.", "Store away from heat and direct sunlight."],
    ["Worn on skin or clothes", "Comes in a portable pack", "Suits daily or occasion wear"], { patch: true }),
  "body-mist": T("body mist", "A body mist is a lightly scented spray worn on the body.",
    ["Spray on clean, dry skin or clothes from a distance given on the pack.", "Keep away from eyes and broken skin.", "Store away from heat and direct sunlight."],
    ["Worn on the body or clothes", "Comes in a portable pack", "Suits daily wear"], { patch: true }),
  kit: T("combo pack", "This listing is sold as one pack. Check the pack for what is included.",
    ["Check the pack for the products included.", "Use each product as directed on its own pack.", "Store in a cool, dry place."],
    ["Sold together as one pack", "Check the pack for what is included", "Use each product as directed on its pack"], { patch: true }),
  "essential-oil": T("essential oil", "An essential oil is a concentrated scented oil. It is strong, so it is used in very small amounts.",
    ["Do not apply undiluted on the skin: mix a few drops into a carrier oil or lotion first.", "Keep away from eyes and do not swallow.", "Keep out of reach of children and store away from heat and direct sunlight."],
    ["Concentrated scented oil", "Used a few drops at a time", "Mixed with a carrier oil before use on skin"], { patch: true, baseOnly: true }),
  "massage-oil": T("massage oil", "A massage oil is an oil applied on the body during a massage.",
    ["Warm a small amount between your palms.", "Massage gently onto the skin, avoiding the eyes and broken skin.", "Use as directed on the pack."],
    ["Applied during a massage", "Used in small amounts", "Warmed between the palms before use"], { patch: true, baseOnly: true }),
  "skin-oil": T("skin oil", "A skin oil is an oil applied on the skin in small amounts.",
    ["Take a few drops on your palms.", "Press gently onto clean skin, avoiding the eyes.", "Use as directed on the pack."],
    ["Applied in small amounts", "Pressed gently onto the skin", "Used as directed on the pack"], { patch: true, baseOnly: true }),
  "beard-oil": T("beard oil", "A beard oil is applied on the beard and the skin under it.",
    ["Take a few drops on your palms.", "Work it through the beard, down to the skin.", "Use as directed on the pack."],
    ["Applied on the beard", "Used a few drops at a time", "Compact enough to carry in a bag"], { patch: true, baseOnly: true }),
  "skin-cream": T("cream", "A cream is a skin care product applied on the skin.",
    ["Apply on clean skin.", "Take a small amount and spread evenly, avoiding the eyes.", "Use as directed on the pack."],
    ["Applied on the skin", "Easy to spread", "Used as directed on the pack"], { patch: true, baseOnly: true }),
  "skin-gel": T("gel", "A gel is a skin care product with a light, jelly-like texture.",
    ["Apply on clean skin.", "Take a small amount and spread evenly, avoiding the eyes.", "Use as directed on the pack."],
    ["Light texture", "Applied on the skin", "Used as directed on the pack"], { patch: true, baseOnly: true }),
  "eye-gel": T("eye gel", "An eye gel is a light skin care product made for the skin around the eyes.",
    ["Take a very small amount.", "Dot it gently around the eye area with your ring finger, avoiding the eyes themselves.", "Use morning and evening, or as directed on the pack."],
    ["Made for the area around the eyes", "Light texture", "Small amount per use"], { patch: true, baseOnly: true }),
  "eye-patch": T("under-eye patch", "Under-eye patches are patches placed below the eyes for a short time.",
    ["Clean and dry the skin under the eyes.", "Place one patch under each eye and leave on for the time given on the pack.", "Remove and follow with your routine."],
    ["Placed under the eyes", "Used for a short time", "Single use"], { patch: true, baseOnly: true }),
  wipes: T("pack of wet wipes", "Wet wipes are pre-moistened cloths used to wipe and freshen the skin.",
    ["Pull out one wipe and close the pack after use so the rest stay moist.", "Wipe gently over the hands or skin and keep away from the eyes.", "Throw away after use, do not flush, and keep out of reach of children."],
    ["Pre-moistened cloths", "Easy to carry", "Single use"], { patch: true, baseOnly: true }),
  "body-wax": T("body wax", "A body wax is a hair removal product used to remove unwanted hair from the body.",
    ["Read the instructions on the pack before use.", "Warm only as directed and test the temperature on a small area first.", "Apply and remove as directed on the pack. Do not use on broken, sunburnt or irritated skin."],
    ["Removes unwanted body hair", "Used as directed on the pack", "Check the pack for full instructions"], { patch: true, baseOnly: true }),
  "hair-tool": T("hair styling appliance", "A hair styling appliance is an electrical product used to style hair with heat or air.",
    ["Read the instruction manual before use.", "Use on dry hair and keep the appliance away from water.", "Let it cool before storing and keep out of reach of children."],
    ["Electrical appliance for styling hair", "Used on dry hair", "Check the pack for specifications"], { baseOnly: true }),
  toothpaste: T("toothpaste", "A toothpaste is an oral care product used to clean the teeth.",
    ["Take a small amount on a toothbrush.", "Brush the teeth as directed on the pack, then spit out and rinse.", "Do not swallow. Children should be supervised while brushing."],
    ["Used to clean the teeth", "Part of a daily brushing routine", "Used as directed on the pack"], { baseOnly: true }),
  "roll-on": T("underarm roll-on", "An underarm roll-on is a personal care product applied on the underarms with a roller.",
    ["Apply on clean, dry underarms as directed on the pack.", "Keep away from eyes and broken skin.", "Allow to dry before dressing."],
    ["Applied on the underarms", "Comes in a portable pack", "Used daily as directed"], { patch: true, baseOnly: true }),
  "hand-sanitiser": T("hand sanitiser", "A hand sanitiser is a liquid used on the hands when soap and water are not at hand.",
    ["Take a small amount on dry hands.", "Rub over the hands and fingers until dry.", "Keep away from eyes, flames and children. Do not swallow."],
    ["Used on the hands", "Used without water", "Easy to carry"], { baseOnly: true }),
  "hand-wash": T("hand wash", "A hand wash is a liquid soap used to clean the hands.",
    ["Wet the hands and take a small amount.", "Lather for a few seconds and rinse well.", "Avoid contact with the eyes."],
    ["Cleans the hands", "Used with water", "Easy to rinse off"], { patch: true, baseOnly: true }),
  "intimate-wash": T("intimate wash", "An intimate wash is a personal care product for external use on the intimate area.",
    ["Use on the outer area only, as directed on the pack.", "Rinse well with water.", "Stop using it if irritation occurs and keep away from the eyes."],
    ["For external use only", "Used with water", "Easy to rinse off"], { patch: true, baseOnly: true }),
  "body-powder": T("powder", "A body powder is a fine powder applied on the skin after a bath.",
    ["Dry the skin after a bath.", "Sprinkle a small amount on your palm and pat onto the body, keeping it away from the face and nose.", "Close the container after use and keep out of reach of children."],
    ["Applied after a bath", "Fine powder texture", "Used in small amounts"], { patch: true, baseOnly: true }),
  generic: T("product", "This is a personal care product from the brand's range.",
    ["Read the label on the pack before use.", "Use as directed on the pack.", "Store in a cool, dry place."],
    ["Use as directed on the pack", "Check the pack for full details"], { patch: true }),
};

// Keywords on the product name to find a template when subcategory is empty (hair care, body care and others have none).
const NAME_RULES = [
  [/\b(eye ?brow|brow)\b/i, "brow"], [/\blip ?(liner|pencil)\b/i, "lip-liner"], [/\b(bronzer|contour)\b/i, "bronzer"], [/\bnail (polish|paint|enamel|lacquer|colou?r)\b/i, "nail-polish"],
  [/\bbody (lotion|butter|cream|milk)\b/i, "body-lotion"], [/\b(body wash|shower gel|soap|bathing bar)\b/i, "body-wash"],
  [/\bface ?wash\b/i, "face-wash"], [/\bcleanser\b/i, "cleanser"],
];
// Product types that are makeup: their subcategory wins over name keywords (a "Lipstick Set" is still caught by the kit rule).
const MAKEUP = new Set(["lipstick", "lip-gloss", "foundation", "concealer", "primer", "compact-powder", "blush", "highlighter", "eyeshadow", "eyeliner", "kajal", "mascara", "setting-spray", "brow", "lip-liner", "bronzer", "nail-polish"]);
const HAIR_RULES = [
  [/\bhair (colou?r|dye)\b|\bhair ?dye\b|\bherbcolor\b|\bcasting creme gloss\b/i, "hair-colour"],
  [/\bshampoo\b/i, "shampoo"], [/\bconditioner\b/i, "conditioner"],
  [/\bhair (mask|pack|spa)\b|\bmask\b.*\bhair\b|\bhair\b.*\bmask\b/i, "hair-mask"],
  [/\bhair serum\b|\bserum\b.*\bhair\b|\bhair\b.*\bserum\b/i, "hair-serum"],
  [/\bhair oil\b|\boil\b.*\bhair\b|\bhair\b.*\boil\b/i, "hair-oil"],
];
const SKIN_RULES = [
  [/\beye (cream)\b|\bunder[- ]?eye cream\b/i, "eye-cream"],
  [/\blip ?balm\b/i, "lip-balm"], [/\blip (butter|care|mask|salve)\b/i, "lip-care"],
  [/\bhand (cream|lotion|butter)\b/i, "hand-cream"], [/\b(foot|heel) (cream|balm|lotion|butter)\b/i, "foot-cream"],
  [/\bmicellar\b/i, "micellar-water"], [/\bcleansing oil\b/i, "cleansing-oil"], [/\b(cleansing|makeup|make-up) (melting )?balm\b/i, "cleansing-balm"],
  [/\b(deodorant|deo|antiperspirant)\b/i, "deodorant"], [/\b(body (mist|spray|splash)|fragrance mist)\b/i, "body-mist"],
  [/\b(perfume|parfum|eau de \w+|cologne|attar|edp|edt)\b/i, "perfume"],
  [/\bafter[- ]?sun\b/i, null],
  [/\b(sun ?screen|sun ?block|spf|sun (cream|gel|lotion|fluid|stick)|susncreen)\b/i, "sunscreen"],
  [/\b(sheet mask|face mask|face pack|sleeping mask|peel[- ]?off|mud mask|clay mask|face peel|peeling mask)\b|(?<!eye |lip |hair )\bmask\b/i, "face-mask"],
  [/\b(scrub|exfoliat\w*)\b/i, "exfoliator"],
  [/\b(face|facial) oil\b/i, "face-oil"], [/\bessence\b/i, "essence"],
  [/\b(face|facial) (mist|spray)\b/i, "face-mist"], [/\btoner\b/i, "toner"], [/\bserum\b/i, "serum"],
  [/\bmoisturi[sz](er|ing)\b|\b(face|facial|day|night|gel|water|hydrating|nourishing) (cream|gel|lotion)\b|\b(cream|gel) moisturi[sz]er\b/i, "moisturizer"],
];
// Last-resort keyword rules (non-makeup, non-hair products only), tried after every rule above so existing matches never change.
const FALLBACK_RULES = [
  [/\blotion\b/i, null], // a lotion is not an oil/cream/gel: leave it on the generic template rather than guess
  [/\bbody yogurt\b/i, "body-lotion"], [/\bmist( spray)?\b/i, "face-mist"],
  [/\bessential oils?\b/i, "essential-oil"], [/\bmassage oil\b|\bmassage elixir\b/i, "massage-oil"], [/\bbeard oil\b/i, "beard-oil"],
  [/\b(liposoluble|body|hair removal) wax\b/i, "body-wax"], [/\bwipes?\b/i, "wipes"], [/\btoothpaste\b/i, "toothpaste"],
  [/\bunder[- ]?eye (patch|patches)\b|\beye (patch|patches)\b/i, "eye-patch"], [/\b(under[- ]?)?eye gel\b/i, "eye-gel"],
  [/\bunderarm\b.*\broll[- ]?on\b|\broll[- ]?on\b.*\bunderarm\b/i, "roll-on"], [/\bsaniti[sz]er\b/i, "hand-sanitiser"], [/\bhand wash\b/i, "hand-wash"],
  [/\bintimate (hygiene )?wash\b/i, "intimate-wash"], [/\b(baby|body|dusting) powder\b/i, "body-powder"],
  [/\b(skin|body|treatment|glow) oil\b/i, "skin-oil"], [/\b(cream|creme|crème)\b/i, "skin-cream"], [/\bgel\b/i, "skin-gel"],
];
const HAIR_TOOL_RE = /\b(hair ?dryer|straighteners?|straightening iron|smoothing iron|curling iron|(auto )?curler)\b/i;
const KIT_RE = /\b(combo|kit|bundle|duo|trio|set|(?:\d+)[- ]?(?:pcs|pieces?|products|items))\b/i;
const kitCount = (name) => {
  if (!/\b(set|kit|combo|bundle)\b/i.test(name)) return 0;
  const m = /\b(?:set|kit|combo|bundle) of (\d+)\b/i.exec(name) || /\b(\d+)[- ]?(?:pcs|pieces?|products|items)\b/i.exec(name);
  const n = m ? Number(m[1]) : 0;
  return n >= 2 && n <= 20 ? n : 0;
};

export function pickTemplate(doc) {
  const sub = String(doc.subcategory ?? "");
  const name = String(doc.productName ?? doc.name ?? "");
  const makeup = MAKEUP.has(sub);
  if (!makeup) {
    for (const [re, key] of HAIR_RULES.slice(0, 1)) if (re.test(name)) return { key, tpl: TEMPLATES[key] };
  }
  if (KIT_RE.test(name)) return { key: "kit", tpl: TEMPLATES.kit };
  if (!makeup && HAIR_TOOL_RE.test(name)) return { key: "hair-tool", tpl: TEMPLATES["hair-tool"] };
  if (!makeup) {
    for (const [re, key] of HAIR_RULES.slice(1)) if (re.test(name)) return { key, tpl: TEMPLATES[key] };
    if (/\b(hair|scalp)\b/i.test(name)) return { key: "generic", tpl: TEMPLATES.generic }; // a hair product we have no template for: never use a skin template
    for (const [re, key] of SKIN_RULES) if (re.test(name)) { if (!key) break; return { key, tpl: TEMPLATES[key] }; }
  }
  if (TEMPLATES[sub]) return { key: sub, tpl: TEMPLATES[sub] };
  for (const [re, key] of NAME_RULES) if (re.test(name)) return { key, tpl: TEMPLATES[key] };
  if (!makeup && !/\b(hair|scalp)\b/i.test(name)) for (const [re, key] of FALLBACK_RULES) if (re.test(name)) { if (!key) break; return { key, tpl: TEMPLATES[key] }; }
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
  const picked = pickTemplate(doc);
  const key = picked.key;
  let tpl = picked.tpl;
  if (key === "kit") { const n = kitCount(String(doc.productName ?? doc.name ?? "")); if (n) tpl = { ...tpl, noun: `set of ${n} products` }; }
  const f = buildFacts(doc);
  if (tpl.baseOnly) { // keep only the plain product name: drop marketing tails like " - Relieve Pain", " with ...", " for ..."
    const base = f.name.replace(/\(\s*\)/g, "").split(/\s*[-–—]\s+|,|\s(?:with|for)\s/i)[0].replace(/\s+/g, " ").trim() || "product";
    f.name = base; f.full = f.brand && !base.toLowerCase().startsWith(f.brand.toLowerCase()) ? `${f.brand} ${base}` : base;
  }
  const bits = [`${f.full} is ${article(tpl.noun)} ${tpl.noun}${f.brand && !f.full.startsWith(f.brand) ? ` from ${f.brand}` : ""}.`, tpl.what];
  const extra = [];
  if (f.shade) extra.push(`This listing is for the ${f.shade} variant.`);
  if (f.size && key !== "hair-colour") extra.push(`It comes in a ${f.size} pack.`);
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
