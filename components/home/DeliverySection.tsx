"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Section, SectionTitle, ArtSlot, pillGhost } from "./shared";
import { HOME_ART } from "@/config/hero-art";
import { areaCheck } from "@/glowvai-app/features/commerce/lib/areaCheck";
import { submitPublicForm } from "@/lib/forms/submit";
import { track } from "@/lib/analytics";

type Status = "idle" | "available" | "unavailable" | "invalid" | "checking" | "unknown";

const inputClass =
  "w-full min-h-[52px] px-5 text-[17px] text-ink bg-white border-[1.5px] border-ink/30 rounded-full placeholder:text-ink-light focus:outline-none focus:border-brand focus:ring-[3px] focus:ring-brand/20";

export function DeliverySection() {
  const [pincode, setPincode] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [contact, setContact] = useState("");
  const [waitlistDone, setWaitlistDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitlistError, setWaitlistError] = useState("");

  const pincodeRef = useRef("");

  // Asks the server, like the shop does: is there an open store that serves this pincode?
  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pincode)) {
      track("pincode_check", { result: "invalid" });
      setStatus("invalid");
      document.getElementById("pincode")?.focus();
      return;
    }
    pincodeRef.current = pincode;
    setStatus("checking");
    await areaCheck.request(pincode);
    if (pincodeRef.current !== pincode) return; // the pincode was changed meanwhile
    const { state } = areaCheck.get(pincode);
    if (state === "served" || state === "unserved") track("pincode_check", { result: state === "served" ? "serviceable" : "not_serviceable" });
    setStatus(state === "served" ? "available" : state === "unserved" ? "unavailable" : "unknown");
  };

  const handleWaitlist = async () => {
    if (busy) return;
    if (!contact.trim()) {
      setWaitlistError("Enter your phone number or email.");
      document.getElementById("waitlist-contact")?.focus();
      return;
    }
    setWaitlistError("");
    setBusy(true);
    const value = contact.trim();
    const ok = await submitPublicForm("Waitlist", {
      email: value.includes("@") ? value : "",
      pincode,
      source: value.includes("@") ? "delivery-section" : `delivery-section phone:${value.replace(/[^\d+]/g, "")}`,
      consent: "yes",
    });
    setBusy(false);
    if (ok) setWaitlistDone(true);
    else setWaitlistError("We could not send that. Check your connection and try again.");
  };

  return (
    <Section id="delivery" labelledBy="delivery-title" pad="md">
      <div className="grid grid-cols-1 items-start gap-x-14 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SectionTitle id="delivery-title">Do we deliver to you?</SectionTitle>
          <p className="mt-5 max-w-[46ch] text-ink-muted">
            About 15 minutes in covered areas of Vijayawada. Orders are packed at partner stores and sent by rider.
          </p>
          <ArtSlot art={HOME_ART.deliveryRider} sizes="(max-width: 1024px) 100vw, 460px" className="gv-reveal-scale mt-7 aspect-[4/3] w-full rounded-[20px]" />
          <p className="mt-3 text-[13px] text-ink-light">Illustration. Times are estimates.</p>
          <Link href="/delivery" className={`${pillGhost} mt-4`}>
            <span>See delivery details</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="lg:col-span-7">
          <form onSubmit={handleCheck} className="gv-ring-soft rounded-[20px] bg-white p-5 sm:p-8" noValidate>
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
                  pincodeRef.current = "";
                  setStatus("idle");
                  setWaitlistDone(false);
                  setWaitlistError("");
                }}
                placeholder="520001"
                aria-invalid={status === "invalid"}
                aria-describedby="pincode-result"
                className={inputClass}
              />
              <Button type="submit" disabled={status === "checking"} variant="primary" size="md" className="rounded-full sm:shrink-0">
                <span>Check availability</span>
              </Button>
            </div>

            <div id="pincode-result" aria-live="polite" className="mt-3 min-h-6 text-[15px]">
              {status === "available" && <p className="font-semibold text-[#0B5C3B]">Delivery is available in your area.</p>}
              {status === "invalid" && <p className="text-[#9B1C1C]">Enter a 6-digit pincode.</p>}
              {status === "unknown" && <p className="text-ink-muted">We could not check this pincode right now. Try again in a moment.</p>}
              {status === "unavailable" && (
                <div className="space-y-3">
                  <p className="text-ink-muted">
                    Unavailable near you right now. Leave your number and we will tell you when we deliver to {pincode}.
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
                        onChange={(e) => {
                          setContact(e.target.value);
                          setWaitlistError("");
                        }}
                        onKeyDown={(e) => {
                          // This field sits inside the pincode form: Enter must send the number, not re-check the pincode.
                          if (e.key !== "Enter") return;
                          e.preventDefault();
                          void handleWaitlist();
                        }}
                        aria-invalid={Boolean(waitlistError)}
                        aria-describedby={waitlistError ? "waitlist-error" : undefined}
                        placeholder="Phone number or email"
                        className={inputClass}
                      />
                      <Button type="button" onClick={handleWaitlist} disabled={busy} variant="outline" size="md" className="rounded-full sm:shrink-0">
                        <span>{busy ? "Sending..." : "Notify me"}</span>
                      </Button>
                    </div>
                  )}
                  {waitlistError && (
                    <p id="waitlist-error" className="text-[#9B1C1C]">
                      {waitlistError}
                    </p>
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
