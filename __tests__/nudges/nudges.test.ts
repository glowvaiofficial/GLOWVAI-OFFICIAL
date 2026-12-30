// The automatic messages (lib/shop/nudges): the words, the calendar, which message goes out when, and that nobody is sent to twice.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BODY_MAX, DAILY, SLOTS, STOCKED, TITLE_MAX, WEATHER, newProductsLine, type Line } from "@/lib/shop/nudges/copy";
import { OCCASIONS } from "@/lib/shop/nudges/calendar";
import { arrivalsDay, dayNumber, istDate, langFor, nextDate, nudgeFor, preview, settingsFrom, slotAt, type NudgeContext } from "@/lib/shop/nudges/rules";
import { kindFrom, townOf } from "@/lib/shop/nudges/weather";
import { runJob, type JobDeps, type JobState } from "@/lib/shop/nudges/job";
import { isQuietHour } from "@/lib/shop/notifications/policy";
import { sanitiseLink } from "@/lib/shop/notifications/inbox";

const every: { where: string; line: Line }[] = [
  ...SLOTS.flatMap((s) => DAILY[s].map((line, i) => ({ where: `${s} ${i}`, line }))),
  ...Object.entries(WEATHER).flatMap(([k, pool]) => pool.map((line, i) => ({ where: `${k} ${i}`, line }))),
  ...OCCASIONS.flatMap((o) => [{ where: `${o.name} day`, line: o.day }, ...(o.eve ? [{ where: `${o.name} eve`, line: o.eve }] : [])]),
];
const on = settingsFrom({ enabled: true });
const ctx = (over: Partial<NudgeContext>): NudgeContext => ({ date: "2027-06-10", slot: "morning", pincode: "500081", weather: null, arrival: null, kinds: on.kinds, ...over });
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+05:30`);

describe("the words", () => {
  for (const { where, line } of every)
    it(where, () => {
      for (const [title, body] of [line.en, line.te]) {
        assert.ok(title.length > 0 && title.length <= TITLE_MAX, `title ${title.length}`);
        assert.ok(body.length > 0 && body.length <= BODY_MAX, `body ${body.length}`);
        assert.doesNotMatch(title + body, /\p{Extended_Pictographic}/u, "no emoji");
        assert.doesNotMatch(title + body, /\b(cure|treat(s|ment)?|heal|guarantee|insurance|free|% off|discount|offer|fair(er|ness)?|whiten)\b/i);
      }
      assert.match(line.te[0] + line.te[1], /[\u0c00-\u0c7f]/, "Telugu script");
      assert.deepEqual(sanitiseLink({ kind: "path", value: line.link }), { kind: "path", value: line.link });
      const words = new URL(line.link, "https://x.test").searchParams.get("q");
      if (words !== null) assert.ok((STOCKED as readonly string[]).includes(words), `"${words}" is not a shelf that stores have`);
    });
  it("every pool is odd, so each line comes round in both languages", () => SLOTS.forEach((s) => assert.equal(DAILY[s].length % 2, 1)));
  it("a long product name is cut", () => assert.ok(newProductsLine("x".repeat(200)).en[1].length <= BODY_MAX));
});

describe("the calendar", () => {
  it("is in order, one per day, real dates", () => {
    const dates = OCCASIONS.map((o) => o.date);
    assert.deepEqual(dates, [...new Set(dates)].sort());
    dates.forEach((d) => assert.equal(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10), d));
  });
  it("greets on the morning and gets ready the evening before", () => {
    assert.match(nudgeFor(ctx({ date: "2027-10-29" }))!.key, /^festival:2027-10-29-morning/);
    assert.match(nudgeFor(ctx({ date: "2027-10-28", slot: "evening" }))!.key, /^festival:2027-10-29-evening/);
    assert.equal(nudgeFor(ctx({ date: "2027-10-29", slot: "noon" }))!.kind, "daily");
    assert.match(nudgeFor(ctx({ date: "2026-12-31", slot: "evening" }))!.title, /2026/);
  });
  it("a local festival is only for Telangana and Andhra Pradesh", () => {
    assert.equal(nudgeFor(ctx({ date: "2027-08-02" }))!.kind, "festival");
    assert.equal(nudgeFor(ctx({ date: "2027-08-02", pincode: "560001" }))!.kind, "daily");
  });
});

describe("when", () => {
  it("has three windows, all outside the quiet hours", () => {
    const seen = new Set<string>();
    for (let m = 0; m < 1440; m += 15) {
      const t = at("2027-06-10", "00:00") + m * 60_000;
      const slot = slotAt(t);
      if (slot) {
        seen.add(slot);
        assert.equal(isQuietHour(t), false);
      }
    }
    assert.deepEqual([...seen], [...SLOTS]);
    assert.equal(slotAt(at("2027-06-10", "08:15")), null);
    assert.equal(slotAt(at("2027-06-10", "21:00")), null);
  });
  it("uses the India date", () => assert.equal(istDate(at("2027-06-10", "00:10")), "2027-06-10"));
  it("mixes the languages through the day, and stays in English elsewhere", () => {
    for (const date of ["2027-06-10", "2027-06-11"]) assert.equal(new Set(SLOTS.map((s) => langFor(date, s, "500081"))).size, 2);
    assert.notEqual(langFor("2027-06-10", "morning", ""), langFor("2027-06-11", "morning", ""));
    SLOTS.forEach((s) => assert.equal(langFor("2027-06-11", s, "400001"), "en"));
  });
});

describe("which message", () => {
  it("weather once a day, never in the evening", () => {
    for (const date of ["2027-06-10", "2027-06-11"]) assert.equal(SLOTS.filter((slot) => nudgeFor(ctx({ date, slot, weather: "rain" }))!.kind === "weather").length, 1);
  });
  it("new products every third evening, with the picture and the product page", () => {
    let date = "2027-06-10";
    while (!arrivalsDay(date)) date = nextDate(date);
    const arrival = { id: "p1", name: "Rose Water", imageUrl: "https://x.test/a.jpg" };
    const n = nudgeFor(ctx({ date, slot: "evening", arrival }))!;
    assert.deepEqual([n.kind, n.link, n.imageUrl], ["products", { kind: "product", value: "p1" }, arrival.imageUrl]);
    assert.equal(nudgeFor(ctx({ date: nextDate(date), slot: "evening", arrival }))!.kind, "daily");
  });
  it("the same line does not come back within ten days", () => {
    let date = "2027-06-10";
    const keys: string[] = [];
    for (let i = 0; i < 11; i += 1, date = nextDate(date)) keys.push(nudgeFor(ctx({ date }))!.key.replace(/:(en|te)$/, ""));
    assert.equal(new Set(keys).size, 11);
  });
  it("is off unless the setting says exactly true, and each kind can be switched off", () => {
    assert.equal(settingsFrom(undefined).enabled, false);
    assert.equal(settingsFrom({ enabled: "true" }).enabled, false);
    const none = settingsFrom({ enabled: true, kinds: { festival: false, weather: false, products: false, daily: false } });
    assert.equal(nudgeFor(ctx({ date: "2027-10-29", weather: "hot", kinds: none.kinds })), null);
  });
  it("the preview shows what is really sent", () => {
    const now = at("2027-10-28", "12:00");
    const rows = preview(now, 2, on);
    assert.deepEqual(rows.map((r) => `${r.date} ${r.slot} ${r.kind}`), ["2027-10-28 noon daily", "2027-10-28 evening festival", "2027-10-29 morning festival", "2027-10-29 noon daily", "2027-10-29 evening daily"]);
    for (const r of rows) {
      const real = nudgeFor(ctx({ date: r.date, slot: r.slot }))!;
      assert.equal(real.title, r[real.lang].title);
    }
  });
});

describe("the weather", () => {
  const now = Date.parse("2027-06-10T03:00:00Z");
  const forecast = (t: number, h: number, mm = 0) => ({ properties: { timeseries: [0, 3, 6].map((x) => ({ time: new Date(now + x * 3_600_000).toISOString(), data: { instant: { details: { air_temperature: t, relative_humidity: h } }, next_6_hours: { details: { precipitation_amount: mm } } } })) } });
  it("names what stands out", () => {
    assert.equal(kindFrom(forecast(38, 30), now), "hot");
    assert.equal(kindFrom(forecast(38, 30, 5), now), "rain");
    assert.equal(kindFrom(forecast(14, 60), now), "cold");
    assert.equal(kindFrom(forecast(30, 85), now), "humid");
    assert.equal(kindFrom(forecast(25, 50), now), null);
  });
  it("says nothing when the answer is odd or old", () => {
    for (const bad of [null, {}, { properties: { timeseries: "x" } }, { properties: { timeseries: [{}] } }]) assert.equal(kindFrom(bad, now), null);
    assert.equal(kindFrom(forecast(38, 30), now + 86_400_000), null);
  });
  it("knows only the town", () => {
    assert.equal(townOf("500081"), "500");
    for (const p of ["", "999999", "5000", "500 081"]) assert.equal(townOf(p), null);
  });
});

describe("sending", () => {
  function fake(uids: string[], pageSize: number) {
    let state: (JobState & { held?: boolean }) | null = null;
    const got: string[] = [];
    const dropped: string[] = [];
    let crashOn = "";
    let clock = 0;
    const deps: JobDeps = {
      now: () => clock,
      claim: async () => (state?.status === "done" ? null : (state ?? { status: "running", cursor: null, people: 0, sent: 0, failed: 0 })),
      save: async (_j, s) => void (state = { ...s }),
      page: async (cursor) => {
        const rest = uids.filter((u) => cursor === null || u > cursor).slice(0, pageSize);
        return { people: rest.map((uid) => ({ uid, pincode: "500001" })), last: rest.length === pageSize ? rest[rest.length - 1] : null };
      },
      tokens: async (uid) => {
        if (uid === crashOn) throw new Error("server stopped");
        return uid.startsWith("n") ? [] : [{ id: `id-${uid}`, token: uid }];
      },
      send: async (tokens) => {
        got.push(...tokens);
        clock += 1;
        return { sent: tokens.length, failed: 0, gone: tokens.flatMap((t, i) => (t === "b" ? [i] : [])) };
      },
      drop: async (uid) => void dropped.push(uid),
    };
    return { deps, got, dropped, crash: (u: string) => void (crashOn = u), state: () => state };
  }
  const nudge = () => nudgeFor(ctx({}))!;

  it("reaches everybody once, over many pages, and forgets phones that are gone", async () => {
    const f = fake(["a", "b", "c", "d", "e", "n1"], 2);
    const done = await runJob(f.deps, "j", nudge, 1000);
    assert.deepEqual([f.got, f.dropped, done?.status, done?.people, done?.sent], [["a", "b", "c", "d", "e"], ["b"], "done", 5, 5]);
    assert.equal(await runJob(f.deps, "j", nudge, 1000), null);
    assert.equal(f.got.length, 5);
  });
  it("after a stop in the middle nobody gets it twice", async () => {
    const f = fake(["a", "b", "c", "d", "e"], 2);
    f.crash("d");
    await assert.rejects(runJob(f.deps, "j", nudge, 1000));
    f.crash("");
    await runJob(f.deps, "j", nudge, 1000);
    assert.equal(new Set(f.got).size, f.got.length);
    assert.ok(f.got.includes("e"));
  });
  it("stops when the time is up and goes on later", async () => {
    const f = fake(["a", "b", "c", "d", "e"], 2);
    assert.equal((await runJob(f.deps, "j", nudge, 1))?.status, "running");
    assert.deepEqual(f.got, ["a", "b"]);
    await runJob(f.deps, "j", nudge, 1000);
    assert.deepEqual(f.got, ["a", "b", "c", "d", "e"]);
  });
  it("a customer whose message is null gets none", async () => {
    const f = fake(["a"], 2);
    assert.equal((await runJob(f.deps, "j", () => null, 1000))?.people, 0);
  });
});

it("a day number moves by one each day", () => assert.equal(dayNumber("2027-01-01") - dayNumber("2026-12-31"), 1));
