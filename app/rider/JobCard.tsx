"use client";
import { useState, type ReactNode } from "react";
import { api, money, type Job } from "./riderApi";

// One job, one next step. The card shows only the step the partner is on: accept, pickup code, arrived, cash, delivery code.

const DECLINE: [string, string][] = [["TOO_FAR", "Too far"], ["VEHICLE_PROBLEM", "Vehicle problem"], ["OFF_DUTY", "I am going off duty"], ["OTHER", "Other"]];
const FAIL: [string, string][] = [["CUSTOMER_UNREACHABLE", "Customer not reachable"], ["ADDRESS_WRONG", "Address is wrong"], ["REFUSED", "Customer refused the order"], ["OTHER", "Other (add a note)"]];

const STATUS: Record<string, string> = { READY_FOR_PICKUP: "Ready at store", PACKED: "Packed", OUT_FOR_DELIVERY: "Out for delivery" };

function Links({ phone, maps, label }: { phone?: string | null; maps?: { google: string; osm: string; geo: string }; label: string }) {
  return (
    <div className="rd-actions" style={{ marginTop: 10 }}>
      {phone ? <a className="rd-btn ghost small" href={`tel:${phone}`}>Call {label}</a> : <span />}
      {maps ? <a className="rd-btn ghost small" href={maps.google} target="_blank" rel="noopener noreferrer">Open in Maps</a> : null}
      {maps ? <a className="rd-btn ghost small" href={maps.geo}>Maps app (geo)</a> : null}
      {maps ? <a className="rd-btn ghost small" href={maps.osm} target="_blank" rel="noopener noreferrer">OpenStreetMap</a> : null}
    </div>
  );
}

// Shrinks a photo to a small JPEG data URL (about 60 to 100 KB) in the browser.
async function compress(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
  for (let q = 0.6; ; q -= 0.1) {
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", Math.max(q, 0.3));
    if (url.length < 120_000 || (q <= 0.3 && scale < 0.2)) return url;
    if (q <= 0.3) scale *= 0.8;
  }
}

