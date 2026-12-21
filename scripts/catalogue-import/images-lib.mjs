// Pure-ish helpers for the catalogue photo step (images.mjs). Every outside thing (fetch, DNS, sharp, storage, Firestore, clock) is injected,
// so all of it is testable offline.
import { createHash } from "node:crypto";

export const UA = "GlowVai-catalogue-importer/1.0";
export const LIMITS = { timeoutMs: 20_000, maxBytes: 10 * 1024 * 1024, maxRedirects: 3, retries: 2, minShortSide: 200, maxLongSide: 1200, webpQuality: 82 };
export const OBJECT_PREFIX = "catalog/products";
export const OBJECT_NAME_RE = /^\d+-[0-9a-f]{8}\.webp$/;
// Hosts where a plain-http URL is silently upgraded to https (they serve both and the sheet has http links).
const UPGRADE_HOSTS = [/(^|\.)myntassets\.com$/i, /(^|\.)myntra\.com$/i, /(^|\.)shopify\.com$/i, /(^|\.)shopifycdn\.com$/i];

// ── URL safety ─────────────────────────────────────────────────────────────────────────────────
function ipv4Private(a, b) {
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}
/** true for loopback / private / link-local / reserved addresses (v4 or v6). Not an IP -> false. */
export function isPrivateIp(ip) {
  const s = String(ip).replace(/^\[|\]$/g, "").toLowerCase();
  const m4 = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m4) return ipv4Private(+m4[1], +m4[2]);
  if (!s.includes(":")) return false;
  if (s === "::" || s === "::1") return true;
  if (s.startsWith("::ffff:")) return true; // IPv4-mapped: refuse outright, the v4 form is the one to use
  if (/^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith("64:ff9b") || s.startsWith("2002:")) return true;
  return false;
}

const BAD_HOST = /(^|\.)(localhost|local|internal|localdomain|lan|home|corp)$/i;

