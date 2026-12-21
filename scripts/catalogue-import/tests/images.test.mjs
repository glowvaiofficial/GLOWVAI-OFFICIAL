import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Scheduler, validateImageUrl, fillMyntraTemplate, pickSourceUrls, fetchImage, processImage, processProduct, runImages, runRollbackImages,
  selectRollbackImages, canWritePictures, objectPath, publicUrl, hash8, newStats, picturesPatch } from "../images-lib.mjs";
import { parseArgs } from "../images.mjs";

const sharp = createRequire(new URL("../../../package.json", import.meta.url))("sharp");
const png = (w, h, color = "#c33") => sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();
const instant = () => { const s = { t: 0, slept: [] }; s.now = () => s.t; s.sleep = async (ms) => { s.slept.push(ms); s.t += ms; }; return s; };
const mkSched = (clk, o = {}) => new Scheduler({ now: clk.now, sleep: clk.sleep, ...o });
const publicDns = async () => [{ address: "93.184.216.34" }];
const resp = (status, { type = "image/png", body = Buffer.alloc(0), headers = {} } = {}) =>
  ({ status, headers: new Map(Object.entries({ "content-type": type, ...headers }).map(([k, v]) => [k.toLowerCase(), v])), arrayBuffer: async () => body });
// Map.get is enough for headers in the fake
const deps = (fetch, clk = instant(), extra = {}) => ({ fetch, scheduler: mkSched(clk), lookup: publicDns, sleep: clk.sleep, ...extra });

test("URL validation: schemes, credentials, ports", () => {
  assert.equal(validateImageUrl("https://cdn.shopify.com/a.jpg?v=1").ok, true);
  for (const bad of ["ftp://x.com/a.jpg", "file:///etc/passwd", "javascript:alert(1)", "data:image/png;base64,AA", "not a url", "", null, "https://u:p@cdn.shopify.com/a.jpg", "https://cdn.shopify.com:8443/a.jpg"])
    assert.equal(validateImageUrl(bad).ok, false, String(bad));
});

test("URL validation: SSRF - private, loopback, link-local, metadata, odd encodings", () => {
  for (const bad of ["http://localhost/a.jpg", "http://127.0.0.1/a.jpg", "http://10.0.0.5/a.jpg", "http://192.168.1.1/a", "http://172.16.0.1/a", "http://172.31.255.1/a",
    "http://169.254.169.254/latest/meta-data", "http://0.0.0.0/a", "http://2130706433/a", "http://0x7f.1/a", "http://[::1]/a", "http://[fd00::1]/a", "http://[fe80::1]/a",
    "http://[::ffff:127.0.0.1]/a", "http://foo.internal/a", "http://printer.local/a", "http://intranet/a", "http://100.64.0.1/a"])
    assert.equal(validateImageUrl(bad).ok, false, bad);
  assert.equal(validateImageUrl("http://172.32.0.1/a.jpg").ok, true); // outside 172.16/12
});

test("http is upgraded to https for the Myntra and Shopify CDNs only", () => {
  const a = validateImageUrl("http://assets.myntassets.com/assets/images/1/a.jpg");
  assert.equal(a.url, "https://assets.myntassets.com/assets/images/1/a.jpg");
  assert.equal(a.upgraded, true);
  assert.equal(validateImageUrl("http://example.com/a.jpg").url, "http://example.com/a.jpg");
});

test("Myntra size templates get concrete values", () => {
  assert.equal(fillMyntraTemplate("https://assets.myntassets.com/h_($height),q_($qualityPercentage),w_($width)/v1/a.jpg"), "https://assets.myntassets.com/h_1200,q_90,w_1200/v1/a.jpg");
});

test("pickSourceUrls: importMeta first, unique, max 4, bad ones reported", () => {
  const doc = { pictures: [], importMeta: { imageUrls: ["https://a.com/1.jpg", "https://a.com/1.jpg", "http://127.0.0.1/x.jpg", "https://a.com/2.jpg", "https://a.com/3.jpg", "https://a.com/4.jpg", "https://a.com/5.jpg"] } };
  const p = pickSourceUrls(doc, 4);
  assert.deepEqual(p.urls.map((u) => u.slice(-5)), ["1.jpg", "2.jpg", "3.jpg", "4.jpg"]);
  assert.equal(p.rejected.length, 1);
  assert.deepEqual(pickSourceUrls({ pictures: ["https://a.com/z.jpg"] }).urls, ["https://a.com/z.jpg"]);
});

