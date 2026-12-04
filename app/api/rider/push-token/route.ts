import { riderRoute } from "@/lib/rider/http";
import { registerPushToken, removePushToken } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

const opts = (route: string) => ({ route, write: true, auth: true, ip: { max: DISPATCH_LIMITS.pushToken.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.pushToken.partner, windowMs: 60_000 } });

// Register or refresh this device: { token, platform: ios|android|web, tokenType: EXPO|FCM|FCM_APP }. Up to 3 devices per rider.
export const POST = riderRoute(opts("push-token"), async ({ partner, body }) => ({ body: await registerPushToken(partner!, body) }));

// Remove this device (sign-out): { token }.
export const DELETE = riderRoute(opts("push-token-delete"), async ({ partner, body }) => ({ body: await removePushToken(partner!, body) }));
