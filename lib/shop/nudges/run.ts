// The live side of the automatic messages and of the pushes for admin broadcasts. Server only.
//   admin_config/nudges      the switches (written by the admin panel)
//   nudgeRuns/{job}          one document per message round: counts and the place in the list. No customer is named in it
//                            except the last uid of a page, which is removed when the round is done.
//   nudgeWeather/{town}      a town's weather, kept for three hours
import "server-only";
import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { messaging } from "../server";
import { dropTokens, tokensFor } from "../notifyStore";
import { staffToTell } from "../opsStaff";
import { isLiveStatus } from "@/lib/catalog/liveStatus";
import { storeCanServe } from "@/lib/catalog/availability";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";
import { inventoryCol } from "@/lib/vendor/store";
import { PRODUCT_ID_PATTERN } from "../variants";
import { sanitiseLink, BROADCAST_ID_PREFIX } from "../notifications/inbox";
import { isQuietHour } from "../notifications/policy";
import { CALENDAR_ENDS } from "./calendar";
import { shelfOf, type WeatherKind } from "./copy";
import { SEND_MAX, runJob, type JobDeps, type JobState } from "./job";
import { EXTRA, NEW_FOR_MS, pushPhoto, extraFor, extraIsProduct, istDate, nudgeFor, opensMessages, preview, productSlot, settingsFrom, timeAt, type Nudge, type NudgeSettings, type Opened, type ShelfItem } from "./rules";
import { TOWNS, kindFrom, townOf } from "./weather";

const RUNS = "nudgeRuns";
const PAGE = 200;
const LEASE_MS = 6 * 60_000;
export const RUN_MS = 240_000;
const GONE = new Set(["messaging/invalid-registration-token", "messaging/registration-token-not-registered"]);

export async function settings(store: Firestore): Promise<NudgeSettings> {
  return settingsFrom((await store.collection("admin_config").doc("nudges").get()).data());
}

// Exactly the customers whose app shows "Offers and beauty tips" as on: the consent and the switch together, as in pushDecision.
const agreedCustomers = (store: Firestore) => store.collection("users").where("consents.marketing", "==", true).where("notificationPrefs.offers", "==", true);

/** The message as the phone gets it. Older app versions do not know the channel and use their default
 *  one, which shows the message in the tray without sliding it in at the top of the screen. */
export function messageOf(nudge: Pick<Nudge, "key" | "kind" | "title" | "body" | "link" | "imageUrl">, broadcastId?: string) {
  const imageUrl = pushPhoto(nudge.imageUrl);
  return {
    notification: { title: nudge.title, body: nudge.body, ...(imageUrl ? { imageUrl } : {}) },
    data: { type: broadcastId ? "broadcast" : "nudge", title: nudge.title, body: nudge.body, linkKind: nudge.link.kind, linkValue: nudge.link.value, broadcastId: broadcastId ?? "" },
    android: {
      // Not "high": this must never wake a sleeping phone the way an order does. Late is worse than never, so it expires.
      priority: "normal" as const,
      ttl: 3 * 3_600_000,
      collapseKey: "beauty-tips",
      notification: { channelId: "beauty-tips-2", tag: broadcastId ? `bc-${broadcastId}` : "beauty-tips" },
    },
  };
}

const openedOf = (raw: unknown): Opened | null => {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return typeof o.at === "number" ? { at: o.at, productId: typeof o.productId === "string" ? o.productId : null } : null;
};

