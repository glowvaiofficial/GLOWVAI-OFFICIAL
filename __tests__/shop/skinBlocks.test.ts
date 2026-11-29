import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { HOME_BLOCK_IDS, INGREDIENT_CHIPS_MAX, readBlockSettings, readHomeLayout } from "@/lib/shop/homeLayout";
import { DEFAULT_INGREDIENTS, heroHoisted, homeSequence, ingredientChips, skinTodayPinned } from "@/glowvai-app/features/shop/lib/homeModel";
import { DEFAULT_BLOCK_ORDER, readLayoutResponse } from "@/glowvai-app/features/shop/lib/useHomeLayout";

const blk = (id: string, settings?: Record<string, unknown>, enabled = true) => ({ id, enabled, position: 0, ...(settings ? { settings } : {}) });

describe("skin-first blocks: back-compat default", () => {
  test("a layout saved before these blocks gets them on, in today's places", () => {
    const old = ["hero", "mini-banners", "offers", "categories", "promos", "deals", "reorder", "product-rails", "brands", "trust", "help-gift", "footer"];
    const order = readHomeLayout({ blocks: old.map((id, i) => ({ id, enabled: true, position: i })) });
    assert.equal(order[0], "skin-today");
    assert.deepEqual(order.slice(1, 4), ["hero", "concern-lenses", "ingredients"]);
    const seq = homeSequence(order);
    assert.ok(skinTodayPinned(seq));
    assert.deepEqual(heroHoisted(seq), ["concerns", "ingredients"]);
  });
  test("with nothing saved, the built-in order and the shop's own order agree on the new blocks", () => {
    assert.deepEqual(readHomeLayout(undefined).slice(0, 4), ["skin-today", "hero", "concern-lenses", "ingredients"]);
    assert.deepEqual(DEFAULT_BLOCK_ORDER.slice(0, 4), ["skin-today", "hero", "concern-lenses", "ingredients"]);
    assert.ok((HOME_BLOCK_IDS as readonly string[]).includes("ingredients"));
  });
  test("switched off blocks draw nothing; moved blocks draw where the admin put them", () => {
    const off = readHomeLayout({ blocks: [blk("skin-today", undefined, false), blk("hero"), blk("concern-lenses", undefined, false), blk("ingredients")] });
    const seq = homeSequence(off);
    assert.ok(!seq.includes("skin-today") && !seq.includes("concerns"));
    assert.deepEqual(heroHoisted(seq), ["ingredients"]);
    const moved = homeSequence(["hero", "categories", "concern-lenses", "footer"]);
    assert.deepEqual(heroHoisted(moved), []);
    assert.ok(moved.includes("concerns"));
    assert.ok(!skinTodayPinned(homeSequence(["hero", "skin-today"])));
  });
  test("the concern lenses no longer ride along with the product rows", () => {
    assert.ok(!homeSequence(["product-rails"]).includes("concerns"));
  });
});

describe("skin-first blocks: content", () => {
  test("skin-today: listed when on with the admin's text; a bad or long field keeps the built-in text", () => {
    const got = readBlockSettings({ blocks: [blk("skin-today", { title: "", skinToday: { title: "Your glow today", subtitle: "x".repeat(121), primaryLabel: "Scan now", secondaryLabel: "Quiz <b>" } })] });
    assert.deepEqual(got["skin-today"]?.skinToday, { title: "Your glow today", subtitle: "", primaryLabel: "Scan now", secondaryLabel: "" });
    assert.deepEqual(readBlockSettings({ blocks: [blk("skin-today")] })["skin-today"]?.skinToday, { title: "", subtitle: "", primaryLabel: "", secondaryLabel: "" });
    assert.equal(readBlockSettings({ blocks: [blk("skin-today", {}, false)] })["skin-today"], undefined);
  });
  test("concern-lenses: listed when on, with an optional title", () => {
    assert.equal(readBlockSettings({ blocks: [blk("concern-lenses", { title: "Shop by skin goal", items: [] })] })["concern-lenses"]?.title, "Shop by skin goal");
    assert.equal(readBlockSettings({ blocks: [blk("concern-lenses")] })["concern-lenses"]?.title, "");
    assert.equal(readBlockSettings({ blocks: [blk("concern-lenses", {}, false)] })["concern-lenses"], undefined);
  });
  test("ingredients: up to 12 chips, bad ones dropped, term optional", () => {
    const items = [{ label: "Niacinamide", sub: "niacinamide serum", link: "", image: "" }, { label: "", sub: "", link: "", image: "" }, { label: "Zinc", sub: "", link: "", image: "" }, ...Array.from({ length: 14 }, (_, i) => ({ label: "I" + i, sub: "", link: "", image: "" }))];
    const got = readBlockSettings({ blocks: [blk("ingredients", { title: "Actives", items })] }).ingredients!;
    assert.equal(got.items.length, INGREDIENT_CHIPS_MAX);
    assert.equal(got.items[0].sub, "niacinamide serum");
    assert.equal(got.items[1].label, "Zinc");
    assert.equal(got.title, "Actives");
  });
  test("ingredientChips: empty means the built-in chips, else name plus term", () => {
    assert.deepEqual(ingredientChips(undefined).map((c) => c.label), [...DEFAULT_INGREDIENTS]);
    assert.deepEqual(ingredientChips([]).map((c) => c.term), [...DEFAULT_INGREDIENTS]);
    assert.deepEqual(ingredientChips([{ label: "Retinol", sub: "retinol night" }, { label: "SPF" }]), [{ label: "Retinol", term: "retinol night" }, { label: "SPF", term: "SPF" }]);
  });
  test("the client read keeps the skin-today text and drops it on other blocks", () => {
    const v = readLayoutResponse({ blocks: ["skin-today", "hero", "footer"], settings: { "skin-today": { title: "", items: [], skinToday: { title: "T", subtitle: "", primaryLabel: "P", secondaryLabel: "" } }, hero: { items: [], skinToday: { title: "no" } } } });
    assert.equal(v.settings["skin-today"]?.skinToday?.primaryLabel, "P");
    assert.equal(v.settings.hero?.skinToday, undefined);
  });
});
