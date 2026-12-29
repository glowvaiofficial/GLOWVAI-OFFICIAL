// Pure rules for the notification centre: the client category of every type, the deep link, and the merge of personal
// notifications with broadcasts and the customer's read/dismissed state. No server imports, so the tests run it directly.
// The web shop and the native app render exactly what this returns, so wording, types and links are the same.
import { isNotificationType, type RelatedType } from "./templates";

export const BROADCAST_TYPES = ["bc_new_items", "bc_promotion", "bc_new_brand", "bc_sponsor", "bc_new_offer", "bc_new_coupon"] as const;

export type InboxCategory = "orders" | "offers" | "new" | "account";
export const INBOX_CATEGORIES: readonly InboxCategory[] = ["orders", "offers", "new", "account"];
export const parseCategory = (v: unknown): InboxCategory | null => ((INBOX_CATEGORIES as readonly string[]).includes(v as string) ? (v as InboxCategory) : null);

export const BROADCAST_ID_PREFIX = "bc_";
export const MAX_BROADCASTS_SHOWN = 30;
export const MAX_STATE_ENTRIES = 300;

export type LinkKind = "order" | "tracking" | "product" | "category" | "brand" | "offer" | "coupon" | "path" | "refund_program";
export interface InboxLink {
  kind: LinkKind;
  value: string;
}

export function categoryOfType(type: string): InboxCategory {
  switch (type) {
    case "bc_new_items":
    case "bc_new_brand":
      return "new";
    case "bc_promotion":
    case "bc_sponsor":
    case "bc_new_offer":
    case "bc_new_coupon":
      return "offers";
    case "review_approved":
    case "question_answered":
    case "referral_reward":
    case "coins_credited":
    case "support_reply":
      return "account";
    default:
      return isNotificationType(type) ? "orders" : "account";
  }
}

const TRACKING_TYPES = new Set(["store_accepted", "order_packed", "out_for_delivery", "tracking_confirmed", "tracking_on_the_way", "tracking_almost_there", "tracking_arriving", "tracking_arrived", "rider_on_the_way", "tracking_delayed"]);

// The deep link for a personal notification. Order events point at the order (the clients open the success, cancelled,
// rejected or refund screen from the type) or at live tracking while it is on its way.
export function linkForPersonal(type: string, relatedType: RelatedType, relatedId: string | null): InboxLink | null {
  if (!relatedId) return null;
  if (relatedType === "order") return { kind: TRACKING_TYPES.has(type) ? "tracking" : "order", value: relatedId };
  if (relatedType === "refund_program") return { kind: "refund_program", value: relatedId };
  return null;
}

const SLUG = /^[A-Za-z0-9_-]{1,80}$/;

// Validates a broadcast link read from Firestore. Anything odd becomes null, so a bad document never gives a bad link.
export function sanitiseLink(raw: unknown): InboxLink | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, value } = raw as { kind?: unknown; value?: unknown };
  if (typeof value !== "string") return null;
  if (kind === "path") {
    const bad = value.length > 120 || !value.startsWith("/") || value.includes("//") || value.includes("\\") || value.includes("..") || /^[a-z][a-z0-9+.-]*:/i.test(value);
    return bad ? null : { kind, value };
  }
  if (kind === "product" || kind === "category" || kind === "brand" || kind === "offer" || kind === "coupon") return SLUG.test(value) ? { kind, value } : null;
  return null;
}

export interface InboxItem {
  id: string;
  type: string;
  category: InboxCategory;
  title: string;
  body: string;
  imageUrl: string | null;
  link: InboxLink | null;
  relatedType: RelatedType | "broadcast";
  relatedId: string | null;
  createdAt: number;
  readAt: number | null;
}

export interface BroadcastDoc {
  id: string;
  type: string;
  title: string;
  body: string;
  imageUrl: string | null;
  link: unknown;
  createdAt: number;
  status: string;
  audience: unknown;
}