function deps(store: Firestore, broadcastId?: string): JobDeps {
  const run = (jobId: string) => store.collection(RUNS).doc(jobId);
  return {
    now: Date.now,
    claim: (jobId) =>
      store.runTransaction(async (tx) => {
        const d = (await tx.get(run(jobId))).data();
        const now = Date.now();
        if (d && (d.status === "done" || Number(d.leaseUntil) > now)) return null;
        const state: JobState = { status: "running", cursor: typeof d?.cursor === "string" ? d.cursor : null, people: Number(d?.people) || 0, sent: Number(d?.sent) || 0, failed: Number(d?.failed) || 0 };
        tx.set(run(jobId), { ...state, startedAt: Number(d?.startedAt) || now, leaseUntil: now + LEASE_MS, updatedAt: now });
        return state;
      }),
    async save(jobId, state) {
      const now = Date.now();
      const done = state.status === "done";
      await run(jobId).set({ ...state, cursor: done ? null : state.cursor, leaseUntil: done ? 0 : now + LEASE_MS, updatedAt: now }, { merge: true });
    },
    async page(cursor) {
      let q = agreedCustomers(store).orderBy(FieldPath.documentId()).select("address.pincode", "nudgeOpened").limit(PAGE);
      if (cursor) q = q.startAfter(cursor);
      const snap = await q.get();
      const people = snap.docs.map((d) => ({ uid: d.id, pincode: String(d.get("address.pincode") ?? "").trim(), opened: openedOf(d.get("nudgeOpened")) }));
      return { people, last: snap.size === PAGE ? snap.docs[PAGE - 1].id : null };
    },
    tokens: async (uid) => (await tokensFor(uid)).filter((t) => t.tokenType === "FCM_APP"),
    async send(tokens, nudge) {
      const res = await messaging().sendEachForMulticast({ tokens: tokens.slice(0, SEND_MAX), ...messageOf(nudge, broadcastId) });
      return { sent: res.successCount, failed: res.failureCount, gone: res.responses.flatMap((r, i) => (r.error && GONE.has(r.error.code) ? [i] : [])) };
    },
    drop: dropTokens,
  };
}

// ---- Weather -------------------------------------------------------------------------------------------------------

const WEATHER_TTL_MS = 3 * 3_600_000;

