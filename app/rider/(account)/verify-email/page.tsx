"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sendEmailVerification } from "firebase/auth";
import { RiderAuthFrame, RIDER_ROUTES } from "@/components/rider-web/Shell";
import { Button } from "@/components/vendor-web/ui/Button";
import { Notice, type NoticeTone } from "@/components/vendor-web/ui/Notice";
import { authCodeOf, authErrorMessage } from "@/lib/vendor-web/firebaseErrors";
import { NETWORK_MESSAGE } from "@/lib/vendor-web/errors";
import { riderAuth } from "@/lib/rider-web/firebase";
import { signOutRider, useRiderSession } from "@/lib/rider-web/session";

const COOLDOWN_SECONDS = 60;

export default function RiderVerifyEmailPage() {
  const router = useRouter();
  const s = useRiderSession();
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<"resend" | "check" | "signout" | null>(null);
  const [notice, setNotice] = useState<{ tone: NoticeTone; text: string } | null>(null);

  useEffect(() => {
    if (s.phase === "signed-out") router.replace(RIDER_ROUTES.signIn);
  }, [s.phase, router]);
  useEffect(() => {
    if (s.account?.emailVerified) router.replace(RIDER_ROUTES.home);
  }, [s.account?.emailVerified, router]);
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [cooldownUntil]);

  const secondsLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const email = s.user?.email ?? s.account?.email ?? "";

  async function resend() {
    const user = riderAuth().currentUser;
    if (!user || busy || secondsLeft > 0) return;
    setBusy("resend");
    setNotice(null);
    setCooldownUntil(Date.now() + COOLDOWN_SECONDS * 1000);
    setNow(Date.now());
    try {
      await sendEmailVerification(user);
      setNotice({ tone: "success", text: `We sent a new verification link to ${email}.` });
    } catch (err) {
      const code = authCodeOf(err);
      setNotice({ tone: "error", text: code === "auth/network-request-failed" ? NETWORK_MESSAGE : authErrorMessage(code) });
    } finally {
      setBusy(null);
    }
  }

  async function checkVerified() {
    const user = riderAuth().currentUser;
    if (!user || busy) return;
    setBusy("check");
    setNotice(null);
    try {
      await user.reload();
      await s.refresh();
      if (user.emailVerified) return void router.replace(RIDER_ROUTES.home);
      setNotice({ tone: "warning", text: "Not verified yet. Open the link in the email, then press this button again." });
    } catch (err) {
      setNotice({ tone: "error", text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  async function another() {
    if (busy) return;
    setBusy("signout");
    await signOutRider().catch(() => undefined);
    router.replace(RIDER_ROUTES.signIn);
  }

  return (
    <RiderAuthFrame title="Confirm your email" subtitle={email ? `We sent a verification link to ${email}.` : "We sent a verification link to your email."}>
      <div className="space-y-5">
        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <p className="text-[15px] leading-relaxed text-[#4F5B76]">
          Open the email and tap the link. Then come back here and press <span className="font-semibold text-[#0B1B3F]">I have verified</span>. Check your spam folder if you cannot see it.
        </p>
        <Button fullWidth onClick={checkVerified} loading={busy === "check"} disabled={busy !== null && busy !== "check"}>
          I have verified my email
        </Button>
        <Button variant="secondary" fullWidth onClick={resend} loading={busy === "resend"} disabled={(busy !== null && busy !== "resend") || secondsLeft > 0}>
          {secondsLeft > 0 ? `Resend email in ${secondsLeft}s` : "Resend verification email"}
        </Button>
        <div className="pt-2 text-center">
          <Button variant="ghost" onClick={another} loading={busy === "signout"} disabled={busy !== null && busy !== "signout"}>
            Use a different account
          </Button>
        </div>
      </div>
    </RiderAuthFrame>
  );
}
