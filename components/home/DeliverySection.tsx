"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Section, SectionTitle, ChapterMark, RingNode, ArtSlot, pillGhost } from "./shared";
import { HOME_ART } from "@/config/hero-art";
import { serviceablePincodes } from "@/config/serviceablePincodes";
import { submitPublicForm } from "@/lib/forms/submit";
import { track } from "@/lib/analytics";
import { deliverySteps } from "@/config/home-content";

type Status = "idle" | "available" | "unavailable" | "invalid" | "pending-list";

const inputClass =
  "w-full min-h-[52px] px-5 text-[17px] text-ink bg-white border-[1.5px] border-ink/30 rounded-full placeholder:text-ink-light focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20";

export function DeliverySection() {
  const [pincode, setPincode] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [contact, setContact] = useState("");
  const [waitlistDone, setWaitlistDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pincode)) {
      track("pincode_check", { result: "invalid" });
      setStatus("invalid");
      document.getElementById("pincode")?.focus();
      return;
    }
    if (serviceablePincodes.length === 0) {
      track("pincode_check", { result: "not_serviceable" });
      setStatus("pending-list");
      return;
    }
    const ok = serviceablePincodes.includes(pincode);
    track("pincode_check", { result: ok ? "serviceable" : "not_serviceable" });
    setStatus(ok ? "available" : "unavailable");
  };

  const handleWaitlist = async () => {
    if (!contact.trim()) return;
    setBusy(true);
    const value = contact.trim();
    await submitPublicForm("Waitlist", {
      email: value.includes("@") ? value : "",
      pincode,
      source: value.includes("@") ? "delivery-section" : `delivery-section phone:${value.replace(/[^\d+]/g, "")}`,
      consent: "yes",
    });
    setBusy(false);
    setWaitlistDone(true);
  };

  return (
    <Section id="delivery" tone="deep" labelledBy="delivery-title" pad="md">
      <ChapterMark n="04" label="At your doorstep" />
      <div className="grid grid-cols-1 items-start gap-x-14 gap-y-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {/* Two round lenses that overlap, like a pair of frames: the store, then the rider. */}
          <div className="relative mx-auto h-[330px] w-full max-w-[420px] sm:h-[400px]">
            <ArtSlot
              art={HOME_ART.deliveryStore}
              sizes="(max-width: 640px) 55vw, 250px"
              className="gv-ring absolute left-0 top-0 aspect-square w-[58%] rounded-full"
            />
            <ArtSlot
              art={HOME_ART.deliveryRider}
              sizes="(max-width: 640px) 70vw, 300px"
              className="gv-ring absolute bottom-0 right-0 aspect-square w-[70%] rounded-full border-[6px] border-paper"
            />
            <p className="gv-ring-soft absolute left-1 bottom-6 rounded-full bg-white px-4 py-2 font-display text-[15px] font-semibold text-ink sm:left-2">
              About <span className="text-brand">15</span> minutes
            </p>
          </div>
          <p className="mx-auto mt-4 max-w-[420px] text-[13px] text-ink-light">Illustrations. Times are estimates.</p>
        </div>

        <div className="lg:col-span-7">
          <SectionTitle id="delivery-title">From a store near you to your door.</SectionTitle>
          <p className="mt-5 max-w-[56ch] text-ink-muted">
            Orders are packed at partner stores in Vijayawada and sent by rider. Delivery time depends on distance,
            traffic and stock.
          </p>

          <ol className="mt-8">
            {deliverySteps.map((s, i) => (
              <li key={s.title} className="relative flex items-start gap-4 pb-6 last:pb-0">
                {i < deliverySteps.length - 1 && (
                  <span aria-hidden="true" className="absolute left-[17px] top-10 bottom-0 w-px bg-gradient-to-b from-brand/50 to-brand/10" />
                )}
                <RingNode>{i + 1}</RingNode>
                <div className="min-w-0 pt-0.5">
                  <h3 className="font-display text-lg font-semibold leading-tight text-ink">{s.title}</h3>
                  <p className="mt-0.5 text-[15px] text-ink-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/delivery" className={`${pillGhost} mt-6`}>
            <span>See delivery details</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <form onSubmit={handleCheck} className="gv-ring-soft mt-10 rounded-[28px] bg-white p-5 sm:p-8" noValidate>
            <h3 className="font-display text-xl font-semibold text-ink">Check your pincode</h3>
            <p className="mt-1 text-[15px] text-ink-muted">Find out if delivery reaches you.</p>
            <label htmlFor="pincode" className="mt-5 block text-sm font-semibold text-ink">
              6-digit pincode
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="pincode"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="postal-code"
                value={pincode}
                onChange={(e) => {
                  setPincode(e.target.value.replace(/\D/g, ""));
                  setStatus("idle");
                }}
                placeholder="520001"
                aria-invalid={status === "invalid"}
                aria-describedby="pincode-result"
                className={inputClass}
              />
              <Button type="submit" variant="primary" size="md" className="rounded-full sm:shrink-0">
                <span>Check availability</span>
              </Button>
            </div>

            <div id="pincode-result" aria-live="polite" className="mt-3 min-h-6 text-[15px]">
              {status === "available" && <p className="font-semibold text-[#0B5C3B]">Delivery is available in your area.</p>}
              {status === "invalid" && <p className="text-[#9B1C1C]">Enter a 6-digit pincode.</p>}
              {(status === "unavailable" || status === "pending-list") && (
                <div className="space-y-3">
                  <p className="text-ink-muted">
                    {status === "pending-list"
                      ? `We are still adding delivery areas. Leave your number and we will tell you if we deliver to ${pincode}.`
                      : "Not available here yet. Leave your number and we will tell you when we arrive."}
                  </p>
                  {waitlistDone ? (
                    <p className="font-semibold text-ink">Thanks. We will be in touch.</p>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <label htmlFor="waitlist-contact" className="sr-only">
                        Phone number or email
                      </label>
                      <input
                        id="waitlist-contact"
                        value={contact}
                        onChange={(e) => setContact(e.target.value)}
                        placeholder="Phone number or email"
                        className={inputClass}
                      />
                      <Button type="button" onClick={handleWaitlist} disabled={busy} variant="outline" size="md" className="rounded-full sm:shrink-0">
                        <span>{busy ? "Sending..." : "Notify me"}</span>
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="mt-4 text-[13px] text-ink-light">
              Delivery times are estimates and can vary with traffic, weather and stock.
            </p>
          </form>
        </div>
      </div>
    </Section>
  );
}
