// The automatic messages (lib/shop/nudges): the words, the calendar, which message goes out when, and that nobody is sent to twice.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AFTER_OPENING, BODY_MAX, DAILY, NEW_PRODUCT, PRODUCT_LINES, SLOTS, STOCKED, TITLE_MAX, WEATHER, shelfOf, withName, type Line, type ProductWords } from "@/lib/shop/nudges/copy";
import { OCCASIONS } from "@/lib/shop/nudges/calendar";
import { dayNumber, dealt, istDate, langFor, newProductsDay, extraFor, extraIsProduct, opensMessages, pushPhoto, timeAt, nextDate, nudgeFor, preview, productSlot, settingsFrom, slotAt, type NudgeContext, type ShelfItem } from "@/lib/shop/nudges/rules";
import { kindFrom, townOf } from "@/lib/shop/nudges/weather";
import { PARTNERS, PARTNER_LINES, partnerLine, partnerTime, untold } from "@/lib/shop/nudges/partners";
import { runJob, type JobDeps, type JobState } from "@/lib/shop/nudges/job";
import { isQuietHour } from "@/lib/shop/notifications/policy";
import { sanitiseLink } from "@/lib/shop/notifications/inbox";

const every: { where: string; line: Line }[] = [
  ...SLOTS.flatMap((s) => DAILY[s].map((line, i) => ({ where: `${s} ${i}`, line }))),
  ...AFTER_OPENING.map((line, i) => ({ where: `after opening ${i}`, line })),
  ...Object.entries(WEATHER).flatMap(([k, pool]) => pool.map((line, i) => ({ where: `${k} ${i}`, line }))),
  ...OCCASIONS.flatMap((o) => [{ where: `${o.name} day`, line: o.day }, ...(o.eve ? [{ where: `${o.name} eve`, line: o.eve }] : [])]),
];
const on = settingsFrom({ enabled: true });
const ctx = (over: Partial<NudgeContext>): NudgeContext => ({ date: "2027-06-10", slot: "morning", uid: "u1", pincode: "500081", weather: null, shelf: [], kinds: on.kinds, ...over });
const named = (words: ProductWords, name: string): Line => ({ en: withName(words.en, name), te: withName(words.te, name), link: "/routine" });
const productWords = [...Object.entries(PRODUCT_LINES).flatMap(([k, pool]) => pool.map((words, i) => ({ where: `product ${k} ${i}`, words }))), { where: "new product", words: NEW_PRODUCT }];
const item = (id: string, name: string, over: Partial<ShelfItem> = {}): ShelfItem => ({ id, name, imageUrl: `https://x.test/${id}.jpg`, shelf: shelfOf("", name), isNew: false, ...over });
const shelf = [item("p1", "Rose Cleanser"), item("p2", "Oat Moisturizer"), item("p3", "Niacinamide Serum")];
const daysFrom = (date: string, n: number) => Array.from({ length: n }, (_, i) => new Date((dayNumber(date) + i) * 86_400_000).toISOString().slice(0, 10));
const people = Array.from({ length: 200 }, (_, i) => `customer-${i}`);
const at = (date: string, hhmm: string) => Date.parse(`${date}T${hhmm}:00+05:30`);

