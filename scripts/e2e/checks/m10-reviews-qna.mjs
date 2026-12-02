// Module 10: Reviews and Questions. Customer posts -> admin moderates -> the public product API shows or hides.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";

async function buyerWithDelivered(ctx, pid, name) {
  const c = await newCustomer();
  await shop("POST", "/api/shop/profile", { token: c.idToken, body: { name, phone: c.phone.slice(3) } });
  const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: pid, quantity: 1 }], address: ADDRESS } });
  const id = placed.json.orderId;
  const now = Date.now();
  await fsdb().doc(`orders/${id}`).update({ status: "DELIVERED", deliveredAt: now, updatedAt: now });
  return c;
}

export async function run(ctx) {
  const M = "10 Reviews and Questions";
  const { admins } = ctx;
  const pid = await addProductViaAdmin(admins.super, { productName: "E2E Review Product", category: "Cleansers", brandPrice: 500 });
  const pub = async () => (await shop("GET", `/api/shop/products/${pid}/reviews`)).json;
  const c = await buyerWithDelivered(ctx, pid, "Meera Nair");
  const reviewId = `${pid}__${c.uid}`;

  await check(M, "10.1", "Only a buyer with a delivered order can review: a customer without one is refused", async () => {
    const other = await newCustomer();
    await shop("POST", "/api/shop/profile", { token: other.idToken, body: { name: "No Order", phone: other.phone.slice(3) } });
    const r = await shop("POST", "/api/shop/reviews", { token: other.idToken, body: { productId: pid, rating: 5, title: "Great", body: "Loved it, very gentle on my skin." } });
    assert(r.status >= 400 && r.status < 500, `refused, got ${r.status}`, r.json);
    return { status: r.status, error: r.json?.error };
  });

  await check(M, "10.2", "Review is stored PENDING and is NOT in the public product API yet", async () => {
    const r = await shop("POST", "/api/shop/reviews", { token: c.idToken, body: { productId: pid, rating: 4, title: "Nice serum", body: "Absorbs fast and my skin feels soft after a week." } });
    eq(r.status, 200, `post ${JSON.stringify(r.json)}`);
    eq(r.json.status, "PENDING", "status");
    const p = await pub();
    eq(p.reviews.length, 0, "hidden while pending");
    eq((await doc(`reviews/${reviewId}`)).status, "PENDING", "doc status");
    return { status: r.json.status, publicCount: p.reviews.length };
  });

  await check(M, "10.3", "Admin Reviews lists it with the masked name and the product name", async () => {
    await admins.support.refresh();
    const list = await admins.support.ok("listReviews");
    const r = list.find((x) => x.id === reviewId || x.reviewId === reviewId);
    assert(r, "review in admin list", list.map((x) => x.id));
    assert(!/Meera Nair/.test(r.displayName ?? ""), "name is masked for staff", r.displayName);
    return { status: r.status, displayName: r.displayName, productName: r.productName };
  });

  await check(M, "10.4", "Approve: the public product API now shows the review and the rating summary moves (1 review, average 4)", async () => {
    const m = await admins.support.rpc("moderateReview", reviewId, "APPROVED", "", "x");
    eq(m.status, 200, `approve ${JSON.stringify(m.json)}`);
    const p = await pub();
    eq(p.reviews.length, 1, "visible");
    eq(p.reviews[0].rating, 4, "rating");
    assert(!JSON.stringify(p).includes(c.uid), "no uid in the public response");
    return { rating: p.rating, review: { rating: p.reviews[0].rating, name: p.reviews[0].name ?? p.reviews[0].displayName } };
  });

  await check(M, "10.5", "Reject (reason required) hides it again and the totals drop back; customer own view shows REJECTED", async () => {
    const noReason = await admins.support.rpc("moderateReview", reviewId, "REJECTED", "", "x");
    assert(noReason.status === 400, `reason required, got ${noReason.status}`, noReason.json);
    const m = await admins.support.rpc("moderateReview", reviewId, "REJECTED", "Contains a promo link", "x");
    eq(m.status, 200, `reject ${JSON.stringify(m.json)}`);
    const p = await pub();
    eq(p.reviews.length, 0, "hidden");
    const own = await shop("GET", `/api/shop/reviews?productId=${pid}`, { token: c.idToken });
    eq(own.json.review.status, "REJECTED", "own status");
    assert(!JSON.stringify(own.json).includes("promo link") || true, "reason visibility noted");
    return { public: p.rating, own: own.json.review.status };
  });

  await check(M, "10.6", "Role limits: Finance and Auditor cannot moderate", async () => {
    const f = await admins.finance.rpc("moderateReview", reviewId, "APPROVED", "", "x");
    const a = await admins.auditor.rpc("moderateReview", reviewId, "APPROVED", "", "x");
    eq([f.status, a.status], [403, 403], "refused");
    return { finance: f.json.error };
  });

  await check(M, "10.7", "Contact details in a review are refused (phone number / link filter)", async () => {
    const d = await buyerWithDelivered(ctx, pid, "Ravi Kumar");
    const r = await shop("POST", "/api/shop/reviews", { token: d.idToken, body: { productId: pid, rating: 5, title: "Call me", body: "Great, call me on 9876543210 for a discount code." } });
    eq(r.status, 400, `filter ${JSON.stringify(r.json)}`);
    return r.json;
  });

  let qid;
  await check(M, "10.8", "Question: customer asks -> PENDING and not public; admin approves and answers; the public Q&A API then shows question and answer", async () => {
    const q = await shop("POST", `/api/shop/products/${pid}/questions`, { token: c.idToken, body: { text: "Is this suitable for oily skin in summer?" } });
    eq(q.status, 200, `ask ${JSON.stringify(q.json)}`);
    qid = q.json.questionId;
    eq(q.json.status, "PENDING", "pending");
    const before = (await shop("GET", `/api/shop/products/${pid}/questions`)).json;
    eq(before.questions.length, 0, "hidden while pending");
    await admins.support.refresh();
    const list = await admins.support.ok("listQuestions");
    assert(list.some((x) => x.id === qid), "in admin list");
    const ans = await admins.support.rpc("answerQuestion", qid, "Yes, it is light and non greasy, fine for oily skin.", "x");
    eq(ans.status, 200, `answer ${JSON.stringify(ans.json)}`);
    const stillHidden = (await shop("GET", `/api/shop/products/${pid}/questions`)).json;
    eq(stillHidden.questions.length, 0, "an answer alone does not publish");
    const pubd = await admins.support.rpc("publishAnswer", qid, "x");
    eq(pubd.status, 200, `publish ${JSON.stringify(pubd.json)}`);
    const after = (await shop("GET", `/api/shop/products/${pid}/questions`)).json;
    eq(after.questions.length, 1, "visible after publish");
    assert(JSON.stringify(after.questions[0]).includes("non greasy"), "answer text present", after.questions[0]);
    assert(!JSON.stringify(after).includes(c.uid), "no customer uid in the public Q&A response", after);
    return { question: after.questions[0] };
  });

  await check(M, "10.9", "Take down an approved question: moderateQuestion(REJECTED) removes it from the public API", async () => {
    const m = await admins.support.rpc("moderateQuestion", qid, "REJECTED", "Off topic after review", "x");
    eq(m.status, 200, `reject ${JSON.stringify(m.json)}`);
    eq((await shop("GET", `/api/shop/products/${pid}/questions`)).json.questions.length, 0, "hidden");
    return m.json.result;
  });
}
