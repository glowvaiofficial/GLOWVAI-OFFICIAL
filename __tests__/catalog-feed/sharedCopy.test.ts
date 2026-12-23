// The shared copy of the catalogue: a new server instance must not read the whole catalogue again.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createFeedCache, snapshotFromText, snapshotToText, buildFull, FULL_REFRESH_MS, type FeedSource, type RawProduct, type SnapshotStore } from "../../lib/catalog/feed";
import { packParts, unpackParts } from "../../lib/catalog/feedParts";

const T0 = 1_800_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();
const doc = (id: string, at: number, over: Record<string, unknown> = {}): RawProduct => ({
  id, data: { status: "PUBLISHED_V2", productName: `Serum ${id}`, brandName: "Acme", brandPrice: 500, pictures: ["https://x.test/a.jpg"], updatedAt: iso(at), ...over },
});

function world() {
  const w = { docs: ["a", "b", "c"].map((id, i) => doc(id, T0 - 60_000 + i * 5000)), saved: null as string | null, now: T0, read: 0, full: 0, saves: 0, storeFails: false };
  const live = (d: RawProduct) => String(d.data.status).startsWith("PUBLISHED");
  const take = (list: RawProduct[]) => { w.read += list.length; return list; };
  const after = (d: RawProduct, ms: number) => Date.parse(String(d.data.updatedAt)) > ms;
  const source: FeedSource = {
    async full() { w.full++; return take(w.docs.filter(live)); },
    async delta(ms) { return take(w.docs.filter((d) => after(d, ms))); },
    async unlisted(ms) { return take(w.docs.filter((d) => !live(d) && after(d, ms))); },
  };
  const store: SnapshotStore = {
    async load() { if (w.storeFails) throw new Error("down"); return w.saved; },
    async save(text) { if (w.storeFails) throw new Error("down"); w.saves++; w.saved = text; },
  };
  const instance = () => createFeedCache({ source, store, now: () => w.now, log: () => undefined });
  return { w, instance };
}
const idsOf = async (c: ReturnType<typeof createFeedCache>) => (await c.get())!.rows.map((r) => r.id);

describe("shared catalogue copy", () => {
  test("the first instance reads each published product once, not twice", async () => {
    const { w, instance } = world();
    await instance().get();
    assert.equal(w.read, 3);
    assert.equal(w.saves, 1);
  });

  test("the next instances start from the copy: no full read, same content and version", async () => {
    const { w, instance } = world();
    const first = await instance().get();
    for (let i = 0; i < 20; i++) {
      const next = await instance().get();
      assert.deepEqual(next!.rows, first!.rows);
      assert.equal(next!.version, first!.version);
    }
    assert.equal(w.full, 1);
    assert.equal(w.saves, 1);
  });

  test("a new instance sees a price change, a new product and a removal made after the copy was saved", async () => {
    const { w, instance } = world();
    await instance().get();
    w.docs = [doc("a", T0 + 1000, { brandPrice: 700 }), doc("b", T0 + 2000, { status: "HIDDEN" }), w.docs[2], doc("d", T0 + 3000)];
    w.now = T0 + 10_000;
    const snap = (await instance().get())!;
    assert.deepEqual(snap.rows.map((r) => r.id), ["a", "c", "d"]);
    assert.equal(snap.rows[0].price, 700);
    assert.ok(snap.tombstones.has("b"));
    assert.equal(w.full, 1);
    assert.equal(w.saves, 2);
  });

  test("a copy older than the full refresh time is not used", async () => {
    const { w, instance } = world();
    await instance().get();
    w.now = T0 + FULL_REFRESH_MS;
    await instance().get();
    assert.equal(w.full, 2);
  });

  test("a broken or unreachable copy never stops the shop", async () => {
    const { w, instance } = world();
    w.saved = "{not json";
    assert.deepEqual(await idsOf(instance()), ["a", "b", "c"]);
    w.storeFails = true;
    assert.deepEqual(await idsOf(instance()), ["a", "b", "c"]);
    assert.equal(w.full, 2);
  });

  test("a copy saved in another format, or empty, is refused", () => {
    const text = snapshotToText(buildFull([doc("a", T0)], null, T0));
    assert.equal(snapshotFromText(text)!.rows.length, 1);
    assert.equal(snapshotFromText(text.replace(/"format":\d+/, '"format":999')), null);
    assert.equal(snapshotFromText(snapshotToText(buildFull([], null, T0))), null);
  });
});

describe("pieces", () => {
  const text = JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ i, t: Math.sin(i) })));
  test("cut and joined again", () => {
    const parts = packParts(text, 5000)!;
    assert.ok(parts.length > 1);
    assert.equal(unpackParts(parts), text);
  });
  test("a missing piece or a piece of another build gives null", () => {
    const parts = packParts(text, 5000)!;
    const other = packParts(text + " ", 5000)!;
    assert.equal(unpackParts(parts.slice(0, -1)), null);
    assert.equal(unpackParts([undefined, ...parts.slice(1)]), null);
    assert.equal(unpackParts([parts[0], other[1], ...parts.slice(2)]), null);
  });
  test("too large to share gives null", () => assert.equal(packParts(text, 100), null));
});