describe("the words", () => {
  for (const { where, line } of [...every, ...productWords.map(({ where, words }) => ({ where, line: named(words, "Rose Water") }))])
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
  it("there is a month of lines for every time of day, and no title comes twice", () => {
    SLOTS.forEach((s) => assert.ok(DAILY[s].length >= 31, `${s} ${DAILY[s].length}`));
    for (const lang of ["en", "te"] as const) {
      const titles = [...every.filter((e) => !/ (day|eve)$/.test(e.where)).map((e) => e.line), ...productWords.map((p) => p.words)].map((l) => l[lang][0]);
      assert.deepEqual(titles.filter((t, i) => titles.indexOf(t) !== i), []);
    }
  });
  it("every product line has the name in both languages, and a long name is cut to fit", () => {
    for (const { where, words } of productWords)
      for (const lang of ["en", "te"] as const) {
        assert.equal(words[lang][1].split("{p}").length, 2, where);
        assert.doesNotMatch(words[lang][0], /\{p\}/, where);
        const cut = withName(words[lang], "x".repeat(200))[1];
        assert.ok(cut.length <= BODY_MAX && cut.includes("xxx..."), where);
        assert.ok(BODY_MAX - words[lang][1].length >= 40, `${where}: no room for a name`);
      }
  });
  it("puts a product on the right shelf", () => {
    const cases: [string, string, string | null][] = [["Moisturizers", "Ceramide Cream", "moisturiser"], ["Serums", "10% Niacinamide Face Serum", "serum"], ["Cleansers", "Oat Cleanser", "cleanser"], ["Hair Care", "Hair Serum", "hair"], ["Makeup", "Matte Lipstick", "lipstick"], ["Lips", "Lip Balm", null], ["Sun care", "SPF 50 Gel", "sunscreen"], ["Eyes", "Kajal", "eyes"], ["Body", "Cocoa Body Lotion", "body"], ["Other", "Rose Water", null]];
    for (const [category, name, want] of cases) assert.equal(shelfOf(category, name), want, name);
  });
});

describe("stores and riders", () => {
  for (const who of PARTNERS)
    it(`${who}: thirty short lines in both languages, no title twice, no month with a repeat`, () => {
      const lines = PARTNER_LINES[who];
      assert.equal(lines.length, 30);
      for (const line of lines) {
        for (const [title, body] of [line.en, line.te]) {
          assert.ok(title.length <= TITLE_MAX && body.length <= BODY_MAX, `${title.length} ${body.length} ${title}`);
          assert.doesNotMatch(title + body, /\p{Extended_Pictographic}|₹|\b(bonus|guarantee|insurance claim)\b/iu);
        }
        assert.match(line.te[0] + line.te[1], /[\u0c00-\u0c7f]/);
      }
      for (const lang of ["en", "te"] as const) assert.equal(new Set(lines.map((l) => l[lang][0])).size, 30);
      const month = daysFrom("2027-01-01", 30).map((d) => partnerLine(who, "someone", d).key);
      assert.equal(new Set(month.map((k) => k.split(":")[0])).size, 30);
      assert.equal(new Set(month.map((k) => k.split(":")[1])).size, 2);
    });
  it("stores in the morning, riders through the day, nobody at night", () => {
    assert.deepEqual(PARTNERS.map((w) => partnerTime(w, at("2027-01-01", "10:15"))), [true, true]);
    assert.deepEqual(PARTNERS.map((w) => partnerTime(w, at("2027-01-01", "17:00"))), [false, true]);
    assert.deepEqual(PARTNERS.map((w) => partnerTime(w, at("2027-01-01", "21:00"))), [false, false]);
  });
  it("nobody is told twice on one day", () => {
    assert.deepEqual(untold(["a", "b", "b"], ["a"]), ["b"]);
    assert.deepEqual(untold(["a"], undefined), ["a"]);
  });
  it("each has its own switch, on unless it is switched off", () => {
    assert.deepEqual(settingsFrom({ enabled: true, partners: { riders: false } }).partners, { stores: true, riders: false });
  });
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
    for (const date of ["2027-06-10", "2027-06-11"]) assert.equal(new Set(SLOTS.map((s) => langFor(date, s, "500081", "u1"))).size, 2);
    assert.notEqual(langFor("2027-06-10", "morning", "", "u1"), langFor("2027-06-11", "morning", "", "u1"));
    SLOTS.forEach((s) => assert.equal(langFor("2027-06-11", s, "400001", "u1"), "en"));
  });
});

