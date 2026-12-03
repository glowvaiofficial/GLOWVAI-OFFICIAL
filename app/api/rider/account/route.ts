import { loadRider } from "@/lib/rider/store";
import { riderRoute } from "@/lib/rider/http";
import { toRiderMe } from "@/lib/rider/state";

export const dynamic = "force-dynamic";

// The signed-in rider account and its application state. Works before the email is verified, so the page can say so.
export const GET = riderRoute(
  { route: "account", write: false, auth: false, identity: true, allowUnverified: true, shared: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 60, windowMs: 60_000 } },
  async ({ me }) => {
    const { app, overlay } = await loadRider(me!.uid);
    return { body: { account: { uid: me!.uid, email: me!.email, emailVerified: me!.emailVerified }, rider: toRiderMe(me!.uid, app, overlay) } };
  },
);
