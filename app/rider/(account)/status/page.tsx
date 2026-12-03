"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { RiderShell, RIDER_ROUTES } from "@/components/rider-web/Shell";
import { DocumentsCard } from "@/components/rider-web/DocumentsCard";
import { Button } from "@/components/vendor-web/ui/Button";
import { ApplicationProgress } from "@/components/vendor-web/ui/ApplicationProgress";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { canEditApplication, formatIst, STATE_COPY } from "@/lib/rider-web/copy";
import { useRiderSession } from "@/lib/rider-web/session";
import { requiredDocKeys, DOC_KEY_LIST } from "@/lib/rider/application";

const LINK = "inline-flex min-h-[48px] items-center justify-center rounded-[14px] bg-[#0057FB] px-5 text-[15px] font-semibold text-white hover:bg-[#0047D1]";

function Body() {
  const router = useRouter();
  const s = useRiderSession();
  const me = s.me!;
  const copy = STATE_COPY[me.state];
  const editable = canEditApplication(me.state) && me.state !== "NO_APPLICATION";
  const suspended = me.state === "SUSPENDED";
  const licenceRequired = me.application?.licenceRequired !== false;
  const updatedAt = me.application?.updatedAt ? formatIst(me.application.updatedAt) : "";

  useEffect(() => {
    if (me.state === "NO_APPLICATION") router.replace(RIDER_ROUTES.onboarding);
  }, [me.state, router]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">Application status</h1>
        <StatusChip tone={copy.tone}>{copy.label}</StatusChip>
      </header>
      {s.error ? (
        <Notice title="Showing your last saved status" onRetry={() => void s.refresh()} retrying={s.loading}>
          {s.error}
        </Notice>
      ) : null}
      {/* The vendor progress bar takes the same four stages; an approved rider shows as complete. */}
      <ApplicationProgress state={me.state === "APPROVED" ? "APPROVED_ACTIVE" : me.state} />
      <Card>
        <p className="text-[16px] leading-relaxed">{copy.summary}</p>
        {suspended ? (
          <div className="mt-4">
            <Notice title="Your account is suspended">{me.reason ? <span className="block">{me.reason}</span> : null}<span className="mt-2 block">To ask for a review, contact GlowVai support.</span></Notice>
          </div>
        ) : null}
        {!suspended && me.reason ? (
          <div className="mt-4 rounded-[14px] bg-[#F6F7F9] px-4 py-3">
            <p className="text-[13px] font-semibold text-[#4F5B76]">Message from our team</p>
            <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed">{me.reason}</p>
          </div>
        ) : null}
        {me.state === "DOCUMENTS_REQUESTED" ? (
          <div className="mt-4">
            <p className="text-[14px] font-semibold">Please send</p>
            {me.requestedDocuments && me.requestedDocuments.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">{me.requestedDocuments.map((d) => <li key={d}>{d}</li>)}</ul>
            ) : (
              <p className="mt-1 text-[14px] text-[#4F5B76]">Our team will contact you with the details.</p>
            )}
            <p className="mt-3 text-[14px] text-[#4F5B76]">Upload the documents below. When everything we asked for is in, your application goes back to review.</p>
          </div>
        ) : null}
        {me.state === "UNDER_REVIEW" ? <p className="mt-4 text-[14px] text-[#4F5B76]">You cannot edit the application while it is being reviewed.</p> : null}
        {updatedAt ? <p className="mt-4 text-[13px] text-[#4F5B76]">Last updated {updatedAt}</p> : null}
      </Card>
      {me.application && !suspended ? (
        <DocumentsCard
          keys={me.state === "APPROVED" ? DOC_KEY_LIST.filter((k) => me.documents.some((d) => d.key === k)) : [...requiredDocKeys(licenceRequired), "id_selfie"]}
          reviews={me.documentReviews}
          requested={me.requestedDocuments ?? []}
          onChanged={() => void s.refresh()}
        />
      ) : null}
      <div className="flex flex-wrap gap-3">
        {editable ? <Link href={RIDER_ROUTES.onboarding} className={LINK}>Edit and resubmit</Link> : null}
        {me.state === "APPROVED" ? <Link href={RIDER_ROUTES.home} className={LINK}>Go to deliveries</Link> : null}
        <Button variant="secondary" onClick={() => void s.refresh()} loading={s.loading}>Refresh</Button>
      </div>
      <p className="text-[13px] text-[#4F5B76]">Refresh only when you need to. This page does not update by itself.</p>
    </div>
  );
}

export default function RiderStatusPage() {
  return (
    <RiderShell>
      <Body />
    </RiderShell>
  );
}
