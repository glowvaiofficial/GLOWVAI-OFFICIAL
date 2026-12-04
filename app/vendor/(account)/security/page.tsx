"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { EmailAuthProvider, linkWithCredential, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, updatePassword } from "firebase/auth";
import { PhoneCodeForm } from "@/components/vendor-web/PhoneCodeForm";
import { VendorShell } from "@/components/vendor-web/Shell";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { Field, TextInput } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Toast } from "@/components/vendor-web/ui/Toast";
import { vendorAuth } from "@/lib/vendor-web/firebase";
import { authCodeOf, authErrorMessage, changePasswordMessage } from "@/lib/vendor-web/firebaseErrors";
import { NETWORK_MESSAGE } from "@/lib/vendor-web/errors";
import { RESET_CONFIRMATION } from "@/lib/vendor-web/copy";
import { checkEmail, checkNewPassword } from "@/lib/vendor-web/validation";
import { signOutVendor, useVendorSession } from "@/lib/vendor-web/session";

export default function VendorSecurityPage() {
  const router = useRouter();
  const s = useVendorSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"password" | "reset" | "signout" | "link-email" | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (s.authPhase === "signed-out") router.replace("/vendor/sign-in");
  }, [s.authPhase, router]);

  const email = s.account?.email ?? s.user?.email ?? "";
  const phone = s.account?.phone ?? s.user?.phoneNumber ?? "";
  const [linkEmail, setLinkEmail] = useState("");
  const [linkPassword, setLinkPassword] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  // Attaches an email + password to this same account (a phone-only vendor), so the email sign-in opens the same store.
  async function addEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setLinkError(null);
    const user = vendorAuth().currentUser;
    const checkedEmail = checkEmail(linkEmail);
    const checkedPw = checkNewPassword(linkPassword);
    if (!user) return setLinkError("Your session has ended. Please sign in again.");
    if (!checkedEmail.ok) return setLinkError(checkedEmail.error);
    if (!checkedPw.ok) return setLinkError(checkedPw.error);
    setBusy("link-email");
    try {
      const cred = await linkWithCredential(user, EmailAuthProvider.credential(checkedEmail.value, checkedPw.value));
      await sendEmailVerification(cred.user).catch(() => undefined);
      await s.refresh();
      setLinkEmail("");
      setLinkPassword("");
      setToast("Email added. We sent a verification link.");
    } catch (err) {
      setLinkError(authErrorMessage(authCodeOf(err)));
    } finally {
      setBusy(null);
    }
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFieldError(null);
    const user = vendorAuth().currentUser;
    if (!user || !user.email) {
      setError("Your session has ended. Please sign in again.");
      return;
    }
    if (!current) {
      setFieldError("Enter your current password.");
      return;
    }
    const checked = checkNewPassword(next);
    if (!checked.ok) {
      setFieldError(checked.error);
      return;
    }
    if (next === current) {
      setFieldError("Choose a password you have not used just now.");
      return;
    }
    if (confirm !== next) {
      setFieldError("The new passwords do not match.");
      return;
    }
    setBusy("password");
    try {
      // Re-enter the current password first, so a left-open screen cannot change it.
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
      await updatePassword(user, checked.value);
      setCurrent("");
      setNext("");
      setConfirm("");
      setToast("Password changed.");
    } catch (err) {
      setError(changePasswordMessage(authCodeOf(err)));
    } finally {
      setBusy(null);
    }
  }

  async function sendReset() {
    if (busy || !email) return;
    setBusy("reset");
    setError(null);
    try {
      await sendPasswordResetEmail(vendorAuth(), email);
      setResetSent(true);
    } catch (err) {
      const code = authCodeOf(err);
      if (code === "auth/network-request-failed") setError(NETWORK_MESSAGE);
      else if (code === "auth/too-many-requests") setError(authErrorMessage(code));
      else setResetSent(true); // Same confirmation as the reset page, by design.
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    if (busy) return;
    setBusy("signout");
    try {
      await signOutVendor();
      router.replace("/vendor/sign-in");
    } catch (err) {
      setError(authErrorMessage(authCodeOf(err)));
      setBusy(null);
    }
  }

  return (
    <VendorShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[#0F1A33] sm:text-[26px]">Sign-in and security</h1>
          <p className="mt-1.5 text-[15px] text-[#475569]">Signed in as {email || phone || "your store account"}.</p>
        </header>

        {error ? <Notice>{error}</Notice> : null}

        <Card title="Phone number" description="The same number signs you in on the GlowVai Vendor app and on this site.">
          {phone ? (
            <p className="text-[15px] text-[#0B1B3F]">{phone} is linked to your store account.</p>
          ) : (
            <PhoneCodeForm mode="link" submitLabel="Link this number" onDone={() => { void s.refresh(); setToast("Phone number linked."); }} />
          )}
        </Card>

        {!email ? (
          <Card title="Add an email sign-in" description="Optional. Lets you also sign in with an email and password. It opens the same store.">
            <form onSubmit={addEmail} noValidate className="space-y-5">
              {linkError ? <Notice>{linkError}</Notice> : null}
              <Field id="linkEmail" label="Email">
                <TextInput id="linkEmail" type="email" autoComplete="email" inputMode="email" value={linkEmail} onChange={(e) => setLinkEmail(e.target.value)} disabled={busy !== null} />
              </Field>
              <Field id="linkPassword" label="Password" hint="At least 8 characters.">
                <TextInput id="linkPassword" type="password" autoComplete="new-password" value={linkPassword} onChange={(e) => setLinkPassword(e.target.value)} disabled={busy !== null} hint="At least 8 characters." />
              </Field>
              <Button type="submit" loading={busy === "link-email"} disabled={busy !== null && busy !== "link-email"}>
                Add email
              </Button>
            </form>
          </Card>
        ) : (
          <>
        <Card title="Change password" description="Enter your current password, then the new one.">
          <form onSubmit={changePassword} noValidate className="space-y-5">
            {fieldError ? <Notice>{fieldError}</Notice> : null}
            <Field id="currentPassword" label="Current password">
              <TextInput id="currentPassword" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} disabled={busy !== null} />
            </Field>
            <Field id="newPassword" label="New password" hint="At least 8 characters.">
              <TextInput id="newPassword" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} disabled={busy !== null} hint="At least 8 characters." />
            </Field>
            <Field id="confirmPassword" label="Confirm new password">
              <TextInput id="confirmPassword" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy !== null} />
            </Field>
            <Button type="submit" loading={busy === "password"} disabled={busy !== null && busy !== "password"}>
              Change password
            </Button>
          </form>
        </Card>

        <Card title="Reset by email" description="Forgot your current password? We will email a link to choose a new one.">
          {resetSent ? (
            <Notice tone="success">{RESET_CONFIRMATION}</Notice>
          ) : (
            <Button variant="secondary" onClick={sendReset} loading={busy === "reset"} disabled={busy !== null && busy !== "reset"}>
              Email me a reset link
            </Button>
          )}
        </Card>

          </>
        )}

        <Card title="Sign out" description="Signing out clears the store details and any unsent onboarding drafts from this browser.">
          <Button variant="danger" onClick={signOut} loading={busy === "signout"} disabled={busy !== null && busy !== "signout"}>
            Sign out
          </Button>
        </Card>
        {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
      </div>
    </VendorShell>
  );
}