/** -> { ok, url, upgraded } | { ok:false, reason }. Never throws. */
export function validateImageUrl(raw) {
  let u;
  try { u = new URL(String(raw ?? "").trim()); } catch { return { ok: false, reason: "not_a_url" }; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, reason: "bad_scheme" };
  if (u.username || u.password) return { ok: false, reason: "credentials_in_url" };
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) return { ok: false, reason: "no_host" };
  if (isPrivateIp(host)) return { ok: false, reason: "private_address" };
  if (/^[0-9.]+$/.test(host) || host.includes(":")) {
    // WHATWG parsing turns 2130706433 / 0x7f.1 into dotted form, so a bare IP literal that survives here is a public one; still only on std ports
  } else if (BAD_HOST.test(host) || !host.includes(".")) return { ok: false, reason: "private_host" };
  let upgraded = false;
  if (u.protocol === "http:" && UPGRADE_HOSTS.some((r) => r.test(host))) { u.protocol = "https:"; upgraded = true; }
  if (u.port && !((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80"))) return { ok: false, reason: "bad_port" };
  return { ok: true, url: u.toString(), host, upgraded };
}

/** Myntra size templates like .../h_($height),q_($qualityPercentage),w_($width)/v1/assets/... get concrete values. */
export function fillMyntraTemplate(url) {
  return url
    .replace(/\(\$height\)|%28%24height%29/gi, String(LIMITS.maxLongSide))
    .replace(/\(\$width\)|%28%24width%29/gi, String(LIMITS.maxLongSide))
    .replace(/\(\$qualityPercentage\)|%28%24qualityPercentage%29/gi, "90");
}

/** The source URLs of one product doc: importMeta.imageUrls, else pictures. Unique, first `max`, each validated. */
export function pickSourceUrls(doc, max = 4) {
  const raw = doc?.importMeta?.imageUrls?.length ? doc.importMeta.imageUrls : Array.isArray(doc?.pictures) ? doc.pictures : [];
  const out = [];
  const seen = new Set();
  const rejected = [];
  for (const r of raw) {
    if (typeof r !== "string" || !r.trim()) continue;
    const v = validateImageUrl(fillMyntraTemplate(r.trim()));
    if (!v.ok) { rejected.push({ url: r, reason: v.reason }); continue; }
    if (seen.has(v.url)) continue;
    seen.add(v.url);
    out.push(v.url);
    if (out.length >= max) break;
  }
  return { urls: out, rejected };
}

// ── Scheduling: 1 request/second/host, 2 hosts at once, 4 in flight ────────────────────────────
export class Scheduler {
  constructor({ perHostIntervalMs = 1000, maxHosts = 2, maxGlobal = 4, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    Object.assign(this, { perHostIntervalMs, maxHosts, maxGlobal, now, sleep });
    this.active = 0; this.hosts = new Map(); this.waiters = []; this.nextStart = new Map();
  }
  _pump() {
    for (let i = 0; i < this.waiters.length;) {
      const w = this.waiters[i];
      const h = this.hosts.get(w.host) ?? 0;
      // one in flight per host; at most maxHosts distinct hosts; maxGlobal total
      if (this.active < this.maxGlobal && h === 0 && this.hosts.size < this.maxHosts) {
        this.waiters.splice(i, 1);
        this.active++; this.hosts.set(w.host, 1);
        w.resolve();
      } else i++;
    }
  }
  _release(host) {
    this.active--; this.hosts.delete(host); this._pump();
  }
  /** Runs fn once a slot is free and the host's spacing has elapsed. */
  async run(host, fn) {
    await new Promise((resolve) => { this.waiters.push({ host, resolve }); this._pump(); });
    try {
      const wait = Math.max(0, (this.nextStart.get(host) ?? 0) - this.now());
      if (wait > 0) await this.sleep(wait);
      this.nextStart.set(host, this.now() + this.perHostIntervalMs);
      return await fn();
    } finally { this._release(host); }
  }
}

// ── Fetching ───────────────────────────────────────────────────────────────────────────────────
async function readCapped(res, maxBytes) {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > maxBytes) return { tooBig: true };
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { try { await reader.cancel(); } catch { /* ignore */ } return { tooBig: true }; }
      chunks.push(value);
    }
    return { bytes: Buffer.concat(chunks.map((c) => Buffer.from(c))) };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length > maxBytes ? { tooBig: true } : { bytes: buf };
}

const defaultLookup = async (host) => {
  const { lookup } = await import("node:dns/promises");
  return lookup(host, { all: true });
};

/**
 * Fetches one image. Never throws. Result: { status:"ok", bytes, contentType, finalUrl, attempts }
 * or { status:"dead"|"invalid"|"error", reason, httpStatus? } where dead = 404/410.
 * deps: { fetch, scheduler, lookup?, sleep?, limits? }
 */
export async function fetchImage(url, deps) {
  const L = { ...LIMITS, ...(deps.limits ?? {}) };
  const sleep = deps.sleep ?? deps.scheduler.sleep;
  const lookup = deps.lookup ?? defaultLookup;
  let current = fillMyntraTemplate(url);
  let hops = 0, attempts = 0;
  for (;;) {
    const v = validateImageUrl(current);
    if (!v.ok) return { status: "invalid", reason: v.reason };
    // DNS check: a public-looking name must not resolve to a private address
    if (!/^[0-9.]+$/.test(v.host) && !v.host.includes(":")) {
      try {
        const addrs = await lookup(v.host);
        if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return { status: "invalid", reason: "resolves_to_private_address" };
      } catch { return { status: "error", reason: "dns_failed" }; }
    }
    let res, failure;
    for (let attempt = 0; attempt <= L.retries; attempt++) {
      attempts++;
      failure = null;
      try {
        res = await deps.scheduler.run(v.host, () => deps.fetch(v.url, {
          redirect: "manual", headers: { "User-Agent": UA, Accept: "image/*" }, signal: AbortSignal.timeout(L.timeoutMs),
        }));
      } catch (e) {
        failure = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timeout" : "network_error";
        res = null;
      }
      if (res && (res.status === 429 || res.status >= 500)) failure = `http_${res.status}`;
      if (!failure) break;
      if (res?.body?.cancel) { try { await res.body.cancel(); } catch { /* ignore */ } }
      if (attempt < L.retries) {
        const ra = Number(res?.headers?.get?.("retry-after"));
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : 1000 * 2 ** attempt);
      }
    }
    if (failure) return { status: "error", reason: failure, attempts };
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      if (++hops > L.maxRedirects) return { status: "invalid", reason: "too_many_redirects" };
      try { current = new URL(res.headers.get("location"), v.url).toString(); } catch { return { status: "invalid", reason: "bad_redirect" }; }
      continue;
    }
    if (res.status === 404 || res.status === 410) return { status: "dead", reason: `http_${res.status}`, httpStatus: res.status };
    if (res.status < 200 || res.status >= 300) return { status: "invalid", reason: `http_${res.status}`, httpStatus: res.status };
    const type = String(res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/") || type === "image/svg+xml") return { status: "invalid", reason: `bad_content_type:${type || "none"}` };
    let body;
    try { body = await readCapped(res, L.maxBytes); } catch { return { status: "error", reason: "read_failed", attempts }; }
    if (body.tooBig) return { status: "invalid", reason: "too_large" };
    if (!body.bytes.length) return { status: "invalid", reason: "empty_body" };
    return { status: "ok", bytes: body.bytes, contentType: type, finalUrl: v.url, attempts };
  }
}