// Per-customer state for broadcasts: one small document. readAllAt marks everything older as read.
export interface BroadcastState {
  readAllAt: number;
  read: Record<string, number>;
  dismissed: Record<string, number>;
}
export const emptyState = (): BroadcastState => ({ readAllAt: 0, read: {}, dismissed: {} });

export function stateFrom(raw: unknown): BroadcastState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const map = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (v && typeof v === "object") for (const [k, t] of Object.entries(v as Record<string, unknown>)) if (typeof t === "number") out[k] = t;
    return out;
  };
  return { readAllAt: typeof r.readAllAt === "number" ? r.readAllAt : 0, read: map(r.read), dismissed: map(r.dismissed) };
}

// Keeps the maps small: the oldest entries go first.
export function trimState(s: BroadcastState, max = MAX_STATE_ENTRIES): BroadcastState {
  const cut = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, max));
  return { readAllAt: s.readAllAt, read: cut(s.read), dismissed: cut(s.dismissed) };
}

export const isBroadcastItemId = (id: string): boolean => id.startsWith(BROADCAST_ID_PREFIX);

// Which broadcasts this customer sees: active, a known type, for everyone, newer than the account, not dismissed, and
// not hidden by the offers preference. Returns views with the per-user read state applied.
export function visibleBroadcasts(docs: BroadcastDoc[], state: BroadcastState, opts: { accountCreatedAt: number; offersOn: boolean }): InboxItem[] {
  if (!opts.offersOn) return [];
  const out: InboxItem[] = [];
  for (const d of docs) {
    const type = BROADCAST_ID_PREFIX + d.type;
    if (!(BROADCAST_TYPES as readonly string[]).includes(type)) continue;
    if (d.status !== "active") continue;
    const audience = (d.audience ?? { kind: "all" }) as { kind?: unknown };
    if (audience.kind !== "all") continue;
    if (!(d.createdAt > opts.accountCreatedAt)) continue;
    const id = BROADCAST_ID_PREFIX + d.id;
    if (state.dismissed[id]) continue;
    const readAt = state.read[id] ?? (d.createdAt <= state.readAllAt ? state.readAllAt : null);
    out.push({
      id,
      type,
      category: categoryOfType(type),
      title: d.title,
      body: d.body,
      imageUrl: typeof d.imageUrl === "string" && d.imageUrl.startsWith("https://") ? d.imageUrl : null,
      link: sanitiseLink(d.link),
      relatedType: "broadcast",
      relatedId: d.id,
      createdAt: d.createdAt,
      readAt,
    });
  }
  return out;
}

// Personal + broadcasts, newest first, optionally one category. Broadcasts join the first page only.
export function mergeInbox(personal: InboxItem[], broadcasts: InboxItem[], category: InboxCategory | null, includeBroadcasts: boolean): InboxItem[] {
  const all = includeBroadcasts ? [...personal, ...broadcasts] : [...personal];
  return all.filter((i) => category === null || i.category === category).sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}

export const countUnread = (items: InboxItem[]): number => items.filter((i) => i.readAt === null).length;

// Applies a read request to the state. Only broadcast ids that are really visible are recorded.
export function applyBroadcastRead(state: BroadcastState, ids: string[] | "all", visibleIds: string[], now: number): BroadcastState {
  if (ids === "all") return { ...state, readAllAt: now };
  const ok = new Set(visibleIds);
  const read = { ...state.read };
  for (const id of ids) if (ok.has(id)) read[id] = now;
  return trimState({ ...state, read });
}

export function applyBroadcastDismiss(state: BroadcastState, ids: string[], visibleIds: string[], now: number): BroadcastState {
  const ok = new Set(visibleIds);
  const dismissed = { ...state.dismissed };
  for (const id of ids) if (ok.has(id)) dismissed[id] = now;
  return trimState({ ...state, dismissed });
}