test("scheduler: at least 1s between requests to one host, max 2 hosts, max 4 in flight", async () => {
  const clk = instant();
  const s = mkSched(clk);
  const starts = [];
  await Promise.all([1, 2, 3].map(() => s.run("a.com", async () => { starts.push(clk.now()); })));
  assert.deepEqual(starts, [0, 1000, 2000]);
  let live = 0, maxLive = 0; const hostsLive = new Set(); let maxHosts = 0;
  const s2 = new Scheduler({ now: clk.now, sleep: async () => {}, perHostIntervalMs: 0 });
  await Promise.all(["a", "b", "c", "d", "e", "a", "b"].map((h) => s2.run(h, async () => {
    live++; hostsLive.add(h); maxLive = Math.max(maxLive, live); maxHosts = Math.max(maxHosts, hostsLive.size);
    await new Promise((r) => setTimeout(r, 5)); live--; hostsLive.delete(h);
  })));
  assert.ok(maxHosts <= 2, `hosts ${maxHosts}`);
  assert.ok(maxLive <= 4);
});

test("fetch ok: sends UA, requires image type, returns bytes", async () => {
  const body = await png(300, 300);
  let seen;
  const f = async (url, init) => { seen = init; return resp(200, { body }); };
  const r = await fetchImage("https://cdn.shopify.com/a.png", deps(f));
  assert.equal(r.status, "ok");
  assert.equal(seen.headers["User-Agent"], "GlowVai-catalogue-importer/1.0");
  assert.equal(seen.redirect, "manual");
});

test("fetch: 404/410 are dead, other 4xx invalid, html and svg rejected", async () => {
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(404)))).status, "dead");
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(410)))).status, "dead");
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(403)))).status, "invalid");
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(200, { type: "text/html", body: Buffer.from("<html>") })))).reason, "bad_content_type:text/html");
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(200, { type: "image/svg+xml", body: Buffer.from("<svg/>") })))).status, "invalid");
});

test("fetch: size limit by header and by body", async () => {
  const big = Buffer.alloc(11 * 1024 * 1024);
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(200, { body: big, headers: { "content-length": String(big.length) } })))).reason, "too_large");
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(async () => resp(200, { body: big })))).reason, "too_large");
});

test("fetch: retries 429/5xx/timeout up to 2 times with backoff, then reports error", async () => {
  const clk = instant();
  let n = 0;
  const f = async () => { n++; return resp(n < 3 ? 503 : 200, { body: Buffer.from([1]) }); };
  const r = await fetchImage("https://a.com/x.jpg", deps(f, clk));
  assert.equal(r.status, "ok"); assert.equal(n, 3);
  assert.ok(clk.slept.includes(1000) && clk.slept.includes(2000));
  n = 0;
  const always = async () => { n++; return resp(429); };
  assert.deepEqual([(await fetchImage("https://a.com/x.jpg", deps(always))).status, n], ["error", 3]);
  n = 0;
  const timeout = async () => { n++; throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
  const t = await fetchImage("https://a.com/x.jpg", deps(timeout));
  assert.deepEqual([t.reason, n], ["timeout", 3]);
});

test("fetch: max 3 redirects, each hop re-validated (no redirect into private space)", async () => {
  let n = 0;
  const loop = async () => { n++; return resp(302, { headers: { location: `/r${n}` } }); };
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(loop))).reason, "too_many_redirects");
  assert.equal(n, 4);
  const evil = async () => resp(302, { headers: { location: "http://169.254.169.254/latest" } });
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(evil))).reason, "private_address");
  const body = await png(300, 300);
  let c = 0;
  const ok = async () => (c++ < 2 ? resp(301, { headers: { location: "https://b.com/y.png" } }) : resp(200, { body }));
  assert.equal((await fetchImage("https://a.com/x.jpg", deps(ok))).status, "ok");
});

test("fetch: a public name resolving to a private address is refused", async () => {
  let called = false;
  const r = await fetchImage("https://sneaky.example.com/a.jpg", { ...deps(async () => { called = true; return resp(200); }), lookup: async () => [{ address: "10.0.0.1" }] });
  assert.equal(r.reason, "resolves_to_private_address");
  assert.equal(called, false);
});

