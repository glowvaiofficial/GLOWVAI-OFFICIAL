// Which automatic message a customer gets, and when. Pure: the same customer, day, slot, weather and shelf always give the same
// message, so nothing about what a person was sent has to be stored. Every customer has their own order of the lines.
import { AFTER_OPENING, DAILY, NEW_PRODUCT, PRODUCT_LINES, SLOTS, WEATHER, withName, type Lang, type Line, type ProductWords, type Shelf, type Slot, type WeatherKind } from "./copy";
import { OCCASIONS, type Occasion } from "./calendar";

const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;

// When each message may start, in minutes after midnight, India time. All inside the hours when pushes are allowed (8 am to 10 pm).
export const WINDOWS: Readonly<Record<Slot, readonly [number, number]>> = {
  morning: [8 * 60 + 30, 11 * 60],
  noon: [13 * 60, 15 * 60 + 30],
  evening: [18 * 60 + 30, 21 * 60],
};

const ist = (nowMs: number) => new Date(nowMs + IST_MS);
export const istDate = (nowMs: number): string => ist(nowMs).toISOString().slice(0, 10);
export const istMinutes = (nowMs: number): number => ist(nowMs).getUTCHours() * 60 + ist(nowMs).getUTCMinutes();
export const dayNumber = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
export const nextDate = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

export function slotAt(nowMs: number): Slot | null {
  const m = istMinutes(nowMs);
  return SLOTS.find((s) => m >= WINDOWS[s][0] && m < WINDOWS[s][1]) ?? null;
}

// The fourth message, only for customers who open them. Between the afternoon and the evening one, with an hour to both.
export const EXTRA = "extra";
export type Time = Slot | typeof EXTRA;
const EXTRA_WINDOW = [16 * 60 + 30, 17 * 60 + 30] as const;
export const OPENED_COUNTS_MS = 7 * DAY_MS;

export function timeAt(nowMs: number): Time | null {
  const m = istMinutes(nowMs);
  return slotAt(nowMs) ?? (m >= EXTRA_WINDOW[0] && m < EXTRA_WINDOW[1] ? EXTRA : null);
}

/** What the shop knows about a customer's taps: the last time and the last product. */
export interface Opened {
  at: number;
  productId: string | null;
}

/** One tap in the last week brings the fourth message. A week without a tap ends it. */
export const opensMessages = (opened: Opened | null, nowMs: number): boolean => opened !== null && opened.at <= nowMs && nowMs - opened.at < OPENED_COUNTS_MS;

export const NUDGE_KINDS = ["festival", "weather", "products", "daily"] as const;
export type NudgeKind = (typeof NUDGE_KINDS)[number];

export interface NudgeSettings {
  // The whole system. Off until the owner switches it on in the admin panel.
  enabled: boolean;
  slots: Record<Time, boolean>;
  kinds: Record<NudgeKind, boolean>;
  // The one message a day for stores and for riders who are online (partners.ts).
  partners: Record<"stores" | "riders", boolean>;
}

/** admin_config/nudges. Off unless it says exactly true; each time and kind is on unless it says exactly false. */
export function settingsFrom(raw: unknown): NudgeSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const map = <K extends string>(keys: readonly K[], v: unknown) => {
    const m = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(keys.map((k) => [k, m[k] !== false])) as Record<K, boolean>;
  };
  return { enabled: r.enabled === true, slots: map([...SLOTS, EXTRA], r.slots), kinds: map(NUDGE_KINDS, r.kinds), partners: map(["stores", "riders"] as const, r.partners) };
}

/** A product that a store near the customer has right now. */
export interface ShelfItem {
  id: string;
  name: string;
  imageUrl: string;
  shelf: Shelf | null;
  // Came into the catalogue in the last days.
  isNew: boolean;
}

export interface NudgeContext {
  date: string;
  slot: Slot;
  // Decides this customer's own order of the messages. It is never sent or shown anywhere.
  uid: string;
  pincode: string;
  weather: WeatherKind | null;
  // Empty when no store near the customer has anything: then the message is a line without a product.
  shelf: readonly ShelfItem[];
  kinds: Record<NudgeKind, boolean>;
}

export interface Nudge {
  // The same key means the same message, so everybody with it is sent to together.
  key: string;
  kind: NudgeKind;
  lang: Lang;
  title: string;
  body: string;
  link: { kind: "path" | "product"; value: string };
  imageUrl: string | null;
}

// Telugu goes to addresses in Andhra Pradesh and Telangana (pincodes 50 to 53) and to customers without an address yet.
export const readsTelugu = (pincode: string): boolean => pincode === "" || /^5[0-3]/.test(pincode);

