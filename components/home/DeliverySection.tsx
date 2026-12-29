"use client";

import React, { useRef, useState } from "react";
import { areaCheck } from "@/glowvai-app/features/commerce/lib/areaCheck";
import { submitPublicForm } from "@/lib/forms/submit";
import { track } from "@/lib/analytics";

type Status = "idle" | "available" | "unavailable" | "invalid" | "checking" | "unknown";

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
    <section id="pincode-checker" aria-labelledby="delivery-title" className="a-sec a-mist">
      <div className="gv-page a-pair !items-start">
        <div>
          <h2 id="delivery-title" className="a-h2">Do we come to your street?</h2>
          <p className="a-lead mt-5">Enter your pincode to find out.</p>
        </div>
        <form onSubmit={handleCheck} className="a-form" noValidate>
          <div>
            <label htmlFor="pincode">6-digit pincode</label>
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
              aria-invalid={status === "invalid"}
              aria-describedby="pincode-result"
            />
          </div>
          <button type="submit" disabled={status === "checking"} className="a-btn">Check my pincode</button>
          <div id="pincode-result" aria-live="polite" className="min-h-7">
            {status === "available" && <p className="a-note a-blue">Yes, we deliver to you.</p>}
            {status === "invalid" && <p className="a-err">Enter a 6-digit pincode.</p>}
            {status === "unknown" && <p>We could not check this pincode just now. Try again in a moment.</p>}
            {status === "unavailable" && (
              <div className="a-stack">
                <p>Not yet. Leave your phone number or email and we will tell you when we deliver to {pincode}.</p>
                {waitlistDone ? (
                  <p className="a-note a-blue">Thank you. We will be in touch.</p>
                ) : (
                  <>
                    <div>
                      <label htmlFor="waitlist-contact">Phone number or email</label>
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
                      />
                      {waitlistError && <p id="waitlist-error" className="a-err">{waitlistError}</p>}
                    </div>
                    <button type="button" onClick={handleWaitlist} disabled={busy} className="a-btn">{busy ? "Sending" : "Tell me"}</button>
                  </>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
