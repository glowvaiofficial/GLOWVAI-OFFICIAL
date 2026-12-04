import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { runOrderSideEffects } from "../../lib/shop/orderSideEffects";

const make = () => {
  const log: string[] = [];
  return {
    log,
    fx: {
      notifyCustomer: async () => void log.push("customer push"),
      offerToStores: async () => void log.push("store offers"),
    },
  };
};

describe("order side effects", () => {
  test("with defer, nothing runs before the answer: the work is only handed over", async () => {
    const { log, fx } = make();
    const queued: Array<() => Promise<unknown>> = [];
    await runOrderSideEffects(false, fx, (t) => void queued.push(t));
    assert.deepEqual(log, []);
    assert.equal(queued.length, 1);
    await queued[0]!();
    assert.deepEqual([...log].sort(), ["customer push", "store offers"]);
  });
  test("without defer (subscription run) both are awaited", async () => {
    const { log, fx } = make();
    await runOrderSideEffects(false, fx);
    assert.equal(log.length, 2);
  });
  test("an online order sends nothing yet: it is notified once paid", async () => {
    const { log, fx } = make();
    const queued: unknown[] = [];
    await runOrderSideEffects(true, fx, (t) => void queued.push(t));
    assert.deepEqual(log, []);
    assert.equal(queued.length, 0);
  });
  test("the two pushes run side by side, not one after the other", async () => {
    let running = 0;
    let peak = 0;
    const slow = async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 10));
      running--;
    };
    await runOrderSideEffects(false, { notifyCustomer: slow, offerToStores: slow });
    assert.equal(peak, 2);
  });
});