test("processImage: resize to 1200 without upscaling, WebP, rejects small and undecodable", async () => {
  const big = await processImage(await png(2400, 1600), sharp);
  assert.equal(big.ok, true);
  assert.deepEqual([big.width, big.height], [1200, 800]);
  assert.equal((await sharp(big.buf).metadata()).format, "webp");
  const mid = await processImage(await png(500, 300), sharp);
  assert.deepEqual([mid.width, mid.height], [500, 300]);
  assert.equal((await processImage(await png(150, 900), sharp)).reason, "too_small");
  assert.equal((await processImage(Buffer.from("not an image"), sharp)).reason, "undecodable");
});

test("processImage: auto-rotates by EXIF and strips metadata", async () => {
  const src = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#369" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const out = await processImage(src, sharp);
  assert.deepEqual([out.width, out.height], [300, 400]);
  const meta = await sharp(out.buf).metadata();
  assert.equal(meta.exif, undefined);
});

function fakeStorage(existing = []) {
  const objs = new Map(existing.map((p) => [p, Buffer.alloc(1)])); const uploads = [];
  return { objs, uploads, exists: async (p) => objs.has(p), upload: async (p, b, o) => { objs.set(p, b); uploads.push({ p, o }); },
    deletePrefix: async (pre) => { let n = 0; for (const k of [...objs.keys()]) if (k.startsWith(pre)) { objs.delete(k); n++; } return n; } };
}
const imgFetch = (map) => async (url) => (map[url] instanceof Buffer ? resp(200, { body: map[url] }) : resp(map[url] ?? 404));

test("processProduct: deterministic names, cache header, dedupe, dead + small counted, idempotent re-run", async () => {
  const a = await png(400, 400, "#111"), b = await png(500, 500, "#eee"), tiny = await png(50, 50);
  const map = { "https://a.com/1.png": a, "https://a.com/1-copy.png": a, "https://a.com/2.png": b, "https://a.com/gone.png": 404, "https://a.com/tiny.png": tiny };
  const urls = Object.keys(map);
  const storage = fakeStorage();
  const stats = newStats();
  const d = { ...deps(imgFetch(map)), sharp, storage, bucket: "bkt", urlStyle: "storage" };
  const hosted = await processProduct("ci_x", urls, d, stats);
  assert.deepEqual(hosted.map((h) => h.path), [`catalog/products/ci_x/1-${hash8(a)}.webp`, `catalog/products/ci_x/2-${hash8(b)}.webp`]);
  assert.equal(hosted[0].url, `https://storage.googleapis.com/bkt/catalog/products/ci_x/1-${hash8(a)}.webp`);
  assert.equal(storage.uploads[0].o.cacheControl, "public, max-age=31536000, immutable");
  assert.equal(storage.uploads[0].o.contentType, "image/webp");
  assert.deepEqual([stats.skippedDuplicate, stats.skippedSmall, stats.deadByHost["a.com"], stats.imagesSaved], [1, 1, 1, 2]);
  const stats2 = newStats();
  const again = await processProduct("ci_x", urls, { ...d, scheduler: mkSched(instant()) }, stats2);
  assert.deepEqual(again.map((h) => h.path), hosted.map((h) => h.path));
  assert.deepEqual([stats2.imagesSaved, stats2.imagesAlreadyHosted, storage.uploads.length], [0, 2, 2]);
});

test("publicUrl styles and object path", () => {
  assert.equal(objectPath("p1", 2, "abcd1234"), "catalog/products/p1/2-abcd1234.webp");
  assert.equal(publicUrl("b", "catalog/products/p1/1-a.webp", "firebase"), "https://firebasestorage.googleapis.com/v0/b/b/o/catalog%2Fproducts%2Fp1%2F1-a.webp?alt=media");
});

const staged = (extra = {}) => ({ state: "STAGED", source: "catalogue-import", importBatchId: "b1", pictures: [], importMeta: { imageUrls: ["https://a.com/1.png"] }, ...extra });
function fakeStore(initial) {
  const docs = new Map(Object.entries(initial));
  return { docs,
    queryByBatch: async (b) => [...docs].filter(([, d]) => d.importBatchId === b).map(([id, data]) => ({ id, data })),
    updatePictures: async (id, urls, now) => { const d = docs.get(id); if (!d) return "missing"; if (!canWritePictures(d)) return "skipped_published";
      const p = picturesPatch(urls, now); docs.set(id, { ...d, pictures: p.pictures, updatedAt: p.updatedAt, importMeta: { ...d.importMeta, imagesDoneAt: now } }); return "updated"; },
    clearPictures: async (id) => { docs.set(id, { ...docs.get(id), pictures: [] }); } };
}

