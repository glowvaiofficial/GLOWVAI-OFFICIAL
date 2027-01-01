// Sends one message round to every customer who allowed notifications on the phone and did not switch tips off. All side effects are passed in, so the tests run it
// with fakes; run.ts supplies Firestore, Firebase messaging and the forecast.
//
// At most once: the place in the list is saved BEFORE a page of customers is sent to. If the server stops in the middle, the
// next run goes on after that page, so nobody ever gets the same message twice (a few may miss one).
import type { Nudge, Opened } from "./rules";

export interface Person {
  uid: string;
  pincode: string;
  opened: Opened | null;
}

export interface JobState {
  status: "running" | "done";
  cursor: string | null;
  people: number;
  sent: number;
  failed: number;
}

export interface JobDeps {
  now(): number;
  // Takes the job for this server for a few minutes. Null when it is done or another server has it.
  claim(jobId: string): Promise<JobState | null>;
  save(jobId: string, state: JobState): Promise<void>;
  // The next customers, without those who switched tips off, in a fixed order. `last` is where the next page starts, null after the final page.
  page(cursor: string | null): Promise<{ people: Person[]; last: string | null }>;
  tokens(uid: string): Promise<{ id: string; token: string }[]>;
  // At most SEND_MAX tokens. Gives back the indexes of phones that no longer exist.
  send(tokens: string[], nudge: Nudge): Promise<{ sent: number; failed: number; gone: number[] }>;
  drop(uid: string, ids: string[]): Promise<void>;
}

export const SEND_MAX = 500;
const READ_TOGETHER = 25;
// Customers get different messages, so there are many small groups.
const SEND_TOGETHER = 10;

export type Chooser = (person: Person) => Promise<Nudge | null> | Nudge | null;

/** Runs the job until it is done or the time is up. `untilMs`: no new page starts after it; the next run goes on. */
export async function runJob(deps: JobDeps, jobId: string, pick: Chooser, untilMs: number): Promise<JobState | null> {
  const claimed = await deps.claim(jobId);
  if (!claimed) return null;
  let state = claimed;
  // A phone two accounts signed in on may still be saved under both: it gets the message once.
  const told = new Set<string>();
  while (deps.now() < untilMs) {
    const { people, last } = await deps.page(state.cursor);
    if (last !== null) await deps.save(jobId, { ...state, cursor: last });

    const groups = new Map<string, { nudge: Nudge; phones: { uid: string; id: string; token: string }[] }>();
    let reached = 0;
    for (let i = 0; i < people.length; i += READ_TOGETHER) {
      await Promise.all(
        people.slice(i, i + READ_TOGETHER).map(async (person) => {
          const nudge = await pick(person);
          if (!nudge) return;
          const phones = await deps.tokens(person.uid);
          const fresh = phones.filter((p) => !told.has(p.token));
          if (fresh.length === 0) return;
          for (const p of fresh) told.add(p.token);
          reached += 1;
          const group = groups.get(nudge.key) ?? { nudge, phones: [] };
          group.phones.push(...fresh.map((p) => ({ uid: person.uid, ...p })));
          groups.set(nudge.key, group);
        }),
      );
    }

    let sent = 0;
    let failed = 0;
    const sendTo = async ({ nudge, phones }: { nudge: Nudge; phones: { uid: string; id: string; token: string }[] }) => {
      for (let i = 0; i < phones.length; i += SEND_MAX) {
        const part = phones.slice(i, i + SEND_MAX);
        // One part that fails must not stop the others.
        const report = await deps.send(part.map((p) => p.token), nudge).catch(() => ({ sent: 0, failed: part.length, gone: [] as number[] }));
        sent += report.sent;
        failed += report.failed;
        const gone = new Map<string, string[]>();
        for (const j of report.gone) if (part[j]) gone.set(part[j].uid, [...(gone.get(part[j].uid) ?? []), part[j].id]);
        await Promise.all([...gone].map(([uid, ids]) => deps.drop(uid, ids).catch(() => undefined)));
      }
    };
    const waiting = [...groups.values()];
    for (let i = 0; i < waiting.length; i += SEND_TOGETHER) await Promise.all(waiting.slice(i, i + SEND_TOGETHER).map(sendTo));
    state = { status: last === null ? "done" : "running", cursor: last ?? state.cursor, people: state.people + reached, sent: state.sent + sent, failed: state.failed + failed };
    await deps.save(jobId, state);
    if (last === null) return state;
  }
  return state;
}
