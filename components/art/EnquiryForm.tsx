"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { checkEnquiry, PARTNER_TYPES } from "@/lib/enquiry/rules";
import { siteConfig, whatsappHref } from "@/config/site";

type Field = { name: string; label: string; type?: string; auto?: string; area?: boolean; options?: readonly string[] };
const FIELDS: Record<"contact" | "partner", Field[][]> = {
  contact: [
    [{ name: "name", label: "Your name", auto: "name" }, { name: "email", label: "Email", type: "email", auto: "email" }],
    [{ name: "message", label: "Your message", area: true }],
  ],
  partner: [
    [{ name: "name", label: "Your name", auto: "name" }, { name: "business", label: "Business name", auto: "organization" }],
    [{ name: "type", label: "Type of business", options: PARTNER_TYPES }, { name: "city", label: "City", auto: "address-level2" }],
    [{ name: "phone", label: "Phone", type: "tel", auto: "tel" }],
  ],
};

export function EnquiryForm({ kind }: { kind: "contact" | "partner" }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const thanks = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "sent") thanks.current?.focus(); }, [state]);

  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === "sending") return;
    const form = e.currentTarget;
    const data: Record<string, unknown> = { kind, ...Object.fromEntries(new FormData(form)) };
    data.consent = data.consent === "on";
    const show = (found: Record<string, string>) => {
      setErrors(found);
      const first = FIELDS[kind].flat().map((f) => f.name).concat("consent").find((n) => found[n]);
      if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
    };
    const checked = checkEnquiry(data);
    if (!checked.ok) return show(checked.errors);
    setErrors({});
    setState("sending");
    try {
      const res = await fetch("/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; errors?: Record<string, string> } | null;
      if (body?.ok) return setState("sent");
      show({ ...body?.errors, form: body?.error ?? "We could not send that just now. Please try again." });
    } catch {
      show({ form: "No connection. Please check your internet and try again." });
    }
    setState("idle");
  };

  if (state === "sent")
    return (
      <div ref={thanks} tabIndex={-1} role="status" className="a-stack">
        <h2 className="a-h2">Thank you. We have it.</h2>
        <p className="a-lead">{kind === "partner" ? "Someone from Glowvai will call you on the number you gave." : "We will reply to the email you gave."} If it is urgent, <a className="a-link" href={whatsappHref()} target="_blank" rel="noopener noreferrer">write to us on WhatsApp</a>.</p>
      </div>
    );

  const field = (f: Field) => {
    const id = `${kind}-${f.name}`, bad = errors[f.name];
    const common = { id, name: f.name, required: true, "aria-invalid": bad ? true : undefined, "aria-describedby": bad ? `${id}-e` : undefined } as const;
    return (
      <div key={f.name}>
        <label htmlFor={id}>{f.label}</label>
        {f.area ? <textarea {...common} rows={6} maxLength={1000} /> : f.options ? (
          <select {...common} defaultValue=""><option value="" disabled>Choose one</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
        ) : <input {...common} type={f.type ?? "text"} autoComplete={f.auto} maxLength={120} />}
        {bad && <p id={`${id}-e`} className="a-err">{bad}</p>}
      </div>
    );
  };

  return (
    <form onSubmit={send} noValidate className="a-form">
      {FIELDS[kind].map((row) => (row.length > 1 ? <div key={row[0].name} className="a-form-two">{row.map(field)}</div> : field(row[0])))}
      <div className="a-trap" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      <div>
        <label className="a-tick">
          <input type="checkbox" name="consent" aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? `${kind}-consent-e` : undefined} />
          <span>Glowvai may keep these details to reply to me. <Link href="/privacy" className="a-link">Privacy policy</Link></span>
        </label>
        {errors.consent && <p id={`${kind}-consent-e`} className="a-err">{errors.consent}</p>}
      </div>
      <div><button type="submit" className="a-btn" disabled={state === "sending"}>{state === "sending" ? "Sending" : kind === "partner" ? "Send enquiry" : "Send message"}</button></div>
      <p role="alert" className="a-err">{errors.form && <>{errors.form} You can also email <a className="a-link" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.</>}</p>
    </form>
  );
}
