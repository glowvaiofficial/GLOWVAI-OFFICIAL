// Which automatic message a customer gets, and when. Pure: the same day, slot, town and shelf always give the same message, so
// nothing about what a person was sent has to be stored.
import { DAILY, SLOTS, WEATHER, newProductsLine, type Lang, type Line, type Slot, type WeatherKind } from "./copy";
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

export const NUDGE_KINDS = ["festival", "weather", "products", "daily"] as const;
export type NudgeKind = (typeof NUDGE_KINDS)[number];

export interface NudgeSettings {
  // The whole system. Off until the owner switches it on in the admin panel.
  enabled: boolean;
  slots: Record<Slot, boolean>;
  kinds: Record<NudgeKind, boolean>;
}

/** admin_config/nudges. Off unless it says exactly true; each time and kind is on unless it says exactly false. */
export function settingsFrom(raw: unknown): NudgeSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const map = <K extends string>(keys: readonly K[], v: unknown) => {
    const m = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return Object.fromEntries(keys.map((k) => [k, m[k] !== false])) as Record<K, boolean>;
  };
  return { enabled: r.enabled === true, slots: map(SLOTS, r.slots), kinds: map(NUDGE_KINDS, r.kinds) };
}

export interface NewProduct {
  id: string;
  name: string;
  imageUrl: string;
}

export interface NudgeContext {
  date: string;
  slot: Slot;
  pincode: string;
  weather: WeatherKind | null;
  // A product that arrived in the last three days, when enough did. Null on other days.
  arrival: NewProduct | null;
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

// Three in a day: never all in one language, and the pattern turns over the next day.
export function langFor(date: string, slot: Slot, pincode: string): Lang {
  return readsTelugu(pincode) && (dayNumber(date) + SLOTS.indexOf(slot)) % 2 === 1 ? "te" : "en";
}

// New products are told about at most every third evening.
export const arrivalsDay = (date: string): boolean => dayNumber(date) % 3 === 0;
export const ARRIVALS_NEEDED = 3;
export const ARRIVALS_LOOK_BACK_MS = 3 * DAY_MS;

export function occasionFor(date: string, slot: Slot, pincode: string): { occasion: Occasion; line: Line } | null {
  if (slot === "noon") return null;
  const wanted = slot === "morning" ? date : nextDate(date);
  const occasion = OCCASIONS.find((o) => o.date === wanted);
  const line = slot === "morning" ? occasion?.day : occasion?.eve;
  if (!occasion || !line || (occasion.local && !/^5[0-3]/.test(pincode))) return null;
  return { occasion, line };
}

/** Festival first, then weather, then new products, then the day's own line. Null when every kind that fits is switched off. */
export function nudgeFor(c: NudgeContext): Nudge | null {
  const lang = langFor(c.date, c.slot, c.pincode);
  const day = dayNumber(c.date);
  const make = (kind: NudgeKind, id: string, line: Line, extra?: Partial<Pick<Nudge, "link" | "imageUrl">>): Nudge => ({
    key: `${kind}:${id}:${lang}`,
    kind,
    lang,
    title: line[lang][0],
    body: line[lang][1],
    link: { kind: "path", value: line.link },
    imageUrl: null,
    ...extra,
  });

  const festival = c.kinds.festival ? occasionFor(c.date, c.slot, c.pincode) : null;
  if (festival) return make("festival", `${festival.occasion.date}-${c.slot}`, festival.line);

  // One weather message a day: in the morning on even days and at noon on odd days, so it stays news.
  if (c.kinds.weather && c.weather && (c.slot === "morning" ? day % 2 === 0 : c.slot === "noon" && day % 2 === 1)) {
    const pool = WEATHER[c.weather];
    const i = Math.floor(day / 2) % pool.length;
    return make("weather", `${c.weather}-${i}`, pool[i]);
  }

  if (c.kinds.products && c.arrival && c.slot === "evening" && arrivalsDay(c.date)) {
    return make("products", c.arrival.id, newProductsLine(c.arrival.name), { link: { kind: "product", value: c.arrival.id }, imageUrl: c.arrival.imageUrl });
  }

  if (!c.kinds.daily) return null;
  const pool = DAILY[c.slot];
  const i = day % pool.length;
  return make("daily", `${c.slot}-${i}`, pool[i]);
}

export interface PreviewRow {
  date: string;
  slot: Slot;
  kind: NudgeKind;
  occasion: string | null;
  // The moon decides this day: a person should check it.
  checkDate: boolean;
  en: { title: string; body: string };
  te: { title: string; body: string };
}

/** What goes out on the next days to an address in Telangana or Andhra Pradesh, before weather and new products are known. */
export function preview(nowMs: number, days: number, settings: NudgeSettings): PreviewRow[] {
  const rows: PreviewRow[] = [];
  let date = istDate(nowMs);
  for (let d = 0; d < days; d += 1, date = nextDate(date)) {
    for (const slot of SLOTS) {
      if (!settings.slots[slot] || (d === 0 && istMinutes(nowMs) >= WINDOWS[slot][1])) continue;
      const found = settings.kinds.festival ? occasionFor(date, slot, "500001") : null;
      const line = found?.line ?? (settings.kinds.daily ? DAILY[slot][dayNumber(date) % DAILY[slot].length] : null);
      if (!line) continue;
      const text = (l: Lang) => ({ title: line[l][0], body: line[l][1] });
      rows.push({ date, slot, kind: found ? "festival" : "daily", occasion: found?.occasion.name ?? null, checkDate: found?.occasion.moon === true, en: text("en"), te: text("te") });
    }
  }
  return rows;
}
