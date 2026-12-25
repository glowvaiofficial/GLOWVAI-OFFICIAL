import { test } from "node:test";
import assert from "node:assert/strict";
import { appErrorText, parseAppError } from "../../lib/shop/appErrors";
import { stillTrue } from "../../lib/shop/watchRules";

test("personal data is taken out and the same fault has one id", () => {
  const a = parseAppError({ app: "vendor", build: 42, screen: "/orders", message: "Failed for a.b@c.in +91 98765 43210 GV-261225-ABC123 at https://x.y/z?t=1 uid AbCdEfGh12345678IjKl", fatal: true })!;
  assert.equal(a.message, "Failed for [email] [number] [order] at [link] uid [id]");
  const b = parseAppError({ app: "vendor", build: 42, screen: "/orders", message: "Failed for z@c.in +91 90000 00000 GV-261226-XYZ999 at https://q uid ZZZdEfGh12345678IjKl" })!;
  assert.equal(a.id, b.id);
  assert.match(a.id, /^[A-Za-z0-9_-]+$/);
  assert.equal(appErrorText(b).startsWith("A screen failed on /orders (build 42)"), true);
});

test("anything that is not a report is refused", () => {
  assert.equal(parseAppError(null), null);
  assert.equal(parseAppError({ app: "toString", message: "abc" }), null);
  assert.equal(parseAppError({ app: "rider", message: "" }), null);
});

test("an app alert stays a day", () => {
  assert.equal(stillTrue("APP_ERROR", undefined, 0, 3_600_000), true);
  assert.equal(stillTrue("APP_ERROR", undefined, 0, 25 * 3_600_000), false);
});