// ── Processing (sharp injected) ────────────────────────────────────────────────────────────────
/** -> { ok, buf, width, height } | { ok:false, reason:"undecodable"|"too_small" } */
export async function processImage(bytes, sharp, limits = LIMITS) {
  try {
    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height) return { ok: false, reason: "undecodable" };
    if (Math.min(meta.width, meta.height) < limits.minShortSide) return { ok: false, reason: "too_small" };
    const { data, info } = await sharp(bytes)
      .rotate() // honour EXIF orientation; metadata is dropped because withMetadata() is never called
      .resize({ width: limits.maxLongSide, height: limits.maxLongSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: limits.webpQuality })
      .toBuffer({ resolveWithObject: true });
    return { ok: true, buf: data, width: info.width, height: info.height };
  } catch { return { ok: false, reason: "undecodable" }; }
}

// ── Names ──────────────────────────────────────────────────────────────────────────────────────
export const hash8 = (bytes) => createHash("sha256").update(bytes).digest("hex").slice(0, 8);
export const objectPath = (productId, n, h8) => `${OBJECT_PREFIX}/${productId}/${n}-${h8}.webp`;
export function publicUrl(bucket, path, style = "storage") {
  return style === "firebase"
    ? `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`
    : `https://storage.googleapis.com/${bucket}/${path}`;
}
/** True if the URL is one of our hosted objects for this product (used by rollback). */
export const hostedPrefix = (productId) => `${OBJECT_PREFIX}/${productId}/`;

// ── Firestore guards ───────────────────────────────────────────────────────────────────────────
/** Pictures may only be written on a STAGED import doc (never a published / copied one). */
export const canWritePictures = (data) => !!data && data.state === "STAGED" && data.source === "catalogue-import";
export const picturesPatch = (urls, nowIso) => ({ pictures: urls, updatedAt: nowIso, "importMeta.imagesDoneAt": nowIso });

export function selectRollbackImages(docs, batchId) {
  if (!batchId) return [];
  return docs.filter((d) => d.data?.importBatchId === batchId && canWritePictures(d.data)).map((d) => d.id);
}

// ── Orchestration ──────────────────────────────────────────────────────────────────────────────
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return "unknown"; } };
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };

export function newStats() {
  return { products: 0, productsDone: 0, productsSkippedPublished: 0, productsNoImages: 0, imagesSaved: 0, imagesAlreadyHosted: 0, bytesBefore: 0, bytesAfter: 0,
    deadByHost: {}, skippedSmall: 0, skippedDuplicate: 0, invalid: [], errors: [], rejectedUrls: 0 };
}

/**
 * One product: fetch -> process -> upload. Returns { urls, items }. Never throws for bad images.
 * deps: { fetch, scheduler, lookup?, sharp, storage:{exists,upload}, bucket, urlStyle }
 */
export async function processProduct(id, urls, deps, stats) {
  const hosted = [];
  const seen = new Set();
  let n = 0;
  for (const src of urls) {
    const got = await fetchImage(src, deps);
    if (got.status === "dead") { bump(stats.deadByHost, hostOf(src)); continue; }
    if (got.status !== "ok") { (got.status === "error" ? stats.errors : stats.invalid).push({ id, url: src, reason: got.reason }); continue; }
    const srcHash = hash8(got.bytes);
    if (seen.has(srcHash)) { stats.skippedDuplicate++; continue; }
    const out = await processImage(got.bytes, deps.sharp, deps.limits);
    if (!out.ok) {
      if (out.reason === "too_small") stats.skippedSmall++; else stats.invalid.push({ id, url: src, reason: out.reason });
      continue;
    }
    const outHash = hash8(out.buf);
    if (seen.has(outHash)) { stats.skippedDuplicate++; continue; }
    seen.add(srcHash); seen.add(outHash);
    n++;
    const path = objectPath(id, n, srcHash); // named from the SOURCE bytes: stable across sharp versions, so re-runs find the same object
    try {
      if (await deps.storage.exists(path)) stats.imagesAlreadyHosted++;
      else {
        await deps.storage.upload(path, out.buf, { contentType: "image/webp", cacheControl: "public, max-age=31536000, immutable" });
        stats.imagesSaved++;
      }
    } catch (e) { n--; stats.errors.push({ id, url: src, reason: `upload_failed:${String(e?.message ?? e).slice(0, 80)}` }); continue; }
    stats.bytesBefore += got.bytes.length; stats.bytesAfter += out.buf.length;
    hosted.push({ path, url: publicUrl(deps.bucket, path, deps.urlStyle), source: src });
  }
  return hosted;
}

