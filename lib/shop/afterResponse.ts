// Work that must not delay the customer's answer (push notifications, vendor offers) runs after the response is sent.
// On Vercel `after()` keeps the function alive until the work is done; outside a request (tests, scripts) it is not
// available, so the work runs right away and its failure is only logged. Never throws.
import { after } from "next/server";

export type Defer = (task: () => Promise<unknown>) => void;

export const deferAfterResponse: Defer = (task) => {
  const safe = async () => {
    try {
      await task();
    } catch (err) {
      console.error("[after-response] task failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
};