/** A number from a text, spread evenly (FNV-1a with a final mix). */
export function numberFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 15)) >>> 0;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Place `turn` in a shuffled list of `size`: `seed` decides the order, and nothing comes twice within `size` turns. */
export function dealt(seed: string, turn: number, size: number): number {
  if (size < 2) return 0;
  const n = numberFrom(seed);
  let step = 1 + (Math.floor(n / 65_536) % (size - 1));
  while (gcd(step, size) !== 1) step = (step % (size - 1)) + 1;
  return ((n % size) + turn * step) % size;
}

// Three in a day: never all in one language, and the pattern turns over the next day.
export function langFor(date: string, slot: Slot, pincode: string, uid: string): Lang {
  return readsTelugu(pincode) && (dayNumber(date) + SLOTS.indexOf(slot) + (numberFrom(`lang:${uid}`) % 2)) % 2 === 1 ? "te" : "en";
}

// One weather message a day at most: in the morning on even days and at noon on odd days, so it stays news.
const weatherSlot = (day: number): Slot => (day % 2 === 0 ? "morning" : "noon");

/** One product a day, at one of the two times that the weather does not use. */
export function productSlot(date: string, uid: string): Slot {
  const day = dayNumber(date);
  const free = SLOTS.filter((s) => s !== weatherSlot(day));
  return free[(numberFrom(`when:${uid}`) + Math.floor(day / 2)) % free.length];
}

/**
 * A photo's address as Firebase accepts it, or null. Firebase refuses the whole message, not only the photo, when the path has an
 * empty part ("media//catalog", as some brand photos have) or an unusual sign. Without a photo the message still goes out.
 */