test("only STAGED import docs may be written; published or copied ones are untouched", async () => {
  assert.equal(canWritePictures(staged()), true);
  for (const bad of [staged({ state: "PUBLISHED" }), staged({ state: undefined }), staged({ source: "vendor" }), null]) assert.equal(canWritePictures(bad), false);
  const a = await png(400, 400);
  const map = { "https://a.com/1.png": a };
  const store = fakeStore({ s1: staged(), p1: staged({ state: "PUBLISHED" }) });
  const storage = fakeStorage();
  const docs = await store.queryByBatch("b1");
  const { stats, manifest } = await runImages(docs, { ...deps(imgFetch(map)), sharp, storage, bucket: "bkt", urlStyle: "storage" }, store, { apply: true, nowIso: "2026-01-01T00:00:00Z", maxPerProduct: 4 });
  assert.deepEqual([stats.productsDone, stats.productsSkippedPublished], [1, 1]);
  assert.deepEqual(Object.keys(manifest), ["s1"]);
  assert.equal(store.docs.get("s1").pictures.length, 1);
  assert.equal(store.docs.get("s1").importMeta.imagesDoneAt, "2026-01-01T00:00:00Z");
  assert.deepEqual(store.docs.get("p1").pictures, []);
  assert.equal(storage.uploads.length, 1);
});

test("a doc whose images all fail keeps its pictures untouched; --limit caps products", async () => {
  const store = fakeStore({ s1: staged({ pictures: ["keep"] }), s2: staged(), s3: staged() });
  const docs = await store.queryByBatch("b1");
  const r = await runImages(docs, { ...deps(imgFetch({})), sharp, storage: fakeStorage(), bucket: "b" }, store, { apply: true, limit: 2, nowIso: "n" });
  assert.deepEqual([r.stats.products, r.stats.productsNoImages, r.stats.productsDone], [2, 2, 0]);
  assert.deepEqual(store.docs.get("s1").pictures, ["keep"]);
});

test("rollback selection and execution: batch + STAGED only, deletes only that product's prefix", async () => {
  const docs = [{ id: "a", data: staged() }, { id: "b", data: staged({ state: "PUBLISHED" }) }, { id: "c", data: staged({ importBatchId: "b2" }) }, { id: "d", data: { state: "STAGED", importBatchId: "b1" } }];
  assert.deepEqual(selectRollbackImages(docs, "b1"), ["a"]);
  assert.deepEqual(selectRollbackImages(docs, ""), []);
  const store = fakeStore({ a: staged({ pictures: ["x"] }), b: staged({ state: "PUBLISHED", pictures: ["y"] }), c: staged({ importBatchId: "b2" }) });
  const storage = fakeStorage(["catalog/products/a/1-aaaaaaaa.webp", "catalog/products/b/1-bbbbbbbb.webp", "catalog/products/ab/1-cccccccc.webp"]);
  assert.equal((await runRollbackImages(store, storage, "b1", { apply: false })).cleared, 0);
  assert.equal(storage.objs.size, 3);
  const r = await runRollbackImages(store, storage, "b1", { apply: true });
  assert.deepEqual(r, { inBatch: 2, eligible: 1, keptBecausePublished: 1, cleared: 1, objectsDeleted: 1 });
  assert.deepEqual([...storage.objs.keys()].sort(), ["catalog/products/ab/1-cccccccc.webp", "catalog/products/b/1-bbbbbbbb.webp"]);
  assert.deepEqual(store.docs.get("a").pictures, []);
  assert.deepEqual(store.docs.get("b").pictures, ["y"]);
});

test("args", () => {
  const o = parseArgs(["--batch", "b", "--project", "p", "--limit", "10", "--max-per-product", "3", "--apply", "--bucket", "x"]);
  assert.deepEqual([o.batch, o.limit, o.maxPerProduct, o.apply, o.bucket], ["b", 10, 3, true, "x"]);
  assert.equal(parseArgs([]).apply, false);
  assert.equal(parseArgs([]).maxPerProduct, 4);
});
