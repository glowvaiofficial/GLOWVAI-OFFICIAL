"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Checkbox, TextInput } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Toast } from "@/components/vendor-web/ui/Toast";
import { vendorFetch } from "@/lib/vendor-web/api";
import { messageForError } from "@/lib/vendor-web/errors";
import { checkHours, checkServicePincodes, MAX_SERVICE_PINCODES, PINCODE_RE } from "@/lib/vendor-web/validation";
import type { VendorApplicationView } from "@/lib/vendor-web/types";

const LINK = "min-h-[44px] rounded-[12px] px-3 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0057FB]";

function TeamNote() {
  return <p className="px-4 pb-3.5 text-[13px] text-[#44506B]">Set by the GlowVai team. To change it, send a change request below.</p>;
}

/** "Delivers to" with an editor: store pincode first and fixed, up to 20 in all. */
export function PincodeEditor({ app, onSaved }: { app: VendorApplicationView; onSaved: () => Promise<void> }) {
  const store = app.pincode;
  const current = app.servicePincodes.filter((p) => p !== store);
  const locked = app.teamSet?.pincodes === true;
  const [editing, setEditing] = useState(false);
  const [extra, setExtra] = useState<string[]>(current);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function add(e?: FormEvent) {
    e?.preventDefault();
    const p = draft.trim();
    if (!PINCODE_RE.test(p)) return setError("Enter a 6-digit pincode.");
    if (p === store || extra.includes(p)) return setError("That pincode is already on the list.");
    if (extra.length + 1 >= MAX_SERVICE_PINCODES) return setError(`Up to ${MAX_SERVICE_PINCODES} pincodes, including your store's own.`);
    setExtra([...extra, p]);
    setDraft("");
    setError(null);
  }

  async function save() {
    // A pincode typed but not yet added is added first, so Save never drops it.
    let list = extra;
    const p = draft.trim();
    if (p) {
      if (!PINCODE_RE.test(p) || p === store || extra.includes(p)) return setError("Add or clear the pincode you typed first.");
      list = [...extra, p];
    }
    const checked = checkServicePincodes(list, store);
    if (!checked.ok) return setError(checked.error);
    setBusy(true);
    setError(null);
    try {
      await vendorFetch("/profile", { method: "PATCH", body: { servicePincodes: list } });
      await onSaved();
      setEditing(false);
      setDraft("");
      setToast("Delivery pincodes saved.");
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  }

  const chip = "inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#EEF4FF] px-3 text-[14px] font-medium tabular-nums text-[#10182C]";
  return (
    <div>
      <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
        <dt className="w-44 shrink-0 text-[14px] text-[#44506B]">Delivers to</dt>
        <dd className="min-w-0 flex-1">
          {!editing ? (
            <div className="flex items-start justify-between gap-3">
              <span className="break-words text-[15px] font-medium text-[#10182C]">
                {app.servicePincodes.length ? `${app.servicePincodes.length} pincode${app.servicePincodes.length === 1 ? "" : "s"}: ${app.servicePincodes.join(", ")}` : <span className="text-[#5D6680]">Not added</span>}
              </span>
              {!locked ? (
                <button type="button" className={LINK} onClick={() => { setExtra(current); setDraft(""); setError(null); setEditing(true); }}>
                  Edit
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {error ? <Notice>{error}</Notice> : null}
              <ul className="flex flex-wrap gap-2" aria-label="Delivery pincodes">
                <li className={chip}>
                  {store} <span className="text-[12px] text-[#44506B]">store</span>
                </li>
                {extra.map((p) => (
                  <li key={p} className={chip}>
                    {p}
                    <button type="button" aria-label={`Remove ${p}`} disabled={busy} onClick={() => setExtra(extra.filter((x) => x !== p))} className="grid h-11 w-11 place-items-center rounded-full hover:bg-white">
                      <X aria-hidden="true" width={14} height={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <form onSubmit={add} className="flex gap-2">
                <TextInput id="add-pincode" inputMode="numeric" maxLength={6} placeholder="Add a pincode" aria-label="Add a pincode" value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))} />
                <Button type="submit" variant="secondary" disabled={busy || !draft}>Add</Button>
              </form>
              <p className="text-[13px] text-[#44506B]">{1 + extra.length} of {MAX_SERVICE_PINCODES} used. Your store's own pincode always stays.</p>
              <div className="flex gap-2">
                <Button onClick={() => void save()} loading={busy} disabled={busy}>Save</Button>
                <Button variant="ghost" disabled={busy} onClick={() => { setEditing(false); setError(null); }}>Cancel</Button>
              </div>
            </div>
          )}
        </dd>
      </div>
      {locked ? <TeamNote /> : null}
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}

/** "Opening hours" with an editor: open and close time plus an open-today switch. */
export function HoursEditor({ app, onSaved }: { app: VendorApplicationView; onSaved: () => Promise<void> }) {
  const h = app.operatingHours;
  const locked = app.teamSet?.hours === true;
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(h.openTime);
  const [close, setClose] = useState(h.closeTime);
  const [today, setToday] = useState(h.isOpenToday);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function save() {
    const checked = checkHours(open, close, today);
    if (!checked.ok) return setError(checked.error);
    setBusy(true);
    setError(null);
    try {
      await vendorFetch("/profile", { method: "PATCH", body: { operatingHours: checked.value } });
      await onSaved();
      setEditing(false);
      setToast("Opening hours saved.");
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
        <dt className="w-44 shrink-0 text-[14px] text-[#44506B]">Opening hours</dt>
        <dd className="min-w-0 flex-1">
          {!editing ? (
            <div className="flex items-start justify-between gap-3">
              <span className="text-[15px] font-medium text-[#10182C]">{h.isOpenToday ? `${h.openTime} to ${h.closeTime}` : "Closed today"}<span className="block text-[13px] font-normal text-[#44506B]">At closing time your store switches off. Switch it on yourself when you open.</span></span>
              {!locked ? (
                <button type="button" className={LINK} onClick={() => { setOpen(h.openTime); setClose(h.closeTime); setToday(h.isOpenToday); setError(null); setEditing(true); }}>
                  Edit
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              {error ? <Notice>{error}</Notice> : null}
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-[13px] text-[#44506B]">
                  Opens
                  <TextInput id="open-time" type="time" value={open} disabled={busy} onChange={(e) => setOpen(e.target.value)} />
                </label>
                <label className="block text-[13px] text-[#44506B]">
                  Closes
                  <TextInput id="close-time" type="time" value={close} disabled={busy} onChange={(e) => setClose(e.target.value)} />
                </label>
              </div>
              <Checkbox id="open-today" label="Open today" checked={today} disabled={busy} onChange={setToday} />
              <div className="flex gap-2">
                <Button onClick={() => void save()} loading={busy} disabled={busy}>Save</Button>
                <Button variant="ghost" disabled={busy} onClick={() => { setEditing(false); setError(null); }}>Cancel</Button>
              </div>
            </div>
          )}
        </dd>
      </div>
      <p className="px-4 pb-3 text-[13px] text-[#44506B]">Opening hours do not open or close your store. Only the online switch on Home does.</p>
      {locked ? <TeamNote /> : null}
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}

/** "Store location": the map pin customers' riders use. Set from this device's location (browser geolocation). */
export function StoreLocationEditor({ app, onSaved }: { app: VendorApplicationView; onSaved: () => Promise<void> }) {
  const saved = app.coordinates ?? null;
  const [found, setFound] = useState<{ latitude: number; longitude: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fmt = (c: { latitude: number; longitude: number }) => `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`;
  const mapUrl = (c: { latitude: number; longitude: number }) => `https://www.google.com/maps?q=${c.latitude},${c.longitude}`;

  function locate() {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) return setError("This browser cannot share a location. Try another browser, or ask GlowVai support to set it.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setFound({ latitude: Math.round(pos.coords.latitude * 1e6) / 1e6, longitude: Math.round(pos.coords.longitude * 1e6) / 1e6 });
      },
      (err) => {
        setLocating(false);
        setError(err.code === 1 ? "Location permission was denied. Allow location for this site in your browser settings, then try again." : "Could not get your location. Check that location is on and try again.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  async function save() {
    if (!found) return;
    if (typeof window !== "undefined" && !window.confirm(`Save ${fmt(found)} as your store location? Stand inside your store so riders and customers see the right place.`)) return;
    setBusy(true);
    setError(null);
    try {
      await vendorFetch("/profile", { method: "PATCH", body: { coordinates: found } });
      await onSaved();
      setFound(null);
      setToast("Store location saved.");
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 py-3.5">
      <p className="text-[14px] font-semibold text-[#10182C]">Set my store location</p>
      <p className="mt-0.5 text-[13px] text-[#44506B]">Customers follow their rider to you on a live map. Open this page on your phone while you are at the store.</p>
      <p className="mt-2 text-[15px] font-medium text-[#10182C]" data-testid="store-location-saved">
        {saved ? fmt(saved) : "Not set yet"}
        {saved ? <> <a className="ml-2 text-[14px] font-semibold text-[#0057FB] underline" href={mapUrl(saved)} target="_blank" rel="noopener noreferrer">Open in Maps</a></> : null}
      </p>
      {error ? <div className="mt-2"><Notice>{error}</Notice></div> : null}
      {found ? <p className="mt-2 text-[14px] text-[#10182C]">Found: {fmt(found)} <a className="ml-1 font-semibold text-[#0057FB] underline" href={mapUrl(found)} target="_blank" rel="noopener noreferrer">Check in Maps</a></p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={locate} loading={locating} disabled={locating || busy}>Use my current location</Button>
        {found ? <Button onClick={() => void save()} loading={busy} disabled={busy}>Save location</Button> : null}
      </div>
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
