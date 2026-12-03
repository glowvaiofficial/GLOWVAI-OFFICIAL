import { test } from "node:test";
import assert from "node:assert/strict";
import { isTokenOfType, parseTokenType } from "../../lib/shop/notifications/policy";

test("the phone app's own Firebase token type is accepted", () => {
  assert.equal(parseTokenType("FCM_APP"), "FCM_APP");
  assert.equal(parseTokenType("EXPO"), "EXPO");
  assert.equal(parseTokenType(undefined), "FCM");
  assert.equal(parseTokenType("other"), null);
});

test("an app Firebase token must look like a Firebase registration token", () => {
  const token = "fAbC123_-:APA91bH" + "x".repeat(60);
  assert.equal(isTokenOfType("FCM_APP", token), true);
  assert.equal(isTokenOfType("FCM_APP", "short"), false);
  assert.equal(isTokenOfType("FCM_APP", "has space in it " + "x".repeat(30)), false);
});
