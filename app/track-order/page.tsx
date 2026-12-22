"use client";

import React, { useState } from "react";
import { MessageCircle } from "lucide-react";
import { Section, focusRing } from "@/components/home/shared";
import { InfoHero } from "@/components/pages/InfoPage";
import { Button } from "@/components/ui/Button";
import { emailFor } from "@/config/emails";

const input = "gv-field";

export default function TrackOrderPage() {
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [touched, setTouched] = useState({ order: false, phone: false });
  const orderError = touched.order && orderId.trim().length < 3 ? "Enter the order number from your order message." : "";
  const phoneError = touched.phone && !/^\d{10}$/.test(phone) ? "Enter a 10-digit phone number, numbers only." : "";
  const valid = orderId.trim().length >= 3 && /^\d{10}$/.test(phone);

  const text = encodeURIComponent(`Hello GLOW VAI, please share the status of my order ${orderId.trim()}. Phone: ${phone}`);

  return (
    <div className="bg-paper text-ink">
      <InfoHero
        id="track-title"
        eyebrow="Track order"
        title="Where is my order?"
        intro="Enter your order number and phone number. We reply on WhatsApp with the live status from the store and rider."
      />
      <Section pad="tight">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) {
              setTouched({ order: true, phone: true });
              return;
            }
            window.open(`https://wa.me/918977855998?text=${text}`, "_blank", "noopener,noreferrer");
            setSent(true);
          }}
          className="max-w-[560px] bg-white gv-pg-card p-6 sm:p-8"
        >
          <label htmlFor="order-id" className="block text-sm font-semibold">Order number</label>
          <input
            id="order-id"
            value={orderId}
            onChange={(e) => {
              setOrderId(e.target.value);
              setSent(false);
            }}
            placeholder="From your order message"
            onBlur={() => setTouched((t) => ({ ...t, order: true }))}
            aria-invalid={orderError ? "true" : undefined}
            aria-describedby={orderError ? "order-id-error" : undefined}
            className={`${input} mt-2`}
            autoComplete="off"
          />
          {orderError && <p id="order-id-error" role="alert" className="mt-1.5 text-sm text-[#9B1C1C]">{orderError}</p>}
          <label htmlFor="order-phone" className="mt-5 block text-sm font-semibold">Phone number (10 digits)</label>
          <input
            id="order-phone"
            inputMode="numeric"
            value={phone}
            onChange={(e) => {
              // A pasted or autofilled "+91 ..." number keeps its ten digits instead of being cut short.
              const digits = e.target.value.replace(/\D/g, "");
              setPhone((digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits).slice(0, 10));
              setSent(false);
            }}
            placeholder="9876543210"
            onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
            aria-invalid={phoneError ? "true" : undefined}
            aria-describedby={phoneError ? "order-phone-error" : undefined}
            className={`${input} mt-2`}
            autoComplete="tel-national"
          />
          {phoneError && <p id="order-phone-error" role="alert" className="mt-1.5 text-sm text-[#9B1C1C]">{phoneError}</p>}
          <Button type="submit" variant="primary" size="lg" className="mt-6 w-full rounded-full px-4 text-base sm:px-9 sm:text-lg">
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
            <span>Check status on WhatsApp</span>
          </Button>
          <p role="status" aria-live="polite" className="mt-3 min-h-6 text-[15px] text-ink-muted">
            {sent ? (
              <>
                Send the message in WhatsApp. We reply on working days. Did not open?{" "}
                <a href={`https://wa.me/918977855998?text=${text}`} target="_blank" rel="noopener noreferrer" className={`gv-link-inline rounded underline underline-offset-4 ${focusRing}`}>
                  Open WhatsApp
                </a>
              </>
            ) : (
              ""
            )}
          </p>
        </form>
        <p className="mt-6 text-ink-muted max-w-[56ch]">
          Problem with an order? Write to{" "}
          <a className={`gv-link-inline break-all rounded underline underline-offset-4 ${focusRing}`} href={`mailto:${emailFor("support")}`}>
            {emailFor("support")}
          </a>
          .
        </p>
      </Section>
    </div>
  );
}
