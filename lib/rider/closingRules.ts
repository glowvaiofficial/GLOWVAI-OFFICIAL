// When a rider goes off duty by itself and when it is reminded. Pure rules; ./closing.ts applies them.
import { closingAt } from "../promise/rules";
import { istInstant } from "../shop/slots";

const MIN = 60_000;

/** Only between 9:30 pm and midnight: later the rider may already be up for the morning orders. */
export const riderGoesOff = (x: { online: boolean; onlineChangedAt: number; open: number }, now: number): boolean => x.online && x.open === 0 && now >= closingAt(now) && x.onlineChangedAt < closingAt(now);

/** From 6:45 am (riders are asked from 7) until noon. */
export const riderReminder = (now: number): boolean => now >= istInstant(now, 0, 7) - 15 * MIN && now < istInstant(now, 0, 12);
