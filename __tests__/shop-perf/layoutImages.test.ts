import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { externalizeImages, findLayoutImage, layoutImageId, LAYOUT_IMAGE_PATH } from "../../lib/shop/layoutImages";

const bytes = Buffer.alloc(6000, 7);
const big = `data:image/webp;base64,${bytes.toString("base64")}`;
const small = "data:image/webp;base64,AAAA";
const svg = `data:image/svg+xml;base64,${Buffer.alloc(6000, 1).toString("base64")}`;

describe("layout images", () => {
  test("large image data addresses become short addresses, everything else stays", () => {
    const out = externalizeImages({ hero: { image: big, title: "t" }, settings: { a: { items: [{ image: small }, { image: "https://x.test/a.jpg" }, { image: svg }] } }, n: 3 });
    assert.equal(out.hero.image, LAYOUT_IMAGE_PATH + layoutImageId(big));
    assert.equal(out.hero.title, "t");
    assert.deepEqual(out.settings.a.items.map((i) => i.image), [small, "https://x.test/a.jpg", svg]);
    assert.equal(out.n, 3);
  });
  test("the image is found again by its id, and only by its id", () => {
    const doc = { published: { blocks: [{ id: "hero", settings: { hero: { image: big } } }] } };
    const hit = findLayoutImage(doc, layoutImageId(big));
    assert.ok(hit);
    assert.equal(hit.type, "image/webp");
    assert.deepEqual(hit.bytes, bytes);
    assert.equal(findLayoutImage(doc, "0".repeat(20)), null);
    assert.equal(findLayoutImage(doc, "../etc"), null);
    assert.equal(findLayoutImage({ x: svg }, layoutImageId(svg)), null);
  });
});