describe("which message", () => {
  it("weather once a day, never in the evening", () => {
    for (const date of ["2027-06-10", "2027-06-11"]) assert.equal(SLOTS.filter((slot) => nudgeFor(ctx({ date, slot, weather: "rain" }))!.kind === "weather").length, 1);
  });
  it("one product a day, with its photo, and the tap opens that very product", () => {
    for (const uid of people.slice(0, 40))
      for (const date of daysFrom("2027-06-10", 6)) {
        const sent = SLOTS.map((slot) => nudgeFor(ctx({ date, slot, uid, shelf, weather: "hot" }))!);
        assert.deepEqual(sent.map((n) => n.kind).sort(), ["daily", "products", "weather"]);
        const n = sent.find((x) => x.kind === "products")!;
        const p = shelf.find((x) => x.id === n.link.value)!;
        assert.deepEqual([n.link.kind, n.imageUrl, n.body.includes(p.name)], ["product", p.imageUrl, true]);
      }
  });
  it("without stock near the customer there is a line without a product", () => {
    const slot = productSlot("2027-06-10", "u1");
    const n = nudgeFor(ctx({ slot }))!;
    assert.deepEqual([n.kind, n.imageUrl, n.link.kind], ["daily", null, "path"]);
  });
  it("a strong product is shown in the evening only", () => {
    const strong = [item("r", "0.3% Retinol Face Serum"), item("a", "10% AHA BHA Exfoliating Serum")];
    const seen = new Set<string>();
    for (const uid of people) for (const slot of SLOTS) if (nudgeFor(ctx({ uid, slot, shelf: strong }))!.kind === "products") seen.add(slot);
    assert.deepEqual([...seen], ["evening"]);
  });
  it("a new product goes first every third day", () => {
    const withNew = [...shelf, item("n", "Aloe Gel", { isNew: true })];
    const sent = (date: string) => nudgeFor(ctx({ date, slot: productSlot(date, "u1"), shelf: withNew }))!;
    const day = daysFrom("2027-06-10", 3).find(newProductsDay)!;
    assert.deepEqual([sent(day).link.value, /:new:/.test(sent(day).key)], ["n", true]);
    assert.doesNotMatch(sent(nextDate(day)).key, /:new:/);
  });
  it("in a month nobody reads the same line twice", () => {
    for (const uid of people.slice(0, 50))
      for (const slot of SLOTS) {
        const lines = daysFrom("2027-06-10", 31).map((date) => nudgeFor(ctx({ date, slot, uid }))!.key.replace(/:(en|te)$/, ""));
        assert.equal(new Set(lines).size, 31, `${uid} ${slot}`);
      }
  });
  it("different customers get different messages at the same moment", () => {
    for (const slot of SLOTS) {
      const count = new Map<string, number>();
      for (const uid of people) {
        const key = nudgeFor(ctx({ slot, uid, shelf }))!.key;
        count.set(key, (count.get(key) ?? 0) + 1);
      }
      assert.ok(count.size >= 40, `${slot}: ${count.size} messages`);
      assert.ok(Math.max(...count.values()) <= 20, `${slot}: ${Math.max(...count.values())} got the same`);
    }
  });
  it("deals every place once, whatever the size", () => {
    for (let size = 1; size <= 40; size += 1) assert.equal(new Set(Array.from({ length: size }, (_, i) => dealt(`s${size}`, 20_000 + i, size))).size, size);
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
      const real = nudgeFor(ctx({ uid: "example", date: r.date, slot: r.slot }))!;
      assert.equal(real.title, r[real.lang].title);
    }
    const month = preview(now, 31, on, shelf);
    assert.ok(month.length >= 91 && month.some((r) => r.kind === "products" && r.imageUrl));
  });
});

