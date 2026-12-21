// Pure text normalisation for duplicate detection. Different sizes, shades or variants always give different keys;
// spelling, case, punctuation, unit spelling (150 ml = 150ml = 0.15 l) and Indian number formats (1,500) do not.

const FILLER = new Set(["the", "and", "of", "for", "with", "by", "new"]);
const SHADE_WORDS = new Set(["shade", "color", "colour", "no", "number", "tone"]);

const stripMarks = (s: string): string => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

/** Lowercase, no accents, apostrophes dropped (L'Oreal = Loreal), digit-group commas dropped (1,500 -> 1500), other punctuation -> space. */
function base(raw: unknown): string {
  const s = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "";
  return stripMarks(s)
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(/['’`´]/g, "")
    .replace(/(?<=\d),(?=\d)/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9.\u0900-\u0dff]+/g, " ")
    .replace(/(?<![0-9])\.|\.(?![0-9])/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNIT_RE = String.raw`(fl\.? ?oz|ml|millilit(?:re|er)s?|ltrs?|litres?|liters?|l|kgs?|kilograms?|kilos?|gms?|grams?|g|mg|oz|pcs?|pieces?|tablets?|capsules?|sheets?|sachets?)`;
const SIZE_RE = new RegExp(String.raw`(?<![a-z0-9.])(\d+(?:\.\d+)?)\s*${UNIT_RE}(?![a-z0-9])`, "g");

const r = (n: number, d = 3): number => Number(n.toFixed(d));

function canonicalUnit(num: number, unit: string): string | null {
  const u = unit.replace(/[ .]/g, "");
  if (!Number.isFinite(num) || num <= 0) return null;
  if (u === "ml" || u.startsWith("millilit")) return `${r(num)}ml`;
  if (/^(l|ltrs?|litres?|liters?)$/.test(u)) return `${r(num * 1000)}ml`;
  if (u === "floz") return `${r(num * 29.5735, 1)}ml`;
  if (/^(g|gms?|grams?)$/.test(u)) return `${r(num)}g`;
  if (/^(kgs?|kilograms?|kilos?)$/.test(u)) return `${r(num * 1000)}g`;
  if (u === "mg") return `${r(num / 1000)}g`;
  if (u === "oz") return `${r(num * 28.3495, 1)}g`;
  return `${r(num)}pc`; // pieces, tablets, capsules, sheets, sachets
}

/** "150 ml", "150ML", "0.15 L", "0.15 litre" -> "150ml". "100 gm" -> "100g". Returns "" when no size can be read. */
export function normalizeSize(raw: unknown): string {
  const s = base(raw);
  const parts: string[] = [];
  for (const m of s.matchAll(SIZE_RE)) {
    const c = canonicalUnit(Number(m[1]), m[2]);
    if (c) parts.push(c);
  }
  return parts.join("+");
}

/** First size found inside free text (a product name such as "Sunscreen SPF 50 150 ml"), canonical, or "". */
function sizeInText(s: string): string {
  const all = [...s.matchAll(SIZE_RE)];
  if (all.length === 0) return "";
  const last = all[all.length - 1]; // the size is normally at the end of the name
  return canonicalUnit(Number(last[1]), last[2]) ?? "";
}

export function normalizeBrand(raw: unknown): string {
  return base(raw).split(" ").filter((t) => t && !["the"].includes(t)).join(" ");
}

/** Name without filler words and without the size written inside it ("Vitamin C Serum 30 ml" -> "vitamin c serum"). */
export function normalizeName(raw: unknown): string {
  const s = base(raw).replace(SIZE_RE, " ");
  return s.split(" ").filter((t) => t && !FILLER.has(t)).join(" ");
}

/** Shade/variant text: "Shade 02", "No. 02", "02" all become "02"; sizes inside a variant label are canonicalised. */
export function normalizeVariant(raw: unknown): string {
  const s = base(raw);
  if (!s) return "";
  const withUnits = s.replace(SIZE_RE, (_m, n: string, u: string) => ` ${canonicalUnit(Number(n), u) ?? ""} `);
  return withUnits.split(" ").filter((t) => t && !SHADE_WORDS.has(t)).join(" ");
}

export interface MatchFields {
  brand?: unknown;
  name?: unknown;
  variant?: unknown;
  size?: unknown;
}

/** The size to compare: the explicit size field, else a size written at the end of the name. */
export function effectiveSize(f: MatchFields): string {
  return normalizeSize(f.size) || sizeInText(base(f.name));
}

export interface NormalizedFields {
  brand: string;
  name: string;
  variant: string;
  size: string;
}

export function normalizeFields(f: MatchFields): NormalizedFields {
  return { brand: normalizeBrand(f.brand), name: normalizeName(f.name), variant: normalizeVariant(f.variant), size: effectiveSize(f) };
}

/** Stable key: brand|name|variant|size. Each part is normalised; "|" cannot appear inside a part. */
export function catalogMatchKey(f: MatchFields): string {
  const n = normalizeFields(f);
  return [n.brand, n.name, n.variant, n.size].join("|");
}

/** GS1 check digit for EAN-8, UPC-A, EAN-13 and GTIN-14 (the last digit is the check digit). */
export function gtinCheckDigitValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  for (let i = digits.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += Number(digits[i]) * w;
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

export const BARCODE_LENGTHS = [8, 12, 13, 14] as const;

/** Digits only (spaces and dashes allowed in the input). Returns null unless the length is 8/12/13/14. With `strict` the check digit must also be right. */
export function normalizeBarcode(value: unknown, opts: { strict?: boolean } = {}): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^[\d\s-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (!(BARCODE_LENGTHS as readonly number[]).includes(digits.length)) return null;
  if (opts.strict && !gtinCheckDigitValid(digits)) return null;
  return digits;
}