export function JobCard({ job, onChange, say }: { job: Job; onChange: () => Promise<unknown> | void; say: (tone: "ok" | "error", text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [pickup, setPickup] = useState("");
  const [code, setCode] = useState("");
  const [panel, setPanel] = useState<"" | "decline" | "fail" | "nocode">("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [cash, setCash] = useState(false);
  const [proof, setProof] = useState<string | null>(null);
  const id = encodeURIComponent(job.orderId);

  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    try {
      const done = await task();
      if (done) say("ok", done);
      setPanel("");
      await onChange();
    } catch (err) {
      say("error", err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const cod = job.payment.method === "COD" ? job.payment.amountToCollect : null;
  const needsCash = cod !== null && !job.cashCollected;
  const step = !job.accepted ? "accept" : !job.pickedUp ? "pickup" : !job.arrived ? "arrive" : needsCash ? "cash" : "code";
  const place = (n: string, label: ReactNode, a: ReactNode, drop = false) => (
    <div className="rd-place">
      <span className={`rd-dot${drop ? " drop" : ""}`}>{n}</span>
      <div>
        <b>{label}</b>
        {a}
      </div>
    </div>
  );

  return (
    <article className={`rd-card${job.pickedUp ? " live" : ""}`} aria-label={`Delivery ${job.orderId}`}>
      <div className="rd-row">
        <span className="rd-id">{job.orderId}</span>
        <span className={`rd-pill${job.pickedUp ? " ok" : ""}`}>{STATUS[job.status] ?? job.status}</span>
      </div>
      <div className="rd-meta">
        <span className="rd-chip">{job.itemsCount} {job.itemsCount === 1 ? "item" : "items"}</span>
        {job.distanceKm !== null ? <span className="rd-chip">{job.distanceKm} km · about {job.etaMin} min</span> : null}
        {cod !== null ? <span className="rd-chip cod">Collect {money(cod)} cash</span> : <span className="rd-chip">Paid online</span>}
        {job.earning > 0 ? <span className="rd-chip">You earn {money(job.earning)}</span> : null}
        {job.cashCollected ? <span className="rd-pill ok">Cash recorded</span> : null}
        {job.exceptionOpen ? <span className="rd-pill warn">Waiting for staff</span> : null}
      </div>

      {place("1", job.pickup.storeName, <span>{job.pickup.address || "Address not shared"}</span>)}
      {step === "accept" || step === "pickup" ? <Links phone={job.pickup.phone} maps={job.pickup.maps} label="store" /> : null}
      {place(
        "2",
        job.pickedUp ? `${job.drop.firstName || "Customer"} · ${job.drop.area}` : `Drop in ${job.drop.area || "customer area"}`,
        <span>{job.pickedUp ? [job.drop.address, job.drop.landmark ? `Near ${job.drop.landmark}` : ""].filter(Boolean).join(" · ") : `${job.drop.pincode} · ${job.drop.phoneMasked || "phone shown after pickup"}. Full address after pickup.`}</span>,
        true,
      )}
      {job.pickedUp ? <Links phone={job.drop.phone} maps={job.drop.maps} label="customer" /> : null}

      {step === "accept" ? (
        panel === "decline" ? (
          <div className="rd-step">
            <h4>Why are you declining?</h4>
            <select className="rd-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
              <option value="">Choose a reason</option>
              {DECLINE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <div className="rd-actions">
              <button className="rd-btn ghost" onClick={() => setPanel("")}>Back</button>
              <button className="rd-btn danger" disabled={busy || !reason} onClick={() => run(async () => { await api(`/api/rider/deliveries/${id}/decline`, { reason }); return "Declined. Staff will give it to someone else."; })}>Decline job</button>
            </div>
          </div>
        ) : (
          <div className="rd-actions">
            <button className="rd-btn danger" onClick={() => setPanel("decline")}>Decline</button>
            <button className="rd-btn" disabled={busy} onClick={() => run(async () => { await api(`/api/rider/deliveries/${id}/accept`, {}); return "Job accepted. Go to the store."; })}>Accept job</button>
          </div>
        )
      ) : null}

      {step === "pickup" ? (
        <div className="rd-step">
          <h4>At the store: enter the pickup code</h4>
          <p>The store shows you a 4-digit code. Check the parcel, then type it.</p>
          <input className="rd-input rd-code" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="0000" aria-label="Pickup code" value={pickup} onChange={(e) => setPickup(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <div className="rd-actions one">
            <button className="rd-btn" disabled={busy || pickup.length !== 4} onClick={() => run(async () => { await api(`/api/rider/deliveries/${id}/start`, { code: pickup }); setPickup(""); return "Picked up. The customer is on the way list."; })}>Picked up, start delivery</button>
          </div>
        </div>
      ) : null}

      {step === "arrive" ? (
        <div className="rd-actions one">
          <button className="rd-btn" disabled={busy} onClick={() => run(async () => { await api(`/api/rider/deliveries/${id}/arrived`, {}); return "Marked as arrived. The customer can now see their delivery code."; })}>I have arrived</button>
        </div>
      ) : null}

      {step === "cash" ? (
        <div className="rd-step">
          <h4>Collect {money(cod ?? 0)} in cash</h4>
          <p>Take exactly this amount, then confirm.</p>
          <label className="rd-chip" style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 48 }}>
            <input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} style={{ width: 22, height: 22 }} /> I collected {money(cod ?? 0)}
          </label>
          <div className="rd-actions one">
            <button className="rd-btn ok" disabled={busy || !cash} onClick={() => run(async () => { await api(`/api/rider/deliveries/${id}/cash`, { amount: cod }); return "Cash recorded."; })}>Record cash</button>
          </div>
        </div>
      ) : null}

      {step === "code" ? (
        <div className="rd-step">
          <h4>Enter the customer&apos;s delivery code</h4>
          <p>The customer sees a 4-digit code in their order. Ask them to read it out.</p>
          <input className="rd-input rd-code" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="0000" aria-label="Delivery code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <label className="rd-field">
            <span>Photo of the parcel at the door (optional)</span>
            <input type="file" accept="image/*" capture="environment" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setProof(await compress(f)); } catch { say("error", "Could not read that photo."); } } }} />
          </label>
          {proof ? <p style={{ color: "#0a8f4e" }}>Photo ready ({Math.round(proof.length / 1024)} KB)</p> : null}
          <div className="rd-actions one">
            <button className="rd-btn ok" disabled={busy || code.length !== 4} onClick={() => run(async () => {
              if (proof) await api(`/api/rider/deliveries/${id}/proof`, { photo: proof }).catch(() => undefined);
              await api(`/api/rider/deliveries/${id}/code`, { code });
              setCode("");
              return "Delivered. Well done.";
            })}>Mark delivered</button>
          </div>
        </div>
      ) : null}

      {job.pickedUp && !job.exceptionOpen ? (
        panel === "fail" || panel === "nocode" ? (
          <div className="rd-step">
            <h4>{panel === "fail" ? "Why could you not deliver?" : "Customer has no working code"}</h4>
            {panel === "fail" ? (
              <select className="rd-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                <option value="">Choose a reason</option>
                {FAIL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            ) : (
              <select className="rd-select" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
                <option value="">Choose a reason</option>
                <option value="CUSTOMER_NO_CODE">Customer cannot find the code</option>
                <option value="CODE_NOT_WORKING">Code is not working</option>
              </select>
            )}
            <label className="rd-field"><span>Note for staff</span><textarea className="rd-text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="rd-actions">
              <button className="rd-btn ghost" onClick={() => setPanel("")}>Back</button>
              <button className="rd-btn danger" disabled={busy || !reason} onClick={() => run(async () => {
                await api(`/api/rider/deliveries/${id}/${panel === "fail" ? "fail" : "exception"}`, { reason, note });
                return "Sent to staff. They will contact you.";
              })}>Send to staff</button>
            </div>
          </div>
        ) : (
          <div className="rd-actions" style={{ marginTop: 10 }}>
            <button className="rd-btn danger small" onClick={() => { setReason(""); setNote(""); setPanel("fail"); }}>Could not deliver</button>
            <button className="rd-btn ghost small" onClick={() => { setReason(""); setNote(""); setPanel("nocode"); }}>No code from customer</button>
          </div>
        )
      ) : null}
    </article>
  );
}