export function pushPhoto(raw: string | null): string | null {
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  url.pathname = url.pathname.replace(/\/{2,}/g, "/");
  return url.protocol === "https:" && /^(\/[\w\-.~!$'()*+,;=:@%]+)*\/?$/.test(url.pathname) ? url.href : null;
}

export const NEW_FOR_MS = 3 * DAY_MS;
// New products go first every third day, not every day.
export const newProductsDay = (date: string): boolean => dayNumber(date) % 3 === 0;

// Strong ones belong in the evening routine, so they are not shown before a day in the sun.
const EVENING_ONLY = /retin(ol|al|oid)|\b(aha|bha|glycolic|lactic|peel(ing)?)\b|exfoliat/i;

type Choice = { item: ShelfItem; words: ProductWords; id: string };

/** The line for a product: `turn` moves through the customer's own order. */
function wordsFor(uid: string, item: ShelfItem, turn: number): Choice {
  // The general lines come first in every list, so a line keeps its place whichever shelf the product is from.
  const pool = [...PRODUCT_LINES.any, ...(item.shelf ? PRODUCT_LINES[item.shelf] : [])];
  const i = dealt(`words:${uid}`, turn, pool.length);
  return { item, words: pool[i], id: `${i < PRODUCT_LINES.any.length ? "any" : item.shelf}-${i}` };
}

function productFor(c: NudgeContext): Choice | null {
  const fits = c.shelf.filter((p) => c.slot === "evening" || !EVENING_ONLY.test(p.name));
  if (fits.length === 0) return null;
  const day = dayNumber(c.date);
  const fresh = newProductsDay(c.date) ? fits.filter((p) => p.isNew) : [];
  const from = fresh.length > 0 ? fresh : fits;
  const item = from[dealt(`product:${c.uid}`, day, from.length)];
  if (fresh.length > 0) return { item, words: NEW_PRODUCT, id: "new" };
  return wordsFor(c.uid, item, day);
}

function productNudge({ item, words, id }: Choice, lang: Lang): Nudge {
  const [title, body] = withName(words[lang], item.name);
  // The tap opens this very product.
  return { key: `products:${item.id}:${id}:${lang}`, kind: "products", lang, title, body, link: { kind: "product", value: item.id }, imageUrl: item.imageUrl };
}

export function occasionFor(date: string, slot: Slot, pincode: string): { occasion: Occasion; line: Line } | null {
  if (slot === "noon") return null;
  const wanted = slot === "morning" ? date : nextDate(date);
  const occasion = OCCASIONS.find((o) => o.date === wanted);
  const line = slot === "morning" ? occasion?.day : occasion?.eve;
  if (!occasion || !line || (occasion.local && !/^5[0-3]/.test(pincode))) return null;
  return { occasion, line };
}

/** Festival first, then weather, then a product, then a line of the customer's own list. Null when every kind that fits is off. */
export function nudgeFor(c: NudgeContext, lang: Lang = langFor(c.date, c.slot, c.pincode, c.uid)): Nudge | null {
  const day = dayNumber(c.date);
  const make = (kind: NudgeKind, id: string, line: Line): Nudge => ({
    key: `${kind}:${id}:${lang}`,
    kind,
    lang,
    title: line[lang][0],
    body: line[lang][1],
    link: { kind: "path", value: line.link },
    imageUrl: null,
  });

  const festival = c.kinds.festival ? occasionFor(c.date, c.slot, c.pincode) : null;
  if (festival) return make("festival", `${festival.occasion.date}-${c.slot}`, festival.line);

  if (c.kinds.weather && c.weather && c.slot === weatherSlot(day)) {
    const pool = WEATHER[c.weather];
    const i = dealt(`weather:${c.uid}`, day, pool.length);
    return make("weather", `${c.weather}-${i}`, pool[i]);
  }

  const product = c.kinds.products && c.slot === productSlot(c.date, c.uid) ? productFor(c) : null;
  if (product) return productNudge(product, lang);

  if (!c.kinds.daily) return null;
  const pool = DAILY[c.slot];
  const i = dealt(`${c.slot}:${c.uid}`, day, pool.length);
  return make("daily", `${c.slot}-${i}`, pool[i]);
}

/** Every other day the fourth message is about a product, and on the days between a friendly answer to the tap. */
export const extraIsProduct = (date: string, uid: string): boolean => (dayNumber(date) + numberFrom(`extra:${uid}`)) % 2 === 0;

/**
 * The fourth message of the day. After a tap on a product it shows another one from the same shelf when a store near the
 * customer has it, and never the product that this day's own message was about.
 */
export function extraFor(c: Omit<NudgeContext, "slot" | "weather">, opened: Opened): Nudge | null {
  const day = dayNumber(c.date);
  const lang: Lang = readsTelugu(c.pincode) && (Math.floor(day / 2) + numberFrom(`lang:${c.uid}`)) % 2 === 1 ? "te" : "en";
  if (c.kinds.products && extraIsProduct(c.date, c.uid)) {
    const today = productFor({ ...c, slot: productSlot(c.date, c.uid), weather: null })?.item.id;
    const others = c.shelf.filter((p) => p.id !== today && p.id !== opened.productId && !EVENING_ONLY.test(p.name));
    const liked = c.shelf.find((p) => p.id === opened.productId)?.shelf;
    const alike = liked ? others.filter((p) => p.shelf === liked) : [];
    const from = alike.length > 0 ? alike : others;
    // Ten turns ahead of the day's own message, so that both never use the same line on one day.
    if (from.length > 0) return productNudge(wordsFor(c.uid, from[dealt(`extra:${c.uid}`, Math.floor(day / 2), from.length)], day + 10), lang);
  }
  if (!c.kinds.daily) return null;
  const i = dealt(`after:${c.uid}`, Math.floor(day / 2), AFTER_OPENING.length);
  const line = AFTER_OPENING[i];
  return { key: `daily:after-${i}:${lang}`, kind: "daily", lang, title: line[lang][0], body: line[lang][1], link: { kind: "path", value: line.link }, imageUrl: null };
}

export interface PreviewRow {
  date: string;
  slot: Slot;
  kind: NudgeKind;
  occasion: string | null;
  // The moon decides this day: a person should check it.
  checkDate: boolean;
  imageUrl: string | null;
  en: { title: string; body: string };
  te: { title: string; body: string };
}

// The panel's example: nobody's account, an address in Hyderabad.
export const EXAMPLE = { uid: "example", pincode: "500001" } as const;

/** One example customer's messages on the next days, before the weather is known. Every real customer has another order. */
export function preview(nowMs: number, days: number, settings: NudgeSettings, shelf: readonly ShelfItem[] = []): PreviewRow[] {
  const rows: PreviewRow[] = [];
  let date = istDate(nowMs);
  for (let d = 0; d < days; d += 1, date = nextDate(date)) {
    for (const slot of SLOTS) {
      if (!settings.slots[slot] || (d === 0 && istMinutes(nowMs) >= WINDOWS[slot][1])) continue;
      const context: NudgeContext = { ...EXAMPLE, date, slot, weather: null, shelf, kinds: settings.kinds };
      const [en, te] = (["en", "te"] as const).map((lang) => nudgeFor(context, lang));
      if (!en || !te) continue;
      const occasion = en.kind === "festival" ? occasionFor(date, slot, EXAMPLE.pincode)?.occasion : undefined;
      const text = (n: Nudge) => ({ title: n.title, body: n.body });
      rows.push({ date, slot, kind: en.kind, occasion: occasion?.name ?? null, checkDate: occasion?.moon === true, imageUrl: en.imageUrl, en: text(en), te: text(te) });
    }
  }
  return rows;
}
