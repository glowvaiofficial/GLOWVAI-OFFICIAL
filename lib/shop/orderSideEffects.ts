// What follows a placed cash-on-delivery order but is not part of it: the customer's push and the offer push to nearby
// stores. With `defer` they run after the answer is sent (the order is already written and the answer does not depend
// on them); without it (the subscription run) they are awaited. Both tasks never throw. Pure: no Firestore, no Next.
export type DeferFn = (task: () => Promise<unknown>) => void;

export interface OrderSideEffects {
  notifyCustomer: () => Promise<void>;
  offerToStores: () => Promise<void>;
}

export async function runOrderSideEffects(online: boolean, fx: OrderSideEffects, defer?: DeferFn): Promise<void> {
  // Online orders are notified and offered once the payment is confirmed (payments/razorpay/verify).
  if (online) return;
  const work = () => Promise.all([fx.notifyCustomer(), fx.offerToStores()]).then(() => undefined);
  if (defer) {
    defer(work);
    return;
  }
  await work();
}
