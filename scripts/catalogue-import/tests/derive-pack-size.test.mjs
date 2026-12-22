import test from "node:test";
import assert from "node:assert/strict";
import { derivePackSize, planDocs, applyPlan } from "../derive-pack-size.mjs";

const CASES = [
  ["Vitamin C Serum 30 ml", "30 ml"],
  ["Vitamin C Serum 30ML", "30 ml"],
  ["Face Wash 100 ml", "100 ml"],
  ["Lip Balm 4.5 g", "4.5 g"],
  ["Eye Cream 2.1ml", "2.1 ml"],
  ["Body Lotion 1 kg", "1 kg"],
  ["Face Pack 250 gm", "250 g"],
  ["Face Pack 250 gms", "250 g"],
  ["Shampoo 0.5 L", "0.5 l"],
  ["Shampoo 1 Ltr", "1 l"],
  ["Sheet Mask 10 pcs", "10 pcs"],
  ["Cotton Pads 2-Pcs", "2 pcs"],
  ["Hair Clips pack of 3", "3 pcs"],
  ["Lipstick 05 Tan 6 G", "6 g"],
  ["Kajal 01 Black 0.35g", "0.35 g"],
  ["Sunscreen SPF 50 30ml", "30 ml"],
  ["Sunscreen SPF 50 PA+++ 50 g", "50 g"],
  ["Foundation Shade 120 Ivory 30 ml", "30 ml"],
  ["Face Serum 3 x 10 ml", "3 x 10 ml"],
  ["Nail Polish 9ml", "9 ml"],
  ["Perfume 1.7 fl oz", "1.7 fl oz"],
  ["Cream 50 gram", "50 g"],
  ["Cream 50GM", "50 g"],
  ["Cleanser 200,5 ml", "200.5 ml"],
  ["Cleanser 100 ml (Pack of 1)", ""],
  ["Mini Sunscreen 15 ML", "15 ml"],
  ["Vitamin C 30 ml | 30 ml", "30 ml"],
  ["Face Wash 100 ml Pack of 2", ""],
  // no size / ambiguous: leave alone
  ["Vitamin C Serum", ""],
  ["Vitamin C Serum 30 ml and 50 ml", ""],
  ["Face Wash 100 ml 200 ml", ""],
  ["Kajal 9 g, 2 pcs", ""],
  ["Lipstick 05 Tan", ""],
  ["Sunscreen SPF 50 PA+++", ""],
  ["Aloe Gel 5 Gel Sachets", ""],
  ["Hair Oil 100 mlx", ""],
  ["", ""],
  [null, ""],
];

for (const [name, want] of CASES) {
  test(`derivePackSize(${JSON.stringify(name)}) -> ${JSON.stringify(want)}`, () => assert.equal(derivePackSize(name), want));
}

const doc = (id, data) => ({ id, updateTime: `t-${id}`, data: { state: "STAGED", size: "", volume: "", ...data } });

test("planDocs counts only STAGED docs with empty size", () => {
  const p = planDocs([
    doc("a", { productName: "Serum 30 ml" }),
    doc("b", { productName: "Serum" }),
    doc("c", { productName: "Serum 50 ml", size: "50 ml" }),
    doc("d", { productName: "Serum 50 ml", state: "PUBLISHED" }),
    doc("e", { productName: "Serum 50 ml", volume: "50 ml" }),
  ]);
  assert.equal(p.total, 5);
  assert.equal(p.missing, 2);
  assert.deepEqual(p.fill.map((f) => [f.id, f.value]), [["a", "30 ml"]]);
  assert.deepEqual(p.unresolved.map((u) => u.id), ["b"]);
});

test("applyPlan writes size+volume with the precondition time, chunks of <=50, stops on first error", async () => {
  const fill = Array.from({ length: 120 }, (_, i) => ({ id: `d${i}`, name: "x", value: "30 ml", updateTime: `t${i}` }));
  const calls = [];
  const store = { update: async (id, data, t) => { calls.push([id, data, t]); if (id === "d70") throw new Error("boom"); } };
  const r = await applyPlan({ fill }, store, { pauseMs: 0, log: () => {} });
  assert.equal(r.stoppedAt, "d70");
  assert.equal(r.wrote, 70);
  assert.equal(calls.length, 71);
  assert.equal(calls[0][1].size, "30 ml");
  assert.equal(calls[0][1].volume, "30 ml");
  assert.equal(calls[0][2], "t0");
});
