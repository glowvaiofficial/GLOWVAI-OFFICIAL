import { test } from "node:test";
import assert from "node:assert/strict";
import { isTokenProblem } from "../../lib/vendor/tokenCodes";

test("only real token problems force a new sign-in", () => {
  for (const c of ["auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled", "auth/invalid-id-token"]) assert.equal(isTokenProblem(c), true, c);
  // A failing revocation check (permission or outage) is not the vendor's problem.
  for (const c of ["auth/insufficient-permission", "auth/internal-error", "app/network-error", "", undefined]) assert.equal(isTokenProblem(c), false, String(c));
});