it("a photo address is made fit for Firebase, or left out", () => {
  assert.equal(pushPhoto("https://x.test/media//a/b_1_.jpg?tr=q-80"), "https://x.test/media/a/b_1_.jpg?tr=q-80");
  assert.equal(pushPhoto("https://x.test/tr:h-750,w-750,c-at_max/a.jpg"), "https://x.test/tr:h-750,w-750,c-at_max/a.jpg");
  assert.equal(pushPhoto("https://x.test/my photo.jpg"), "https://x.test/my%20photo.jpg");
  for (const bad of [null, "", "x", "http://x.test/a.jpg", "https://x.test/a|b.jpg"]) assert.equal(pushPhoto(bad), null, String(bad));
});

describe("one more for customers who open messages", () => {
  const DAY = 86_400_000;
  const c = (over: Partial<NudgeContext> = {}) => ctx({ shelf, ...over });
  it("has its own time, away from the three others and from the quiet hours", () => {
    assert.equal(timeAt(at("2027-06-10", "16:15")), null);
    assert.equal(timeAt(at("2027-06-10", "16:30")), "extra");
    assert.equal(timeAt(at("2027-06-10", "17:30")), null);
    assert.equal(timeAt(at("2027-06-10", "09:00")), "morning");
    assert.equal(settingsFrom({ slots: { extra: false } }).slots.extra, false);
    assert.equal(settingsFrom({}).slots.extra, true);
  });
  it("only after a tap in the last seven days", () => {
    const now = 100 * DAY;
    assert.equal(opensMessages(null, now), false);
    assert.equal(opensMessages({ at: now - 6 * DAY, productId: null }, now), true);
    assert.equal(opensMessages({ at: now - 7 * DAY, productId: null }, now), false);
  });
  it("mixes products and friendly answers, and never repeats the product or the line of the same day", () => {
    const opened = { at: 0, productId: null };
    for (const uid of people.slice(0, 60)) {
      const kinds = daysFrom("2027-06-10", 34).map((date) => {
        const extra = extraFor(c({ date, uid }), opened)!;
        const main = nudgeFor(c({ date, uid, slot: productSlot(date, uid) }))!;
        if (extra.kind === "products") {
          assert.notEqual(extra.link.value, main.link.value);
          assert.notEqual(extra.title, main.title);
        }
        return extra.kind;
      });
      assert.equal(kinds.filter((k) => k === "products").length, 17);
    }
    const answers = daysFrom("2027-06-10", 34).filter((d) => !extraIsProduct(d, "u1")).map((date) => extraFor(c({ date }), opened)!.key.replace(/:(en|te)$/, ""));
    assert.equal(new Set(answers).size, 17);
  });
  it("after a tap on a serum it shows another serum", () => {
    const more = [...shelf, item("s2", "Vitamin C Serum"), item("s3", "Peptide Serum")];
    for (const date of daysFrom("2027-06-10", 20).filter((d) => extraIsProduct(d, "u1"))) {
      const n = extraFor(c({ date, shelf: more }), { at: 0, productId: "p3" })!;
      assert.ok(["s2", "s3"].includes(n.link.value), n.link.value);
    }
  });
  it("without stock it is a friendly line, and with everything off it is nothing", () => {
    const opened = { at: 0, productId: "gone" };
    for (const date of daysFrom("2027-06-10", 2)) assert.equal(extraFor(c({ date, shelf: [] }), opened)!.kind, "daily");
    assert.equal(extraFor(c({ kinds: { ...on.kinds, daily: false, products: false } }), opened), null);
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
        return { people: rest.map((uid) => ({ uid, pincode: "500001", opened: null })), last: rest.length === pageSize ? rest[rest.length - 1] : null };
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
  it("a phone saved under two accounts gets it once", async () => {
    const f = fake(["a", "b", "c", "d", "e"], 2);
    const sent: string[] = [];
    await runJob({ ...f.deps, tokens: async (uid) => [{ id: uid, token: uid === "d" ? "a" : uid }], send: async (tokens) => (sent.push(...tokens), { sent: tokens.length, failed: 0, gone: [] }) }, "j", nudge, 1000);
    assert.deepEqual(sent, ["a", "b", "c", "e"]);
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
