import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { loadGoogleMaps, pickMapsKey, resetMapsLoader, type MapsDocument, type MapsWindow } from "../../glowvai-app/core/maps/googleMapsLoader";
import { addressText, fillUntouched, metersBetween, parseServerPlace } from "../../glowvai-app/features/commerce/lib/placeRules";
import { reversePath, reversePlace, searchPath, searchPlaces, type Fetcher } from "../../glowvai-app/features/commerce/lib/places";
import { mapLinks } from "../../lib/rider/rules";

const KEY = "AIzaSyD-test_key_1234567890abcdef";

function fakeBrowser() {
  const scripts: any[] = [];
  const win: MapsWindow = {};
  const doc: MapsDocument = {
    createElement: () => {
      const s: any = { remove() { s.removed = true; } };
      scripts.push(s);
      return s;
    },
    head: { appendChild: () => undefined },
  };
  return { win, doc, scripts };
}

describe("Google Maps loader", () => {
  beforeEach(() => resetMapsLoader());

  test("picks the browser key first, ignores values that are not keys", () => {
    assert.equal(pickMapsKey(undefined, "short", KEY), KEY);
    assert.equal(pickMapsKey("AIzaSyD-first_key_1234567890abcd", KEY), "AIzaSyD-first_key_1234567890abcd");
    assert.equal(pickMapsKey(undefined, "", "   "), null);
  });

  test("no key: rejects and adds no script", async () => {
    const { win, doc, scripts } = fakeBrowser();
    await assert.rejects(loadGoogleMaps(null, { win, doc }), /maps-no-key/);
    assert.equal(scripts.length, 0);
  });

  test("loads one script for many callers and resolves with the maps API", async () => {
    const { win, doc, scripts } = fakeBrowser();
    const a = loadGoogleMaps(KEY, { win, doc });
    const b = loadGoogleMaps(KEY, { win, doc });
    assert.equal(scripts.length, 1);
    assert.ok(scripts[0].src.startsWith("https://maps.googleapis.com/maps/api/js?key="));
    win.google = { maps: { Map: class {} } };
    scripts[0].onload();
    assert.equal(await a, win.google.maps);
    assert.equal(await b, win.google.maps);
    // Already loaded: no second script.
    await loadGoogleMaps(KEY, { win, doc });
    assert.equal(scripts.length, 1);
  });

  test("a blocked script, a refused key and a timeout all reject, and a later try starts again", async () => {
    const one = fakeBrowser();
    const p1 = loadGoogleMaps(KEY, { win: one.win, doc: one.doc });
    one.scripts[0].onerror();
    await assert.rejects(p1, /maps-script/);
    const p2 = loadGoogleMaps(KEY, { win: one.win, doc: one.doc });
    assert.equal(one.scripts.length, 2);
    one.win.gm_authFailure!();
    await assert.rejects(p2, /maps-auth/);
    const p3 = loadGoogleMaps(KEY, { win: one.win, doc: one.doc, timeoutMs: 5 });
    await assert.rejects(p3, /maps-timeout/);
    assert.equal(one.scripts.length, 3);
  });
});

describe("address lookups go through the shop routes", () => {
  const place = { line1: "MIG-II-145", area: "MVP Sector 3", landmark: "Little Angels School", city: "Visakhapatnam", state: "Andhra Pradesh", pincode: "530017", lat: 17.74304, lng: 83.3336, formatted: "MIG-II-145, MVP Sector 3, Visakhapatnam 530017" };

  test("paths", () => {
    assert.equal(reversePath(17.74304, 83.3336), "/api/shop/places/reverse?lat=17.743040&lng=83.333600");
    assert.equal(searchPath("  MVP colony & road "), "/api/shop/places/search?q=MVP%20colony%20%26%20road");
  });

  test("reverse returns the place, null when none, and throws on a failed call", async () => {
    const calls: string[] = [];
    const ok: Fetcher = (async (path: string) => { calls.push(path); return { ok: true, status: 200, data: { ok: true, place }, error: null }; }) as Fetcher;
    const found = await reversePlace(17.74304, 83.3336, undefined, ok);
    assert.equal(found?.pincode, "530017");
    assert.ok(calls[0].startsWith("/api/shop/places/reverse?"));
    const none: Fetcher = (async () => ({ ok: true, status: 200, data: { ok: true, place: null }, error: null })) as Fetcher;
    assert.equal(await reversePlace(17.7, 83.3, undefined, none), null);
    const bad: Fetcher = (async () => ({ ok: false, status: 503, data: null, error: "We could not look up this spot just now." })) as Fetcher;
    await assert.rejects(reversePlace(17.7, 83.3, undefined, bad), /could not look up/);
  });

  test("search drops broken rows and keeps the server's order", async () => {
    const f: Fetcher = (async () => ({ ok: true, status: 200, data: { ok: true, places: [place, { lat: "x" }, null, { ...place, lat: 17.8 }] }, error: null })) as Fetcher;
    const rows = await searchPlaces("mvp", 8, undefined, f);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].latitude, 17.74304);
    assert.equal(rows[1].latitude, 17.8);
  });

  test("a place needs a real point and something to show", () => {
    assert.equal(parseServerPlace({ lat: 1, lng: 2 }), null);
    assert.equal(parseServerPlace({ ...place, lng: "no" }), null);
    assert.equal(parseServerPlace({ ...place, pincode: "5300" })?.pincode, "");
    assert.equal(addressText(parseServerPlace({ ...place, formatted: "" })!), "MIG-II-145, MVP Sector 3, Visakhapatnam");
  });

  test("auto-fill only touches fields the customer has not typed", () => {
    const p = parseServerPlace(place)!;
    const empty = { address: "", landmark: "", city: "", pincode: "" };
    assert.deepEqual(fillUntouched(empty, {}, p), { address: place.formatted, landmark: "Little Angels School", city: "Visakhapatnam", pincode: "530017" });
    // an earlier lookup filled the fields (not edited): a new pin replaces them
    assert.equal(fillUntouched({ address: "old", landmark: "old", city: "old", pincode: "111111" }, {}, p).city, "Visakhapatnam");
    // typed fields stay
    const typed = fillUntouched({ address: "Flat 4", landmark: "", city: "Vizag", pincode: "" }, { address: true, city: true }, p);
    assert.equal(typed.address, undefined);
    assert.equal(typed.city, undefined);
    assert.equal(typed.pincode, "530017");
    // an edited field the customer then emptied is free again
    assert.equal(fillUntouched({ ...empty }, { city: true }, p).city, "Visakhapatnam");
  });

  test("distance", () => {
    const a = { latitude: 16.5, longitude: 80.6 };
    assert.ok(metersBetween(a, { latitude: 16.501, longitude: 80.6 }) > 100);
    assert.equal(Math.round(metersBetween(a, a)), 0);
  });
});

describe("open in maps links", () => {
  test("only Google Maps", () => {
    const withPoint = mapLinks("Shop", { lat: 16.5, lng: 80.6 });
    assert.deepEqual(withPoint, { google: "https://www.google.com/maps/dir/?api=1&destination=16.5,80.6" });
    assert.equal(mapLinks("Flat 4, MG Road", null).google, "https://www.google.com/maps/dir/?api=1&destination=Flat%204%2C%20MG%20Road");
  });
});
