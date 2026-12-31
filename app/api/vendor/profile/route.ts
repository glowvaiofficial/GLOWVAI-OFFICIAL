import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { parseProfilePatch } from "@/lib/vendor/profile-edit";
import { mayManageStore, teamSetOf } from "@/lib/vendor/state";
import { applicationRef, loadVendor, operatorOf, patchCachedApplication } from "@/lib/vendor/store";

import { profileActivity } from "@/lib/vendor/activityRules";
import { noteVendorActivity } from "@/lib/vendor/activityStore";

export const dynamic = "force-dynamic";

const MAX_BODY = 4 * 1024;

// An approved store changes its own delivery pincodes and opening hours. Only those two fields are written.
// Values the GlowVai team set on the admin side win when the store is read, so editing them here is refused
// instead of being saved and silently ignored. No history entry: vendor-side routes have no safe helper for the
// admin overlay history, and the overlay is the team's record.
export const PATCH = vendorRoute({ route: "profile-patch", ip: perMinute(20), user: perMinute(10) }, async ({ req, me }) => {
  const body = await readJson(req, MAX_BODY);
  const record = await loadVendor(me.uid, { fresh: true });
  if (!record.app || !mayManageStore(operatorOf(record))) throw new VendorError("NOT_APPROVED", 403);
  const parsed = parseProfilePatch(body, typeof record.app.pincode === "string" ? record.app.pincode : "");
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const lock = teamSetOf(record.overlay);
  if (parsed.value.servicePincodes && lock.pincodes) throw invalid("The GlowVai team set your delivery pincodes. Send a change request instead.", { field: "servicePincodes" });
  if (parsed.value.operatingHours && lock.hours) throw invalid("The GlowVai team set your opening hours. Send a change request instead.", { field: "operatingHours" });
  const patch: Record<string, unknown> = { ...parsed.value, updatedAt: Date.now() };
  const changes = profileActivity(record.app, parsed.value as Record<string, unknown>);
  await applicationRef(me.uid).update(patch);
  await noteVendorActivity(me.uid, changes, Date.now());
  patchCachedApplication(me.uid, patch);
  return { saved: Object.keys(parsed.value) };
});

export const OPTIONS = preflight;