"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { VendorShell } from "@/components/vendor-web/Shell";
import { HoursEditor, PincodeEditor, StoreLocationEditor } from "@/components/vendor-web/ProfileEditors";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Field, TextArea } from "@/components/vendor-web/ui/Field";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { Toast } from "@/components/vendor-web/ui/Toast";
import { InfoRow, LinkRow, RowGroup, SectionLabel } from "@/components/vendor-web/ui/Rows";
import { ArrowLeftRight, Bell, ChartColumn, CreditCard, FileText, LifeBuoy, Lock, ShieldCheck } from "lucide-react";
import { LATER_ITEMS } from "@/lib/vendor-web/ops/later";
import { vendorFetch } from "@/lib/vendor-web/api";
import { messageForError } from "@/lib/vendor-web/errors";
import { STATE_COPY } from "@/lib/vendor-web/copy";
import { checkTicket, CATEGORY_LABELS } from "@/lib/vendor-web/validation";
import { useVendorSession } from "@/lib/vendor-web/session";
import type { VendorApplicationView } from "@/lib/vendor-web/types";

export default function VendorProfilePage() {
  const router = useRouter();
  const s = useVendorSession();
  useEffect(() => {
    if (s.authPhase === "signed-out") router.replace("/vendor/sign-in");
  }, [s.authPhase, router]);

  if (s.error && !s.me) {
    return (
      <VendorShell>
        <Notice title="We could not load your profile" onRetry={() => void s.refresh()} retrying={s.loading}>
          {s.error}
        </Notice>
      </VendorShell>
    );
  }
  if (!s.me) {
    return (
      <VendorShell>
        <Skeleton lines={6} />
      </VendorShell>
    );
  }

  const app = s.me.application;
  return (
    <VendorShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[#0F1A33] sm:text-[26px]">Profile</h1>

        {!app ? (
          <EmptyState
            title="Your store details are not in yet"
            body="Set up your store to see your details here."
            action={
              <Link href="/vendor/onboarding" className="inline-flex min-h-[48px] items-center rounded-[14px] bg-[#0057FB] px-5 text-[15px] font-semibold text-white">
                Set up your store
              </Link>
            }
          />
        ) : (
          <>
            <section className="vw-card flex items-center gap-4 rounded-[24px] border border-[#E2E8F0] bg-white p-5">
              <span aria-hidden="true" className="gv-ring-soft grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#0057FB] text-[22px] font-semibold text-white">
                {(app.storeName || app.ownerName || "G").trim().charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-[18px] font-semibold leading-snug">{app.storeName || "Store name not added"}</p>
                {app.ownerName ? <p className="text-[14px] text-[#475569]">{app.ownerName}</p> : null}
                <div className="mt-1.5">
                  <StatusChip tone={STATE_COPY[s.me.state].tone}>{STATE_COPY[s.me.state].label}</StatusChip>
                </div>
              </div>
            </section>
            {s.me.reason && s.me.state !== "APPROVED_ACTIVE" ? <Notice tone="warning">{s.me.reason}</Notice> : null}

            <ProfileDetails app={app} email={s.account?.email ?? app.email} stateLabel={STATE_COPY[s.me.state].label} canEdit={s.me.state === "APPROVED_ACTIVE" || s.me.state === "APPROVED_PAUSED"} onSaved={s.refresh} />

            <Card title="Request a change" description="Your store details were checked by GlowVai's team, so changes are made by our team. Send a request and we will contact you.">
              <ChangeRequest />
            </Card>

            <SectionLabel>Payouts</SectionLabel>
            <RowGroup>
              <LinkRow href="/vendor/profile/bank" label="Bank account" icon={CreditCard} detail={app.bank ? `${app.bank.bankName || "Payout account"} ending ${app.bank.accLast4}` : "No account on file"} />
              <LinkRow href="/vendor/payouts" label="Settlements" icon={ArrowLeftRight} />
              <LinkRow href="/vendor/earnings/tax-documents" label="Tax documents" icon={FileText} />
            </RowGroup>
          </>
        )}

        <SectionLabel>Account</SectionLabel>
        <RowGroup>
          <LinkRow href="/vendor/security" label="Sign-in and security" icon={Lock} detail="Change your password" />
          <LinkRow href="/vendor/support" label="Help and support" icon={LifeBuoy} />
          <LinkRow href="/vendor/notifications" label="Notifications" icon={Bell} />
          <LinkRow href="/vendor/analytics" label="Analytics" icon={ChartColumn} />
        </RowGroup>

        <SectionLabel>Coming later</SectionLabel>
        <RowGroup>
          {LATER_ITEMS.map((i) => (
            <LinkRow key={i.slug} href={`/vendor/later/${i.slug}`} label={i.title} icon={i.icon} detail="Not connected yet" />
          ))}
        </RowGroup>
      </div>
    </VendorShell>
  );
}

function ProfileDetails({ app, email, stateLabel, canEdit, onSaved }: { app: VendorApplicationView; email: string; stateLabel: string; canEdit: boolean; onSaved: () => Promise<void> }) {
  const hours = app.operatingHours;
  const pins = app.servicePincodes;
  return (
    <>
      <SectionLabel>Store</SectionLabel>
      <RowGroup>
        <InfoRow label="Contact mobile" value={app.contactNumber.replace(/^\+91/, "+91 ")} />
        <InfoRow label="Account email" value={email || "Not added"} />
        <InfoRow label="Categories" value={app.categories.map((c) => (CATEGORY_LABELS as Record<string, string>)[c] ?? c).join(", ")} />
        {canEdit ? <HoursEditor app={app} onSaved={onSaved} /> : <InfoRow label="Opening hours" value={hours.isOpenToday ? `${hours.openTime} to ${hours.closeTime}` : "Closed today"} />}
      </RowGroup>
      <SectionLabel>Location and delivery area</SectionLabel>
      <RowGroup>
        <InfoRow label="Registered address" value={[app.streetAddress, app.city, app.state, app.pincode].filter(Boolean).join(", ")} />
        {canEdit ? <PincodeEditor app={app} onSaved={onSaved} /> : <InfoRow label="Delivers to" value={pins.length ? `${pins.length} pincode${pins.length === 1 ? "" : "s"}: ${pins.join(", ")}` : ""} />}
        {canEdit ? <StoreLocationEditor app={app} onSaved={onSaved} /> : <InfoRow label="Store location" value={app.coordinates ? `${app.coordinates.latitude}, ${app.coordinates.longitude}` : "Not set"} />}
      </RowGroup>
      <SectionLabel>Business and tax</SectionLabel>
      <RowGroup>
        <InfoRow label="PAN" value={app.panLast4 ? `Ending in ${app.panLast4}` : ""} mono />
        <InfoRow label="GSTIN" value={app.gstNumber || "Not GST-registered"} mono />
        <InfoRow label="Registration number" value={app.businessRegistrationNumber ?? ""} />
        <LinkRow href="/vendor/profile/compliance" label="Verification" icon={ShieldCheck} detail={stateLabel} />
      </RowGroup>
    </>
  );
}

function ChangeRequest() {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const checked = checkTicket({
      category: "ACCOUNT_ISSUE",
      subject: "Profile change request",
      description: text.trim(),
      orderId: "",
    });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    try {
      const res = await vendorFetch<{ ok: true; ticketId: string }>("/support", { method: "POST", body: checked.value });
      setSent(res.ticketId);
      setText("");
      setToast("Request sent. Our team will reply in support.");
    } catch (err) {
      setError(messageForError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {error ? <Notice>{error}</Notice> : null}
      {sent ? <Notice tone="success">Your request is open as {sent}. You can follow it under Support.</Notice> : null}
      <Field id="change" label="What should change?" hint="10 to 2000 characters. Say which detail and what it should be now.">
        <TextArea id="change" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} disabled={busy} hint="10 to 2000 characters. Say which detail and what it should be now." />
      </Field>
      <Button type="submit" variant="secondary" loading={busy} disabled={busy}>
        Send request
      </Button>
      {toast ? <Toast message={toast} onDismiss={() => setToast(null)} /> : null}
    </form>
  );
}
