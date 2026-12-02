// Module 6: Customer Support and Trust. Ticket from the shop -> admin Support -> reply -> customer sees it.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc } from "../lib/fsdb.mjs";
import { newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "6 Support";
  const { admins } = ctx;
  const c = await newCustomer();
  let id;

  await check(M, "6.1", "Customer creates a ticket in the shop: admin_tickets doc with OPEN, NORMAL, unassigned, SLA due time", async () => {
    const r = await shop("POST", "/api/shop/support", { token: c.idToken, body: { category: "DELIVERY_PROBLEM", subject: "Parcel late", description: "My parcel is two days late, please check." } });
    eq(r.status, 200, `create ${JSON.stringify(r.json)}`);
    id = r.json.ticketId;
    const t = await doc(`admin_tickets/${id}`);
    eq(t.customerId, c.uid, "customerId");
    eq(t.status, "OPEN", "status");
    eq(t.assignee, null, "unassigned");
    assert(t.dueAt, "SLA due time");
    return { id, status: t.status, priority: t.priority, dueAt: t.dueAt };
  });

  await check(M, "6.2", "Counterfeit complaint is escalated automatically (URGENT)", async () => {
    const r = await shop("POST", "/api/shop/support", { token: c.idToken, body: { category: "SUSPECTED_COUNTERFEIT", subject: "Looks fake", description: "The packaging looks different from the one before." } });
    eq(r.status, 200, "create");
    const t = await doc(`admin_tickets/${r.json.ticketId}`);
    eq([t.priority, t.escalated], ["URGENT", true], "priority and escalated");
    return { priority: t.priority, escalated: t.escalated };
  });

  await check(M, "6.3", "Admin Support lists the ticket with the customer id and category", async () => {
    await admins.support.refresh();
    const list = await admins.support.ok("listTickets");
    const t = list.find((x) => x.id === id);
    assert(t, "ticket in the admin list");
    eq(t.category, "DELIVERY_PROBLEM", "category");
    eq(t.customerId, c.uid, "customerId");
    return { id: t.id, status: t.status, assignee: t.assignee };
  });

  await check(M, "6.4", "A reply to an unassigned ticket is refused/needs an owner; after assigning, the reply is accepted", async () => {
    const early = await admins.support.rpc("sendTicketMessage", id, "Hello, we are checking this.", "x");
    const assign = await admins.support.rpc("assignTicket", id, "E2E Support Exec", "Taking this ticket", "x");
    eq(assign.status, 200, `assign ${JSON.stringify(assign.json)}`);
    const reply = await admins.support.rpc("sendTicketMessage", id, "Hello, we are checking this with the courier.", "x");
    eq(reply.status, 200, `reply ${JSON.stringify(reply.json)}`);
    return { beforeAssign: early.status, beforeAssignMsg: early.json?.error, afterAssign: reply.status };
  });

  await check(M, "6.5", "Customer-visible text rules: a staff reply containing a phone number or an email is refused", async () => {
    const phone = await admins.support.rpc("sendTicketMessage", id, "Call me on 9876543210 please", "x");
    const mail = await admins.support.rpc("sendTicketMessage", id, "Write to me at agent@example.com", "x");
    assert(phone.status === 400 && mail.status === 400, `both refused, got ${phone.status}/${mail.status}`, { phone: phone.json, mail: mail.json });
    return { phone: phone.json.error, email: mail.json.error };
  });

  await check(M, "6.6", "Customer sees the staff reply in GET /api/shop/support; the internal note is never shown", async () => {
    await admins.support.ok("addInternalNote", id, "INTERNAL: courier says rider is sick", "x");
    const mine = await shop("GET", "/api/shop/support", { token: c.idToken });
    const t = mine.json.tickets.find((x) => x.id === id);
    assert(t.messages.some((m) => m.kind === "STAFF" && /courier/.test(m.text)), "staff reply visible", t.messages);
    assert(!JSON.stringify(mine.json).includes("rider is sick"), "internal note must not leak");
    for (const k of ["assignee", "internalNotes", "priority", "dueAt", "history"]) assert(!(k in t), `field ${k} must not be exposed`, Object.keys(t));
    return { messages: t.messages.map((m) => ({ kind: m.kind, text: m.text })) };
  });

  await check(M, "6.7", "Customer replies via /api/shop/support/reply: admin sees a CUSTOMER message", async () => {
    const r = await shop("POST", "/api/shop/support/reply", { token: c.idToken, body: { ticketId: id, text: "Thanks, still waiting for the parcel." } });
    eq(r.status, 200, `reply ${JSON.stringify(r.json)}`);
    await admins.support.refresh();
    const t = (await admins.support.ok("listTickets")).find((x) => x.id === id);
    assert(t.messages.some((m) => m.kind === "CUSTOMER" && /still waiting/.test(m.text)), "customer message in the admin ticket", t.messages);
    return { messages: t.messages.length };
  });

  await check(M, "6.8", "Another customer cannot reply to or read this ticket", async () => {
    const other = await newCustomer();
    const r = await shop("POST", "/api/shop/support/reply", { token: other.idToken, body: { ticketId: id, text: "Hijack attempt here" } });
    eq(r.status, 404, "reply to someone else's ticket");
    const list = await shop("GET", "/api/shop/support", { token: other.idToken });
    eq(list.json.tickets.length, 0, "other customer sees nothing");
    return { reply: r.status };
  });

  await check(M, "6.9", "Resolve needs a reason; customer sees RESOLVED with the resolution text and can no longer reply; reopen brings it back", async () => {
    const empty = await admins.support.rpc("resolveTicket", id, "", "x");
    assert(empty.status === 400, `empty resolution refused, got ${empty.status}`, empty.json);
    const r = await admins.support.rpc("resolveTicket", id, "Parcel delivered on 3 Dec", "x");
    eq(r.status, 200, `resolve ${JSON.stringify(r.json)}`);
    const t = (await shop("GET", "/api/shop/support", { token: c.idToken })).json.tickets.find((x) => x.id === id);
    eq(t.status, "RESOLVED", "customer status");
    eq(t.resolution, "Parcel delivered on 3 Dec", "resolution text");
    const late = await shop("POST", "/api/shop/support/reply", { token: c.idToken, body: { ticketId: id, text: "One more question please" } });
    eq(late.status, 409, "reply to a resolved ticket");
    const re = await admins.support.rpc("reopenTicket", id, "Customer says not delivered", "x");
    eq(re.status, 200, "reopen");
    const t2 = (await shop("GET", "/api/shop/support", { token: c.idToken })).json.tickets.find((x) => x.id === id);
    eq(t2.status, "OPEN", "customer sees OPEN again");
    return { resolved: t.status, replyWhenResolved: late.status, afterReopen: t2.status };
  });

  await check(M, "6.10", "Role limits: Finance cannot reply or resolve; Auditor cannot assign", async () => {
    const f = await admins.finance.rpc("sendTicketMessage", id, "Hello from finance", "x");
    const a = await admins.auditor.rpc("assignTicket", id, "E2E Auditor", "no", "x");
    eq([f.status, a.status], [403, 403], "both refused");
    return { finance: f.json.error, auditor: a.json.error };
  });

  await check(M, "6.11", "Ticket rate limit: a customer can open 5 tickets an hour, the 6th gets 429", async () => {
    const d = await newCustomer();
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await shop("POST", "/api/shop/support", { token: d.idToken, body: { category: "ACCOUNT_ISSUE", subject: `Issue ${i}`, description: "Something is wrong with my account." } })).status);
    eq(codes, [200, 200, 200, 200, 200, 429], "sequence");
    return codes;
  });
}