/**
 * docs: [{id, data}]. store: { updatePictures(id, urls, nowIso) -> "updated"|"skipped_published"|"missing" }.
 * opts: { apply, maxPerProduct, limit, concurrency, nowIso }
 */
export async function runImages(docs, deps, store, opts) {
  const stats = newStats();
  const manifest = {};
  const todo = [];
  for (const d of docs) {
    if (!canWritePictures(d.data)) { stats.productsSkippedPublished++; continue; }
    todo.push(d);
    if (opts.limit && todo.length >= opts.limit) break;
  }
  stats.products = todo.length;
  const queue = [...todo];
  const worker = async () => {
    for (let d = queue.shift(); d; d = queue.shift()) {
      const { urls, rejected } = pickSourceUrls(d.data, opts.maxPerProduct ?? 4);
      stats.rejectedUrls += rejected.length;
      for (const r of rejected) stats.invalid.push({ id: d.id, url: r.url, reason: r.reason });
      if (!urls.length) { stats.productsNoImages++; continue; }
      const hosted = await processProduct(d.id, urls, deps, stats);
      if (!hosted.length) { stats.productsNoImages++; continue; }
      manifest[d.id] = hosted;
      const r = await store.updatePictures(d.id, hosted.map((h) => h.url), opts.nowIso);
      if (r === "updated") stats.productsDone++;
      else { stats.productsSkippedPublished++; delete manifest[d.id]; }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker));
  return { stats, manifest };
}

/** Rollback. store: { queryByBatch, clearPictures(id) }, storage: { deletePrefix(prefix)->count } */
export async function runRollbackImages(store, storage, batchId, opts) {
  const docs = await store.queryByBatch(batchId);
  const ids = selectRollbackImages(docs, batchId);
  const counts = { inBatch: docs.length, eligible: ids.length, keptBecausePublished: docs.length - ids.length, cleared: 0, objectsDeleted: 0 };
  if (!opts.apply) return counts;
  for (const id of ids) {
    counts.objectsDeleted += await storage.deletePrefix(hostedPrefix(id));
    await store.clearPictures(id);
    counts.cleared++;
  }
  return counts;
}

export function renderReport(batchId, stats, mode, bucket) {
  const pct = stats.bytesBefore ? Math.round((1 - stats.bytesAfter / stats.bytesBefore) * 100) : 0;
  const dead = Object.entries(stats.deadByHost).map(([h, n]) => `${h}: ${n}`).join(", ") || "none";
  return [
    `# Catalogue photos - batch ${batchId} (${mode})`, "",
    `- Bucket: ${bucket}`,
    `- Products considered: ${stats.products}; done: ${stats.productsDone}; no usable image: ${stats.productsNoImages}; skipped (published/missing): ${stats.productsSkippedPublished}`,
    `- Images uploaded: ${stats.imagesSaved}; already hosted: ${stats.imagesAlreadyHosted}`,
    `- Bytes before ${stats.bytesBefore}, after ${stats.bytesAfter} (${pct}% smaller)`,
    `- Dead links (404/410) by host: ${dead}`,
    `- Skipped under ${LIMITS.minShortSide}px: ${stats.skippedSmall}; duplicates: ${stats.skippedDuplicate}; rejected URLs: ${stats.rejectedUrls}`,
    `- Invalid: ${stats.invalid.length}; errors: ${stats.errors.length}`, "",
    ...stats.errors.slice(0, 50).map((e) => `  - error ${e.id} ${e.reason} ${e.url}`),
  ].join("\n") + "\n";
}
