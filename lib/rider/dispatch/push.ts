// Rider push: the offer message and the never-throws sender core. Pure: Firestore and FCM calls come in as dependencies.
// The wired version is ./notify.ts. Tokens are stored at deliveryPartners/{id}/pushTokens/{sha256(token)}.
import type { OfferMessage, OfferSendReport, StoredToken } from "../../vendor/push";
import type { PushTokenType } from "../../shop/notifications/policy";
import { pushText, RIDER_PUSH_TOKEN_MAX, type OfferView } from "./logic";

// The louder channel (max importance, long vibration). The rider app creates it on start; older builds fall back to the default channel.
export const RIDER_PUSH_CHANNEL = "delivery-offers-v2";
export const RIDER_PUSH_TITLE = "New delivery";

/** Title, body and data of one offer push. The data carries only the order id, the type and the channel: no customer details. */
export function buildOfferMessage(view: Pick<OfferView, "payment" | "distanceKm" | "orderId" | "expiresAt">): OfferMessage {
  return {
    title: RIDER_PUSH_TITLE,
    body: pushText(view),
    data: { type: "rider_offer", orderId: view.orderId, channelId: RIDER_PUSH_CHANNEL, expiresAt: String(view.expiresAt) },
  };
}

export interface RiderPushDeps {
  loadTokens: (partnerId: string) => Promise<StoredToken[]>;
  send: (tokens: string[], message: OfferMessage, tokenTypes: PushTokenType[]) => Promise<OfferSendReport>;
  removeTokens: (partnerId: string, ids: string[]) => Promise<void>;
  log: (message: string, code?: string) => void;
}

export interface RiderPushResult {
  sent: number;
  failed: number;
  removed: number;
}

/** Pushes one offer to every device of one rider. Never throws; invalid tokens are removed; failures log a short code only. */
export async function notifyRiderOfferWith(deps: RiderPushDeps, partnerId: string, view: Pick<OfferView, "payment" | "distanceKm" | "orderId" | "expiresAt">, override?: OfferMessage): Promise<RiderPushResult> {
  const none: RiderPushResult = { sent: 0, failed: 0, removed: 0 };
  try {
    if (!partnerId || !view.orderId) return none;
    const tokens = (await deps.loadTokens(partnerId)).filter((t) => t.token.length >= 20 && t.token.length <= 4096).slice(0, RIDER_PUSH_TOKEN_MAX);
    if (tokens.length === 0) return none;
    const report = await deps.send(
      tokens.map((t) => t.token),
      override ?? buildOfferMessage(view),
      tokens.map((t) => (t.tokenType === "EXPO" ? "EXPO" : t.tokenType === "FCM_APP" ? "FCM_APP" : "FCM")),
    );
    const dead = report.invalidIndexes.map((i) => tokens[i]?.id).filter((id): id is string => Boolean(id));
    if (dead.length) await deps.removeTokens(partnerId, dead);
    return { sent: report.successCount, failed: report.failureCount, removed: dead.length };
  } catch (err) {
    deps.log("rider offer push failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return none;
  }
}
