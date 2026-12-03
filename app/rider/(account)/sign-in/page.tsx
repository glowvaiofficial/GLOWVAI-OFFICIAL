"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { RiderAuthFrame, RIDER_ROUTES } from "@/components/rider-web/Shell";
import { Button } from "@/components/vendor-web/ui/Button";
import { Field, TextInput } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { authCodeOf, authErrorMessage } from "@/lib/vendor-web/firebaseErrors";
import { checkEmail } from "@/lib/vendor-web/validation";
import { riderAuth } from "@/lib/rider-web/firebase";
import { useRiderSession } from "@/lib/rider-web/session";

export default function RiderSignInPage() {
  const router = useRouter();
  const s = useRiderSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (s.phase === "signed-in") router.replace(RIDER_ROUTES.home);
  }, [s.phase, router]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const checked = checkEmail(email);
    if (!checked.ok) return setFieldError({ field: "email", message: checked.error });
    if (!password) return setFieldError({ field: "password", message: "Enter your password." });
    setFieldError(null);
    setBusy(true);
    try {
      await signInWithEmailAndPassword(riderAuth(), checked.value, password);
      router.replace(RIDER_ROUTES.home);
    } catch (err) {
      setError(authErrorMessage(authCodeOf(err)));
      setBusy(false);
    }
  }

  return (
    <RiderAuthFrame title="Sign in to deliver" subtitle="Use the email and password you created for your GlowVai delivery account.">
      <form onSubmit={submit} noValidate className="space-y-5">
        {error ? <Notice>{error}</Notice> : null}
        <Field id="email" label="Email" error={fieldError?.field === "email" ? fieldError.message : null}>
          <TextInput id="email" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} invalid={fieldError?.field === "email"} error={fieldError?.field === "email" ? fieldError.message : null} disabled={busy} />
        </Field>
        <Field id="password" label="Password" error={fieldError?.field === "password" ? fieldError.message : null}>
          <TextInput id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} invalid={fieldError?.field === "password"} error={fieldError?.field === "password" ? fieldError.message : null} disabled={busy} />
        </Field>
        <Button type="submit" fullWidth loading={busy}>
          Sign in
        </Button>
      </form>
      <div className="mt-6 space-y-2 text-[14px]">
        <p className="text-[#4F5B76]">
          New to GlowVai delivery?{" "}
          <Link href={RIDER_ROUTES.createAccount} className="font-semibold text-[#0057FB] underline underline-offset-2">
            Create a rider account
          </Link>
        </p>
        <p className="pt-2 text-[13px] text-[#4F5B76]">
          Already a partner with a PIN?{" "}
          <Link href="/rider?pin=1" className="font-semibold text-[#0057FB] underline underline-offset-2">
            Sign in with your PIN
          </Link>
        </p>
      </div>
    </RiderAuthFrame>
  );
}
