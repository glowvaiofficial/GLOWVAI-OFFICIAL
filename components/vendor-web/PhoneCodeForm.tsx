"use client";

// Two steps: enter a mobile number, then the 6-digit SMS code. Used to sign in by phone and to link a phone to the
// signed-in store account (lib/vendor-web/phoneAuth.ts). The number is shown masked on the code step.
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Field, TextInput } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import {
  CODE_INPUT_ERROR, PHONE_INPUT_ERROR, RESEND_SECONDS, indianE164, maskedPhone, otpCode,
} from "../../glowvai-app/features/auth/phoneAuthRules";
import { VENDOR_RECAPTCHA_ID, cancelVendorPhone, confirmVendorPhoneCode, sendVendorPhoneCode } from "@/lib/vendor-web/phoneAuth";

export function PhoneCodeForm({ mode, onDone, submitLabel }: { mode: "signin" | "link"; onDone: () => void; submitLabel: string }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [e164, setE164] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => () => cancelVendorPhone(), []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(number: string) {
    setBusy(true);
    setError(null);
    const res = await sendVendorPhoneCode(number, mode);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setE164(number);
    setWait(RESEND_SECONDS);
  }

  async function submitPhone(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = indianE164(phone);
    if (!n) {
      setFieldError(PHONE_INPUT_ERROR);
      return;
    }
    setFieldError(null);
    await send(n);
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const c = otpCode(code);
    if (!c) {
      setFieldError(CODE_INPUT_ERROR);
      return;
    }
    setFieldError(null);
    setBusy(true);
    setError(null);
    const res = await confirmVendorPhoneCode(c);
    setBusy(false);
    if (res.ok) {
      onDone();
      return;
    }
    setError(res.error);
    if (res.restart) {
      setE164(null);
      setCode("");
    }
  }

  return (
    <div className="space-y-5">
      <div id={VENDOR_RECAPTCHA_ID} />
      {error ? <Notice>{error}</Notice> : null}
      {!e164 ? (
        <form onSubmit={submitPhone} noValidate className="space-y-5">
          <Field id="phone" label="Mobile number" hint="We send a 6-digit code by SMS." error={fieldError}>
            <TextInput id="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} invalid={!!fieldError} error={fieldError} disabled={busy} />
          </Field>
          <Button type="submit" fullWidth loading={busy}>
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={submitCode} noValidate className="space-y-5">
          <Field id="code" label={`Code sent to ${maskedPhone(e164)}`} error={fieldError}>
            <TextInput id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} invalid={!!fieldError} error={fieldError} disabled={busy} />
          </Field>
          <Button type="submit" fullWidth loading={busy}>
            {submitLabel}
          </Button>
          <div className="flex justify-between text-[14px]">
            <button type="button" className="font-semibold text-[#0057FB] underline underline-offset-2 disabled:opacity-50" disabled={busy || wait > 0} onClick={() => void send(e164)}>
              {wait > 0 ? `Resend in ${wait}s` : "Resend code"}
            </button>
            <button type="button" className="font-semibold text-[#0057FB] underline underline-offset-2" onClick={() => { cancelVendorPhone(); setE164(null); setCode(""); setError(null); }}>
              Change number
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