async function weatherIn(store: Firestore, town: string): Promise<WeatherKind | null> {
  const ref = store.collection("nudgeWeather").doc(town);
  const now = Date.now();
  const kept = (await ref.get()).data();
  if (kept && now - Number(kept.at) < WEATHER_TTL_MS) return (kept.kind as WeatherKind | null) ?? null;
  const [lat, lon] = TOWNS[town];
  // MET Norway asks every caller to say which service it is. Only the town's position is in the request.
  const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, {
    headers: { "User-Agent": "GlowVai/1.0 https://www.glowvai.in" },
    signal: AbortSignal.timeout(5_000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const kind = kindFrom(await res.json(), now);
  await ref.set({ kind, at: now });
  return kind;
}

// ---- What the stores near a customer have ---------------------------------------------------------------------------

const SHELF_PER_STORE = 120;
// Below this a product would be gone before most readers open the message.
const STOCK_NEEDED = 2;

const pictureOf = (v: unknown) => (Array.isArray(v) ? v.find((p): p is string => typeof p === "string" && p.startsWith("https://") && !/\.(avif|svg|gif)(\?|$)/i.test(p)) : undefined);

/** Products in stock per pincode, by the same rule as an order (storeCanServe). Each store and product is read once per round. */
export function shelves(store: Firestore): (pincode: string) => Promise<ShelfItem[]> {
  const products = new Map<string, Promise<ShelfItem | null>>();
  const stores = new Map<string, Promise<ShelfItem[]>>();
  const pincodes = new Map<string, Promise<ShelfItem[]>>();
  const once = <T>(kept: Map<string, Promise<T>>, key: string, read: () => Promise<T>): Promise<T> => {
    if (!kept.has(key)) kept.set(key, read());
    return kept.get(key)!;
  };

  const product = async (id: string): Promise<ShelfItem | null> => {
    const d = await store.collection("products").doc(id).get();
    const name = String(d.get("productName") ?? "").trim();
    const imageUrl = pictureOf(d.get("pictures"));
    if (!isLiveStatus(d.get("status")) || !name || !imageUrl) return null;
    const category = `${d.get("category") ?? ""} ${d.get("subcategory") ?? ""}`;
    return { id, name, imageUrl, shelf: shelfOf(category, name), isNew: Date.parse(String(d.get("createdAt"))) > Date.now() - NEW_FOR_MS };
  };
  const stockOf = async (uid: string): Promise<ShelfItem[]> => {
    const lines = await inventoryCol(uid).where("isAvailable", "==", true).limit(SHELF_PER_STORE).get();
    const ids = new Set(lines.docs.filter((l) => Number(l.get("stock")) >= STOCK_NEEDED).map((l) => String(l.get("productId") ?? "")).filter((id) => PRODUCT_ID_PATTERN.test(id)));
    return (await Promise.all([...ids].map((id) => once(products, id, () => product(id))))).filter((p) => p !== null);
  };
  const near = async (pincode: string): Promise<ShelfItem[]> => {
    const serving = (await firestoreAvailabilityReader.storesServing(pincode)).filter((v) => storeCanServe(v, pincode, Date.now()));
    const all = (await Promise.all(serving.map((v) => once(stores, v.uid, () => stockOf(v.uid))))).flat();
    // In one fixed order, so that the choice does not hang on which store answered first.
    return [...new Map(all.map((p) => [p.id, p])).values()].sort((x, y) => (x.id < y.id ? -1 : 1));
  };
  // Without an answer the customer simply gets a message without a product.
  return (pincode) => (/^\d{6}$/.test(pincode) ? once(pincodes, pincode, () => near(pincode).catch(() => [])) : Promise.resolve([]));
}

/** For the panel's list of coming messages: what the first store with stock has. */
async function exampleShelf(store: Firestore): Promise<ShelfItem[]> {
  const near = shelves(store);
  const some = await store.collection("vendorApplications").select("servicePincodes").limit(10).get();
  for (const d of some.docs) {
    const pincodes: unknown = d.get("servicePincodes");
    const found = Array.isArray(pincodes) && pincodes.length > 0 ? await near(String(pincodes[0])) : [];
    if (found.length > 0) return found;
  }
  return [];
}

// ---- The automatic round -------------------------------------------------------------------------------------------

export async function runNudges(store: Firestore, untilMs: number): Promise<{ slot: string | null; result: JobState | null }> {
  const now = Date.now();
  const slot = timeAt(now);
  if (!slot) return { slot: null, result: null };
  const on = await settings(store);
  if (!on.enabled || !on.slots[slot]) return { slot, result: null };
  const date = istDate(now);
  const jobId = `${date}-${slot}`;
  // Every later run of the same window ends here, after two reads.
  if ((await store.collection(RUNS).doc(jobId).get()).get("status") === "done") return { slot, result: null };

  const shelfNear = shelves(store);
  const towns = new Map<string, Promise<WeatherKind | null>>();
  const weatherFor = (pincode: string) => {
    const town = on.kinds.weather && (slot === "morning" || slot === "noon") ? townOf(pincode) : null;
    if (!town) return Promise.resolve(null);
    // Without a forecast the customer simply gets the day's own message.
    if (!towns.has(town)) towns.set(town, weatherIn(store, town).catch(() => null));
    return towns.get(town)!;
  };
  const result = await runJob(deps(store), jobId, async ({ uid, pincode, opened }) => {
    if (slot === EXTRA) {
      if (!opened || !opensMessages(opened, now)) return null;
      return extraFor({ date, uid, pincode, shelf: on.kinds.products && extraIsProduct(date, uid) ? await shelfNear(pincode) : [], kinds: on.kinds }, opened);
    }
    const shelf = on.kinds.products && productSlot(date, uid) === slot ? await shelfNear(pincode) : [];
    return nudgeFor({ date, slot, uid, pincode, weather: await weatherFor(pincode), shelf, kinds: on.kinds });
  }, untilMs);
  return { slot, result };
}

// ---- Broadcasts written by the team --------------------------------------------------------------------------------

const BROADCAST_FRESH_MS = 24 * 3_600_000;

/** Pushes one broadcast to every customer who agreed. At night it waits for the morning run. Repeating it is harmless. */
export async function pushBroadcast(store: Firestore, id: string, untilMs: number): Promise<{ state: "sent" | "waiting" | "gone" | "busy"; result: JobState | null }> {
  const ref = store.collection("broadcasts").doc(id);
  const d = (await ref.get()).data();
  if (!d || d.status !== "active" || (d.push as { state?: string } | undefined)?.state === "sent") return { state: "gone", result: null };
  if (isQuietHour(Date.now())) return { state: "waiting", result: null };
  const link = sanitiseLink(d.link);
  const nudge = {
    key: `${BROADCAST_ID_PREFIX}${id}`,
    kind: "daily",
    lang: "en",
    title: String(d.title ?? ""),
    body: String(d.body ?? ""),
    link: link ?? { kind: "path", value: "/notifications" },
    imageUrl: typeof d.imageUrl === "string" && d.imageUrl.startsWith("https://") ? d.imageUrl : null,
  } as Nudge;
  const result = await runJob(deps(store, id), `bc-${id}`, () => nudge, untilMs);
  if (!result) return { state: "busy", result: null };
  if (result.status === "done") await ref.update({ push: { state: "sent", people: result.people, phones: result.sent, at: Date.now() } });
  return { state: result.status === "done" ? "sent" : "busy", result };
}

/** Broadcasts that wait for the morning, or were stopped half way. */
export async function pushWaiting(store: Firestore, untilMs: number): Promise<number> {
  if (isQuietHour(Date.now())) return 0;
  const snap = await store.collection("broadcasts").where("push.state", "==", "waiting").limit(10).get();
  let done = 0;
  for (const doc of snap.docs) {
    // Old news is not pushed. It stays in the notification list.
    if (doc.get("status") !== "active" || Date.now() - Number(doc.get("createdAt")) > BROADCAST_FRESH_MS) {
      await doc.ref.update({ "push.state": "missed" });
      continue;
    }
    if (Date.now() >= untilMs) break;
    if ((await pushBroadcast(store, doc.id, untilMs)).state === "sent") done += 1;
  }
  return done;
}

// ---- For the admin panel -------------------------------------------------------------------------------------------

export async function overview(store: Firestore, days: number) {
  const on = await settings(store);
  const [runs, agreed, shelf] = await Promise.all([
    store.collection(RUNS).orderBy("startedAt", "desc").limit(12).get(),
    agreedCustomers(store).count().get(),
    exampleShelf(store).catch(() => []),
  ]);
  return {
    settings: on,
    agreed: agreed.data().count,
    calendarEnds: CALENDAR_ENDS,
    preview: preview(Date.now(), days, on, shelf),
    runs: runs.docs.map((r) => ({ id: r.id, status: String(r.get("status")), people: Number(r.get("people")) || 0, phones: Number(r.get("sent")) || 0, failed: Number(r.get("failed")) || 0, startedAt: Number(r.get("startedAt")) || 0 })),
  };
}

/** One message to the phones of the staff accounts in admin_config/opsAlerts only, whatever the hour. */
export async function sendTest(store: Firestore, text: { title: string; body: string; imageUrl: string | null; link: Nudge["link"] }): Promise<number> {
  const staff = await staffToTell(store);
  const phones = (await Promise.all(staff.map((uid) => tokensFor(uid)))).flat().filter((t) => t.tokenType === "FCM_APP");
  if (phones.length === 0) return 0;
  const res = await messaging().sendEachForMulticast({ tokens: phones.slice(0, SEND_MAX).map((p) => p.token), ...messageOf({ key: "test", kind: "daily", ...text }) });
  if (res.failureCount > 0) console.error("[nudges] test push refused", res.responses.find((r) => r.error)?.error?.code ?? "UNKNOWN");
  return res.successCount;
}

